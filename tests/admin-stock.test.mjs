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
  assert.match(moduleSource, /register_consumable_stock_exit/);
  assert.match(moduleSource, /AudioContext/);
});

test('stock exit migration reuses existing tables and refuses insufficient stock', async () => {
  const migration = await read('supabase/migrations/20270103090000_garage_stock_scanner.sql');

  assert.match(migration, /alter table public\.consumables/);
  assert.match(migration, /insert into public\.stock_movements/);
  assert.match(migration, /select name, quantity[\\s\\S]*from public\.consumables[\\s\\S]*for update/);
  assert.match(migration, /quantity = quantity - requested_quantity/);
  assert.match(migration, /Stock insuffisant pour/);
  assert.match(migration, /register_consumable_stock_exit/);
  assert.match(migration, /private\.is_admin\(\)/);
});
