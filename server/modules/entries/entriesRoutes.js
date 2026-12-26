const express = require('express');
const router = express.Router();
const { getDb } = require('../../config/prisma');
const { requireAuth, requireModuleAccess, assertCompanyAccess } = require('../../middleware/auth');
const { deriveFinancialYear, markDataUpdated } = require('../../services/excelService');
const { GST_STATES } = require('../../services/gstService');

function computeGstSplit({ firm, partyGstin, partyState, gstAmount, gstRate }) {
  const gst = Number(gstAmount || 0);
  const firmCode = firm?.gstin ? String(firm.gstin).slice(0, 2) : null;
  const partyCode = partyGstin ? String(partyGstin).slice(0, 2) : null;
  const fState = (firm?.state || (firmCode ? GST_STATES[firmCode] : '') || '').toLowerCase();
  const pState = (partyState || (partyCode ? GST_STATES[partyCode] : '') || '').toLowerCase();
  const inter = (firmCode && partyCode && firmCode !== partyCode) || (fState && pState && fState !== pState);
  if (inter) {
    return { supplyType: 'InterState', cgstAmount: 0, sgstAmount: 0, igstAmount: gst, gstRate: Number(gstRate || 5) };
  }
  const half = Number((gst / 2).toFixed(2));
  return { supplyType: 'IntraState', cgstAmount: half, sgstAmount: Number((gst - half).toFixed(2)), igstAmount: 0, gstRate: Number(gstRate || 5) };
}

async function resolveFinancialYear(tx, dateStr) {
  const fyCode = deriveFinancialYear(dateStr);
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
  return fy;
}

async function resolveParty(tx, companyId, partyName, partyType, partyGstin, partyState) {
  const cleanName = String(partyName || '').trim();
  const key = cleanName.toLowerCase();
  const allParties = await tx.party.findMany({ where: { companyId } });
  let party = allParties.find((p) =>
    String(p.name || '').trim().toLowerCase() === key
    || (p.shortCode && String(p.shortCode).trim().toLowerCase() === key)
  );
  if (!party) {
    // Also check if party exists under parent Main Company
    const comp = await tx.company.findUnique({ where: { id: companyId } });
    if (comp?.parentCompanyId) {
      const parentParties = await tx.party.findMany({ where: { companyId: comp.parentCompanyId } });
      party = parentParties.find((p) =>
        String(p.name || '').trim().toLowerCase() === key
        || (p.shortCode && String(p.shortCode).trim().toLowerCase() === key)
      );
    }
  }
  const cleanGst = partyGstin ? String(partyGstin).trim().toUpperCase() : null;
  const derivedState = partyState || (cleanGst ? GST_STATES[cleanGst.slice(0, 2)] : null) || null;
  if (!party) {
    party = await tx.party.create({
      data: {
        companyId,
        name: cleanName,
        partyType,
        gstin: cleanGst,
        state: derivedState,
        stateCode: cleanGst ? cleanGst.slice(0, 2) : null,
        pan: cleanGst && cleanGst.length >= 12 ? cleanGst.slice(2, 12) : null
      }
    });
  } else if ((cleanGst && !party.gstin) || (derivedState && !party.state)) {
    party = await tx.party.update({
      where: { id: party.id },
      data: {
        gstin: party.gstin || cleanGst,
        state: party.state || derivedState,
        stateCode: party.stateCode || (cleanGst ? cleanGst.slice(0, 2) : null)
      }
    });
  }
  return party;
}

function resolveDueDateAndStatus({ billDate, dueDate, party, pending, partialAmt }) {
  const bDate = new Date(`${billDate}T00:00:00Z`);
  let dDate = dueDate ? new Date(`${dueDate}T00:00:00Z`) : null;
  if (!dDate) {
    const dueDays = Number(party?.dueDays ?? party?.creditDays ?? 0);
    dDate = new Date(bDate.getTime());
    if (dueDays > 0) dDate.setUTCDate(dDate.getUTCDate() + dueDays);
  }
  const status = pending <= 0.5 ? 'Paid' : (dDate < new Date() ? 'Overdue' : (partialAmt > 0 ? 'Partial' : 'Pending'));
  return { bDate, dDate, status };
}

async function resolveCompanyAndFirm(tx, companyId, firmId) {
  let cid = companyId || null;
  let fid = firmId || null;
  if (fid && !cid) {
    const f = await tx.firm.findUnique({ where: { id: fid } });
    if (f) cid = f.companyId;
  }
  return { cid, fid };
}

// 1. Add Purchase Entry
router.post('/purchase', requireAuth, requireModuleAccess('purchase', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const {
      companyId, firmId, billNumber, billDate, dueDate, partyName, partyGstin, partyState, hsnCode,
      qualityName, quantity, unit, rate, gstRate, taxableAmount, gstAmount, totalAmount, paidAmount
    } = req.body || {};

    const { cid, fid } = await resolveCompanyAndFirm(db, companyId, firmId);
    if (!cid) return res.status(400).json({ error: 'Company / Group is required.' });
    if (!assertCompanyAccess(req, cid, 'purchase', 'editor')) {
      return res.status(403).json({ error: 'No editor access for selected company.' });
    }
    if (!billNumber || !billDate || !partyName) {
      return res.status(400).json({ error: 'Bill number, bill date, and supplier name are required.' });
    }

    const qty = Number(quantity || 0);
    const unitRate = Number(rate || 0);
    const gstPct = gstRate !== undefined && gstRate !== '' ? Number(gstRate) : 5;
    const calcTaxable = taxableAmount !== undefined && taxableAmount !== '' ? Number(taxableAmount) : Math.round(qty * unitRate);
    const calcGst = gstAmount !== undefined && gstAmount !== '' ? Number(gstAmount) : Math.round((calcTaxable * gstPct) / 100);
    const calcTotal = totalAmount !== undefined && totalAmount !== '' && Number(totalAmount) > 0
      ? Number(totalAmount)
      : calcTaxable + calcGst;
    const paid = Number(paidAmount || 0);
    const pending = Math.max(0, calcTotal - paid);

    const created = await db.$transaction(async (tx) => {
      const fy = await resolveFinancialYear(tx, billDate);
      const party = await resolveParty(tx, cid, partyName, 'Supplier', partyGstin, partyState);
      const { bDate, dDate, status } = resolveDueDateAndStatus({ billDate, dueDate, party, pending, partialAmt: paid });
      const firm = fid ? await tx.firm.findUnique({ where: { id: fid } }) : null;
      const effGstin = partyGstin ? String(partyGstin).trim().toUpperCase() : (party.gstin || null);
      const effState = partyState || party.state || (effGstin ? GST_STATES[effGstin.slice(0, 2)] : null) || null;
      const split = computeGstSplit({ firm, partyGstin: effGstin, partyState: effState, gstAmount: calcGst, gstRate: gstPct });
      const bill = await tx.purchaseBill.create({
        data: {
          companyId: cid,
          firmId: fid || null,
          financialYearId: fy.id,
          partyId: party.id,
          billNumber: String(billNumber).trim(),
          billDate: bDate,
          dueDate: dDate,
          partyName: party.name,
          partyGstin: effGstin,
          partyState: effState,
          hsnCode: hsnCode || '5208',
          supplyType: split.supplyType,
          gstRate: split.gstRate,
          cgstAmount: split.cgstAmount,
          sgstAmount: split.sgstAmount,
          igstAmount: split.igstAmount,
          qualityName: String(qualityName || 'Standard Yarn/Grey').trim(),
          quantity: qty,
          unit: String(unit || 'Mtrs').trim(),
          rate: unitRate,
          taxableAmount: calcTaxable,
          gstAmount: calcGst,
          totalAmount: calcTotal,
          paidAmount: paid,
          pendingAmount: pending,
          status,
          isDeleted: false
        }
      });
      if (paid > 0) {
        await tx.payment.create({
          data: {
            companyId: cid,
            partyId: party.id,
            purchaseBillId: bill.id,
            paymentDate: bDate,
            paymentType: 'Payout',
            amount: paid,
            paymentMode: 'Bank Transfer',
            referenceNo: bill.billNumber,
            isDeleted: false
          }
        });
      }
      await tx.auditLog.create({
        data: {
          companyId: cid,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'CREATED_PURCHASE_BILL',
          resource: bill.billNumber,
          details: `Supplier: ${bill.partyName}, Total: ₹${calcTotal}`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });
      return bill;
    });

    markDataUpdated();
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/purchase/:id', requireAuth, requireModuleAccess('purchase', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const bill = await db.purchaseBill.findUnique({ where: { id: req.params.id } });
    if (!bill) return res.status(404).json({ error: 'Purchase bill not found.' });
    if (!assertCompanyAccess(req, bill.companyId, 'purchase', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const total = Number(bill.totalAmount || 0);
    const nextPaid = req.body.paidAmount !== undefined ? Math.min(total, Number(req.body.paidAmount)) : Number(bill.paidAmount || 0);
    const nextPending = Math.max(0, total - nextPaid);
    const due = bill.dueDate ? new Date(bill.dueDate) : new Date(bill.billDate);
    const status = nextPending <= 0.5 ? 'Paid' : (due < new Date() ? 'Overdue' : (nextPaid > 0 ? 'Partial' : 'Pending'));

    const updated = await db.purchaseBill.update({
      where: { id: bill.id },
      data: { paidAmount: nextPaid, pendingAmount: nextPending, status }
    });
    markDataUpdated();
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/purchase/:id', requireAuth, requireModuleAccess('purchase', 'editor'), async (req, res) => {
  const db = getDb();
  const bill = await db.purchaseBill.findUnique({ where: { id: req.params.id } });
  if (!bill) return res.status(404).json({ error: 'Not found.' });
  if (!assertCompanyAccess(req, bill.companyId, 'purchase', 'editor')) return res.status(403).json({ error: 'Access denied.' });
  await db.purchaseBill.update({ where: { id: bill.id }, data: { isDeleted: true } });
  markDataUpdated();
  res.json({ ok: true });
});

// 2. Add Sales Entry
router.post('/sales', requireAuth, requireModuleAccess('sales', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const {
      companyId, firmId, billNumber, billDate, dueDate, partyName, partyGstin, partyState, hsnCode,
      qualityName, quantity, unit, rate, gstRate, taxableAmount, gstAmount, totalAmount, receivedAmount
    } = req.body || {};

    const { cid, fid } = await resolveCompanyAndFirm(db, companyId, firmId);
    if (!cid) return res.status(400).json({ error: 'Company / Group is required.' });
    if (!assertCompanyAccess(req, cid, 'sales', 'editor')) {
      return res.status(403).json({ error: 'No editor access for selected company.' });
    }
    if (!billNumber || !billDate || !partyName) {
      return res.status(400).json({ error: 'Invoice number, date, and customer name are required.' });
    }

    const qty = Number(quantity || 0);
    const unitRate = Number(rate || 0);
    const gstPct = gstRate !== undefined && gstRate !== '' ? Number(gstRate) : 5;
    const calcTaxable = taxableAmount !== undefined && taxableAmount !== '' ? Number(taxableAmount) : Math.round(qty * unitRate);
    const calcGst = gstAmount !== undefined && gstAmount !== '' ? Number(gstAmount) : Math.round((calcTaxable * gstPct) / 100);
    const calcTotal = totalAmount !== undefined && totalAmount !== '' && Number(totalAmount) > 0
      ? Number(totalAmount)
      : calcTaxable + calcGst;
    const received = Number(receivedAmount || 0);
    const pending = Math.max(0, calcTotal - received);

    const created = await db.$transaction(async (tx) => {
      const fy = await resolveFinancialYear(tx, billDate);
      const party = await resolveParty(tx, cid, partyName, 'Customer', partyGstin, partyState);
      const { bDate, dDate, status } = resolveDueDateAndStatus({ billDate, dueDate, party, pending, partialAmt: received });
      const firm = fid ? await tx.firm.findUnique({ where: { id: fid } }) : null;
      const effGstin = partyGstin ? String(partyGstin).trim().toUpperCase() : (party.gstin || null);
      const effState = partyState || party.state || (effGstin ? GST_STATES[effGstin.slice(0, 2)] : null) || null;
      const split = computeGstSplit({ firm, partyGstin: effGstin, partyState: effState, gstAmount: calcGst, gstRate: gstPct });
      const bill = await tx.salesBill.create({
        data: {
          companyId: cid,
          firmId: fid || null,
          financialYearId: fy.id,
          partyId: party.id,
          billNumber: String(billNumber).trim(),
          billDate: bDate,
          dueDate: dDate,
          partyName: party.name,
          partyGstin: effGstin,
          partyState: effState,
          hsnCode: hsnCode || '5407',
          supplyType: split.supplyType,
          gstRate: split.gstRate,
          cgstAmount: split.cgstAmount,
          sgstAmount: split.sgstAmount,
          igstAmount: split.igstAmount,
          qualityName: String(qualityName || 'Standard Fabric').trim(),
          quantity: qty,
          unit: String(unit || 'Mtrs').trim(),
          rate: unitRate,
          taxableAmount: calcTaxable,
          gstAmount: calcGst,
          totalAmount: calcTotal,
          receivedAmount: received,
          pendingAmount: pending,
          status,
          isDeleted: false
        }
      });
      if (received > 0) {
        await tx.payment.create({
          data: {
            companyId: cid,
            partyId: party.id,
            salesBillId: bill.id,
            paymentDate: bDate,
            paymentType: 'Receipt',
            amount: received,
            paymentMode: 'NEFT/RTGS',
            referenceNo: bill.billNumber,
            isDeleted: false
          }
        });
      }
      await tx.auditLog.create({
        data: {
          companyId: cid,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'CREATED_SALES_INVOICE',
          resource: bill.billNumber,
          details: `Customer: ${bill.partyName}, Total: ₹${calcTotal}`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });
      return bill;
    });

    markDataUpdated();
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/sales/:id', requireAuth, requireModuleAccess('sales', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const bill = await db.salesBill.findUnique({ where: { id: req.params.id } });
    if (!bill) return res.status(404).json({ error: 'Sales invoice not found.' });
    if (!assertCompanyAccess(req, bill.companyId, 'sales', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const total = Number(bill.totalAmount || 0);
    const nextReceived = req.body.receivedAmount !== undefined ? Math.min(total, Number(req.body.receivedAmount)) : Number(bill.receivedAmount || 0);
    const nextPending = Math.max(0, total - nextReceived);
    const due = bill.dueDate ? new Date(bill.dueDate) : new Date(bill.billDate);
    const status = nextPending <= 0.5 ? 'Paid' : (due < new Date() ? 'Overdue' : (nextReceived > 0 ? 'Partial' : 'Pending'));

    const updated = await db.salesBill.update({
      where: { id: bill.id },
      data: { receivedAmount: nextReceived, pendingAmount: nextPending, status }
    });
    markDataUpdated();
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/sales/:id', requireAuth, requireModuleAccess('sales', 'editor'), async (req, res) => {
  const db = getDb();
  const bill = await db.salesBill.findUnique({ where: { id: req.params.id } });
  if (!bill) return res.status(404).json({ error: 'Not found.' });
  if (!assertCompanyAccess(req, bill.companyId, 'sales', 'editor')) return res.status(403).json({ error: 'Access denied.' });
  await db.salesBill.update({ where: { id: bill.id }, data: { isDeleted: true } });
  markDataUpdated();
  res.json({ ok: true });
});

// 3. Add Production Entry
router.post('/production', requireAuth, requireModuleAccess('production', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const {
      companyId, firmId, logDate, machineCode, machineType,
      qualityName, targetQty, actualQty, unit, shift
    } = req.body || {};

    const { cid, fid } = await resolveCompanyAndFirm(db, companyId, firmId);
    if (!cid) return res.status(400).json({ error: 'Company / Group is required.' });
    if (!assertCompanyAccess(req, cid, 'production', 'editor')) {
      return res.status(403).json({ error: 'No editor access for selected company.' });
    }
    if (!logDate || !machineCode || !qualityName) {
      return res.status(400).json({ error: 'Date, machine code, and quality name are required.' });
    }

    const target = Number(targetQty || 0);
    const actual = Number(actualQty || 0);
    const eff = target > 0 ? Number(((actual / target) * 100).toFixed(2)) : 0;

    const created = await db.$transaction(async (tx) => {
      const fy = await resolveFinancialYear(tx, logDate);
      const entry = await tx.productionEntry.create({
        data: {
          companyId: cid,
          firmId: fid || null,
          financialYearId: fy.id,
          logDate: new Date(`${logDate}T00:00:00Z`),
          machineCode: String(machineCode).trim().toUpperCase(),
          machineType: String(machineType || 'Airjet Loom').trim(),
          qualityName: String(qualityName).trim(),
          targetQty: target,
          actualQty: actual,
          unit: String(unit || 'Mtrs').trim(),
          efficiencyPct: eff,
          shift: String(shift || 'Day/Night').trim(),
          isDeleted: false
        }
      });
      await tx.auditLog.create({
        data: {
          companyId: cid,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'CREATED_PRODUCTION_ENTRY',
          resource: entry.machineCode,
          details: `${entry.qualityName}: ${actual} / ${target} ${entry.unit} (${eff}%)`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });
      return entry;
    });

    markDataUpdated();
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/production/:id', requireAuth, requireModuleAccess('production', 'editor'), async (req, res) => {
  const db = getDb();
  const entry = await db.productionEntry.findUnique({ where: { id: req.params.id } });
  if (!entry) return res.status(404).json({ error: 'Not found.' });
  if (!assertCompanyAccess(req, entry.companyId, 'production', 'editor')) return res.status(403).json({ error: 'Access denied.' });
  await db.productionEntry.update({ where: { id: entry.id }, data: { isDeleted: true } });
  markDataUpdated();
  res.json({ ok: true });
});

module.exports = router;
