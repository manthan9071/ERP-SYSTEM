const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const STORE_FILE = path.join(DATA_DIR, 'prisma_store.json');

const TABLES = [
  'company', 'firm', 'financialYear', 'user', 'role', 'permission',
  'userCompanyAccess', 'googleDataSource', 'worksheet', 'columnMapping',
  'syncJob', 'syncLog', 'sourceRecord', 'party', 'purchaseBill',
  'salesBill', 'payment', 'productionEntry', 'employee', 'payrollEntry',
  'savedReport', 'auditLog', 'excelConnection', 'voucher', 'stockOpening', 'machine'
];

function emptyStore() {
  const obj = { settings: {} };
  for (const t of TABLES) obj[t] = [];
  return obj;
}

function matchWhere(row, where) {
  if (!where) return true;
  for (const [k, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (k === 'AND' && Array.isArray(cond)) {
      if (!cond.every((c) => matchWhere(row, c))) return false;
      continue;
    }
    if (k === 'OR' && Array.isArray(cond)) {
      if (!cond.some((c) => matchWhere(row, c))) return false;
      continue;
    }
    // Compound unique keys like { worksheetId_sourceRowId: { worksheetId, sourceRowId } }
    if (k.includes('_') && typeof cond === 'object' && cond !== null && !Array.isArray(cond) && !(cond instanceof Date)) {
      const subMatch = Object.entries(cond).every(([sk, sv]) => row[sk] === sv);
      if (!subMatch) return false;
      continue;
    }
    const val = row[k];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond)) {
      if ('in' in cond && Array.isArray(cond.in)) {
        if (!cond.in.includes(val)) return false;
      }
      if ('notIn' in cond && Array.isArray(cond.notIn)) {
        if (cond.notIn.includes(val)) return false;
      }
      if ('not' in cond) {
        if (val === cond.not) return false;
      }
      if ('gte' in cond) {
        if (String(val || '') < String(cond.gte instanceof Date ? cond.gte.toISOString().slice(0, 10) : cond.gte)) return false;
      }
      if ('lte' in cond) {
        if (String(val || '') > String(cond.lte instanceof Date ? cond.lte.toISOString().slice(0, 10) : cond.lte)) return false;
      }
      if ('contains' in cond) {
        if (!String(val || '').toLowerCase().includes(String(cond.contains).toLowerCase())) return false;
      }
    } else if (val !== cond) {
      return false;
    }
  }
  return true;
}

function sortRows(rows, orderBy) {
  if (!orderBy) return rows;
  const list = Array.isArray(orderBy) ? orderBy : [orderBy];
  return rows.slice().sort((a, b) => {
    for (const item of list) {
      const [key, dir] = Object.entries(item)[0];
      const factor = dir === 'desc' ? -1 : 1;
      const va = a[key];
      const vb = b[key];
      if (va === vb) continue;
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * factor;
      return String(va ?? '').localeCompare(String(vb ?? '')) * factor;
    }
    return 0;
  });
}

function normalizeData(data) {
  const out = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v instanceof Date) out[k] = v.toISOString();
    else out[k] = v;
  }
  return out;
}

class LocalPrismaAdapter {
  constructor() {
    this._store = null;
    this._load();
    for (const table of TABLES) {
      this[table] = this._createDelegate(table);
    }
  }

  _load() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(STORE_FILE)) {
      fs.writeFileSync(STORE_FILE, JSON.stringify(emptyStore(), null, 2), 'utf8');
    }
    this._store = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
    for (const t of TABLES) {
      if (!Array.isArray(this._store[t])) this._store[t] = [];
    }
    if (!this._store.settings) this._store.settings = {};
  }

  _save() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_FILE, JSON.stringify(this._store, null, 2), 'utf8');
  }

  getSettings() {
    return this._store.settings || {};
  }

  saveSettings(next) {
    this._store.settings = { ...(this._store.settings || {}), ...next };
    this._save();
    return this._store.settings;
  }

  clearBusinessData() {
    const bizTables = [
      'purchaseBill', 'salesBill', 'payment', 'productionEntry',
      'payrollEntry', 'sourceRecord', 'syncJob', 'syncLog', 'party', 'employee',
      'voucher', 'stockOpening'
    ];
    for (const t of bizTables) this._store[t] = [];
    this._save();
  }

  _createDelegate(table) {
    const storeRef = () => this._store[table];
    const save = () => this._save();

    return {
      findMany: async ({ where, orderBy, take, skip } = {}) => {
        let rows = storeRef().filter((r) => matchWhere(r, where));
        rows = sortRows(rows, orderBy);
        if (skip) rows = rows.slice(skip);
        if (take) rows = rows.slice(0, take);
        return rows.map((r) => ({ ...r }));
      },
      findFirst: async ({ where, orderBy } = {}) => {
        let rows = storeRef().filter((r) => matchWhere(r, where));
        rows = sortRows(rows, orderBy);
        return rows[0] ? { ...rows[0] } : null;
      },
      findUnique: async ({ where } = {}) => {
        const row = storeRef().find((r) => matchWhere(r, where));
        return row ? { ...row } : null;
      },
      count: async ({ where } = {}) => {
        return storeRef().filter((r) => matchWhere(r, where)).length;
      },
      create: async ({ data }) => {
        const now = new Date().toISOString();
        const rec = {
          id: data.id || crypto.randomUUID(),
          createdAt: data.createdAt || now,
          ...normalizeData(data)
        };
        storeRef().push(rec);
        save();
        return { ...rec };
      },
      update: async ({ where, data }) => {
        const idx = storeRef().findIndex((r) => matchWhere(r, where));
        if (idx === -1) throw new Error(`${table} record not found`);
        const updated = { ...storeRef()[idx], ...normalizeData(data), updatedAt: new Date().toISOString() };
        storeRef()[idx] = updated;
        save();
        return { ...updated };
      },
      upsert: async ({ where, create, update }) => {
        const idx = storeRef().findIndex((r) => matchWhere(r, where));
        if (idx === -1) {
          const rec = {
            id: create.id || crypto.randomUUID(),
            createdAt: new Date().toISOString(),
            ...normalizeData(create)
          };
          storeRef().push(rec);
          save();
          return { ...rec };
        }
        const updated = { ...storeRef()[idx], ...normalizeData(update), updatedAt: new Date().toISOString() };
        storeRef()[idx] = updated;
        save();
        return { ...updated };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        const norm = normalizeData(data);
        for (let i = 0; i < storeRef().length; i++) {
          if (matchWhere(storeRef()[i], where)) {
            storeRef()[i] = { ...storeRef()[i], ...norm };
            count++;
          }
        }
        save();
        return { count };
      },
      delete: async ({ where }) => {
        const idx = storeRef().findIndex((r) => matchWhere(r, where));
        if (idx === -1) throw new Error(`${table} record not found`);
        const [removed] = storeRef().splice(idx, 1);
        save();
        return removed;
      },
      deleteMany: async ({ where } = {}) => {
        const before = storeRef().length;
        this._store[table] = where ? storeRef().filter((r) => !matchWhere(r, where)) : [];
        save();
        return { count: before - this._store[table].length };
      }
    };
  }

  async $transaction(fn) {
    // Snapshot for atomic rollback if an error occurs mid-transaction
    const snapshot = JSON.stringify(this._store);
    try {
      const result = await fn(this);
      this._save();
      return result;
    } catch (err) {
      this._store = JSON.parse(snapshot);
      this._save();
      throw err;
    }
  }

  async $queryRaw() {
    return [{ ok: 1 }];
  }
}

module.exports = { LocalPrismaAdapter, STORE_FILE };
