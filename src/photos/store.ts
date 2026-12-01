/**
 * 照片仓库。
 *
 * v1 只存在这台设备上（IndexedDB）。打不开时把原因交给页面，不再悄悄改存内存。
 * 以后若要让照片跟着分享链接走，在 openPhotoStore() 里换一个
 * kind 为 cloud 的实现，页面不用改。相册 id 继续用分享令牌。
 */
export interface StoredPhoto {
  id: string;
  albumId: string;
  blob: Blob;
  createdAt: number;
}

export interface PhotoStore {
  readonly kind: 'local' | 'cloud';
  list(albumId: string): Promise<StoredPhoto[]>;
  add(albumId: string, blob: Blob): Promise<StoredPhoto>;
  remove(albumId: string, id: string): Promise<void>;
}

const DB_NAME = 'christmas-wish';
const STORE = 'photos';

function uid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export class MemoryPhotoStore implements PhotoStore {
  readonly kind = 'local' as const;
  private photos: StoredPhoto[] = [];

  async list(albumId: string): Promise<StoredPhoto[]> {
    return this.photos.filter((photo) => photo.albumId === albumId);
  }

  async add(albumId: string, blob: Blob): Promise<StoredPhoto> {
    const photo = { id: uid(), albumId, blob, createdAt: Date.now() };
    this.photos.push(photo);
    return photo;
  }

  async remove(albumId: string, id: string): Promise<void> {
    this.photos = this.photos.filter((photo) => !(photo.albumId === albumId && photo.id === id));
  }
}

class LocalPhotoStore implements PhotoStore {
  readonly kind = 'local' as const;
  private db: IDBDatabase | null = null;

  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('album', 'albumId', { unique: false });
        }
      };
      request.onblocked = () => reject(new Error('照片库被另一个页面占用，请关掉后重试'));
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };
      request.onerror = () => reject(request.error ?? new Error('照片库打不开'));
    });
  }

  async list(albumId: string): Promise<StoredPhoto[]> {
    const db = this.need();
    return new Promise((resolve, reject) => {
      let rows: StoredPhoto[] = [];
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).index('album').getAll(albumId);
      request.onsuccess = () => {
        rows = (request.result as StoredPhoto[]) || [];
      };
      request.onerror = () => reject(request.error ?? new Error('照片没有读出来'));
      tx.oncomplete = () => {
        rows.sort((a, b) => a.createdAt - b.createdAt);
        resolve(rows);
      };
      tx.onerror = () => reject(tx.error ?? new Error('照片没有读出来'));
      tx.onabort = () => reject(tx.error ?? new Error('读照片被取消'));
    });
  }

  async add(albumId: string, blob: Blob): Promise<StoredPhoto> {
    const db = this.need();
    const photo: StoredPhoto = { id: uid(), albumId, blob, createdAt: Date.now() };
    await this.put(db, photo);
    return photo;
  }

  async remove(_albumId: string, id: string): Promise<void> {
    const db = this.need();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const request = tx.objectStore(STORE).delete(id);
      request.onerror = () => reject(request.error ?? new Error('照片没有取下'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('照片没有取下'));
      tx.onabort = () => reject(tx.error ?? new Error('取下照片被取消'));
    });
  }

  private need(): IDBDatabase {
    if (!this.db) throw new Error('photo store is closed');
    return this.db;
  }

  private put(db: IDBDatabase, photo: StoredPhoto): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const request = tx.objectStore(STORE).put(photo);
      request.onerror = () => reject(request.error ?? new Error('照片没有保存成功'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('照片没有保存成功'));
      tx.onabort = () => reject(tx.error ?? new Error('保存照片被取消'));
    });
  }
}

export async function openPhotoStore(): Promise<PhotoStore> {
  if (typeof indexedDB === 'undefined') {
    throw new Error('这台浏览器存不了照片');
  }
  const store = new LocalPhotoStore();
  await store.open();
  return store;
}
