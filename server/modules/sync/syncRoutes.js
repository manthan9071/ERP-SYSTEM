const express = require('express');
const router = express.Router();
const { getDb } = require('../../config/prisma');
const { requireAuth, requirePermission, resolveAllowedCompanyIds, assertCompanyAccess } = require('../../middleware/auth');
const { enqueueDataSourceSync, getQueueStatus } = require('./syncQueue');

// List Sync Jobs (Synchronization History)
router.get('/jobs', requireAuth, requirePermission('sheets', 'read'), async (req, res) => {
  const db = getDb();
  const allowedIds = resolveAllowedCompanyIds(req, []);
  const where = req.auth.isSuperAdmin ? {} : { companyId: { in: allowedIds } };

  const jobs = await db.syncJob.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 });
  const sources = await db.googleDataSource.findMany();
  const companies = await db.company.findMany();
  const srcMap = Object.fromEntries(sources.map((s) => [s.id, s]));
  const compMap = Object.fromEntries(companies.map((c) => [c.id, c]));

  res.json(jobs.map((j) => ({
    ...j,
    spreadsheetName: srcMap[j.dataSourceId]?.spreadsheetName || 'Data Source',
    dataCategory: srcMap[j.dataSourceId]?.dataCategory || '',
    companyName: compMap[j.companyId]?.name || ''
  })));
});

// Get Sync Logs for a specific SyncJob
router.get('/jobs/:jobId/logs', requireAuth, requirePermission('sheets', 'read'), async (req, res) => {
  const db = getDb();
  const job = await db.syncJob.findUnique({ where: { id: req.params.jobId } });
  if (!job) return res.status(404).json({ error: 'Sync job not found.' });
  if (!assertCompanyAccess(req, job.companyId)) return res.status(403).json({ error: 'Access denied.' });

  const logs = await db.syncLog.findMany({ where: { syncJobId: job.id }, orderBy: { createdAt: 'desc' } });
  res.json(logs);
});

// Retry a failed SyncJob
router.post('/jobs/:jobId/retry', requireAuth, requirePermission('sheets', 'sync'), async (req, res) => {
  try {
    const db = getDb();
    const job = await db.syncJob.findUnique({ where: { id: req.params.jobId } });
    if (!job) return res.status(404).json({ error: 'Sync job not found.' });
    if (!assertCompanyAccess(req, job.companyId)) return res.status(403).json({ error: 'Access denied.' });

    const retryJob = await enqueueDataSourceSync({
      dataSourceId: job.dataSourceId,
      jobType: job.jobType || 'incremental',
      triggeredBy: `Retry (${req.auth.user.name})`
    });
    res.status(202).json({ job: retryJob });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/status', requireAuth, async (req, res) => {
  const db = getDb();
  const allowedIds = resolveAllowedCompanyIds(req, []);
  const where = req.auth.isSuperAdmin ? {} : { companyId: { in: allowedIds } };
  const sources = await db.googleDataSource.findMany({ where });
  const worksheets = await db.worksheet.findMany({ where });

  const lastSyncDates = sources.filter((s) => s.lastSyncAt).map((s) => new Date(s.lastSyncAt).toISOString()).sort().reverse();
  const nextSyncDates = sources.filter((s) => s.nextSyncAt).map((s) => new Date(s.nextSyncAt).toISOString()).sort();

  res.json({
    queue: getQueueStatus(),
    totalConnections: sources.length,
    connectedCount: sources.filter((s) => s.status === 'Connected').length,
    syncingCount: sources.filter((s) => s.status === 'Syncing').length,
    failedCount: sources.filter((s) => s.status === 'Failed').length,
    totalImportedRecords: worksheets.reduce((sum, w) => sum + (w.rowCount || 0), 0),
    lastSuccessfulSync: lastSyncDates[0] || null,
    nextScheduledSync: nextSyncDates[0] || null
  });
});

module.exports = router;
