const express = require('express');
const router = express.Router();
const { getDb } = require('../../config/prisma');
const { requireAuth, requirePermission, resolveAllowedCompanyIds, assertCompanyAccess } = require('../../middleware/auth');
const { getOAuthAuthUrl, getOAuth2Client, encryptCredentialsPayload } = require('./googleAuthService');
const {
  CATEGORY_SCHEMAS,
  fetchSpreadsheetMetadataAndRows,
  suggestMappingsForColumns,
  transformAndValidateRows
} = require('./sheetsApiService');
const { enqueueDataSourceSync } = require('../sync/syncQueue');

// List all Google Data Sources (company-scoped, credentials stripped)
router.get('/', requireAuth, requirePermission('sheets', 'read'), async (req, res) => {
  const db = getDb();
  const allowedIds = resolveAllowedCompanyIds(req, []);
  const where = req.auth.isSuperAdmin ? {} : { companyId: { in: allowedIds } };

  const sources = await db.googleDataSource.findMany({ where, orderBy: { createdAt: 'desc' } });
  const companies = await db.company.findMany();
  const firms = await db.firm.findMany();
  const worksheets = await db.worksheet.findMany();
  const compMap = Object.fromEntries(companies.map((c) => [c.id, c]));
  const firmMap = Object.fromEntries(firms.map((f) => [f.id, f]));

  const out = sources.map((s) => {
    const wsList = worksheets.filter((w) => w.dataSourceId === s.id);
    return {
      id: s.id,
      companyId: s.companyId,
      company_id: s.companyId,
      company_name: compMap[s.companyId]?.name || '',
      company_code: compMap[s.companyId]?.code || '',
      firmId: s.firmId,
      firm_name: firmMap[s.firmId]?.name || '',
      googleAccount: s.googleAccount,
      google_account: s.googleAccount,
      authMethod: s.authMethod,
      hasCredentials: Boolean(s.encryptedCredentials),
      spreadsheetId: s.spreadsheetId,
      spreadsheetName: s.spreadsheetName,
      spreadsheet_name: s.spreadsheetName,
      spreadsheetUrl: s.spreadsheetUrl,
      spreadsheet_url: s.spreadsheetUrl,
      dataCategory: s.dataCategory,
      data_category: s.dataCategory,
      syncIntervalMinutes: s.syncIntervalMinutes,
      autoSync: s.autoSync,
      auto_sync: s.autoSync,
      status: s.status,
      lastSyncAt: s.lastSyncAt,
      last_sync_at: s.lastSyncAt,
      nextSyncAt: s.nextSyncAt,
      next_sync_at: s.nextSyncAt,
      worksheets: wsList.map((w) => w.name),
      worksheetCount: wsList.length,
      selected_worksheet: wsList.find((w) => w.isSelected)?.name || wsList[0]?.name || '',
      total_records: wsList.reduce((sum, w) => sum + (w.rowCount || 0), 0)
    };
  });

  res.json(out);
});

router.get('/schemas', requireAuth, (req, res) => {
  res.json(CATEGORY_SCHEMAS);
});

router.get('/oauth/url', requireAuth, requirePermission('sheets', 'write'), (req, res) => {
  const url = getOAuthAuthUrl(req.auth.user.id);
  if (!url) {
    return res.status(400).json({ error: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not configured in .env.' });
  }
  res.json({ url });
});

router.get('/oauth/callback', async (req, res) => {
  try {
    const code = req.query.code;
    const client = getOAuth2Client();
    if (!client || !code) return res.status(400).send('OAuth configuration or code missing.');
    const { tokens } = await client.getToken(String(code));
    const encrypted = encryptCredentialsPayload(tokens);
    // Return minimal postMessage script for popup OAuth completion
    res.send(`<html><body><script>window.opener && window.opener.postMessage({ type: 'GOOGLE_OAUTH_DONE', encrypted: ${JSON.stringify(encrypted)} }, '*'); window.close();</script><p>Google Account authorized. You may close this window.</p></body></html>`);
  } catch (err) {
    res.status(500).send(`OAuth Error: ${err.message}`);
  }
});

// Inspect Google Sheet URL: fetch metadata, worksheets, headings, data types, and sample preview
router.post('/inspect', requireAuth, requirePermission('sheets', 'write'), async (req, res) => {
  try {
    const { url, worksheetName, headerRowIndex, category, authMethod, serviceAccountJson } = req.body || {};
    const meta = await fetchSpreadsheetMetadataAndRows({
      spreadsheetUrl: url,
      worksheetName: worksheetName || null,
      headerRowIndex: headerRowIndex || 1,
      authMethod: authMethod || 'service_account',
      rawServiceAccountJson: serviceAccountJson || null
    });

    const cat = category || 'Sales';
    const suggestedMappings = suggestMappingsForColumns(meta.columns, cat);
    const destinationFields = CATEGORY_SCHEMAS[cat] || CATEGORY_SCHEMAS.Sales;

    res.json({
      spreadsheetId: meta.spreadsheetId,
      spreadsheetName: meta.spreadsheetName,
      authMode: meta.authMode,
      accountEmail: meta.accountEmail,
      worksheets: meta.worksheets,
      selectedWorksheet: meta.selectedWorksheet,
      columns: meta.columns,
      rowCount: meta.rows.length,
      sampleRows: meta.rows.slice(0, 10),
      suggestedMappings,
      destinationFields
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Create Google Data Source + Worksheets + Column Mappings + Queue Initial Full Sync
router.post('/', requireAuth, requirePermission('sheets', 'write'), async (req, res) => {
  try {
    const db = getDb();
    const {
      companyId,
      firmId,
      googleAccount,
      authMethod,
      serviceAccountJson,
      encryptedCredentials,
      spreadsheetId,
      spreadsheetName,
      spreadsheetUrl,
      dataCategory,
      syncIntervalMinutes,
      autoSync,
      worksheets,
      selectedWorksheet,
      headerRowIndex,
      compositeKeyCols,
      columnMappings // [{ sourceColumn, targetField, dataType, isIgnored, isRequired }]
    } = req.body || {};

    if (!companyId || !spreadsheetUrl) {
      return res.status(400).json({ error: 'companyId and spreadsheetUrl are required.' });
    }
    if (!assertCompanyAccess(req, companyId)) {
      return res.status(403).json({ error: 'Access denied for selected company.' });
    }

    const encrypted = encryptedCredentials || (serviceAccountJson ? encryptCredentialsPayload(serviceAccountJson) : null);

    const created = await db.$transaction(async (tx) => {
      const ds = await tx.googleDataSource.create({
        data: {
          companyId,
          firmId: firmId || null,
          googleAccount: googleAccount || req.auth.user.email,
          authMethod: authMethod || (encrypted ? 'service_account' : 'public_csv'),
          encryptedCredentials: encrypted,
          spreadsheetId: spreadsheetId || '',
          spreadsheetName: spreadsheetName || 'Google Spreadsheet',
          spreadsheetUrl,
          dataCategory: dataCategory || 'Sales',
          syncIntervalMinutes: Number(syncIntervalMinutes || 10),
          autoSync: autoSync !== false,
          status: 'Connected'
        }
      });

      const wsList = Array.isArray(worksheets) && worksheets.length > 0
        ? worksheets
        : [{ name: selectedWorksheet || 'Sheet1', sheetGid: '0', rowCount: 0 }];

      let primaryWs = null;
      for (const w of wsList) {
        const wName = typeof w === 'string' ? w : w.name;
        const isSel = wName === (selectedWorksheet || wsList[0]?.name || wsList[0]);
        const wsRec = await tx.worksheet.create({
          data: {
            dataSourceId: ds.id,
            companyId,
            sheetGid: typeof w === 'object' ? (w.sheetGid || null) : null,
            name: wName,
            dataCategory: dataCategory || 'Sales',
            isSelected: isSel,
            headerRowIndex: Number(headerRowIndex || 1),
            detectedColumns: Array.isArray(columnMappings) ? columnMappings.map((m) => ({ name: m.sourceColumn, detectedType: m.dataType })) : [],
            compositeKeyCols: Array.isArray(compositeKeyCols) ? compositeKeyCols : [],
            rowCount: typeof w === 'object' ? (w.rowCount || 0) : 0
          }
        });
        if (isSel) primaryWs = wsRec;
      }

      if (primaryWs && Array.isArray(columnMappings)) {
        for (const m of columnMappings) {
          await tx.columnMapping.create({
            data: {
              worksheetId: primaryWs.id,
              companyId,
              sourceColumn: m.sourceColumn,
              targetField: m.isIgnored ? null : (m.targetField || null),
              dataType: m.dataType || 'string',
              isIgnored: Boolean(m.isIgnored || !m.targetField),
              isRequired: Boolean(m.isRequired)
            }
          });
        }
      }

      await tx.auditLog.create({
        data: {
          companyId,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'CONNECTED_GOOGLE_SHEET',
          resource: ds.spreadsheetName,
          details: `Category: ${ds.dataCategory}, Interval: ${ds.syncIntervalMinutes}m`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });

      return { ds, primaryWs };
    });

    // Queue Initial Full Import in background (never blocks response)
    const initialJob = await enqueueDataSourceSync({
      dataSourceId: created.ds.id,
      jobType: 'full',
      triggeredBy: `Initial Import (${req.auth.user.name})`
    });

    res.status(201).json({ dataSource: created.ds, worksheet: created.primaryWs, initialJob });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// List worksheets & mappings for a Data Source
router.get('/:id/worksheets', requireAuth, requirePermission('mapping', 'read'), async (req, res) => {
  const db = getDb();
  const ds = await db.googleDataSource.findUnique({ where: { id: req.params.id } });
  if (!ds) return res.status(404).json({ error: 'Data source not found.' });
  if (!assertCompanyAccess(req, ds.companyId)) return res.status(403).json({ error: 'Access denied.' });

  const worksheets = await db.worksheet.findMany({ where: { dataSourceId: ds.id } });
  const allMappings = await db.columnMapping.findMany({ where: { companyId: ds.companyId } });

  res.json(worksheets.map((w) => ({
    ...w,
    mappings: allMappings.filter((m) => m.worksheetId === w.id)
  })));
});

// Reusable mapping templates across company worksheets
router.get('/mappings/templates', requireAuth, requirePermission('mapping', 'read'), async (req, res) => {
  const db = getDb();
  const allowedIds = resolveAllowedCompanyIds(req, []);
  const where = req.auth.isSuperAdmin ? {} : { companyId: { in: allowedIds } };
  const worksheets = await db.worksheet.findMany({ where });
  const mappings = await db.columnMapping.findMany({ where });

  res.json(worksheets.map((w) => ({
    worksheetId: w.id,
    worksheetName: w.name,
    dataCategory: w.dataCategory,
    mappings: mappings.filter((m) => m.worksheetId === w.id)
  })).filter((t) => t.mappings.length > 0));
});

// Save column mappings for a worksheet
router.put('/worksheets/:worksheetId/mappings', requireAuth, requirePermission('mapping', 'write'), async (req, res) => {
  try {
    const db = getDb();
    const ws = await db.worksheet.findUnique({ where: { id: req.params.worksheetId } });
    if (!ws) return res.status(404).json({ error: 'Worksheet not found.' });
    if (!assertCompanyAccess(req, ws.companyId)) return res.status(403).json({ error: 'Access denied.' });

    const { mappings, dataCategory, compositeKeyCols, isSelected } = req.body || {};
    await db.$transaction(async (tx) => {
      if (dataCategory || compositeKeyCols || typeof isSelected === 'boolean') {
        await tx.worksheet.update({
          where: { id: ws.id },
          data: {
            ...(dataCategory ? { dataCategory } : {}),
            ...(Array.isArray(compositeKeyCols) ? { compositeKeyCols } : {}),
            ...(typeof isSelected === 'boolean' ? { isSelected } : {})
          }
        });
      }

      if (Array.isArray(mappings)) {
        await tx.columnMapping.deleteMany({ where: { worksheetId: ws.id } });
        for (const m of mappings) {
          await tx.columnMapping.create({
            data: {
              worksheetId: ws.id,
              companyId: ws.companyId,
              sourceColumn: m.sourceColumn,
              targetField: m.isIgnored ? null : (m.targetField || null),
              dataType: m.dataType || 'string',
              isIgnored: Boolean(m.isIgnored || !m.targetField),
              isRequired: Boolean(m.isRequired)
            }
          });
        }
      }

      await tx.auditLog.create({
        data: {
          companyId: ws.companyId,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'UPDATED_COLUMN_MAPPING',
          resource: ws.name,
          details: `Updated ${(mappings || []).length} column mappings`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });
    });

    const updatedMappings = await db.columnMapping.findMany({ where: { worksheetId: ws.id } });
    res.json({ worksheet: await db.worksheet.findUnique({ where: { id: ws.id } }), mappings: updatedMappings });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Preview transformed records with validation before importing
router.post('/worksheets/:worksheetId/mappings/preview', requireAuth, requirePermission('mapping', 'read'), async (req, res) => {
  try {
    const db = getDb();
    const ws = await db.worksheet.findUnique({ where: { id: req.params.worksheetId } });
    if (!ws) return res.status(404).json({ error: 'Worksheet not found.' });
    if (!assertCompanyAccess(req, ws.companyId)) return res.status(403).json({ error: 'Access denied.' });

    const ds = await db.googleDataSource.findUnique({ where: { id: ws.dataSourceId } });
    const mappings = req.body.mappings || await db.columnMapping.findMany({ where: { worksheetId: ws.id } });
    const category = req.body.dataCategory || ws.dataCategory || ds.dataCategory;

    const fetched = await fetchSpreadsheetMetadataAndRows({
      spreadsheetUrl: ds.spreadsheetUrl,
      worksheetName: ws.name,
      headerRowIndex: ws.headerRowIndex || 1,
      authMethod: ds.authMethod,
      encryptedCredentials: ds.encryptedCredentials
    });

    const preview = transformAndValidateRows(fetched.rows.slice(0, 15), mappings, category);
    res.json({
      totalRowsInSheet: fetched.rows.length,
      previewCount: preview.length,
      validCount: preview.filter((p) => p.valid).length,
      invalidCount: preview.filter((p) => !p.valid).length,
      records: preview
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Trigger background sync job (never runs synchronously inside request)
router.post('/:id/sync', requireAuth, requirePermission('sheets', 'sync'), async (req, res) => {
  try {
    const db = getDb();
    const ds = await db.googleDataSource.findUnique({ where: { id: req.params.id } });
    if (!ds) return res.status(404).json({ error: 'Data source not found.' });
    if (!assertCompanyAccess(req, ds.companyId)) return res.status(403).json({ error: 'Access denied.' });

    const job = await enqueueDataSourceSync({
      dataSourceId: ds.id,
      jobType: req.body?.jobType || 'incremental',
      triggeredBy: `Manual (${req.auth.user.name})`
    });

    res.status(202).json({ job });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id/toggle', requireAuth, requirePermission('sheets', 'write'), async (req, res) => {
  const db = getDb();
  const ds = await db.googleDataSource.findUnique({ where: { id: req.params.id } });
  if (!ds) return res.status(404).json({ error: 'Data source not found.' });
  if (!assertCompanyAccess(req, ds.companyId)) return res.status(403).json({ error: 'Access denied.' });

  const nextAuto = !ds.autoSync;
  const updated = await db.googleDataSource.update({
    where: { id: ds.id },
    data: { autoSync: nextAuto, status: nextAuto ? 'Connected' : 'Paused' }
  });
  res.json(updated);
});

router.delete('/:id', requireAuth, requirePermission('sheets', 'write'), async (req, res) => {
  const db = getDb();
  const ds = await db.googleDataSource.findUnique({ where: { id: req.params.id } });
  if (!ds) return res.status(404).json({ error: 'Data source not found.' });
  if (!assertCompanyAccess(req, ds.companyId)) return res.status(403).json({ error: 'Access denied.' });

  await db.googleDataSource.delete({ where: { id: ds.id } });
  await db.auditLog.create({
    data: {
      companyId: ds.companyId,
      userId: req.auth.user.id,
      userEmail: req.auth.user.email,
      action: 'DELETED_GOOGLE_SHEET',
      resource: ds.spreadsheetName,
      ipAddress: req.ip || '127.0.0.1'
    }
  });
  res.json({ ok: true });
});

module.exports = router;
