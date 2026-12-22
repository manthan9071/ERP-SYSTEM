const crypto = require('crypto');
const { getDb } = require('../../config/prisma');
const {
  fetchSpreadsheetMetadataAndRows,
  transformAndValidateRows
} = require('../googleSheets/sheetsApiService');

function computeRowHash(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function buildSourceRowId(rawRow, transformed, rowNumber, compositeKeyCols = []) {
  if (Array.isArray(compositeKeyCols) && compositeKeyCols.length > 0) {
    const parts = compositeKeyCols.map((c) => String(rawRow[c] ?? '').trim()).filter(Boolean);
    if (parts.length > 0) return parts.join('::');
  }
  if (transformed.bill_number && transformed.bill_date) {
    return `${transformed.bill_number}::${transformed.bill_date}`;
  }
  if (transformed.machine_code && transformed.log_date) {
    return `${transformed.machine_code}::${transformed.log_date}::${transformed.quality_name || ''}`;
  }
  if (transformed.emp_code && transformed.payroll_month) {
    return `${transformed.emp_code}::${transformed.payroll_month}`;
  }
  if (transformed.payment_date && transformed.party_name && transformed.amount) {
    return `${transformed.payment_date}::${transformed.party_name}::${transformed.amount}::${transformed.reference_no || rowNumber}`;
  }
  return `row_${rowNumber}`;
}

async function resolveFinancialYearId(tx, fyCode) {
  if (!fyCode) return null;
  let fy = await tx.financialYear.findUnique({ where: { code: fyCode } });
  if (!fy) {
    const startYear = parseInt(fyCode.split('-')[0], 10) || 2026;
    fy = await tx.financialYear.create({
      data: {
        code: fyCode,
        label: `FY ${fyCode}`,
        startDate: new Date(`${startYear}-04-01T00:00:00Z`),
        endDate: new Date(`${startYear + 1}-03-31T23:59:59Z`),
        isDefault: false,
        status: 'Active'
      }
    });
  }
  return fy.id;
}

async function resolvePartyId(tx, companyId, partyName, partyType = 'Both') {
  if (!partyName) return null;
  const cleanName = String(partyName).trim();
  const existing = await tx.party.findUnique({
    where: { companyId_name: { companyId, name: cleanName } }
  });
  if (existing) return existing.id;
  const created = await tx.party.create({
    data: { companyId, name: cleanName, partyType }
  });
  return created.id;
}

async function upsertBusinessTarget(tx, {
  category,
  companyId,
  firmId,
  transformed,
  sourceRowKey,
  existingTargetId
}) {
  const fyId = await resolveFinancialYearId(tx, transformed.financial_year_code);

  if (category === 'Purchase') {
    const partyId = await resolvePartyId(tx, companyId, transformed.party_name, 'Supplier');
    const total = Number(transformed.total_amount || 0);
    const paid = transformed.paid_amount !== undefined && transformed.paid_amount !== null ? Number(transformed.paid_amount) : total;
    const pending = transformed.pending_amount !== undefined && transformed.pending_amount !== null
      ? Number(transformed.pending_amount)
      : Math.max(0, total - paid);
    const billDate = new Date(`${transformed.bill_date}T00:00:00Z`);
    const dueDate = transformed.due_date ? new Date(`${transformed.due_date}T00:00:00Z`) : billDate;
    const status = pending <= 0.5 ? 'Paid' : (dueDate < new Date() ? 'Overdue' : (paid > 0 ? 'Partial' : 'Pending'));

    const payload = {
      companyId,
      firmId: firmId || null,
      financialYearId: fyId,
      partyId,
      billNumber: String(transformed.bill_number),
      billDate,
      dueDate,
      partyName: String(transformed.party_name),
      qualityName: String(transformed.quality_name || 'Standard Yarn/Grey'),
      quantity: Number(transformed.quantity || 0),
      unit: String(transformed.unit || 'Mtrs'),
      rate: Number(transformed.rate || 0),
      taxableAmount: Math.round(total / 1.05),
      gstAmount: Math.round(total - total / 1.05),
      totalAmount: total,
      paidAmount: paid,
      pendingAmount: pending,
      status,
      sourceRowKey,
      isDeleted: false
    };

    if (existingTargetId) {
      const rec = await tx.purchaseBill.update({ where: { id: existingTargetId }, data: payload });
      return { table: 'purchase_bills', id: rec.id };
    }
    const rec = await tx.purchaseBill.create({ data: payload });
    return { table: 'purchase_bills', id: rec.id };
  }

  if (category === 'Sales') {
    const partyId = await resolvePartyId(tx, companyId, transformed.party_name, 'Customer');
    const total = Number(transformed.total_amount || 0);
    const received = transformed.received_amount !== undefined && transformed.received_amount !== null ? Number(transformed.received_amount) : total;
    const pending = transformed.pending_amount !== undefined && transformed.pending_amount !== null
      ? Number(transformed.pending_amount)
      : Math.max(0, total - received);
    const billDate = new Date(`${transformed.bill_date}T00:00:00Z`);
    const dueDate = transformed.due_date ? new Date(`${transformed.due_date}T00:00:00Z`) : billDate;
    const status = pending <= 0.5 ? 'Paid' : (dueDate < new Date() ? 'Overdue' : (received > 0 ? 'Partial' : 'Pending'));

    const payload = {
      companyId,
      firmId: firmId || null,
      financialYearId: fyId,
      partyId,
      billNumber: String(transformed.bill_number),
      billDate,
      dueDate,
      partyName: String(transformed.party_name),
      qualityName: String(transformed.quality_name || 'Standard Fabric'),
      quantity: Number(transformed.quantity || 0),
      unit: String(transformed.unit || 'Mtrs'),
      rate: Number(transformed.rate || 0),
      taxableAmount: Math.round(total / 1.05),
      gstAmount: Math.round(total - total / 1.05),
      totalAmount: total,
      receivedAmount: received,
      pendingAmount: pending,
      status,
      sourceRowKey,
      isDeleted: false
    };

    if (existingTargetId) {
      const rec = await tx.salesBill.update({ where: { id: existingTargetId }, data: payload });
      return { table: 'sales_bills', id: rec.id };
    }
    const rec = await tx.salesBill.create({ data: payload });
    return { table: 'sales_bills', id: rec.id };
  }

  if (category === 'Payments') {
    const partyId = await resolvePartyId(tx, companyId, transformed.party_name, 'Both');
    const payload = {
      companyId,
      partyId,
      paymentDate: new Date(`${transformed.payment_date}T00:00:00Z`),
      paymentType: String(transformed.payment_type || 'Receipt'),
      amount: Number(transformed.amount || 0),
      paymentMode: String(transformed.payment_mode || 'NEFT/RTGS'),
      referenceNo: transformed.reference_no ? String(transformed.reference_no) : null,
      sourceRowKey,
      isDeleted: false
    };
    if (existingTargetId) {
      const rec = await tx.payment.update({ where: { id: existingTargetId }, data: payload });
      return { table: 'payments', id: rec.id };
    }
    const rec = await tx.payment.create({ data: payload });
    return { table: 'payments', id: rec.id };
  }

  if (category === 'Production') {
    const target = Number(transformed.target_qty || 0);
    const actual = Number(transformed.actual_qty || 0);
    const eff = transformed.efficiency_pct !== undefined && transformed.efficiency_pct !== null
      ? Number(transformed.efficiency_pct)
      : (target > 0 ? Number(((actual / target) * 100).toFixed(2)) : 0);

    const payload = {
      companyId,
      firmId: firmId || null,
      financialYearId: fyId,
      logDate: new Date(`${transformed.log_date}T00:00:00Z`),
      machineCode: String(transformed.machine_code),
      machineType: String(transformed.machine_type || 'Loom'),
      qualityName: String(transformed.quality_name || 'Standard Fabric'),
      targetQty: target,
      actualQty: actual,
      unit: String(transformed.unit || 'Mtrs'),
      efficiencyPct: eff,
      shift: 'Day/Night',
      sourceRowKey,
      isDeleted: false
    };
    if (existingTargetId) {
      const rec = await tx.productionEntry.update({ where: { id: existingTargetId }, data: payload });
      return { table: 'production_entries', id: rec.id };
    }
    const rec = await tx.productionEntry.create({ data: payload });
    return { table: 'production_entries', id: rec.id };
  }

  if (category === 'Payroll') {
    const empCode = String(transformed.emp_code);
    let emp = await tx.employee.findUnique({ where: { companyId_empCode: { companyId, empCode } } });
    if (!emp) {
      emp = await tx.employee.create({
        data: {
          companyId,
          firmId: firmId || null,
          empCode,
          name: String(transformed.employee_name),
          department: String(transformed.department || 'General'),
          baseSalary: Number(transformed.gross_salary || 0),
          status: 'Active'
        }
      });
    }
    const gross = Number(transformed.gross_salary || 0);
    const ded = Number(transformed.deductions || 0);
    const net = Number(transformed.net_salary ?? Math.max(0, gross - ded));
    const paid = Number(transformed.paid_amount ?? net);
    const pending = Math.max(0, net - paid);
    const payload = {
      companyId,
      employeeId: emp.id,
      financialYearId: fyId,
      payrollMonth: String(transformed.payroll_month),
      grossSalary: gross,
      deductions: ded,
      netSalary: net,
      paidAmount: paid,
      pendingAmount: pending,
      status: pending <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending'),
      sourceRowKey,
      isDeleted: false
    };
    if (existingTargetId) {
      const rec = await tx.payrollEntry.update({ where: { id: existingTargetId }, data: payload });
      return { table: 'payroll_entries', id: rec.id };
    }
    const rec = await tx.payrollEntry.create({ data: payload });
    return { table: 'payroll_entries', id: rec.id };
  }

  throw new Error(`Unsupported data category: ${category}`);
}

async function softDeleteTargetRecord(tx, targetTable, targetRecordId) {
  if (!targetRecordId) return;
  try {
    if (targetTable === 'purchase_bills') await tx.purchaseBill.update({ where: { id: targetRecordId }, data: { isDeleted: true } });
    else if (targetTable === 'sales_bills') await tx.salesBill.update({ where: { id: targetRecordId }, data: { isDeleted: true } });
    else if (targetTable === 'payments') await tx.payment.update({ where: { id: targetRecordId }, data: { isDeleted: true } });
    else if (targetTable === 'production_entries') await tx.productionEntry.update({ where: { id: targetRecordId }, data: { isDeleted: true } });
    else if (targetTable === 'payroll_entries') await tx.payrollEntry.update({ where: { id: targetRecordId }, data: { isDeleted: true } });
  } catch {}
}

async function executeSyncJob(syncJobId) {
  const db = getDb();
  const job = await db.syncJob.findUnique({ where: { id: syncJobId } });
  if (!job) throw new Error(`SyncJob ${syncJobId} not found`);

  const source = await db.googleDataSource.findUnique({ where: { id: job.dataSourceId } });
  if (!source) throw new Error('GoogleDataSource not found');

  await db.syncJob.update({
    where: { id: job.id },
    data: { status: 'Running', startedAt: new Date() }
  });
  await db.googleDataSource.update({
    where: { id: source.id },
    data: { status: 'Syncing' }
  });

  let total = 0;
  let countNew = 0;
  let countUpdated = 0;
  let countDeleted = 0;
  let countFailed = 0;
  const logsToWrite = [];

  try {
    const worksheets = await db.worksheet.findMany({
      where: { dataSourceId: source.id, isSelected: true }
    });

    if (worksheets.length === 0) {
      throw new Error('No selected worksheets configured on this data source.');
    }

    for (const ws of worksheets) {
      const mappings = await db.columnMapping.findMany({ where: { worksheetId: ws.id } });
      if (mappings.filter((m) => !m.isIgnored && m.targetField).length === 0) {
        logsToWrite.push({
          level: 'WARN',
          message: `Skipped worksheet "${ws.name}" — no mapped columns configured.`
        });
        continue;
      }

      const fetched = await fetchSpreadsheetMetadataAndRows({
        spreadsheetUrl: source.spreadsheetUrl,
        worksheetName: ws.name,
        headerRowIndex: ws.headerRowIndex || 1,
        authMethod: source.authMethod,
        encryptedCredentials: source.encryptedCredentials
      });

      const validatedRows = transformAndValidateRows(fetched.rows, mappings, ws.dataCategory || source.dataCategory);
      total += validatedRows.length;

      // Run inside DB transaction for atomicity per worksheet
      await db.$transaction(async (tx) => {
        const existingSourceRecords = await tx.sourceRecord.findMany({
          where: { worksheetId: ws.id }
        });
        const existingByKey = new Map(existingSourceRecords.map((r) => [r.sourceRowId, r]));
        const seenKeysInRun = new Set();

        for (const item of validatedRows) {
          if (!item.valid) {
            countFailed++;
            logsToWrite.push({
              level: 'ERROR',
              rowNumber: item.rowNumber,
              message: `Validation error in "${ws.name}": ${item.errors.join(', ')}`,
              rawPayload: item.raw
            });
            continue;
          }

          const sourceRowId = buildSourceRowId(
            item.raw,
            item.transformed,
            item.rowNumber,
            ws.compositeKeyCols
          );

          if (seenKeysInRun.has(sourceRowId)) {
            logsToWrite.push({
              level: 'WARN',
              rowNumber: item.rowNumber,
              sourceKey: sourceRowId,
              message: `Duplicate source key "${sourceRowId}" skipped in "${ws.name}"`
            });
            continue;
          }
          seenKeysInRun.add(sourceRowId);

          const rowHash = computeRowHash(item.transformed);
          const prev = existingByKey.get(sourceRowId);

          if (prev && prev.rowHash === rowHash && prev.status === 'active') {
            // Unchanged row — only update lastSeenAt
            await tx.sourceRecord.update({
              where: { id: prev.id },
              data: { lastSeenAt: new Date(), rowNumber: item.rowNumber }
            });
            continue;
          }

          const targetRes = await upsertBusinessTarget(tx, {
            category: ws.dataCategory || source.dataCategory,
            companyId: source.companyId,
            firmId: source.firmId,
            transformed: item.transformed,
            sourceRowKey: sourceRowId,
            existingTargetId: prev?.targetRecordId || null
          });

          await tx.sourceRecord.upsert({
            where: { worksheetId_sourceRowId: { worksheetId: ws.id, sourceRowId } },
            create: {
              dataSourceId: source.id,
              worksheetId: ws.id,
              companyId: source.companyId,
              sourceRowId,
              rowNumber: item.rowNumber,
              rowHash,
              rawData: item.raw,
              targetTable: targetRes.table,
              targetRecordId: targetRes.id,
              status: 'active',
              lastSeenAt: new Date()
            },
            update: {
              rowNumber: item.rowNumber,
              rowHash,
              rawData: item.raw,
              targetTable: targetRes.table,
              targetRecordId: targetRes.id,
              status: 'active',
              lastSeenAt: new Date()
            }
          });

          if (prev) countUpdated++;
          else countNew++;
        }

        // Handle deleted source records safely (only on full snapshot pull)
        for (const prev of existingSourceRecords) {
          if (prev.status === 'active' && !seenKeysInRun.has(prev.sourceRowId)) {
            await tx.sourceRecord.update({
              where: { id: prev.id },
              data: { status: 'deleted' }
            });
            await softDeleteTargetRecord(tx, prev.targetTable, prev.targetRecordId);
            countDeleted++;
            logsToWrite.push({
              level: 'INFO',
              sourceKey: prev.sourceRowId,
              message: `Source row "${prev.sourceRowId}" removed from "${ws.name}" — marked deleted.`
            });
          }
        }

        await tx.worksheet.update({
          where: { id: ws.id },
          data: { rowCount: validatedRows.length }
        });
      });
    }

    const now = new Date();
    const intervalMs = (source.syncIntervalMinutes || 10) * 60 * 1000;
    await db.googleDataSource.update({
      where: { id: source.id },
      data: {
        status: 'Connected',
        lastSyncAt: now,
        nextSyncAt: source.autoSync ? new Date(now.getTime() + intervalMs) : null
      }
    });

    await db.syncJob.update({
      where: { id: job.id },
      data: {
        status: 'Completed',
        recordsTotal: total,
        recordsNew: countNew,
        recordsUpdated: countUpdated,
        recordsDeleted: countDeleted,
        recordsFailed: countFailed,
        completedAt: now
      }
    });

    logsToWrite.unshift({
      level: 'INFO',
      message: `Sync completed: ${countNew} new, ${countUpdated} updated, ${countDeleted} deleted, ${countFailed} failed out of ${total} rows.`
    });

    for (const l of logsToWrite) {
      await db.syncLog.create({
        data: {
          syncJobId: job.id,
          dataSourceId: source.id,
          companyId: source.companyId,
          level: l.level || 'INFO',
          rowNumber: l.rowNumber || null,
          sourceKey: l.sourceKey || null,
          message: l.message,
          rawPayload: l.rawPayload || null
        }
      });
    }

    return { total, countNew, countUpdated, countDeleted, countFailed };
  } catch (err) {
    await db.googleDataSource.update({
      where: { id: source.id },
      data: { status: 'Failed' }
    });
    await db.syncJob.update({
      where: { id: job.id },
      data: {
        status: 'Failed',
        completedAt: new Date(),
        errorMessage: err.message
      }
    });
    await db.syncLog.create({
      data: {
        syncJobId: job.id,
        dataSourceId: source.id,
        companyId: source.companyId,
        level: 'ERROR',
        message: `Sync failed: ${err.message}`
      }
    });
    throw err;
  }
}

module.exports = { executeSyncJob, computeRowHash, buildSourceRowId };
