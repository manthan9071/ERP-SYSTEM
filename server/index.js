require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const { ENV } = require('./config/env');
const { initPrisma } = require('./config/prisma');
const { ensureSeeded } = require('../prisma/seed');
const { initSyncQueue } = require('./modules/sync/syncQueue');

const authRoutes = require('./modules/auth/authRoutes');
const analyticsRoutes = require('./modules/analytics/analyticsRoutes');
const reportingRoutes = require('./modules/reporting/reportingRoutes');
const sheetsRoutes = require('./modules/googleSheets/sheetsRoutes');
const syncRoutes = require('./modules/sync/syncRoutes');
const managementRoutes = require('./modules/management/managementRoutes');
const excelRoutes = require('./modules/excel/excelRoutes');
const entriesRoutes = require('./modules/entries/entriesRoutes');
const accountingRoutes = require('./modules/accounting/accountingRoutes');

const app = express();

app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: '4mb' }));

// Static Frontend (preserved minimal UI)
app.use(express.static(path.join(__dirname, '..', 'public')));

// Modular API Routes
app.use('/api/auth', authRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/reports', reportingRoutes);
app.get('/api/transactions/export', (req, res, next) => {
  req.url = '/transactions/export' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '');
  reportingRoutes(req, res, next);
});
app.use('/api/sheets', sheetsRoutes);
app.use('/api/sync', syncRoutes);
app.use('/api/excel', excelRoutes);
app.use('/api/entries', entriesRoutes);
app.use('/api/accounting', accountingRoutes);
app.use('/api', managementRoutes);

// Health Check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// SPA Fallback
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

async function bootstrap() {
  await initPrisma();
  await ensureSeeded(false);
  await initSyncQueue();

  app.listen(ENV.PORT, () => {
    console.log(`[Server] Multi-Company Business Analytics running at http://localhost:${ENV.PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('[Server] Startup failed:', err);
  process.exit(1);
});
