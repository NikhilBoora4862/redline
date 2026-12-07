/**
 * Cache of SEC responses, keyed by URL. The extension uses IndexedDB, which keeps
 * whole filings on the user's computer only. Freshness rules live in SecClient.
 */
export interface CacheEntry {
  key: string;
  body: string;
  fetchedAt: number;
}

export interface Cache {
  get(key: string): Promise<CacheEntry | undefined>;
  put(entry: CacheEntry): Promise<void>;
}

/** In-memory cache for Node scripts and tests. */
export class MemoryCache implements Cache {
  readonly #map = new Map<string, CacheEntry>();
  async get(key: string): Promise<CacheEntry | undefined> {
    const e = this.#map.get(key);
    return e && { ...e };
  }
  async put(entry: CacheEntry): Promise<void> {
    this.#map.set(entry.key, { ...entry });
  }
}

const DB_VERSION = 1;
const STORE = 'responses';

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class IndexedDbCache implements Cache {
  readonly #factory: IDBFactory;
  readonly #dbName: string;
  #db: Promise<IDBDatabase> | undefined;

  constructor(factory: IDBFactory = indexedDB, dbName = 'redline') {
    this.#factory = factory;
    this.#dbName = dbName;
  }

  #open(): Promise<IDBDatabase> {
    this.#db ??= new Promise((resolve, reject) => {
      const req = this.#factory.open(this.#dbName, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        this.#db = undefined; // allow a later retry
        reject(req.error);
      };
    });
    return this.#db;
  }

  async get(key: string): Promise<CacheEntry | undefined> {
    const db = await this.#open();
    const result = await promisify(db.transaction(STORE, 'readonly').objectStore(STORE).get(key));
    return result as CacheEntry | undefined;
  }

  async put(entry: CacheEntry): Promise<void> {
    const db = await this.#open();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(entry);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
}
