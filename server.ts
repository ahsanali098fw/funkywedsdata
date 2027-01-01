import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
}

interface FirestoreMediaMeta {
  size: number;
  chunkSize: number;
  chunkCount: number;
  contentType: string;
}

interface UploadSessionMeta {
  uploadId: string;
  uid: string;
  filename: string;
  mediaType: 'image' | 'video';
  expectedSize: number;
  chunkSize: number;
  chunkCount: number;
  createdAt: number;
}

const MAX_UPLOAD_BYTES = 250 * 1024 * 1024; // 250 MB
const CHUNK_SIZE_BYTES = 12 * 1024 * 1024; // 12 MB per chunk (safe under 32 MB proxy limits)
const MAX_CHUNK_BODY_BYTES = 16 * 1024 * 1024;
const MAX_CHUNK_COUNT = Math.ceil(MAX_UPLOAD_BYTES / CHUNK_SIZE_BYTES) + 2;
const EDITOR_CACHE_TTL_MS = 15_000;
const ADMIN_EMAIL = 'ahsanali098a@gmail.com';
const PORT = Number(process.env.PORT) || 3000;

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

const SAFE_FILENAME_REGEX = /^[a-f0-9-]{36}\.(jpg|png|webp|gif|heic|mp4|webm|mov)$/;
const SAFE_UUID_REGEX = /^[a-f0-9-]{36}$/;

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

function canWriteDirectory(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.probe-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function resolveUploadsDirectory(): string {
  const localDir = path.resolve(process.cwd(), 'uploads');
  if (canWriteDirectory(localDir)) {
    return localDir;
  }
  const tmpDir = path.resolve(os.tmpdir(), 'funkyweds-uploads');
  fs.mkdirSync(tmpDir, { recursive: true });
  return tmpDir;
}

const uploadsDir = resolveUploadsDirectory();

function resolveConfinedUploadPath(filename: string): string | null {
  if (!SAFE_FILENAME_REGEX.test(filename)) return null;
  const resolved = path.resolve(uploadsDir, filename);
  if (!resolved.startsWith(uploadsDir + path.sep)) return null;
  return resolved;
}

function resolveSessionPaths(uploadId: string): { metaPath: string; partPath: string } | null {
  if (!SAFE_UUID_REGEX.test(uploadId)) return null;
  const metaPath = path.resolve(uploadsDir, `${uploadId}.meta.json`);
  const partPath = path.resolve(uploadsDir, `${uploadId}.part`);
  if (!metaPath.startsWith(uploadsDir + path.sep) || !partPath.startsWith(uploadsDir + path.sep)) {
    return null;
  }
  return { metaPath, partPath };
}

function resolveChunkPath(uploadId: string, chunkIndex: number): string | null {
  if (!SAFE_UUID_REGEX.test(uploadId)) return null;
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= MAX_CHUNK_COUNT) {
    return null;
  }
  const chunkPath = path.resolve(uploadsDir, `${uploadId}.chunk.${chunkIndex}`);
  if (!chunkPath.startsWith(uploadsDir + path.sep)) return null;
  return chunkPath;
}

async function cleanupUploadSession(uploadId: string, chunkCount: number): Promise<void> {
  const sessionPaths = resolveSessionPaths(uploadId);
  if (sessionPaths) {
    await fs.promises.unlink(sessionPaths.partPath).catch(() => {});
    await fs.promises.unlink(sessionPaths.metaPath).catch(() => {});
  }
  const limit = Math.min(Math.max(chunkCount, 0), MAX_CHUNK_COUNT);
  await Promise.all(
    Array.from({ length: limit }, (_, idx) => {
      const chunkPath = resolveChunkPath(uploadId, idx);
      return chunkPath ? fs.promises.unlink(chunkPath).catch(() => {}) : Promise.resolve();
    })
  );
}

const editorRoleCache = new Map<string, { allowed: boolean; expiresAt: number }>();

async function authorizeMediaManager(
  req: Request
): Promise<{ ok: true; uid: string } | { ok: false; status: number; message: string }> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, message: 'Authentication required to upload media.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return { ok: false, status: 401, message: 'Missing authentication token.' };
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch {
    return { ok: false, status: 401, message: 'Invalid or expired authentication token.' };
  }

  const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
  if (!decoded.email_verified || !email) {
    return { ok: false, status: 403, message: 'A verified email account is required.' };
  }

  if (email === ADMIN_EMAIL) {
    return { ok: true, uid: decoded.uid };
  }

  const cached = editorRoleCache.get(email);
  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.allowed) {
      return { ok: false, status: 403, message: 'Only the admin or approved editors can upload media.' };
    }
    return { ok: true, uid: decoded.uid };
  }

  // Verify approved editor role via Firestore REST API using caller's own Firebase ID token
  try {
    const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
    const docId = encodeURIComponent(email);
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${dbId}/documents/allowed_users/${docId}`;
    const resp = await fetch(firestoreUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      editorRoleCache.set(email, { allowed: false, expiresAt: Date.now() + EDITOR_CACHE_TTL_MS });
      return { ok: false, status: 403, message: 'Only the admin or approved editors can upload media.' };
    }
    const docJson = (await resp.json()) as {
      fields?: {
        active?: { booleanValue?: boolean };
        role?: { stringValue?: string };
      };
    };
    const isActive = docJson.fields?.active?.booleanValue === true;
    const isEditor = docJson.fields?.role?.stringValue === 'editor';
    const allowed = isActive && isEditor;
    editorRoleCache.set(email, { allowed, expiresAt: Date.now() + EDITOR_CACHE_TTL_MS });
    if (!allowed) {
      return { ok: false, status: 403, message: 'Only the admin or approved editors can upload media.' };
    }
    return { ok: true, uid: decoded.uid };
  } catch {
    return { ok: false, status: 403, message: 'Unable to verify editor permission.' };
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // 1. Initialize chunked upload session (supports up to 250 MB across parallel 12 MB chunks)
  app.post(
    '/api/media/upload/init',
    express.json({ limit: '16kb' }),
    async (req: Request, res: Response) => {
      const authResult = await authorizeMediaManager(req);
      if (!authResult.ok) {
        res.status(authResult.status).json({ error: authResult.message });
        return;
      }

      const rawMime = String(req.body?.mimeType || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const ext = MIME_TO_EXT[rawMime];
      if (!ext) {
        res.status(415).json({
          error: 'Unsupported media format. Please upload JPG, PNG, WebP, GIF, MP4, WebM, or MOV.',
        });
        return;
      }

      const expectedSize = Number(req.body?.size || 0);
      if (!Number.isFinite(expectedSize) || expectedSize <= 0) {
        res.status(400).json({ error: 'Selected file appears to be empty.' });
        return;
      }
      if (expectedSize > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'File exceeds the 250 MB maximum upload limit.' });
        return;
      }

      const uploadId = crypto.randomUUID();
      const filename = `${uploadId}${ext}`;
      const sessionPaths = resolveSessionPaths(uploadId);
      if (!sessionPaths || !resolveConfinedUploadPath(filename)) {
        res.status(500).json({ error: 'Unable to prepare storage path.' });
        return;
      }

      const chunkCount = Math.ceil(expectedSize / CHUNK_SIZE_BYTES);
      const meta: UploadSessionMeta = {
        uploadId,
        uid: authResult.uid,
        filename,
        mediaType: rawMime.startsWith('video/') ? 'video' : 'image',
        expectedSize,
        chunkSize: CHUNK_SIZE_BYTES,
        chunkCount,
        createdAt: Date.now(),
      };

      try {
        await fs.promises.mkdir(uploadsDir, { recursive: true });
        await fs.promises.writeFile(sessionPaths.metaPath, JSON.stringify(meta), 'utf8');
        res.status(201).json({
          uploadId,
          filename,
          chunkSize: CHUNK_SIZE_BYTES,
          chunkCount,
        });
      } catch (err) {
        console.error('Failed to initialize upload session:', err);
        res.status(500).json({ error: 'Failed to prepare upload storage.' });
      }
    }
  );

  // 2. Store a binary chunk in parallel (<= 16 MB) for an active upload session
  app.put(
    '/api/media/upload/:uploadId/chunk',
    express.raw({ type: 'application/octet-stream', limit: MAX_CHUNK_BODY_BYTES }),
    async (req: Request, res: Response) => {
      const authResult = await authorizeMediaManager(req);
      if (!authResult.ok) {
        res.status(authResult.status).json({ error: authResult.message });
        return;
      }

      const uploadId = String(req.params.uploadId || '');
      const sessionPaths = resolveSessionPaths(uploadId);
      if (!sessionPaths) {
        res.status(400).json({ error: 'Invalid upload session identifier.' });
        return;
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty upload chunk.' });
        return;
      }

      let meta: UploadSessionMeta;
      try {
        const raw = await fs.promises.readFile(sessionPaths.metaPath, 'utf8');
        meta = JSON.parse(raw) as UploadSessionMeta;
      } catch {
        res.status(404).json({ error: 'Upload session not found or expired.' });
        return;
      }

      if (meta.uid !== authResult.uid) {
        res.status(403).json({ error: 'Upload session belongs to a different user.' });
        return;
      }

      const indexParam = req.query.index;
      if (indexParam !== undefined) {
        const chunkIndex = Number(indexParam);
        const chunkPath = resolveChunkPath(uploadId, chunkIndex);
        if (!chunkPath || chunkIndex >= meta.chunkCount) {
          res.status(400).json({ error: 'Invalid upload chunk index.' });
          return;
        }
        const expectedLen =
          chunkIndex < meta.chunkCount - 1
            ? meta.chunkSize
            : meta.expectedSize - chunkIndex * meta.chunkSize;
        if (req.body.length !== expectedLen) {
          res.status(400).json({ error: 'Chunk size does not match expected length.' });
          return;
        }

        const tempChunkPath = `${chunkPath}.tmp-${Date.now()}`;
        try {
          await fs.promises.writeFile(tempChunkPath, req.body);
          await fs.promises.rename(tempChunkPath, chunkPath);
          res.status(200).json({ chunkIndex, receivedBytes: req.body.length });
        } catch (err) {
          await fs.promises.unlink(tempChunkPath).catch(() => {});
          console.error('Failed to store upload chunk:', err);
          res.status(500).json({ error: 'Failed to store uploaded file chunk.' });
        }
        return;
      }

      // Sequential offset fallback (for compatibility)
      const offset = Number(req.query.offset ?? -1);
      try {
        const stat = await fs.promises.stat(sessionPaths.partPath).catch(() => ({ size: 0 }));
        if (!Number.isFinite(offset) || offset !== stat.size) {
          res.status(409).json({ error: 'Upload chunk offset mismatch. Please retry.' });
          return;
        }
        if (stat.size + req.body.length > MAX_UPLOAD_BYTES) {
          res.status(413).json({ error: 'File exceeds the 250 MB maximum upload limit.' });
          return;
        }

        await fs.promises.appendFile(sessionPaths.partPath, req.body);
        res.status(200).json({ receivedBytes: stat.size + req.body.length });
      } catch (err) {
        console.error('Failed to append upload chunk:', err);
        res.status(500).json({ error: 'Failed to store uploaded file chunk.' });
      }
    }
  );

  // 3. Finalize chunked upload into a permanent media URL
  app.post('/api/media/upload/:uploadId/complete', async (req: Request, res: Response) => {
    const authResult = await authorizeMediaManager(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.message });
      return;
    }

    const uploadId = String(req.params.uploadId || '');
    const sessionPaths = resolveSessionPaths(uploadId);
    if (!sessionPaths) {
      res.status(400).json({ error: 'Invalid upload session identifier.' });
      return;
    }

    let meta: UploadSessionMeta;
    try {
      const raw = await fs.promises.readFile(sessionPaths.metaPath, 'utf8');
      meta = JSON.parse(raw) as UploadSessionMeta;
    } catch {
      res.status(404).json({ error: 'Upload session not found or expired.' });
      return;
    }

    if (meta.uid !== authResult.uid) {
      res.status(403).json({ error: 'Upload session belongs to a different user.' });
      return;
    }

    const finalPath = resolveConfinedUploadPath(meta.filename);
    if (!finalPath) {
      res.status(500).json({ error: 'Invalid target storage path.' });
      return;
    }

    try {
      const chunkCount = Number(meta.chunkCount || 0);
      const firstChunkPath = chunkCount > 0 ? resolveChunkPath(uploadId, 0) : null;
      const hasParallelChunks =
        firstChunkPath !== null &&
        (await fs.promises
          .access(firstChunkPath)
          .then(() => true)
          .catch(() => false));

      if (hasParallelChunks) {
        // Fast path: if only 1 chunk, just rename it directly (zero copy!)
        if (chunkCount === 1 && firstChunkPath) {
          const singleStat = await fs.promises.stat(firstChunkPath);
          if (singleStat.size !== meta.expectedSize) {
            res.status(400).json({ error: 'Uploaded file is incomplete. Please retry uploading.' });
            return;
          }
          await fs.promises.rename(firstChunkPath, finalPath);
          await fs.promises.unlink(sessionPaths.metaPath).catch(() => {});
          res.status(201).json({
            url: `/api/media/files/${meta.filename}`,
            type: meta.mediaType,
            size: singleStat.size,
          });
          return;
        }

        // Verify all chunks exist and merge sequentially with high-throughput streams
        let totalSize = 0;
        const chunkPaths: string[] = [];
        for (let i = 0; i < chunkCount; i++) {
          const cPath = resolveChunkPath(uploadId, i);
          if (!cPath) {
            res.status(400).json({ error: 'Invalid upload chunk sequence.' });
            return;
          }
          const cStat = await fs.promises.stat(cPath).catch(() => null);
          if (!cStat) {
            res.status(400).json({ error: 'Uploaded file is incomplete. Please retry uploading.' });
            return;
          }
          totalSize += cStat.size;
          chunkPaths.push(cPath);
        }

        if (totalSize !== meta.expectedSize) {
          res.status(400).json({ error: 'Uploaded file is incomplete. Please retry uploading.' });
          return;
        }

        const outStream = fs.createWriteStream(sessionPaths.partPath);
        try {
          for (const cPath of chunkPaths) {
            await new Promise<void>((resolve, reject) => {
              const inStream = fs.createReadStream(cPath);
              inStream.on('error', reject);
              outStream.once('error', reject);
              inStream.on('end', () => resolve());
              inStream.pipe(outStream, { end: false });
            });
          }
          await new Promise<void>((resolve, reject) => {
            outStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
          });
        } catch (mergeErr) {
          outStream.destroy();
          await fs.promises.unlink(sessionPaths.partPath).catch(() => {});
          throw mergeErr;
        }

        await fs.promises.rename(sessionPaths.partPath, finalPath);
        await cleanupUploadSession(uploadId, chunkCount);

        res.status(201).json({
          url: `/api/media/files/${meta.filename}`,
          type: meta.mediaType,
          size: totalSize,
        });
        return;
      }

      const stat = await fs.promises.stat(sessionPaths.partPath);
      if (stat.size === 0 || stat.size !== meta.expectedSize) {
        res.status(400).json({
          error: 'Uploaded file is incomplete. Please retry uploading.',
        });
        return;
      }

      await fs.promises.rename(sessionPaths.partPath, finalPath);
      await fs.promises.unlink(sessionPaths.metaPath).catch(() => {});

      res.status(201).json({
        url: `/api/media/files/${meta.filename}`,
        type: meta.mediaType,
        size: stat.size,
      });
    } catch (err) {
      console.error('Failed to finalize upload:', err);
      res.status(500).json({ error: 'Failed to finalize uploaded file.' });
    }
  });

  // 4. Cancel & clean up incomplete chunked upload session
  app.delete('/api/media/upload/:uploadId', async (req: Request, res: Response) => {
    const authResult = await authorizeMediaManager(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.message });
      return;
    }

    const uploadId = String(req.params.uploadId || '');
    const sessionPaths = resolveSessionPaths(uploadId);
    if (!sessionPaths) {
      res.status(400).json({ error: 'Invalid upload session identifier.' });
      return;
    }

    let chunkCount = 0;
    try {
      const raw = await fs.promises.readFile(sessionPaths.metaPath, 'utf8');
      const meta = JSON.parse(raw) as UploadSessionMeta;
      if (meta.uid !== authResult.uid) {
        res.status(403).json({ error: 'Not allowed to cancel this upload.' });
        return;
      }
      chunkCount = Number(meta.chunkCount || 0);
    } catch {
      res.status(200).json({ cleaned: true });
      return;
    }

    await cleanupUploadSession(uploadId, chunkCount);
    res.status(200).json({ cleaned: true });
  });

  // Direct single-request streaming fallback (for smaller files)
  app.post('/api/media/upload', async (req: Request, res: Response) => {
    req.setTimeout(15 * 60 * 1000);
    res.setTimeout(15 * 60 * 1000);

    const authResult = await authorizeMediaManager(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.message });
      return;
    }

    const rawMime = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const ext = MIME_TO_EXT[rawMime];
    if (!ext) {
      res.status(415).json({
        error: 'Unsupported media format. Please upload JPG, PNG, WebP, GIF, MP4, WebM, or MOV.',
      });
      return;
    }

    const declaredLength = Number(req.headers['content-length'] || 0);
    if (declaredLength > MAX_UPLOAD_BYTES) {
      res.status(413).json({
        error: 'File exceeds the 250 MB maximum upload limit.',
      });
      return;
    }

    const filename = `${crypto.randomUUID()}${ext}`;
    const finalPath = resolveConfinedUploadPath(filename);
    if (!finalPath) {
      res.status(500).json({ error: 'Unable to prepare storage path.' });
      return;
    }
    const tempPath = `${finalPath}.part`;

    await fs.promises.mkdir(uploadsDir, { recursive: true });

    let totalBytes = 0;
    let aborted = false;
    let completed = false;
    const writeStream = fs.createWriteStream(tempPath);

    const cleanupTemp = () => {
      fs.unlink(tempPath, () => {});
    };

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_UPLOAD_BYTES) {
        aborted = true;
        writeStream.destroy();
        cleanupTemp();
        if (!res.headersSent) {
          res.status(413).json({ error: 'File exceeds the 250 MB maximum upload limit.' });
        }
        req.destroy();
        return;
      }
      if (!writeStream.write(chunk)) {
        req.pause();
      }
    });

    writeStream.on('drain', () => {
      if (!aborted) req.resume();
    });

    req.on('aborted', () => {
      aborted = true;
      writeStream.destroy();
      cleanupTemp();
    });

    req.on('close', () => {
      if (!completed && !aborted && !req.complete) {
        aborted = true;
        writeStream.destroy();
        cleanupTemp();
      }
    });

    req.on('error', (err) => {
      console.error('Upload request stream error:', err);
      aborted = true;
      writeStream.destroy();
      cleanupTemp();
      if (!res.headersSent) {
        res.status(400).json({ error: 'Upload stream interrupted.' });
      }
    });

    writeStream.on('error', (err) => {
      console.error('Upload write stream error:', err);
      aborted = true;
      cleanupTemp();
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to store uploaded file.' });
      }
    });

    req.on('end', () => {
      if (aborted) return;
      if (totalBytes === 0) {
        writeStream.destroy();
        cleanupTemp();
        res.status(400).json({ error: 'Uploaded file is empty.' });
        return;
      }
      writeStream.end(() => {
        if (aborted) return;
        fs.rename(tempPath, finalPath, (renameErr) => {
          if (renameErr) {
            console.error('Failed to rename uploaded file:', renameErr);
            cleanupTemp();
            if (!res.headersSent) {
              res.status(500).json({ error: 'Failed to finalize uploaded file.' });
            }
            return;
          }
          completed = true;
          res.status(201).json({
            url: `/api/media/files/${filename}`,
            type: rawMime.startsWith('video/') ? 'video' : 'image',
            size: totalBytes,
          });
        });
      });
    });
  });

  const firestoreMediaMetaCache = new Map<string, FirestoreMediaMeta>();
  const firestoreChunkCache = new Map<string, Buffer>();
  const MAX_CACHED_CHUNKS = 48; // ~33 MB bounded in-memory cache

  function cacheChunk(key: string, buf: Buffer) {
    if (firestoreChunkCache.has(key)) {
      firestoreChunkCache.delete(key);
    } else if (firestoreChunkCache.size >= MAX_CACHED_CHUNKS) {
      const oldestKey = firestoreChunkCache.keys().next().value;
      if (oldestKey !== undefined) {
        firestoreChunkCache.delete(oldestKey);
      }
    }
    firestoreChunkCache.set(key, buf);
  }

  function firestoreDocUrl(docPath: string): string {
    const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
    const projectId = encodeURIComponent(firebaseConfig.projectId);
    const keyParam = firebaseConfig.apiKey
      ? `?key=${encodeURIComponent(firebaseConfig.apiKey)}`
      : '';
    return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${docPath}${keyParam}`;
  }

  async function fetchFirestoreMediaMeta(
    mediaId: string,
    defaultMime: string
  ): Promise<FirestoreMediaMeta | null> {
    const cached = firestoreMediaMetaCache.get(mediaId);
    if (cached) return cached;
    try {
      const resp = await fetch(firestoreDocUrl(`media_files/${encodeURIComponent(mediaId)}`));
      if (resp.ok) {
        const json = (await resp.json()) as {
          fields?: {
            size?: { integerValue?: string };
            chunkSize?: { integerValue?: string };
            chunkCount?: { integerValue?: string };
            contentType?: { stringValue?: string };
          };
        };
        const size = Number(json.fields?.size?.integerValue || 0);
        const chunkSize = Number(json.fields?.chunkSize?.integerValue || 0);
        const chunkCount = Number(json.fields?.chunkCount?.integerValue || 0);
        const contentType = String(json.fields?.contentType?.stringValue || '');
        if (!size || !chunkSize || !chunkCount || !contentType) return null;
        const meta: FirestoreMediaMeta = { size, chunkSize, chunkCount, contentType };
        if (firestoreMediaMetaCache.size > 200) {
          const firstKey = firestoreMediaMetaCache.keys().next().value;
          if (firstKey !== undefined) firestoreMediaMetaCache.delete(firstKey);
        }
        firestoreMediaMetaCache.set(mediaId, meta);
        return meta;
      }

      // Recover chunked media if metadata doc is missing
      const firstChunk = await fetchFirestoreMediaChunk(mediaId, 0);
      if (!firstChunk) return null;

      let totalSize = firstChunk.length;
      let chunkCount = 1;
      for (let i = 1; i < 80; i++) {
        const nextChunk = await fetchFirestoreMediaChunk(mediaId, i);
        if (!nextChunk) break;
        totalSize += nextChunk.length;
        chunkCount += 1;
        if (nextChunk.length < firstChunk.length) break;
      }

      const recovered: FirestoreMediaMeta = {
        size: totalSize,
        chunkSize: firstChunk.length,
        chunkCount,
        contentType: defaultMime,
      };
      firestoreMediaMetaCache.set(mediaId, recovered);
      return recovered;
    } catch {
      return null;
    }
  }

  async function fetchFirestoreMediaChunk(mediaId: string, index: number): Promise<Buffer | null> {
    const cacheKey = `${mediaId}:${index}`;
    const cached = firestoreChunkCache.get(cacheKey);
    if (cached) {
      // Refresh LRU order
      cacheChunk(cacheKey, cached);
      return cached;
    }
    try {
      const resp = await fetch(
        firestoreDocUrl(`media_files/${encodeURIComponent(mediaId)}/chunks/${index}`)
      );
      if (!resp.ok) return null;
      const json = (await resp.json()) as {
        fields?: {
          data?: { bytesValue?: string };
        };
      };
      const b64 = json.fields?.data?.bytesValue;
      if (!b64) return null;
      const buf = Buffer.from(b64, 'base64');
      cacheChunk(cacheKey, buf);
      return buf;
    } catch {
      return null;
    }
  }

  async function fetchChunkRange(
    mediaId: string,
    firstChunk: number,
    lastChunk: number
  ): Promise<Buffer[] | null> {
    const indices: number[] = [];
    for (let i = firstChunk; i <= lastChunk; i++) {
      indices.push(i);
    }
    const results: Buffer[] = new Array(indices.length);
    const concurrency = 6;
    let cursor = 0;
    let failed = false;

    const worker = async () => {
      while (!failed && cursor < indices.length) {
        const pos = cursor++;
        const chunk = await fetchFirestoreMediaChunk(mediaId, indices[pos]);
        if (!chunk) {
          failed = true;
          return;
        }
        results[pos] = chunk;
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, indices.length) }, () => worker())
    );
    return failed ? null : results;
  }

  // Stream stored media with local disk fast path + Firestore fallback for shared links
  app.get('/api/media/files/:filename', async (req: Request, res: Response) => {
    const filename = String(req.params.filename || '');
    const filePath = resolveConfinedUploadPath(filename);
    if (!filePath) {
      res.status(404).json({ error: 'Media not found.' });
      return;
    }

    const ext = path.extname(filename).toLowerCase();
    const defaultMime = EXT_TO_MIME[ext] || 'application/octet-stream';
    const rangeHeader = req.headers.range;

    let stat: fs.Stats | null = null;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      stat = null;
    }

    if (stat) {
      const fileSize = stat.size;
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', defaultMime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const streamFile = (options?: { start: number; end: number }) => {
        const readStream = options
          ? fs.createReadStream(filePath, options)
          : fs.createReadStream(filePath);
        readStream.on('error', () => {
          if (!res.headersSent) {
            res.status(500).json({ error: 'Unable to read media stream.' });
          } else {
            res.destroy();
          }
        });
        res.on('close', () => {
          readStream.destroy();
        });
        readStream.pipe(res);
      };

      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
        if (!match) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;

        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }

        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', String(end - start + 1));
        streamFile({ start, end });
        return;
      }

      res.status(200);
      res.setHeader('Content-Length', String(fileSize));
      streamFile();
      return;
    }

    // Fallback to Firestore /media_files so shared links & restarted servers render uploaded media
    const mediaId = filename.slice(0, 36);
    const meta = await fetchFirestoreMediaMeta(mediaId, defaultMime);
    if (!meta) {
      res.status(404).json({ error: 'Media not found.' });
      return;
    }

    const fileSize = meta.size;
    const contentType = EXT_TO_MIME[ext] || meta.contentType || defaultMime;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const start = match[1] ? Number(match[1]) : 0;
      const requestedEnd = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;

      if (Number.isNaN(start) || Number.isNaN(requestedEnd) || start > requestedEnd || start >= fileSize) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }

      // Cap a single Firestore range response to 4 MB so playback starts instantly
      const maxWindowBytes = 4 * 1024 * 1024;
      const end = Math.min(requestedEnd, start + maxWindowBytes - 1);
      const firstChunk = Math.floor(start / meta.chunkSize);
      const lastChunk = Math.min(meta.chunkCount - 1, Math.floor(end / meta.chunkSize));

      const chunks = await fetchChunkRange(mediaId, firstChunk, lastChunk);
      if (!chunks) {
        res.status(404).json({ error: 'Media unavailable.' });
        return;
      }

      const combined = Buffer.concat(chunks);
      const sliceStart = start - firstChunk * meta.chunkSize;
      const sliceEnd = sliceStart + (end - start + 1);
      const slice = combined.subarray(sliceStart, sliceEnd);

      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(slice.length));
      res.send(slice);
      return;
    }

    const chunks = await fetchChunkRange(mediaId, 0, meta.chunkCount - 1);
    if (!chunks) {
      res.status(404).json({ error: 'Media unavailable.' });
      return;
    }

    const fullBuffer = Buffer.concat(chunks);
    // Warm local disk cache in the background for fast repeat loads
    const cacheTemp = `${filePath}.cache-${Date.now()}`;
    fs.promises
      .mkdir(uploadsDir, { recursive: true })
      .then(() => fs.promises.writeFile(cacheTemp, fullBuffer))
      .then(() => fs.promises.rename(cacheTemp, filePath))
      .catch(() => {
        fs.promises.unlink(cacheTemp).catch(() => {});
      });

    res.status(200);
    res.setHeader('Content-Length', String(fullBuffer.length));
    res.send(fullBuffer);
  });

  // Delete uploaded media file when post is removed
  app.delete('/api/media/files/:filename', async (req: Request, res: Response) => {
    const authResult = await authorizeMediaManager(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.message });
      return;
    }

    const filename = String(req.params.filename || '');
    const filePath = resolveConfinedUploadPath(filename);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid media identifier.' });
      return;
    }

    const mediaId = filename.slice(0, 36);
    firestoreMediaMetaCache.delete(mediaId);
    for (const key of Array.from(firestoreChunkCache.keys())) {
      if (key.startsWith(`${mediaId}:`)) {
        firestoreChunkCache.delete(key);
      }
    }

    try {
      await fs.promises.unlink(filePath);
    } catch {
      // Ignore if already removed
    }
    res.status(200).json({ deleted: true });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*splat', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`FunkyWeds server listening on http://0.0.0.0:${PORT} (storage: ${uploadsDir})`);
  });
  server.requestTimeout = 15 * 60 * 1000;
}

void startServer();
