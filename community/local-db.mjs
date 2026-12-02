import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function localDbPath() {
  return process.env.PAGEAGO_CATALOG_DB || fileURLToPath(new URL('./.local/catalog.sqlite', import.meta.url));
}

// The local demo and the integration tests use the production schema and SQL.
export function openLocalDb(filename = ':memory:') {
  const sqlite = new DatabaseSync(filename);
  sqlite.exec('PRAGMA busy_timeout = 3000');
  sqlite.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  function statement(sql, args = []) {
    return {
      bind: (...values) => statement(sql, values),
      first: () => sqlite.prepare(sql).get(...args) ?? null,
      all: () => ({results: sqlite.prepare(sql).all(...args)}),
      run: () => ({meta: {changes: sqlite.prepare(sql).run(...args).changes}}),
    };
  }
  return {prepare: statement, close: () => sqlite.close()};
}
