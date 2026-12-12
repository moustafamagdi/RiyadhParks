/**
 * Faithful D1 shim over node:sqlite for local testing: prepare/bind/run/all/first
 * and transactional batch. Run node with --experimental-sqlite.
 */
import { DatabaseSync } from 'node:sqlite';

export function makeD1(db) {
  db = db || new DatabaseSync(':memory:');
  return {
    _db: db,
    prepare(sql) {
      return {
        _sql: sql,
        _args: [],
        bind(...args) { this._args = args; return this; },
        async run() {
          const stmt = db.prepare(this._sql);
          if (/^\s*SELECT|RETURNING/i.test(this._sql)) {
            const rows = stmt.all(...this._args);
            return { results: rows, meta: { changes: 0 } };
          }
          const info = stmt.run(...this._args);
          return { results: [], meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
        },
        async all() {
          return { results: db.prepare(this._sql).all(...this._args), meta: {} };
        },
        async first() {
          const rows = db.prepare(this._sql).all(...this._args);
          return rows.length ? rows[0] : null;
        },
      };
    },
    async batch(statements) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const out = [];
        for (const s of statements) {
          const sql = s._sql;
          const stmt = db.prepare(sql);
          if (/RETURNING/i.test(sql)) {
            const rows = stmt.all(...s._args);
            // RETURNING rows do not report changes; count rows as changes for UPDATE
            out.push({ results: rows, meta: { changes: /^\s*UPDATE/i.test(sql) ? rows.length : 0 } });
          } else if (/^\s*SELECT/i.test(sql)) {
            out.push({ results: stmt.all(...s._args), meta: { changes: 0 } });
          } else {
            const info = stmt.run(...s._args);
            out.push({ results: [], meta: { changes: info.changes } });
          }
        }
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

export function loadSchema(d1, schemaSql) {
  d1._db.exec('PRAGMA foreign_keys=ON');
  d1._db.exec(schemaSql);
}
