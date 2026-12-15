// Run migration inside a write transaction (SQLite BEGIN IMMEDIATE / PostgreSQL advisory lock).
// Preserve existing primary keys: agreement links, payment attempts, items and assets refer to them.
export function initializeOrderSequence(db) {
  if (!db.prepare('PRAGMA table_info(orders)').all().some(c => c.name === 'order_number')) {
    db.exec('ALTER TABLE orders ADD COLUMN order_number BIGINT');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS orders_order_number_unique ON orders(order_number)');
  db.exec('CREATE TABLE IF NOT EXISTS order_counters(name TEXT PRIMARY KEY,last_number BIGINT NOT NULL CHECK(last_number>=0))');
  db.prepare('INSERT OR IGNORE INTO order_counters(name,last_number) VALUES(?,?)').run('rental',0);
  const highest = db.prepare('SELECT MAX(order_number) AS n FROM orders').get().n || 0;
  db.prepare('UPDATE order_counters SET last_number=? WHERE name=? AND last_number<?').run(highest,'rental',highest);
  // Give historical rows a numeric sequence without changing their original public IDs.
  const legacy = db.prepare('SELECT id FROM orders WHERE order_number IS NULL ORDER BY created,id').all();
  for (const row of legacy) {
    const n = allocateOrderNumber(db);
    db.prepare('UPDATE orders SET order_number=? WHERE id=?').run(n,row.id);
  }
}
function allocateOrderNumber(db) {
  db.prepare('UPDATE order_counters SET last_number=last_number+1 WHERE name=?').run('rental');
  const n = db.prepare('SELECT last_number FROM order_counters WHERE name=?').get('rental')?.last_number;
  if (!Number.isSafeInteger(n) || n < 1) throw Error('Invalid rental order sequence');
  return n;
}
// Called ONLY inside the same transaction as the order, stock and payment writes.
// An unsuccessful checkout rolls back this increment; cancellations retain their number.
export function nextOrderIdentity(db) {
  const number = allocateOrderNumber(db);
  const id = 'RE-' + String(number).padStart(6,'0');
  // Legacy random IDs use ten hex digits, so collision is highly unlikely but must never overwrite a row.
  if (db.prepare('SELECT id FROM orders WHERE id=?').get(id)) throw Error('Order ID collision; administrator review required');
  return {id,number};
}
