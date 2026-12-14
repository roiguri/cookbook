import { getFunctions, httpsCallable } from 'firebase/functions';

/**
 * Thin wrapper around Firebase Cloud Functions callable endpoints so UI
 * components and domain services never import `firebase/functions` directly.
 */
export const FunctionsService = {
  /**
   * Invokes a named Firebase callable function and returns the full response.
   * @param {string} name
   * @param {unknown} payload
   * @returns {Promise<{ data: any }>}
   */
  async call(name, payload) {
    const fn = httpsCallable(getFunctions(), name);
    return fn(payload);
  },
};

export default FunctionsService;
