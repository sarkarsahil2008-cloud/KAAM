import 'dotenv/config';
import pg from 'pg';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required to run the PostgreSQL integration tests');
}

const schema = `kaam_test_${randomUUID().replace(/-/g, '')}`;
const ssl = process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false };
const admin = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl });

await admin.connect();
try {
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const testUrl = new URL(process.env.DATABASE_URL);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const testArgs = ['--test'];
  if (process.env.TEST_NAME_PATTERN) testArgs.push('--test-name-pattern', process.env.TEST_NAME_PATTERN);
  testArgs.push('test/api.test.js', 'test/storage.test.js');
  const child = spawn(process.execPath, testArgs, {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: testUrl.toString() },
    stdio: 'inherit',
  });
  const exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
  process.exitCode = exitCode;
} finally {
  await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await admin.end();
}
