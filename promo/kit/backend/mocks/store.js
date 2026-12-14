// In-memory Firestore stand-in for promo captures. Seeded from /__promo/seed.json
// (real published recipes + a demo user), persisted in sessionStorage across reloads.
import { Timestamp } from '@firebase/firestore';

const KEY = '__promo_store_v1';
const SENTINEL = '__promoSentinel';

export const sentinels = {
  serverTimestamp: () => ({ [SENTINEL]: 'serverTimestamp' }),
  deleteField: () => ({ [SENTINEL]: 'deleteField' }),
  arrayUnion: (...elements) => ({ [SENTINEL]: 'arrayUnion', elements }),
  arrayRemove: (...elements) => ({ [SENTINEL]: 'arrayRemove', elements }),
  increment: (n) => ({ [SENTINEL]: 'increment', n }),
};

function revive(v) {
  if (Array.isArray(v)) return v.map(revive);
  if (v && typeof v === 'object') {
    if (typeof v.__ts === 'string') return Timestamp.fromDate(new Date(v.__ts));
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = revive(x);
    return o;
  }
  return v;
}

function serialize(v) {
  if (v instanceof Timestamp) return { __ts: v.toDate().toISOString() };
  if (v instanceof Date) return { __ts: v.toISOString() };
  if (Array.isArray(v)) return v.map(serialize);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = serialize(x);
    return o;
  }
  return v;
}

function clone(v) {
  return revive(serialize(v));
}

// Synchronous on purpose: a top-level await would delay app.js past DOMContentLoaded.
export function syncJson(url) {
  const xhr = new XMLHttpRequest();
  xhr.open('GET', url, false);
  xhr.send();
  return JSON.parse(xhr.responseText);
}

const docs = new Map(); // "col/id" -> data
const listeners = new Map(); // "col/id" -> Set<cb>

function load(seed) {
  docs.clear();
  for (const [col, byId] of Object.entries(seed)) {
    for (const [id, data] of Object.entries(byId)) docs.set(`${col}/${id}`, revive(data));
  }
}

function persist() {
  try {
    const out = {};
    for (const [key, data] of docs) {
      const [col, id] = key.split('/');
      (out[col] ||= {})[id] = serialize(data);
    }
    sessionStorage.setItem(KEY, JSON.stringify(out));
  } catch (e) {
    console.warn('[promo] persist failed', e);
  }
}

// Scene seed: Playwright sets window.__PROMO_SCENE__ = { reset: bool, overlay: {col: {id: data|null}} }
const scene = globalThis.__PROMO_SCENE__ || {};
const saved = !scene.reset && sessionStorage.getItem(KEY);
if (saved) {
  load(JSON.parse(saved));
} else {
  const seed = syncJson('/__promo/seed.json');
  load(seed);
  for (const [col, byId] of Object.entries(scene.overlay || {})) {
    for (const [id, data] of Object.entries(byId)) {
      if (data === null) docs.delete(`${col}/${id}`);
      else docs.set(`${col}/${id}`, revive(data));
    }
  }
  persist();
}
globalThis.__promoStore = { docs, persist, dump: () => JSON.parse(sessionStorage.getItem(KEY)) };

function applyValue(current, value) {
  if (value && typeof value === 'object' && value[SENTINEL]) {
    const kind = value[SENTINEL];
    if (kind === 'serverTimestamp') return Timestamp.now();
    if (kind === 'arrayUnion') {
      const arr = Array.isArray(current) ? [...current] : [];
      for (const e of value.elements)
        if (!arr.some((x) => JSON.stringify(x) === JSON.stringify(e))) arr.push(e);
      return arr;
    }
    if (kind === 'arrayRemove') {
      const arr = Array.isArray(current) ? current : [];
      return arr.filter(
        (x) => !value.elements.some((e) => JSON.stringify(x) === JSON.stringify(e)),
      );
    }
    if (kind === 'increment') return (current || 0) + value.n;
  }
  return value;
}

function setPath(obj, path, value) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++)
    o = o[parts[i]] = o[parts[i]] && typeof o[parts[i]] === 'object' ? o[parts[i]] : {};
  const last = parts[parts.length - 1];
  if (value && value[SENTINEL] === 'deleteField') delete o[last];
  else o[last] = applyValue(o[last], value);
}

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function notify(key) {
  const set = listeners.get(key);
  if (!set) return;
  const data = docs.get(key);
  for (const cb of set) setTimeout(() => cb(data ? clone(data) : null), 0);
}

export const store = {
  get(col, id) {
    const d = docs.get(`${col}/${id}`);
    return d ? { id, ...clone(d) } : null;
  },
  set(col, id, data, options = {}) {
    const key = `${col}/${id}`;
    const base = options.merge && docs.get(key) ? docs.get(key) : {};
    const next = { ...base };
    for (const [k, v] of Object.entries(data))
      setPath(next, k.includes('.') && !options.merge ? k : k, v);
    docs.set(key, next);
    persist();
    notify(key);
  },
  update(col, id, data) {
    const key = `${col}/${id}`;
    if (!docs.has(key)) throw Object.assign(new Error('not-found'), { code: 'not-found' });
    const next = { ...docs.get(key) };
    for (const [k, v] of Object.entries(data)) setPath(next, k, v);
    docs.set(key, next);
    persist();
    notify(key);
  },
  delete(col, id) {
    const key = `${col}/${id}`;
    docs.delete(key);
    persist();
    notify(key);
  },
  query(col, { where = [], orderBy, limit } = {}) {
    let rows = [];
    for (const [key, data] of docs) {
      const [c, id] = key.split('/');
      if (c === col) rows.push({ id, ...clone(data) });
    }
    const val = (x) => (x instanceof Timestamp ? x.toMillis() : x);
    for (const [field, op, value] of where) {
      rows = rows.filter((r) => {
        const v = field === '__name__' ? r.id : getPath(r, field);
        switch (op) {
          case '==':
            return JSON.stringify(v) === JSON.stringify(value);
          case '!=':
            return v !== undefined && JSON.stringify(v) !== JSON.stringify(value);
          case 'in':
            return value.some((x) => JSON.stringify(x) === JSON.stringify(v));
          case 'not-in':
            return v !== undefined && !value.some((x) => JSON.stringify(x) === JSON.stringify(v));
          case 'array-contains':
            return Array.isArray(v) && v.includes(value);
          case 'array-contains-any':
            return Array.isArray(v) && v.some((x) => value.includes(x));
          case '<':
            return val(v) < val(value);
          case '<=':
            return val(v) <= val(value);
          case '>':
            return val(v) > val(value);
          case '>=':
            return val(v) >= val(value);
          default:
            throw new Error(`[promo] unsupported op ${op}`);
        }
      });
    }
    // Firestore returns unordered queries by document id.
    if (!orderBy) rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (orderBy) {
      const [field, dir = 'asc'] = orderBy;
      rows.sort((a, b) => {
        const x = val(getPath(a, field));
        const y = val(getPath(b, field));
        const c = x < y ? -1 : x > y ? 1 : 0;
        return dir === 'desc' ? -c : c;
      });
    }
    if (limit) rows = rows.slice(0, limit);
    return rows;
  },
  subscribe(col, id, cb) {
    const key = `${col}/${id}`;
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key).add(cb);
    const data = docs.get(key);
    setTimeout(() => cb(data ? clone(data) : null), 0);
    return () => listeners.get(key)?.delete(cb);
  },
  newId(col) {
    // Scenes can pin the ids of new documents (e.g. so a new recipe lands in a chosen grid slot).
    const pinned = scene.newIds?.[col];
    if (pinned?.length) {
      const used = JSON.parse(sessionStorage.getItem('__promo_used_ids') || '[]');
      const next = pinned.find((id) => !used.includes(id));
      if (next) {
        used.push(next);
        sessionStorage.setItem('__promo_used_ids', JSON.stringify(used));
        return next;
      }
    }
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let s = '';
    for (let i = 0; i < 20; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  },
};

// Small latency so loading states look natural but quick.
export const delay = (ms = 60) => new Promise((r) => setTimeout(r, ms));
