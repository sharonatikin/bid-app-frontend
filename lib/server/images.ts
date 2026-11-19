import { randomBytes } from 'node:crypto';
import type { Readable } from 'node:stream';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { bucketDb } from './db';
import { HttpError } from './errors';

// Photos live in MongoDB (GridFS), so they survive redeploys on hosts with throw-away disks and need no extra service.
// Every photo is re-encoded: that drops EXIF metadata (GPS position, camera, date) which would otherwise
// leak the seller's exact location on a hyperlocal marketplace.
const LIMITS = { limitInputPixels: 40_000_000 };
const bucket = async () => new mongoose.mongo.GridFSBucket(await bucketDb(), { bucketName: 'images' });

const put = (b: mongoose.mongo.GridFSBucket, name: string, data: Buffer, metadata: Record<string, string>) =>
  new Promise<void>((resolve, reject) => {
    const s = b.openUploadStream(name, { metadata });
    s.on('error', reject);
    s.on('finish', () => resolve());
    s.end(data);
  });

/** Validates, cleans and stores a photo. Returns its public key. */
export async function storeImage(input: Buffer, ownerId: string): Promise<string> {
  let format: string | undefined;
  try {
    format = (await sharp(input, LIMITS).metadata()).format;
  } catch {
    throw new HttpError(422, 'That file is not a valid image.');
  }
  if (!format || !['jpeg', 'png', 'webp'].includes(format)) throw new HttpError(422, 'Please send a JPG, PNG or WebP photo.');

  const src = sharp(input, LIMITS).rotate(); // apply the camera's orientation; no metadata is written back
  const [full, thumb] = await Promise.all([
    src.clone().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(),
    src.clone().resize({ width: 640, height: 480, fit: 'cover' }).webp({ quality: 75 }).toBuffer(),
  ]);

  const key = randomBytes(16).toString('hex'); // unguessable, unlike a sequential id
  const b = await bucket();
  await put(b, `${key}.full`, full, { key, variant: 'full', ownerId });
  await put(b, `${key}.thumb`, thumb, { key, variant: 'thumb', ownerId });
  return key;
}

export type StoredImage = { stream: Readable; length: number };

export async function readImage(key: string, variant: 'full' | 'thumb'): Promise<StoredImage | null> {
  if (!/^[a-f0-9]{32}$/.test(key)) return null;
  const b = await bucket();
  const file = await b.find({ filename: `${key}.${variant}` }).next();
  if (!file) return null;
  return { stream: b.openDownloadStream(file._id) as unknown as Readable, length: file.length };
}

export const imageUrl = (key: string, variant: 'full' | 'thumb' = 'full') =>
  variant === 'thumb' ? `${process.env.BASE_URL}/uploads/${key}` : `${process.env.BASE_URL}/uploads/${key}`;

export async function dropAllImages() {
  const b = await bucket();
  await b.drop().catch(() => undefined);
}
