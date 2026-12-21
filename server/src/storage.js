import crypto from 'node:crypto';

const PUBLIC_BUCKET = 'kaam-public';
const PRIVATE_BUCKET = 'kaam-private';
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const extensionForType = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const config = () => {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase Storage is not configured');
  if (process.env.NODE_ENV === 'production' && new URL(url).protocol !== 'https:') {
    throw new Error('Supabase Storage must use HTTPS in production');
  }
  return { url, key };
};

export const hasStorageConfig = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

export function assertStorageConfigured() {
  if (!hasStorageConfig()) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in production');
  config();
}

export function isPublicAssetReference(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  if (value.startsWith('/uploads/')) return true;
  try {
    const { url } = config();
    const base = new URL(url);
    const asset = new URL(value);
    return asset.origin === base.origin &&
      asset.pathname.startsWith(`/storage/v1/object/public/${PUBLIC_BUCKET}/`) &&
      !asset.search;
  } catch {
    return false;
  }
}

export function isPrivateAssetReference(value, userId) {
  const match = /^storage-private:(\d+)\/[A-Za-z0-9-]+\.(?:png|jpg|webp|gif)$/.exec(value || '');
  return Boolean(match && (userId === undefined || Number(match[1]) === Number(userId)));
}

export const isAuthorizedAssetReference = (value, userId) =>
  isPublicAssetReference(value) || isPrivateAssetReference(value, userId);

function hasValidImageSignature(file) {
  const b = file.buffer;
  if (file.mimetype === 'image/png') return b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (file.mimetype === 'image/jpeg') return b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255;
  if (file.mimetype === 'image/webp') return b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  if (file.mimetype === 'image/gif') return b.length >= 6 && /^GIF8[79]a$/.test(b.toString('ascii', 0, 6));
  return false;
}

function encodedPath(value) {
  return value.split('/').map(encodeURIComponent).join('/');
}

async function storageRequest(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error(`Supabase Storage request failed (HTTP ${response.status})`);
  return response;
}

export async function uploadToStorage(file, userId, privateDocument = false) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.size > MAX_FILE_SIZE || !hasValidImageSignature(file)) {
    const error = new Error('The uploaded file is not a supported image');
    error.status = 400;
    throw error;
  }

  const { url, key } = config();
  const bucket = privateDocument ? PRIVATE_BUCKET : PUBLIC_BUCKET;
  const objectPath = `${userId}/${crypto.randomUUID()}${extensionForType[file.mimetype]}`;
  const storagePath = `${url}/storage/v1/object/${bucket}/${encodedPath(objectPath)}`;
  await storageRequest(storagePath, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': file.mimetype,
      'Cache-Control': 'max-age=3600',
      'x-upsert': 'false',
    },
    body: file.buffer,
  });

  if (!privateDocument) {
    return { url: `${url}/storage/v1/object/public/${bucket}/${encodedPath(objectPath)}` };
  }
  const reference = `storage-private:${objectPath}`;
  return { url: reference, previewUrl: await createSignedAssetUrl(reference) };
}

export async function createSignedAssetUrl(reference) {
  if (!isPrivateAssetReference(reference)) throw new Error('Invalid private storage reference');

  const { url, key } = config();
  const objectPath = reference.slice('storage-private:'.length);
  const path = `${url}/storage/v1/object/sign/${PRIVATE_BUCKET}/${encodedPath(objectPath)}`;
  const response = await storageRequest(path, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 900 }),
  });
  const data = await response.json();
  const signedUrl = data.signedURL || data.signedUrl;
  if (typeof signedUrl !== 'string') throw new Error('Supabase Storage did not return a signed URL');
  if (signedUrl.startsWith('http')) return signedUrl;
  return signedUrl.startsWith('/storage/v1/')
    ? `${url}${signedUrl}`
    : `${url}/storage/v1${signedUrl.startsWith('/') ? '' : '/'}${signedUrl}`;
}
