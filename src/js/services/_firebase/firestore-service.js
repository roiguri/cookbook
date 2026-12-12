// src/js/services/firestore-service.js

import {
  doc,
  getDoc,
  getDocs,
  collection,
  collectionGroup,
  query,
  where,
  orderBy,
  limit,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  setDoc,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { getFirestoreInstance } from './firebase-service.js';
import { captureError } from '../logger.js';

/**
 * FirestoreService - Centralized Firestore Database Manager
 *
 * This service provides a unified interface for Firestore database operations,
 * abstracting the details of the Firebase Firestore SDK.
 *
 * Public Methods:
 *   - getDocument(collectionName, id): Fetch a document by ID from a collection.
 *   - queryDocuments(collectionName, queryParams): Query documents with filters, ordering, and limit.
 *   - queryCollectionGroup(groupId, queryParams): Query every subcollection with that id, with each
 *     document's parent document id (e.g. recipes/{parentId}/shares/{id}).
 *   - addDocument(collectionName, data): Add a new document to a collection.
 *   - updateDocument(collectionName, id, data): Update an existing document in a collection.
 *   - deleteDocument(collectionName, id): Delete a document from a collection.
 *   - batchWrite(operations): Perform multiple writes in a batch (set, update, delete).
 *
 * Usage:
 *   Import and use FirestoreService methods for all Firestore operations in the app.
 *   Do not use Firebase Firestore SDK directly in UI or business logic layers.
 */
export class FirestoreService {
  /**
   * Fetch a document by ID from a collection.
   * @param {string} collectionName - The collection name
   * @param {string} id - The document ID
   * @returns {Promise<Object|null>} The document data or null if not found
   */
  static async getDocument(collectionName, id) {
    try {
      const db = getFirestoreInstance();
      const docRef = doc(db, collectionName, id);
      const docSnap = await getDoc(docRef);
      return docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } : null;
    } catch (error) {
      console.error('Error fetching document:', error);
      captureError(error, {
        service: 'firestore',
        op: 'getDocument',
        collection: collectionName,
        docId: id,
      });
      // Keep the Firestore code (e.g. 'permission-denied') so callers can tell
      // "not allowed to see this" apart from a failure.
      throw Object.assign(new Error('Failed to fetch document'), { code: error?.code });
    }
  }

  /**
   * Query documents with filters, ordering, and limit.
   * @param {string} collectionName - The collection name
   * @param {Object} queryParams - { where: [[field, op, value], ...], orderBy: [field, direction], limit: number }
   * @returns {Promise<Array>} Array of document data
   */
  static async queryDocuments(collectionName, queryParams = {}) {
    try {
      const db = getFirestoreInstance();
      let q = collection(db, collectionName);
      const filters = [];
      if (queryParams.where) {
        for (const [field, op, value] of queryParams.where) {
          filters.push(where(field, op, value));
        }
      }
      if (queryParams.orderBy) {
        const [field, direction] = queryParams.orderBy;
        filters.push(orderBy(field, direction));
      }
      if (queryParams.limit) {
        filters.push(limit(queryParams.limit));
      }
      if (filters.length > 0) {
        q = query(q, ...filters);
      }
      const snapshot = await getDocs(q);
      return snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
    } catch (error) {
      console.error('Error querying documents:', error);
      captureError(error, {
        service: 'firestore',
        op: 'queryDocuments',
        collection: collectionName,
        queryParams,
      });
      throw new Error('Failed to query documents');
    }
  }

  /**
   * Query every subcollection named `groupId` (e.g. all `shares` under any
   * recipe). Same filters as queryDocuments; each result also carries
   * `parentId`, the id of the document the subcollection belongs to.
   * @param {string} groupId - The subcollection name
   * @param {Object} queryParams - { where: [[field, op, value], ...], limit: number }
   * @returns {Promise<Array>} Array of { id, parentId, ...data }
   */
  static async queryCollectionGroup(groupId, queryParams = {}) {
    try {
      const db = getFirestoreInstance();
      const filters = (queryParams.where || []).map(([field, op, value]) =>
        where(field, op, value),
      );
      if (queryParams.limit) filters.push(limit(queryParams.limit));
      const snapshot = await getDocs(query(collectionGroup(db, groupId), ...filters));
      return snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        parentId: docSnap.ref?.parent?.parent?.id ?? null,
        ...docSnap.data(),
      }));
    } catch (error) {
      console.error('Error querying collection group:', error);
      captureError(error, {
        service: 'firestore',
        op: 'queryCollectionGroup',
        collection: groupId,
        queryParams,
      });
      throw new Error('Failed to query collection group');
    }
  }

  /**
   * Generate a new document ID without saving it.
   * @param {string} collectionName - The collection name
   * @returns {string} The new document ID
   */
  static generateId(collectionName) {
    const db = getFirestoreInstance();
    return doc(collection(db, collectionName)).id;
  }

  /**
   * Set a document with a specific ID.
   * @param {string} collectionName - The collection name
   * @param {string} id - The document ID
   * @param {Object} data - The document data
   * @returns {Promise<void>}
   */
  static async setDocument(collectionName, id, data) {
    try {
      const db = getFirestoreInstance();
      const docRef = doc(db, collectionName, id);
      await setDoc(docRef, data);
    } catch (error) {
      console.error('Error setting document:', error);
      captureError(error, {
        service: 'firestore',
        op: 'setDocument',
        collection: collectionName,
        docId: id,
      });
      throw new Error('Failed to set document');
    }
  }

  /**
   * Add a new document to a collection.
   * @param {string} collectionName - The collection name
   * @param {Object} data - The document data
   * @returns {Promise<string>} The new document ID
   */
  static async addDocument(collectionName, data) {
    try {
      const db = getFirestoreInstance();
      const colRef = collection(db, collectionName);
      const docRef = await addDoc(colRef, data);
      return docRef.id;
    } catch (error) {
      console.error('Error adding document:', error);
      captureError(error, {
        service: 'firestore',
        op: 'addDocument',
        collection: collectionName,
      });
      throw new Error('Failed to add document');
    }
  }

  /**
   * Update an existing document in a collection.
   * @param {string} collectionName - The collection name
   * @param {string} id - The document ID
   * @param {Object} data - The updated data
   * @returns {Promise<void>}
   */
  static async updateDocument(collectionName, id, data) {
    try {
      const db = getFirestoreInstance();
      const docRef = doc(db, collectionName, id);
      await updateDoc(docRef, data);
    } catch (error) {
      console.error('Error updating document:', error);
      captureError(error, {
        service: 'firestore',
        op: 'updateDocument',
        collection: collectionName,
        docId: id,
      });
      throw new Error('Failed to update document');
    }
  }

  /**
   * Delete a document from a collection.
   * @param {string} collectionName - The collection name
   * @param {string} id - The document ID
   * @returns {Promise<void>}
   */
  static async deleteDocument(collectionName, id) {
    try {
      const db = getFirestoreInstance();
      const docRef = doc(db, collectionName, id);
      await deleteDoc(docRef);
    } catch (error) {
      console.error('Error deleting document:', error);
      captureError(error, {
        service: 'firestore',
        op: 'deleteDocument',
        collection: collectionName,
        docId: id,
      });
      throw new Error('Failed to delete document');
    }
  }

  /**
   * Returns a Firestore serverTimestamp sentinel.
   */
  static serverTimestamp() {
    return serverTimestamp();
  }

  /**
   * Subscribe to real-time updates on a collection query.
   * @param {string} collectionName
   * @param {Object} queryParams - { where, orderBy, limit }
   * @param {Function} onData - called with Array<{ id, ...data }>
   * @param {Function} [onError]
   * @returns {Function} unsubscribe function
   */
  static subscribeCollection(collectionName, queryParams = {}, onData, onError) {
    const db = getFirestoreInstance();
    let q = collection(db, collectionName);
    const filters = [];
    if (queryParams.where) {
      for (const [field, op, value] of queryParams.where) {
        filters.push(where(field, op, value));
      }
    }
    if (queryParams.orderBy) {
      const [field, direction] = queryParams.orderBy;
      filters.push(orderBy(field, direction));
    }
    if (queryParams.limit) {
      filters.push(limit(queryParams.limit));
    }
    if (filters.length > 0) {
      q = query(q, ...filters);
    }
    return onSnapshot(
      q,
      (snapshot) => {
        onData(snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() })));
      },
      (error) => {
        console.error('Error in collection subscription:', error);
        captureError(error, {
          service: 'firestore',
          op: 'subscribeCollection',
          collection: collectionName,
        });
        if (onError) onError(error);
      },
    );
  }

  /**
   * Perform multiple writes in a batch.
   * @param {Array} operations - Array of { type, collection, id, data }
   * @returns {Promise<void>}
   */
  static async batchWrite(operations) {
    try {
      const db = getFirestoreInstance();
      const batch = writeBatch(db);
      for (const op of operations) {
        const docRef = doc(db, op.collection, op.id);
        if (op.type === 'set') {
          batch.set(docRef, op.data, op.options);
        } else if (op.type === 'update') {
          batch.update(docRef, op.data);
        } else if (op.type === 'delete') {
          batch.delete(docRef);
        }
      }
      await batch.commit();
    } catch (error) {
      console.error('Error performing batch write:', error);
      captureError(error, {
        service: 'firestore',
        op: 'batchWrite',
        opCount: operations?.length,
      });
      throw new Error('Failed to perform batch write');
    }
  }
}

// Optionally, export a singleton instance
export const firestoreService = FirestoreService;
