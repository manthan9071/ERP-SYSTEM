const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const router = express.Router();
const { getDb } = require('../../config/prisma');
const { requireAuth, requireModuleAccess, resolveAllowedCompanyIds, assertCompanyAccess } = require('../../middleware/auth');
const excelService = require('../../services/excelService');
const { CATEGORY_SCHEMAS, transformAndValidateRows, suggestMappingsForColumns } = require('../googleSheets/sheetsApiService');

const excelWatchers = new Map();

async function importExcelRowsToPrisma({ conn, rawRows }) {
  const db = getDb();
  const category = conn.data_category || 'Sales';
  const mappings = Object.entries(conn.column_mapping || {}).map(([sourceColumn, targetField]) => ({
    sourceColumn,
    targetField: targetField || null,
    dataType: (CATEGORY_SCHEMAS[category] || []).find((f) => f.field === targetField)?.type || 'string',
    isIgnored: !targetField
  }));

  const validated = transformAndValidateRows(rawRows, mappings, category);
  let imported = 0;
  let failed = 0;

  await db.$transaction(async (tx) => {
    for (const item of validated) {
      if (!item.valid) { failed++; continue; }
      const t = item.transformed;
      const sourceRowKey = `${conn.id}::${t.bill_number || t.machine_code || t.emp_code || item.rowNumber}::${item.rowNumber}`;

      // Resolve FinancialYear
      let fyId = null;
      if (t.financial_year_code) {
        let fy = await tx.financialYear.findUnique({ where: { code: t.financial_year_code } });
        if (!fy) {
          const sy = parseInt(t.financial_year_code.split('-')[0], 10) || 2026;
          fy = await tx.financialYear.create({
            data: { code: t.financial_year_code, label: `FY ${t.financial_year_code}`, startDate: new Date(`${sy}-04-01T00:00:00Z`), endDate: new Date(`${sy + 1}-03-31T23:59:59Z`) }
          });
        }
        fyId = fy.id;
      }

      if (category === 'Sales' || category === 'Purchase') {
        const partyName = String(t.party_name || 'Unspecified Party').trim();
        let party = await tx.party.findUnique({ where: { companyId_name: { companyId: conn.company_id, name: partyName } } });
        if (!party) party = await tx.party.create({ data: { companyId: conn.company_id, name: partyName, partyType: category === 'Sales' ? 'Customer' : 'Supplier' } });

        const total = Number(t.total_amount || 0);
        const paid = t.received_amount ?? t.paid_amount ?? total;
        const pending = t.pending_amount ?? Math.max(0, total - Number(paid));
        const billDate = new Date(`${t.bill_date}T00:00:00Z`);
        const dueDate = t.due_date ? new Date(`${t.due_date}T00:00:00Z`) : billDate;
        const status = pending <= 0.5 ? 'Paid' : (dueDate < new Date() ? 'Overdue' : (Number(paid) > 0 ? 'Partial' : 'Pending'));

        const common = {
          companyId: conn.company_id,
          firmId: conn.firm_id || null,
          financialYearId: fyId,
          partyId: party.id,
          billNumber: String(t.bill_number),
          billDate,
          dueDate,
          partyName,
          qualityName: String(t.quality_name || 'Standard Textile'),
          quantity: Number(t.quantity || 0),
          unit: String(t.unit || 'Mtrs'),
          rate: Number(t.rate || 0),
          taxableAmount: Math.round(total / 1.05),
          gstAmount: Math.round(total - total / 1.05),
          totalAmount: total,
          pendingAmount: pending,
          status,
          sourceRowKey,
          isDeleted: false
        };

        if (category === 'Sales') {
          await tx.salesBill.create({ data: { ...common, receivedAmount: Number(paid) } });
        } else {
          await tx.purchaseBill.create({ data: { ...common, paidAmount: Number(paid) } });
        }
        imported++;
      } else if (category === 'Production') {
        const target = Number(t.target_qty || 0);
        const actual = Number(t.actual_qty || 0);
        await tx.productionEntry.create({
          data: {
            companyId: conn.company_id,
            firmId: conn.firm_id || null,
            financialYearId: fyId,
            logDate: new Date(`${t.log_date}T00:00:00Z`),
            machineCode: String(t.machine_code),
            machineType: String(t.machine_type || 'Loom'),
            qualityName: String(t.quality_name || 'Standard Fabric'),
            targetQty: target,
            actualQty: actual,
            unit: String(t.unit || 'Mtrs'),
            efficiencyPct: Number(t.efficiency_pct ?? (target > 0 ? ((actual / target) * 100).toFixed(1) : 0)),
            sourceRowKey,
            isDeleted: false
          }
        });
        imported++;
      }
    }
  });

  excelService.markDataUpdated();
  return { imported, failed, total: rawRows.length };
}

router.get('/browse', requireAuth, requireModuleAccess('excel', 'viewer'), (req, res) => {
  try {
    const defaultRoot = path.resolve(process.cwd(), '..');
    const targetPath = req.query.path || (fs.existsSync(defaultRoot) ? defaultRoot : process.cwd());
    res.json(excelService.listDirectoryEntries(targetPath));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/', requireAuth, requireModuleAccess('excel', 'viewer'), async (req, res) => {
  const db = getDb();
  const allowedIds = resolveAllowedCompanyIds(req, [], 'excel');
  const list = db.excelConnection ? await db.excelConnection.findMany() : [];
  const companies = await db.company.findMany();
  const compMap = Object.fromEntries(companies.map((c) => [c.id, c]));

  res.json(list
    .filter((e) => req.auth.isSuperAdmin || allowedIds.includes(e.company_id))
    .map((e) => ({ ...e, company_name: compMap[e.company_id]?.name || '' }))
  );
});

router.post('/inspect', requireAuth, requireModuleAccess('excel', 'editor'), async (req, res) => {
  try {
    const { filePath, worksheetName, category } = req.body || {};
    if (!filePath || !fs.existsSync(filePath)) return res.status(400).json({ error: 'Excel file not found.' });
    const info = await excelService.inspectExcelSource({ filePath, worksheetName });
    const cat = category || 'Sales';
    const destinationFields = CATEGORY_SCHEMAS[cat] || CATEGORY_SCHEMAS.Sales;
    const suggested = suggestMappingsForColumns(info.columns, cat);
    const suggestedMapping = Object.fromEntries(suggested.map((s) => [s.sourceColumn, s.targetField || '']));
    res.json({ ...info, destinationFields, suggestedMapping });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/upload-inspect', requireAuth, requireModuleAccess('excel', 'editor'), express.raw({ type: 'application/octet-stream', limit: '30mb' }), async (req, res) => {
  try {
    const rawName = String(req.query.filename || 'upload.xlsx').replace(/[^a-zA-Z0-9._\- ]/g, '_');
    const cat = String(req.query.category || 'Sales');
    if (!req.body || !req.body.length) return res.status(400).json({ error: 'Empty file uploaded.' });

    const uploadsDir = path.join(process.cwd(), 'data', 'uploads');
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    const savedPath = path.join(uploadsDir, `${Date.now()}_${rawName}`);
    fs.writeFileSync(savedPath, req.body);

    const info = await excelService.inspectExcelSource({ filePath: savedPath });
    const destinationFields = CATEGORY_SCHEMAS[cat] || CATEGORY_SCHEMAS.Sales;
    const suggested = suggestMappingsForColumns(info.columns, cat);
    const suggestedMapping = Object.fromEntries(suggested.map((s) => [s.sourceColumn, s.targetField || '']));
    res.json({ ...info, filePath: savedPath, destinationFields, suggestedMapping });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/', requireAuth, requireModuleAccess('excel', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const { company_id, firm_id, file_path, file_name, data_category, worksheets, selected_worksheet, column_mapping, auto_watch } = req.body || {};
    if (!company_id || !file_path) return res.status(400).json({ error: 'company_id and file_path required.' });
    if (!assertCompanyAccess(req, company_id, 'excel', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const sheets = await excelService.readWorkbookFromSource({ filePath: file_path });
    const ws = sheets.find((s) => s.name === selected_worksheet) || sheets[0];
    const table = excelService.extractSheetTable(ws.matrix);

    const conn = await db.excelConnection.create({
      data: {
        id: crypto.randomUUID(),
        company_id,
        firm_id: firm_id || null,
        file_path,
        file_name: file_name || path.basename(file_path),
        data_category: data_category || 'Sales',
        worksheets: worksheets || sheets.map((s) => s.name),
        selected_worksheet: ws.name,
        column_mapping: column_mapping || {},
        auto_watch: auto_watch !== false,
        status: 'Connected',
        last_sync_at: new Date().toISOString(),
        total_records: table.rows.length
      }
    });

    const result = await importExcelRowsToPrisma({ conn, rawRows: table.rows });
    res.status(201).json({ connection: conn, ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/:id/sync', requireAuth, requireModuleAccess('excel', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const conn = await db.excelConnection.findUnique({ where: { id: req.params.id } });
    if (!conn) return res.status(404).json({ error: 'Excel connection not found.' });
    if (!assertCompanyAccess(req, conn.company_id, 'excel', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const sheets = await excelService.readWorkbookFromSource({ filePath: conn.file_path });
    const ws = sheets.find((s) => s.name === conn.selected_worksheet) || sheets[0];
    const table = excelService.extractSheetTable(ws.matrix);
    const result = await importExcelRowsToPrisma({ conn, rawRows: table.rows });
    await db.excelConnection.update({ where: { id: conn.id }, data: { last_sync_at: new Date().toISOString(), total_records: table.rows.length } });
    res.json({ connection: conn, ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id', requireAuth, requireModuleAccess('excel', 'editor'), async (req, res) => {
  const db = getDb();
  const conn = await db.excelConnection.findUnique({ where: { id: req.params.id } });
  if (!conn) return res.status(404).json({ error: 'Not found.' });
  if (!assertCompanyAccess(req, conn.company_id, 'excel', 'editor')) return res.status(403).json({ error: 'Access denied.' });
  await db.excelConnection.delete({ where: { id: conn.id } });
  res.json({ ok: true });
});

module.exports = router;
