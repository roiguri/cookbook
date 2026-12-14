// Promo stand-in for src/js/services/_firebase/firestore-service.js (same API).
import { store, delay } from './store.js';

export class FirestoreService {
  static async getDocument(collectionName, id) {
    await delay();
    return store.get(collectionName, id);
  }
  static async queryDocuments(collectionName, queryParams = {}) {
    await delay();
    return store.query(collectionName, queryParams);
  }
  static generateId(collectionName) {
    return store.newId(collectionName);
  }
  static async setDocument(collectionName, id, data) {
    await delay();
    store.set(collectionName, id, data);
  }
  static async addDocument(collectionName, data) {
    await delay();
    const id = store.newId(collectionName);
    store.set(collectionName, id, data);
    return id;
  }
  static async updateDocument(collectionName, id, data) {
    await delay();
    store.update(collectionName, id, data);
  }
  static async deleteDocument(collectionName, id) {
    await delay();
    store.delete(collectionName, id);
  }
  static async batchWrite(operations) {
    await delay();
    for (const op of operations) {
      if (op.type === 'set') store.set(op.collection, op.id, op.data, op.options);
      else if (op.type === 'update') store.update(op.collection, op.id, op.data);
      else if (op.type === 'delete') store.delete(op.collection, op.id);
    }
  }
}
export const firestoreService = FirestoreService;
