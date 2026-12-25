// Keeps the chosen folder between sessions. A folder handle can be stored in IndexedDB only.
const STORE = "folders";
const KEY = "save-folder";

function request<T>(req: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const open = indexedDB.open("ai-extension", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    const db = await request(open);
    try {
        return await request(run(db.transaction(STORE, mode).objectStore(STORE)));
    } finally {
        db.close();
    }
}

export function loadFolder(): Promise<FileSystemDirectoryHandle | undefined> {
    return withStore("readonly", (store) => store.get(KEY));
}

export async function storeFolder(folder: FileSystemDirectoryHandle): Promise<void> {
    await withStore("readwrite", (store) => store.put(folder, KEY));
}
