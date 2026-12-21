import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createSignedAssetUrl, isPublicAssetReference, uploadToStorage } from '../src/storage.js';

const originalEnv = {
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  NODE_ENV: process.env.NODE_ENV,
};
const originalFetch = globalThis.fetch;
const png = {
  buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  mimetype: 'image/png',
  size: 8,
};

afterEach(() => {
  Object.entries(originalEnv).forEach(([name, value]) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  });
  globalThis.fetch = originalFetch;
});

test('uploads public images to the public bucket with server credentials', async () => {
  process.env.SUPABASE_URL = 'https://project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-secret';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return new Response('{}', { status: 200 });
  };

  const result = await uploadToStorage(png, 12);
  assert.match(result.url, /^https:\/\/project\.supabase\.co\/storage\/v1\/object\/public\/kaam-public\/12\/[a-f0-9-]+\.png$/);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/object\/kaam-public\/12\//);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-secret');
  assert.equal(calls[0].options.headers['x-upsert'], 'false');
});

test('uploads verification images privately and returns a short-lived signed preview', async () => {
  process.env.SUPABASE_URL = 'https://project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-secret';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return calls.length === 1
      ? new Response('{}', { status: 200 })
      : new Response(JSON.stringify({ signedURL: '/object/sign/kaam-private/12/document.png?token=short-lived' }), { status: 200 });
  };

  const result = await uploadToStorage(png, 12, true);
  assert.match(result.url, /^storage-private:12\/[a-f0-9-]+\.png$/);
  assert.equal(result.previewUrl, 'https://project.supabase.co/storage/v1/object/sign/kaam-private/12/document.png?token=short-lived');
  assert.match(calls[0].url, /\/object\/kaam-private\/12\//);
  assert.match(calls[1].url, /\/object\/sign\/kaam-private\/12\//);
  assert.match(calls[1].options.body, /"expiresIn":900/);
});

test('rejects invalid private asset references without calling Storage', async () => {
  process.env.SUPABASE_URL = 'https://project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-secret';
  globalThis.fetch = async () => assert.fail('Unexpected Storage request');
  await assert.rejects(createSignedAssetUrl('storage-private:12/../../secret.png'), /Invalid private storage reference/);
});

test('accepts only local legacy uploads and assets from the configured public bucket', () => {
  process.env.SUPABASE_URL = 'https://project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-secret';
  assert.equal(isPublicAssetReference('/uploads/legacy.png'), true);
  assert.equal(isPublicAssetReference('https://project.supabase.co/storage/v1/object/public/kaam-public/12/image.png'), true);
  assert.equal(isPublicAssetReference('https://attacker.example/image.png'), false);
  assert.equal(isPublicAssetReference('https://project.supabase.co/storage/v1/object/public/kaam-private/12/id.png'), false);
});
