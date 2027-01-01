import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('admin exposes the garage stock exit page and scanner module', async () => {
  const html = await read('admin.html');
  const core = await read('admin-core.js');
  const moduleSource = await read('admin-stock.js');

  assert.match(html, /data-page="stock"/);
  assert.match(html, /id="stockList"/);
  assert.match(html, /admin-stock\.js\?v=__EDM_BUILD__/);
  assert.match(core, /'stock': \(\) => window\.EDMAdminStock\?\.load\(\)/);
  assert.match(moduleSource, /stockScanInput/);
  assert.match(moduleSource, /event\.key === 'Enter'/);
  assert.match(moduleSource, /register_garage_stock_exit/);
  assert.match(moduleSource, /AudioContext/);
});

test('stock exit migration is atomic and refuses insufficient stock', async () => {
  const migration = await read('supabase/migrations/20270103090000_garage_stock_scanner.sql');

  assert.match(migration, /create table if not exists public\.garage_stock_products/);
  assert.match(migration, /create table if not exists public\.garage_stock_movements/);
  assert.match(migration, /select name, quantity[\s\S]*from public\.garage_stock_products[\s\S]*for update/);
  assert.match(migration, /quantity = quantity - requested_quantity/);
  assert.match(migration, /Stock insuffisant pour/);
  assert.match(migration, /register_garage_stock_exit/);
  assert.match(migration, /private\.is_admin\(\)/);
});
