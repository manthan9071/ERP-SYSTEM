const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { buildSeedData } = require('../../db/seed');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

let pool = null;
let dbMode = 'local'; // 'postgresql' | 'local'
let localStore = null;

function ensureLocalStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial = buildSeedData();
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
  }
  if (!localStore) {
    localStore = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
  }
  return localStore;
}

function saveLocalStore() {
  if (!localStore) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(localStore, null, 2), 'utf8');
}

async function initDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    try {
      pool = new Pool({ connectionString: databaseUrl, max: 10, idleTimeoutMillis: 30000 });
      await pool.query('SELECT 1');
      const schemaPath = path.join(__dirname, '..', '..', 'db', 'schema.sql');
      if (fs.existsSync(schemaPath)) {
        const sql = fs.readFileSync(schemaPath, 'utf8');
        await pool.query(sql);
      }
      dbMode = 'postgresql';
      console.log('[DB] Connected to PostgreSQL');
      return;
    } catch (err) {
      console.warn('[DB] PostgreSQL connection failed, falling back to local store:', err.message);
      pool = null;
    }
  }
  dbMode = 'local';
  ensureLocalStore();
  console.log('[DB] Running with persistent local JSON store (set DATABASE_URL for PostgreSQL)');
}

function getDbStatus() {
  return {
    mode: dbMode,
    connected: true,
    postgresConfigured: Boolean(process.env.DATABASE_URL),
    storePath: dbMode === 'local' ? STORE_PATH : null
  };
}

function getStore() {
  return ensureLocalStore();
}

function resetStore(empty = false) {
  if (empty) {
    const baseSettings = buildSeedData().settings;
    localStore = {
      data_mode: 'live',
      companies: [
        {
          id: 'comp-default',
          code: 'MAIN',
          name: baseSettings.organization_name || 'Primary Company',
          gstin: '',
          pan: '',
          city: '',
          state: '',
          base_currency: 'INR',
          status: 'Active',
          created_at: new Date().toISOString()
        }
      ],
      firms: [
        {
          id: 'firm-default',
          company_id: 'comp-default',
          code: 'UNIT-1',
          name: 'Main Unit',
          firm_type: 'Trading',
          gstin: '',
          location: '',
          status: 'Active'
        }
      ],
      parties: [],
      transactions: [],
      production_logs: [],
      financial_entries: [],
      employees: [],
      payroll_records: [],
      excel_connections: [],
      sheet_connections: [],
      sync_history: [],
      custom_reports: [],
      app_users: [
        {
          id: 'usr-1',
          name: 'Rohan Patel',
          email: 'rohan@marutifab.in',
          role: 'Super Admin',
          company_scope: ['ALL'],
          permissions: { dashboard: true, analytics: true, sheets: true, admin: true, export: true },
          status: 'Active',
          last_active_at: new Date().toISOString()
        }
      ],
      audit_logs: [],
      settings: baseSettings
    };
  } else {
    localStore = { data_mode: 'demo', excel_connections: [], ...buildSeedData() };
  }
  saveLocalStore();
  return localStore;
}

module.exports = {
  initDatabase,
  getDbStatus,
  getPool: () => pool,
  getStore,
  saveLocalStore,
  resetStore
};
