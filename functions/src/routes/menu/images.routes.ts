import express from 'express';
import busboy from 'busboy';
import { Firestore } from 'firebase-admin/firestore';
import { Bucket } from '@google-cloud/storage';
import { validateImageUploadPayload, sanitizeString } from '../../validators';
import { processAndSaveImage } from '../../services/imageProcessing';

export type RouteRegister = (path: string, ...handlers: express.RequestHandler[]) => void;

export interface MenuRouteContext {
  db: Firestore;
  storageBucket: Bucket;
  requireStaffAuth: express.RequestHandler;
  createRateLimiter: (max: number, windowMs: number, name: string) => express.RequestHandler;
  sendErrorResponse: (res: express.Response, error: any, ctx?: string) => void;
}

export function registerMenuImagesRoutes(
  helpers: { get: RouteRegister; post: RouteRegister },
  ctx: MenuRouteContext
) {
  const { storageBucket, requireStaffAuth } = ctx;
  const { get, post } = helpers;

  // 1. Upload Image to Google Cloud Storage (雙模式：支援 multipart/form-data 二進位串流 與 JSON Base64 向下相容)
  post('/images/upload', requireStaffAuth, async (req, res) => {
    try {
      const contentType = req.headers['content-type'] || '';

      if (contentType.includes('multipart/form-data')) {
        const bb = busboy({
          headers: req.headers,
          limits: { fileSize: 10 * 1024 * 1024, files: 1 }
        });

        let fileBuffer: Buffer | null = null;
        let fileMime = 'image/jpeg';
        let rawFilename = `dish-${Date.now()}.jpg`;
        let targetFolder = 'dishes';
        let fileExceededLimit = false;

        bb.on('file', (_name, fileStream, info) => {
          fileMime = info.mimeType;
          rawFilename = info.filename || rawFilename;
          const chunks: Buffer[] = [];

          fileStream.on('data', (data) => {
            chunks.push(data);
          });

          fileStream.on('limit', () => {
            fileExceededLimit = true;
          });

          fileStream.on('end', () => {
            fileBuffer = Buffer.concat(chunks);
          });
        });

        bb.on('field', (name, val) => {
          if (name === 'folder') {
            const cleanFolder = sanitizeString(val, 50).replace(/[^a-zA-Z0-9_-]/g, '');
            if (cleanFolder) targetFolder = cleanFolder;
          }
          if (name === 'filename') {
            const cleanFilename = sanitizeString(val, 100).replace(/[^a-zA-Z0-9._-]/g, '');
            if (cleanFilename) rawFilename = cleanFilename;
          }
        });

        bb.on('finish', async () => {
          if (fileExceededLimit) {
            return res.status(400).json({ error: '圖片大小超出 10MB 上限 (Max 10MB)' });
          }
          if (!fileBuffer || fileBuffer.length === 0) {
            return res.status(400).json({ error: '未接收到有效圖片檔案 (Missing file)' });
          }

          const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
          if (!allowedMimes.includes(fileMime)) {
            return res.status(400).json({ error: `不支援的圖片格式 (${fileMime})，僅允許 JPEG, PNG, WEBP, GIF` });
          }

          const hex = fileBuffer.toString('hex', 0, 12).toUpperCase();
          const isValidMagic = hex.startsWith('FFD8') || hex.startsWith('89504E47') || hex.startsWith('47494638') ||
            hex.includes('57454250') || hex.includes('66747970') || hex.includes('61766966');
          if (!isValidMagic) {
            return res.status(400).json({ error: 'INVALID_MAGIC_BYTES: 檔案內容不符圖片格式特徵' });
          }

          try {
            const result = await processAndSaveImage(fileBuffer, targetFolder, rawFilename, storageBucket);
            return res.json(result);
          } catch (err: any) {
            console.error('[Cloud Functions Storage Upload Error]:', err);
            return res.status(500).json({ error: 'Failed to upload image to storage', details: err?.message });
          }
        });

        bb.on('error', (err: any) => {
          console.error('[Busboy Error]:', err);
          return res.status(500).json({ error: 'Failed to parse multipart upload', details: err?.message });
        });

        if ((req as any).rawBody) {
          bb.end((req as any).rawBody);
        } else {
          req.pipe(bb);
        }
        return;
      }

      // 模式 B：JSON Base64 (向下相容備援)
      const validation = validateImageUploadPayload(req.body);
      if (!validation.isValid || !validation.sanitizedData) {
        return res.status(400).json({ error: validation.error || 'Missing or invalid image data' });
      }

      const { base64Clean, targetFolder, targetFilename: rawFilename } = validation.sanitizedData;
      const buffer = Buffer.from(base64Clean, 'base64');
      const result = await processAndSaveImage(buffer, targetFolder, rawFilename, storageBucket);
      return res.json(result);
    } catch (error: any) {
      console.error('[Cloud Functions Storage Upload Error]:', error);
      return res.status(500).json({ error: 'Failed to upload image to storage', details: error?.message });
    }
  });

  // 1.1 Serve / Proxy images from Firebase Storage
  get('/images/*path', async (req, res) => {
    const DEFAULT_FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&q=80&w=600';
    try {
      let rawPath = (req.params as any)?.path || (req.query.path as string) || (req.query.file as string) || (req.query.name as string) || '';
      if (!rawPath && req.query.url) {
        const urlStr = String(req.query.url);
        if (urlStr.startsWith('gs://')) {
          const parts = urlStr.replace('gs://', '').split('/');
          parts.shift();
          rawPath = parts.join('/');
        } else if (urlStr.includes('firebasestorage.googleapis.com') || urlStr.includes('storage.googleapis.com')) {
          const match = urlStr.match(/\/o\/([^?]+)/) || urlStr.match(/storage\.googleapis\.com\/[^/]+\/(.+)/);
          if (match && match[1]) {
            rawPath = decodeURIComponent(match[1]);
          }
        } else if (urlStr.startsWith('http://') || urlStr.startsWith('https://')) {
          return res.redirect(302, urlStr);
        }
      }

      if (!rawPath) {
        return res.redirect(302, DEFAULT_FALLBACK_IMAGE);
      }

      if (rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
        return res.redirect(302, rawPath);
      }

      let cleanPath = decodeURIComponent(String(rawPath)).replace(/^\/+/, '').replace(/\.\.\//g, '');

      const file = storageBucket.file(cleanPath);
      let [exists] = await file.exists().catch(() => [false]);

      if (!exists && !cleanPath.startsWith('dishes/')) {
        const dishFile = storageBucket.file(`dishes/${cleanPath}`);
        const [dishExists] = await dishFile.exists().catch(() => [false]);
        if (dishExists) {
          cleanPath = `dishes/${cleanPath}`;
          exists = true;
        }
      }

      if (exists) {
        const storagePublicUrl = `https://firebasestorage.googleapis.com/v0/b/${storageBucket.name}/o/${encodeURIComponent(cleanPath)}?alt=media`;
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400');
        return res.redirect(302, storagePublicUrl);
      }

      return res.redirect(302, DEFAULT_FALLBACK_IMAGE);
    } catch (err) {
      console.error('[Cloud Functions Images Route Error]:', err);
      return res.redirect(302, DEFAULT_FALLBACK_IMAGE);
    }
  });
}
