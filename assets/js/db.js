/**
 * HariomDB – a small database that lives in the visitor's browser (IndexedDB).
 *
 * Tables ("stores"), each record has an `id`:
 *   cart           { id: productId, quantity, updatedAt }
 *   wishlist       { id: productId, savedAt }
 *   recent         { id: productId, viewedAt }
 *   orders         { id: "HP-…", createdAt, items[], total, name, mode, address, status }
 *   prescriptions  { id: "RX-…", createdAt, name, phone, notes, fileName }
 *   settings       { id: "profile", name, phone, address, mode }
 *
 * The data stays on the visitor's own device. If the browser blocks IndexedDB
 * (for example in some private modes) the database falls back to memory, so
 * the site keeps working and only forgets things when the page is closed.
 */
window.HariomDB = (function () {
  "use strict";

  const DB_NAME = "hariom-pharmacy";
  const DB_VERSION = 1;
  const STORES = ["cart", "wishlist", "recent", "orders", "prescriptions", "settings"];

  const memory = Object.fromEntries(STORES.map((name) => [name, new Map()]));
  let connection = null;

  /** Opens the database once. Resolves to null when IndexedDB is not available. */
  function open() {
    if (connection) return connection;
    connection = new Promise((resolve) => {
      if (!window.indexedDB) { resolve(null); return; }
      let request;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (error) {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        STORES.forEach((name) => {
          if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: "id" });
        });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
    return connection;
  }

  /** Runs one operation inside a transaction, or on the memory copy when there is no database. */
  async function run(storeName, mode, action, fromMemory) {
    const database = await open();
    if (!database) return fromMemory(memory[storeName]);
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, mode);
        const request = action(transaction.objectStore(storeName));
        transaction.oncomplete = () => resolve(request ? request.result : undefined);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } catch (error) {
      return fromMemory(memory[storeName]);
    }
  }

  return {
    /** All records of a table. */
    getAll: (store) => run(store, "readonly", (s) => s.getAll(), (m) => [...m.values()]),
    /** One record by id. */
    get: (store, id) => run(store, "readonly", (s) => s.get(id), (m) => m.get(id)),
    /** Adds a record or replaces the one with the same id. */
    put: (store, record) => run(store, "readwrite", (s) => s.put(record), (m) => { m.set(record.id, record); }),
    /** Deletes one record. */
    remove: (store, id) => run(store, "readwrite", (s) => s.delete(id), (m) => { m.delete(id); }),
    /** Empties one table. */
    clear: (store) => run(store, "readwrite", (s) => s.clear(), (m) => { m.clear(); }),
    /** Empties every table. */
    clearAll: () => Promise.all(STORES.map((store) => run(store, "readwrite", (s) => s.clear(), (m) => { m.clear(); }))),
  };
})();
