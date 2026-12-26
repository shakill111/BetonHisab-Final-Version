export type VaultDocCategory =
  | 'payslip'
  | 'attendance_card'
  | 'id_document'
  | 'bonus_receipt'
  | 'dispute_evidence'
  | 'other';

export interface VaultDocumentMeta {
  id: string;
  userId: string;
  title: string;
  category: VaultDocCategory;
  monthYear: string | null; // YYYY-MM optional
  note: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  createdAt: string;
}

export interface VaultDocumentRecord extends VaultDocumentMeta {
  dataUrl: string;
}

const DB_NAME = 'betonhisab_document_vault_v1';
const DB_VERSION = 1;
const STORE_NAME = 'documents';

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by_user', 'userId', { unique: false });
        store.createIndex('by_user_created', ['userId', 'createdAt'], { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open Document Vault database.'));
  });
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Compresses an image File client-side via Canvas to max 1440px JPEG (quality 0.78)
 * so factory photos take ~150-350 KB instead of 4-8 MB and stay fast offline.
 */
export async function compressImageToDataUrl(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<{
  dataUrl: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
}> {
  const maxDim = options?.maxDimension ?? 1440;
  const quality = options?.quality ?? 0.78;

  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files (JPG, PNG, WebP) are supported.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unable to decode image file.'));
    el.src = rawDataUrl;
  });

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.max(1, Math.round((height * maxDim) / width));
      width = maxDim;
    } else {
      width = Math.max(1, Math.round((width * maxDim) / height));
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }
  ctx.fillStyle = '#090D0A';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const mimeType = 'image/jpeg';
  const dataUrl = canvas.toDataURL(mimeType, quality);
  const base64Part = dataUrl.split(',')[1] || '';
  const sizeBytes = Math.round((base64Part.length * 3) / 4);

  return { dataUrl, mimeType, sizeBytes, width, height };
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function listVaultDocuments(userId: string): Promise<VaultDocumentRecord[]> {
  if (!userId) return [];
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('by_user');
    const req = index.getAll(userId);
    req.onsuccess = () => {
      const items = ((req.result || []) as VaultDocumentRecord[]).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      resolve(items);
    };
    req.onerror = () => reject(req.error || new Error('Failed to read vault documents.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveVaultDocument(input: {
  userId: string;
  title: string;
  category: VaultDocCategory;
  monthYear?: string | null;
  note?: string;
  file: File;
}): Promise<VaultDocumentRecord> {
  if (!input.userId) {
    throw new Error('User session is required to save documents.');
  }
  const compressed = await compressImageToDataUrl(input.file);
  const record: VaultDocumentRecord = {
    id: `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    userId: input.userId,
    title: input.title.trim() || input.file.name.replace(/\.[^.]+$/, '') || 'Document',
    category: input.category,
    monthYear: input.monthYear ? input.monthYear.slice(0, 7) : null,
    note: (input.note ?? '').trim().slice(0, 400),
    mimeType: compressed.mimeType,
    sizeBytes: compressed.sizeBytes,
    width: compressed.width,
    height: compressed.height,
    createdAt: new Date().toISOString(),
    dataUrl: compressed.dataUrl,
  };

  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to store document offline.'));
    };
  });

  return record;
}

export async function deleteVaultDocument(userId: string, docId: string): Promise<boolean> {
  if (!userId || !docId) return false;
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(docId);
    getReq.onsuccess = () => {
      const existing = getReq.result as VaultDocumentRecord | undefined;
      if (!existing || existing.userId !== userId) {
        resolve(false);
        return;
      }
      const delReq = store.delete(docId);
      delReq.onsuccess = () => resolve(true);
      delReq.onerror = () => reject(delReq.error || new Error('Failed to delete document.'));
    };
    getReq.onerror = () => reject(getReq.error || new Error('Failed to locate document.'));
    tx.oncomplete = () => db.close();
  });
}

export function getVaultStorageTotals(docs: ReadonlyArray<VaultDocumentMeta>): {
  count: number;
  totalBytes: number;
} {
  let totalBytes = 0;
  for (const d of docs) {
    totalBytes += Math.max(0, Number(d.sizeBytes) || 0);
  }
  return { count: docs.length, totalBytes };
}
