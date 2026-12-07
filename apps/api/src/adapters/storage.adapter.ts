import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { loadConfig } from '../common/env';

export type StorageVisibility = 'public' | 'private';

export interface StoredFileResult {
  storageKey: string;
  publicUrl?: string;
  mimeType: string;
  sizeBytes: number;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_DOC_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export function detectMimeFromMagicBytes(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

@Injectable()
export class StorageAdapter {
  private readonly config = loadConfig();
  private readonly s3Client: S3Client | null = null;

  constructor() {
    if (this.config.storageDriver === 's3' && process.env.S3_ENDPOINT) {
      this.s3Client = new S3Client({
        region: process.env.S3_REGION || 'ap-south-1',
        endpoint: process.env.S3_ENDPOINT,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
        },
        forcePathStyle: true,
      });
    }
  }

  async saveValidatedUpload(params: {
    buffer: Buffer;
    declaredMime: string;
    originalName: string;
    visibility: StorageVisibility;
    folder: string;
    maxBytes?: number;
  }): Promise<StoredFileResult> {
    const maxBytes = params.maxBytes ?? 5 * 1024 * 1024;
    if (!params.buffer || params.buffer.length === 0) {
      throw new BadRequestException('Uploaded file is empty');
    }
    if (params.buffer.length > maxBytes) {
      throw new BadRequestException(
        `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)`,
      );
    }

    const detectedMime = detectMimeFromMagicBytes(params.buffer);
    const allowedSet =
      params.visibility === 'public' ? ALLOWED_IMAGE_MIMES : ALLOWED_DOC_MIMES;

    if (!detectedMime || !allowedSet.has(detectedMime)) {
      throw new BadRequestException(
        params.visibility === 'public'
          ? 'Only JPEG, PNG, and WEBP images are allowed'
          : 'Only JPEG, PNG, WEBP, and PDF documents are allowed',
      );
    }

    const ext =
      detectedMime === 'application/pdf'
        ? '.pdf'
        : detectedMime === 'image/png'
          ? '.png'
          : detectedMime === 'image/webp'
            ? '.webp'
            : '.jpg';

    const safeFolder = params.folder.replace(/[^a-zA-Z0-9/_-]/g, '');
    const storageKey = `${safeFolder}/${crypto.randomUUID()}${ext}`;

    if (this.s3Client) {
      const bucket =
        params.visibility === 'public'
          ? process.env.S3_BUCKET_PUBLIC || ''
          : process.env.S3_BUCKET_PRIVATE || '';
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: storageKey,
          Body: params.buffer,
          ContentType: detectedMime,
        }),
      );
      return {
        storageKey,
        publicUrl:
          params.visibility === 'public'
            ? `${this.config.apiUrl}/public-assets/${storageKey}`
            : undefined,
        mimeType: detectedMime,
        sizeBytes: params.buffer.length,
      };
    }

    const baseDir =
      params.visibility === 'public'
        ? this.config.localStoragePublicDir
        : this.config.localStoragePrivateDir;
    const targetPath = this.resolveSafePath(baseDir, storageKey);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, params.buffer);

    return {
      storageKey,
      publicUrl:
        params.visibility === 'public'
          ? `${this.config.apiUrl}/public-assets/${storageKey}`
          : undefined,
      mimeType: detectedMime,
      sizeBytes: params.buffer.length,
    };
  }

  async saveStaticPublicAsset(storageKey: string, content: Buffer): Promise<string> {
    const cleanKey = storageKey.replace(/^\/+/, '');
    const targetPath = this.resolveSafePath(
      this.config.localStoragePublicDir,
      cleanKey,
    );
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, content);
    return `${this.config.apiUrl}/public-assets/${cleanKey}`;
  }

  async readFileBuffer(
    visibility: StorageVisibility,
    storageKey: string,
  ): Promise<Buffer> {
    if (this.s3Client) {
      const bucket =
        visibility === 'public'
          ? process.env.S3_BUCKET_PUBLIC || ''
          : process.env.S3_BUCKET_PRIVATE || '';
      const out = await this.s3Client.send(
        new GetObjectCommand({ Bucket: bucket, Key: storageKey }),
      );
      if (!out.Body) {
        throw new NotFoundException('File not found');
      }
      const chunks: Uint8Array[] = [];
      for await (const chunk of out.Body as AsyncIterable<Uint8Array>) {
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    }

    const baseDir =
      visibility === 'public'
        ? this.config.localStoragePublicDir
        : this.config.localStoragePrivateDir;
    const targetPath = this.resolveSafePath(baseDir, storageKey);
    try {
      return await fs.readFile(targetPath);
    } catch {
      throw new NotFoundException('File not found');
    }
  }

  private resolveSafePath(baseDir: string, storageKey: string): string {
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(resolvedBase, storageKey);
    if (
      !resolvedTarget.startsWith(resolvedBase + path.sep) &&
      resolvedTarget !== resolvedBase
    ) {
      throw new BadRequestException('Invalid file path');
    }
    return resolvedTarget;
  }
}
