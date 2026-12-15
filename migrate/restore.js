#!/usr/bin/env node
/**
 * restore.js — the nightly backup file (Backup.gs, getExportAll's JSON) -> SQL that
 * loads it back into D1.
 *
 *   node migrate/restore.js "C:/somewhere/Memento Mori Backup.json"
 *
 * It writes <that file>.sql beside the input and runs nothing. The SQL REPLACES the rows
 * of every table in the backup, so load it into a local database first. HANDBOOK.md
 * "How to recover the data" has the commands. The target needs the migrations applied.
 */
const fs = require('fs');

// Parents before children: the deletes run in reverse, so no foreign key is ever broken.
const ORDER = ['account_types', 'accounts', 'categories', 'transactions', 'budgets', 'recurring',
               'ledger', 'prices', 'nw_snapshots', 'meta', 'email_quotes'];
// SQLite computes these; an INSERT that names one is refused.
const GENERATED = { transactions: ['month', 'amount_php_u'] };

const lit = (v) => (v === null || v === undefined) ? 'NULL'
  : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";

function toSql(tables) {
  const names = Object.keys(tables);
  const unknown = names.filter((n) => !ORDER.includes(n)), missing = ORDER.filter((n) => !names.includes(n));
  // A partial restore that looks complete is the one outcome worse than none.
  if (unknown.length) throw new Error('This script does not know the table ' + unknown.join(', ') + '. Add it to ORDER.');
  if (missing.length) throw new Error('The backup has no table ' + missing.join(', ') + '.');
  const out = ORDER.slice().reverse().map((n) => 'DELETE FROM ' + n + ';');
  ORDER.forEach((n) => tables[n].forEach((row) => {
    const cols = Object.keys(row).filter((c) => !(GENERATED[n] || []).includes(c));
    out.push('INSERT INTO ' + n + ' (' + cols.join(', ') + ') VALUES (' + cols.map((c) => lit(row[c])).join(', ') + ');');
  }));
  return out.join('\n') + '\n';
}

module.exports = { toSql };

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error('usage: node migrate/restore.js <backup.json>'); process.exit(1); }
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file + '.sql', toSql(backup.tables));
  console.log('Backup of ' + (backup.pulledAt || 'an unknown time') + ':');
  ORDER.forEach((n) => console.log('  ' + n + ': ' + backup.tables[n].length + ' rows'));
  console.log('Wrote ' + file + '.sql — real financial data. Delete it after the restore.');
}
