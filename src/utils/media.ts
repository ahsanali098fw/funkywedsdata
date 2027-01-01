import {
  Bytes,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { POST_LIMITS, PROFILE_LIMITS, type MediaType, type PostItem } from '../types/profile';

export const DEFAULT_BRAND_LOGO_URL =
  '/assets/aistudio/20231024_213416_0000_Original_ebf675dd.png';

export function createTypographicAvatarUri(label = 'FunkyWeds'): string {
  const safeLabel = (label || 'FunkyWeds').trim().slice(0, 18);
  const fontSize = safeLabel.length > 12 ? 32 : 40;
  const escaped = safeLabel
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
    <rect width="300" height="300" fill="#fdf8f3"/>
    <circle cx="150" cy="150" r="134" fill="none" stroke="#e7dccb" stroke-width="2"/>
    <text x="150" y="158" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="600" font-size="${fontSize}" letter-spacing="-0.5" fill="#18181b">${escaped}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function createEditorialPosterUri(
  bgTop: string,
  bgBottom: string,
  accent: string,
  title: string,
  subtitle: string,
  motif: 'arch' | 'rings' | 'lanterns'
): string {
  const motifSvg =
    motif === 'arch'
      ? `<path d="M260 660 L260 320 A190 190 0 0 1 640 320 L640 660" fill="none" stroke="${accent}" stroke-width="3" opacity="0.85"/>
         <path d="M300 660 L300 340 A150 150 0 0 1 600 340 L600 660" fill="none" stroke="${accent}" stroke-width="1.5" opacity="0.45"/>
         <circle cx="450" cy="240" r="46" fill="${accent}" opacity="0.2"/>`
      : motif === 'rings'
        ? `<circle cx="395" cy="390" r="105" fill="none" stroke="${accent}" stroke-width="3.5" opacity="0.85"/>
           <circle cx="505" cy="390" r="105" fill="none" stroke="${accent}" stroke-width="3.5" opacity="0.65"/>
           <circle cx="450" cy="390" r="165" fill="none" stroke="${accent}" stroke-width="1" stroke-dasharray="6 10" opacity="0.35"/>`
        : `<line x1="290" y1="0" x2="290" y2="270" stroke="${accent}" stroke-width="1.5" opacity="0.5"/>
           <circle cx="290" cy="300" r="34" fill="${accent}" opacity="0.25" stroke="${accent}" stroke-width="2"/>
           <line x1="450" y1="0" x2="450" y2="210" stroke="${accent}" stroke-width="1.5" opacity="0.6"/>
           <circle cx="450" cy="252" r="46" fill="${accent}" opacity="0.3" stroke="${accent}" stroke-width="2"/>
           <line x1="610" y1="0" x2="610" y2="300" stroke="${accent}" stroke-width="1.5" opacity="0.5"/>
           <circle cx="610" cy="330" r="30" fill="${accent}" opacity="0.22" stroke="${accent}" stroke-width="2"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 900">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${bgTop}"/>
        <stop offset="100%" stop-color="${bgBottom}"/>
      </linearGradient>
    </defs>
    <rect width="900" height="900" fill="url(#g)"/>
    <rect x="36" y="36" width="828" height="828" fill="none" stroke="${accent}" stroke-width="1.5" opacity="0.3"/>
    ${motifSvg}
    <text x="450" y="742" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-size="48" fill="${accent}">${title}</text>
    <text x="450" y="792" text-anchor="middle" font-family="sans-serif" font-size="20" letter-spacing="3" fill="${accent}" opacity="0.72">${subtitle}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const posterOne = createEditorialPosterUri(
  '#2c181d',
  '#582632',
  '#f8e4d4',
  'Golden Hour Mandap',
  'UDAIPUR · 35MM EDITORIAL',
  'arch'
);

const posterTwo = createEditorialPosterUri(
  '#18181b',
  '#27272a',
  '#f4f4f5',
  'Quiet Vows & Silver',
  'MONOCHROME PORTRAIT SERIES',
  'rings'
);

const posterThree = createEditorialPosterUri(
  '#2a1f16',
  '#443122',
  '#fde6c4',
  'Candlelit Reception',
  'JAIPUR PALACE GROUNDS',
  'lanterns'
);

export const STARTER_SHOWCASE_POSTS: Omit<PostItem, 'id' | 'ownerUid'>[] = [
  {
    type: 'image',
    mediaUrl: posterOne,
    mediaUrls: [posterOne],
    caption: 'Golden hour reflections across the courtyard pavilion. Shot on 35mm.',
    createdAtMs: Date.now() - 3600000 * 6,
  },
  {
    type: 'image',
    mediaUrl: posterTwo,
    mediaUrls: [posterTwo],
    caption: 'Unscripted portraits before the evening ceremony begins.',
    createdAtMs: Date.now() - 3600000 * 3,
  },
  {
    type: 'image',
    mediaUrl: posterThree,
    mediaUrls: [posterThree],
    caption: 'Warm lantern light under open desert skies at midnight.',
    createdAtMs: Date.now() - 3600000 * 1,
  },
];

export function resolveAvatarSrc(avatarUrl: string | undefined, _displayName = 'FunkyWeds'): string {
  const custom = (avatarUrl || '').trim();
  if (custom && !custom.includes('GEM_PHOTO_D9A560A5')) {
    return custom;
  }
  return DEFAULT_BRAND_LOGO_URL;
}

export function sanitizeUsername(raw: string): string {
  const cleaned = raw.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9._]/g, '').toLowerCase();
  return (cleaned || 'funkyweds').slice(0, PROFILE_LIMITS.USERNAME_MAX);
}

export function getShareableProfileUrl(_profileUid?: string): string {
  const url = new URL(window.location.href);
  url.searchParams.delete('profile');
  url.searchParams.set('view', 'public');
  return url.toString();
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function compressImageFile(
  file: File,
  maxDimension = 900,
  quality = 0.78,
  maxBytes: number = POST_LIMITS.MEDIA_URL_MAX
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not initialize image canvas.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > maxBytes) {
          const lower = canvas.toDataURL('image/jpeg', 0.6);
          if (lower.length > maxBytes) {
            reject(new Error('Compressed image is still too large. Please try a smaller photo or paste an image URL.'));
            return;
          }
          resolve(lower);
          return;
        }
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(e.target?.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function inferMimeType(file: File): string {
  const normalizedType = (file.type || '').split(';')[0].trim().toLowerCase();
  if (normalizedType && normalizedType !== 'application/octet-stream') {
    if (normalizedType === 'video/x-m4v') return 'video/mp4';
    return normalizedType;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'heic') return 'image/heic';
  if (ext === 'mp4' || ext === 'm4v') return 'video/mp4';
  if (ext === 'webm') return 'video/webm';
  if (ext === 'mov') return 'video/quicktime';
  return 'application/octet-stream';
}

const UPLOAD_CHUNK_CONCURRENCY = 3;
const FIRESTORE_BATCH_SIZE = 6; // 6 * 700 KB ≈ 4.2 MB per commit (< 10 MiB limit)
const FIRESTORE_BATCH_CONCURRENCY = 3;

function sendChunkViaXhr(
  uploadId: string,
  chunkIndex: number,
  chunk: Blob,
  idToken: string,
  onChunkProgress: (loadedBytes: number) => void,
  registerXhr?: (xhr: XMLHttpRequest) => void,
  unregisterXhr?: (xhr: XMLHttpRequest) => void
): Promise<number> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      'PUT',
      `/api/media/upload/${encodeURIComponent(uploadId)}/chunk?index=${chunkIndex}`,
      true
    );
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    registerXhr?.(xhr);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onChunkProgress(event.loaded);
      }
    };

    xhr.onload = () => {
      unregisterXhr?.(xhr);
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as {
          receivedBytes?: number;
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && typeof parsed.receivedBytes === 'number') {
          onChunkProgress(chunk.size);
          resolve(parsed.receivedBytes);
          return;
        }
        reject(new Error(parsed.error || `Chunk upload failed with status ${xhr.status}.`));
      } catch {
        reject(new Error(`Chunk upload failed with status ${xhr.status}.`));
      }
    };

    xhr.onerror = () => {
      unregisterXhr?.(xhr);
      reject(new Error('Network error while uploading file.'));
    };
    xhr.onabort = () => {
      unregisterXhr?.(xhr);
      reject(new Error('Upload was cancelled.'));
    };
    xhr.send(chunk);
  });
}

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

async function encodeSourceToHdJpeg(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number
): Promise<Blob | null> {
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1920, quality: 0.85 },
    { maxDim: 1600, quality: 0.78 },
  ];
  let bestBlob: Blob | null = null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  for (const { maxDim, quality } of attempts) {
    let width = srcWidth;
    let height = srcHeight;
    if (width > maxDim || height > maxDim) {
      if (width > height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);
    const blob = await canvasToBlobAsync(canvas, 'image/jpeg', quality);
    if (blob) {
      bestBlob = blob;
      if (blob.size <= POST_LIMITS.FIRESTORE_CHUNK_BYTES) {
        return blob;
      }
    }
  }
  return bestBlob;
}

async function createHighResImageBlob(file: File): Promise<Blob | null> {
  // Fast path using createImageBitmap (off-main-thread decode)
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      return await encodeSourceToHdJpeg(bitmap, bitmap.width, bitmap.height);
    } catch {
      // Fall back to HTMLImageElement below
    } finally {
      bitmap?.close();
    }
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        const blob = await encodeSourceToHdJpeg(img, img.width, img.height);
        URL.revokeObjectURL(objectUrl);
        resolve(blob);
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

async function syncMediaToFirestore(
  mediaId: string,
  filename: string,
  mimeType: string,
  mediaType: MediaType,
  blob: Blob,
  onSyncBytes?: (loadedBytes: number) => void
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  if (blob.size <= 0 || blob.size > POST_LIMITS.FIRESTORE_SYNC_MAX_BYTES) {
    return false;
  }

  const chunkSize = POST_LIMITS.FIRESTORE_CHUNK_BYTES;
  const buffer = new Uint8Array(await blob.arrayBuffer());
  const chunkCount = Math.ceil(buffer.byteLength / chunkSize);

  // Atomic single-batch write for photos and small files (<= 6 chunks)
  if (chunkCount <= FIRESTORE_BATCH_SIZE) {
    const batch = writeBatch(db);
    for (let idx = 0; idx < chunkCount; idx++) {
      const start = idx * chunkSize;
      const end = Math.min(buffer.byteLength, start + chunkSize);
      const slice = buffer.subarray(start, end);
      batch.set(doc(db, 'media_files', mediaId, 'chunks', String(idx)), {
        index: idx,
        data: Bytes.fromUint8Array(slice),
      });
    }
    batch.set(doc(db, 'media_files', mediaId), {
      ownerUid: user.uid,
      filename,
      contentType: mimeType,
      mediaType,
      size: buffer.byteLength,
      chunkSize,
      chunkCount,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    onSyncBytes?.(buffer.byteLength);
    return true;
  }

  // Parallel batch commits for larger synced files (up to 32 MB)
  const ranges: Array<{ startIdx: number; endIdx: number; byteLen: number }> = [];
  for (let startIdx = 0; startIdx < chunkCount; startIdx += FIRESTORE_BATCH_SIZE) {
    const endIdx = Math.min(chunkCount, startIdx + FIRESTORE_BATCH_SIZE);
    const byteLen =
      Math.min(buffer.byteLength, endIdx * chunkSize) - startIdx * chunkSize;
    ranges.push({ startIdx, endIdx, byteLen });
  }

  let committedBytes = 0;
  let nextRangePos = 0;
  const worker = async () => {
    while (nextRangePos < ranges.length) {
      const range = ranges[nextRangePos++];
      const batch = writeBatch(db);
      for (let idx = range.startIdx; idx < range.endIdx; idx++) {
        const start = idx * chunkSize;
        const end = Math.min(buffer.byteLength, start + chunkSize);
        const slice = buffer.subarray(start, end);
        batch.set(doc(db, 'media_files', mediaId, 'chunks', String(idx)), {
          index: idx,
          data: Bytes.fromUint8Array(slice),
        });
      }
      await batch.commit();
      committedBytes += range.byteLen;
      onSyncBytes?.(Math.min(buffer.byteLength, committedBytes));
    }
  };

  await Promise.all(
    Array.from(
      { length: Math.min(FIRESTORE_BATCH_CONCURRENCY, ranges.length) },
      () => worker()
    )
  );

  await setDoc(doc(db, 'media_files', mediaId), {
    ownerUid: user.uid,
    filename,
    contentType: mimeType,
    mediaType,
    size: buffer.byteLength,
    chunkSize,
    chunkCount,
    createdAt: serverTimestamp(),
  });

  onSyncBytes?.(buffer.byteLength);
  return true;
}

export async function uploadMediaFileToServer(
  file: File,
  idToken: string,
  onProgress?: (percent: number, loadedBytes?: number, totalBytes?: number) => void
): Promise<{ url: string; type: MediaType; size: number }> {
  if (file.size === 0) {
    throw new Error(`"${file.name}" appears to be empty.`);
  }
  if (file.size > POST_LIMITS.MAX_MEDIA_BYTES) {
    throw new Error(`"${file.name}" exceeds the 250 MB upload limit.`);
  }

  const originalMime = inferMimeType(file);
  const isVideo = originalMime.startsWith('video/');
  const isGif = originalMime === 'image/gif';

  // Pre-optimize large photos BEFORE uploading so both server & Firestore transfers finish in a fraction of a second
  let uploadBlob: Blob = file;
  let uploadMime = originalMime;
  if (!isVideo && !isGif && file.size > POST_LIMITS.FIRESTORE_CHUNK_BYTES) {
    const optimized = await createHighResImageBlob(file);
    if (optimized && optimized.size > 0 && optimized.size < file.size) {
      uploadBlob = optimized;
      uploadMime = 'image/jpeg';
    }
  }

  const initResp = await fetch('/api/media/upload/init', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      mimeType: uploadMime,
      size: uploadBlob.size,
    }),
  });

  const initData = (await initResp.json().catch(() => ({}))) as {
    uploadId?: string;
    filename?: string;
    chunkSize?: number;
    chunkCount?: number;
    error?: string;
  };
  if (!initResp.ok || !initData.uploadId) {
    throw new Error(initData.error || `Unable to start upload (status ${initResp.status}).`);
  }

  const uploadId = initData.uploadId;
  const chunkSize = initData.chunkSize || 12 * 1024 * 1024;
  const chunkCount = initData.chunkCount || Math.ceil(uploadBlob.size / chunkSize);
  const shouldSyncFirestore =
    uploadBlob.size <= POST_LIMITS.FIRESTORE_SYNC_MAX_BYTES &&
    /^[a-f0-9-]{36}$/.test(uploadId);

  const serverChunkLoaded = new Array<number>(chunkCount).fill(0);
  let firestoreLoaded = 0;
  const totalTrackedBytes = uploadBlob.size + (shouldSyncFirestore ? uploadBlob.size : 0);

  const emitProgress = () => {
    if (!onProgress) return;
    const serverLoaded = serverChunkLoaded.reduce((sum, n) => sum + n, 0);
    const combinedLoaded = Math.min(totalTrackedBytes, serverLoaded + firestoreLoaded);
    const pct = totalTrackedBytes > 0 ? Math.round((combinedLoaded / totalTrackedBytes) * 100) : 0;
    onProgress(Math.min(99, pct), combinedLoaded, totalTrackedBytes);
  };

  const activeXhrs = new Set<XMLHttpRequest>();
  const abortAllXhrs = () => {
    for (const xhr of Array.from(activeXhrs)) {
      xhr.abort();
    }
    activeXhrs.clear();
  };

  const uploadServerTask = async (): Promise<{ url: string; type: MediaType; size: number }> => {
    let nextChunkIndex = 0;
    let firstError: Error | null = null;

    const worker = async () => {
      while (!firstError && nextChunkIndex < chunkCount) {
        const idx = nextChunkIndex++;
        const start = idx * chunkSize;
        const end = Math.min(start + chunkSize, uploadBlob.size);
        const chunk = uploadBlob.slice(start, end);
        try {
          await sendChunkViaXhr(
            uploadId,
            idx,
            chunk,
            idToken,
            (loaded) => {
              serverChunkLoaded[idx] = Math.min(chunk.size, loaded);
              emitProgress();
            },
            (xhr) => activeXhrs.add(xhr),
            (xhr) => activeXhrs.delete(xhr)
          );
          serverChunkLoaded[idx] = chunk.size;
          emitProgress();
        } catch (err) {
          if (!firstError) {
            firstError = err instanceof Error ? err : new Error('Chunk upload failed.');
            abortAllXhrs();
          }
          throw firstError;
        }
      }
    };

    await Promise.all(
      Array.from(
        { length: Math.min(UPLOAD_CHUNK_CONCURRENCY, chunkCount) },
        () => worker()
      )
    );

    const completeResp = await fetch(
      `/api/media/upload/${encodeURIComponent(uploadId)}/complete`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      }
    );
    const completeData = (await completeResp.json().catch(() => ({}))) as {
      url?: string;
      type?: MediaType;
      size?: number;
      error?: string;
    };
    if (!completeResp.ok || !completeData.url || !completeData.type) {
      throw new Error(
        completeData.error || `Failed to finalize upload (status ${completeResp.status}).`
      );
    }

    return {
      url: completeData.url,
      type: completeData.type,
      size: completeData.size || uploadBlob.size,
    };
  };

  try {
    const inferredExt =
      uploadMime === 'image/jpeg'
        ? '.jpg'
        : uploadMime === 'image/png'
          ? '.png'
          : uploadMime === 'image/webp'
            ? '.webp'
            : uploadMime === 'image/gif'
              ? '.gif'
              : uploadMime === 'image/heic'
                ? '.heic'
                : uploadMime === 'video/webm'
                  ? '.webm'
                  : uploadMime === 'video/quicktime'
                    ? '.mov'
                    : '.mp4';
    const targetFilename = initData.filename || `${uploadId}${inferredExt}`;

    const firestoreTask = shouldSyncFirestore
      ? syncMediaToFirestore(
          uploadId,
          targetFilename,
          uploadMime,
          isVideo ? 'video' : 'image',
          uploadBlob,
          (loaded) => {
            firestoreLoaded = loaded;
            emitProgress();
          }
        ).catch((syncErr) => {
          console.warn('Firestore media sync failed:', syncErr);
          if (!isVideo) {
            throw new Error(
              'Could not sync photo for public sharing. Please try uploading again.'
            );
          }
          return false;
        })
      : Promise.resolve(false);

    const [completeData] = await Promise.all([uploadServerTask(), firestoreTask]);

    onProgress?.(100, totalTrackedBytes, totalTrackedBytes);
    return completeData;
  } catch (err) {
    abortAllXhrs();
    await fetch(`/api/media/upload/${encodeURIComponent(uploadId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    }).catch(() => {});
    throw err;
  }
}

const fallbackBlobUrlCache = new Map<string, string>();
const inFlightFallbackLoads = new Map<string, Promise<string | null>>();

export function loadMediaFallbackBlobUrl(mediaUrl: string): Promise<string | null> {
  if (!mediaUrl.startsWith('/api/media/files/')) {
    return Promise.resolve(null);
  }
  const existing = fallbackBlobUrlCache.get(mediaUrl);
  if (existing) {
    return Promise.resolve(existing);
  }
  const pending = inFlightFallbackLoads.get(mediaUrl);
  if (pending) {
    return pending;
  }

  const filename = mediaUrl.slice('/api/media/files/'.length);
  const mediaId = filename.slice(0, 36);
  if (!/^[a-f0-9-]{36}$/.test(mediaId)) {
    return Promise.resolve(null);
  }

  const task = (async (): Promise<string | null> => {
    try {
      const metaSnap = await getDoc(doc(db, 'media_files', mediaId));
      const parts: Uint8Array[] = [];
      let contentType = filename.endsWith('.mp4')
        ? 'video/mp4'
        : filename.endsWith('.webm')
          ? 'video/webm'
          : filename.endsWith('.mov')
            ? 'video/quicktime'
            : filename.endsWith('.png')
              ? 'image/png'
              : filename.endsWith('.webp')
                ? 'image/webp'
                : 'image/jpeg';

      if (metaSnap.exists()) {
        const meta = metaSnap.data();
        const chunkCount = Number(meta.chunkCount || 0);
        if (typeof meta.contentType === 'string' && meta.contentType) {
          contentType = meta.contentType;
        }
        if (chunkCount <= 0 || chunkCount > 400) return null;

        const snaps = await Promise.all(
          Array.from({ length: chunkCount }, (_, idx) =>
            getDoc(doc(db, 'media_files', mediaId, 'chunks', String(idx)))
          )
        );
        for (const snap of snaps) {
          if (!snap.exists()) return null;
          const bytesVal = snap.data().data;
          if (!(bytesVal instanceof Bytes)) return null;
          parts.push(bytesVal.toUint8Array());
        }
      } else {
        // Recover if chunks exist without a metadata document
        for (let idx = 0; idx < 80; idx++) {
          const snap = await getDoc(doc(db, 'media_files', mediaId, 'chunks', String(idx)));
          if (!snap.exists()) break;
          const bytesVal = snap.data().data;
          if (!(bytesVal instanceof Bytes)) break;
          parts.push(bytesVal.toUint8Array());
        }
        if (parts.length === 0) return null;
      }

      const blobParts = parts.map((chunk) => {
        const copy = new Uint8Array(chunk.byteLength);
        copy.set(chunk);
        return copy.buffer;
      });
      const blob = new Blob(blobParts, { type: contentType });
      const objectUrl = URL.createObjectURL(blob);
      fallbackBlobUrlCache.set(mediaUrl, objectUrl);
      return objectUrl;
    } catch {
      return null;
    } finally {
      inFlightFallbackLoads.delete(mediaUrl);
    }
  })();

  inFlightFallbackLoads.set(mediaUrl, task);
  return task;
}

export async function deleteServerMediaFiles(
  urls: string[],
  idToken: string
): Promise<void> {
  for (const url of urls) {
    if (!url.startsWith('/api/media/files/')) continue;
    const filename = url.slice('/api/media/files/'.length);
    if (!filename) continue;
    const mediaId = filename.slice(0, 36);
    try {
      await fetch(`/api/media/files/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
    } catch {
      // Best-effort cleanup
    }
    if (/^[a-f0-9-]{36}$/.test(mediaId)) {
      try {
        const metaRef = doc(db, 'media_files', mediaId);
        const metaSnap = await getDoc(metaRef);
        if (metaSnap.exists()) {
          const chunkCount = Number(metaSnap.data().chunkCount || 0);
          for (let start = 0; start < chunkCount; start += 20) {
            const batch = writeBatch(db);
            const end = Math.min(chunkCount, start + 20);
            for (let idx = start; idx < end; idx++) {
              batch.delete(doc(db, 'media_files', mediaId, 'chunks', String(idx)));
            }
            await batch.commit();
          }
          await deleteDoc(metaRef);
        }
      } catch {
        // Best-effort cleanup
      }
    }
  }
}
