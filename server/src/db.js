import 'dotenv/config';
import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required. Configure it in server/.env');
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSLMODE === 'disable'
    ? false
    : { rejectUnauthorized: false },
  max: Number(process.env.PG_POOL_MAX || 10),
  options: '-c timezone=Asia/Kolkata',
});

const transactionStorage = new AsyncLocalStorage();
const queryTarget = () => transactionStorage.getStore() || pool;

const placeholderSql = (sql) => {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
};

const postgresSql = placeholderSql;
const tablesWithoutId = new Set([
  '_migrations',
  'favorites',
  'provider_categories',
  'provider_profiles',
  'recently_viewed',
  'settings',
  'working_hours',
]);

export const db = {
  exec: async (sql) => pool.query(postgresSql(sql)),
  end: () => pool.end(),
};

export const all = async (sql, ...params) => {
  const result = await queryTarget().query(postgresSql(sql), params);
  return result.rows;
};

export const get = async (sql, ...params) => {
  const result = await queryTarget().query(postgresSql(sql), params);
  return result.rows[0];
};

export const run = async (sql, ...params) => {
  let query = postgresSql(sql);
  const trimmed = query.trimStart().toUpperCase();
  const table = query.match(/^\s*INSERT\s+INTO\s+([a-z_][a-z0-9_]*)/i)?.[1]?.toLowerCase();
  if (trimmed.startsWith('INSERT') && table && !tablesWithoutId.has(table) && !/\bRETURNING\b/i.test(query)) {
    query += ' RETURNING id';
  }
  const result = await queryTarget().query(query, params);
  return {
    changes: result.rowCount || 0,
    lastInsertRowid: result.rows[0]?.id,
  };
};

export const tx = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await transactionStorage.run(client, () => fn());
    await client.query('COMMIT');
    return r;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};
