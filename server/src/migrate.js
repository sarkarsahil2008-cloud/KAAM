import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, get, run } from './db.js';

export async function migrate() {
  await db.exec("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT NOW())");
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (await get('SELECT 1 FROM _migrations WHERE name=?', f)) continue;
    await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
    await run('INSERT INTO _migrations (name) VALUES (?)', f);
    console.log('migrated', f);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await migrate();
