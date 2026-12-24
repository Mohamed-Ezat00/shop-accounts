import type { ShopDbState } from '../types';

const DB_NAME = 'shop_accounts_offline_db';
const STORE_NAME = 'kv_store';
const STATE_KEY = 'shop_state_v1';
const LOCAL_FALLBACK_KEY = 'shop_accounts_offline_v1';

export function createBlankState(): ShopDbState {
  return {
    opening: {
      cash: 0,
      stock: 0,
      debt: 0,
      recv: 0,
      issued: 0,
      updatedAt: new Date(0).toISOString(),
    },
    entries: [],
    pendingOpening: false,
    pendingReset: false,
    lastSyncedAt: null,
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadLocalState(): Promise<ShopDbState> {
  try {
    const db = await openDb();
    return await new Promise<ShopDbState>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => {
        if (req.result) {
          resolve(req.result as ShopDbState);
        } else {
          resolve(createBlankState());
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(LOCAL_FALLBACK_KEY);
      return raw ? (JSON.parse(raw) as ShopDbState) : createBlankState();
    } catch {
      return createBlankState();
    }
  }
}

export async function saveLocalState(state: ShopDbState): Promise<void> {
  try {
    localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // ignore quota error on fallback
  }

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // localStorage fallback already written
  }
}
