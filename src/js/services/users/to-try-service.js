/**
 * To-Try Service (#489)
 * ---------------------
 * Centralized service for managing per-user universal "לנסות" recipe IDs
 * stored in `users/{uid}.toTryIds` (additive, mirrors FavoritesService).
 */

import authService from '../auth/auth-service.js';
import { captureError } from '../logger.js';
import { UserService } from './user-service.js';

class ToTryService {
  constructor() {
    this.cache = {
      userId: null,
      toTryIds: [],
      isLoaded: false,
    };
    this._fetchPromise = null;
  }

  async getUserToTryIds() {
    const user = authService.getCurrentUser();
    if (!user) return [];

    if (this.cache.userId === user.uid && this.cache.isLoaded) {
      return this.cache.toTryIds;
    }

    if (this._fetchPromise) {
      return this._fetchPromise;
    }

    this._fetchPromise = (async () => {
      try {
        const userDoc = await UserService.get(user.uid);
        const ids = Array.isArray(userDoc?.toTryIds)
          ? userDoc.toTryIds.filter((id) => typeof id === 'string')
          : [];
        this.cache = { userId: user.uid, toTryIds: ids, isLoaded: true };
        return ids;
      } catch (error) {
        console.error('Error fetching user toTryIds:', error);
        captureError(error, { service: 'toTry', op: 'getUserToTryIds', uid: user.uid });
        return [];
      } finally {
        this._fetchPromise = null;
      }
    })();

    return this._fetchPromise;
  }

  async addToTry(recipeId) {
    const user = authService.getCurrentUser();
    if (!user || !recipeId) return;
    this.updateCache(recipeId, true);
    try {
      await UserService.addToArrayField(user.uid, 'toTryIds', recipeId);
      document.dispatchEvent(
        new CustomEvent('recipe-to-try-changed', {
          detail: { recipeId, isToTry: true, userId: user.uid },
        }),
      );
    } catch (error) {
      this.updateCache(recipeId, false);
      captureError(error, { service: 'toTry', op: 'addToTry', uid: user.uid, recipeId });
      throw error;
    }
  }

  async removeFromToTry(recipeId) {
    const user = authService.getCurrentUser();
    if (!user || !recipeId) return;
    this.updateCache(recipeId, false);
    try {
      await UserService.removeFromArrayField(user.uid, 'toTryIds', recipeId);
      document.dispatchEvent(
        new CustomEvent('recipe-to-try-changed', {
          detail: { recipeId, isToTry: false, userId: user.uid },
        }),
      );
    } catch (error) {
      this.updateCache(recipeId, true);
      captureError(error, { service: 'toTry', op: 'removeFromToTry', uid: user.uid, recipeId });
      throw error;
    }
  }

  async toggleToTry(recipeId) {
    const ids = await this.getUserToTryIds();
    const isCurrentlyToTry = ids.includes(recipeId);
    if (isCurrentlyToTry) {
      await this.removeFromToTry(recipeId);
      return false;
    }
    await this.addToTry(recipeId);
    return true;
  }

  clearCache() {
    this.cache = { userId: null, toTryIds: [], isLoaded: false };
    this._fetchPromise = null;
  }

  updateCache(recipeId, isAdding) {
    const user = authService.getCurrentUser();
    if (!user) return;
    if (this.cache.userId !== user.uid) {
      this.cache = { userId: user.uid, toTryIds: [], isLoaded: true };
    }
    const set = new Set(this.cache.toTryIds);
    if (isAdding) set.add(recipeId);
    else set.delete(recipeId);
    this.cache.toTryIds = Array.from(set);
  }
}

const toTryService = new ToTryService();
export default toTryService;
