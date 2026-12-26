const express = require('express');
const router = express.Router();
const { getDb } = require('../../config/prisma');
const { requireAuth, requireModuleAccess, assertCompanyAccess } = require('../../middleware/auth');
const analytics = require('../analytics/analyticsService');
const { GST_STATES } = require('../../services/gstService');
const { deriveFinancialYear, markDataUpdated } = require('../../services/excelService');
const { exportRowsToExcel } = require('../../services/exportService');

function toDateStr(d) {
  if (!d) return '';
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}

function splitGstAmounts({ firm, partyGstin, partyState, gstAmount, gstRate }) {
  const gst = Number(gstAmount || 0);
  const firmStateCode = firm?.gstin ? String(firm.gstin).slice(0, 2) : null;
  const partyStateCode = partyGstin ? String(partyGstin).slice(0, 2) : null;
  const fState = (firm?.state || (firmStateCode ? GST_STATES[firmStateCode] : '') || '').toLowerCase();
  const pState = (partyState || (partyStateCode ? GST_STATES[partyStateCode] : '') || '').toLowerCase();

  const isInterState = (firmStateCode && partyStateCode && firmStateCode !== partyStateCode) ||
    (fState && pState && fState !== pState);

  if (isInterState) {
    return { supplyType: 'InterState', cgstAmount: 0, sgstAmount: 0, igstAmount: gst, gstRate: Number(gstRate || 5) };
  }
  const half = Number((gst / 2).toFixed(2));
  return { supplyType: 'IntraState', cgstAmount: half, sgstAmount: Number((gst - half).toFixed(2)), igstAmount: 0, gstRate: Number(gstRate || 5) };
}

function derivePartyTypeFromHead(head, explicitType) {
  if (explicitType && ['Customer', 'Supplier', 'Both'].includes(explicitType)) return explicitType;
  const h = String(head || '').toLowerCase();
  if (h.includes('debtor') || h.includes('customer')) return 'Customer';
  if (h.includes('creditor') || h.includes('supplier') || h.includes('vendor')) return 'Supplier';
  return 'Both';
}

function normalizePartyPayload(body = {}) {
  const cleanGstin = body.gstin ? String(body.gstin).trim().toUpperCase() : null;
  const derivedStateCode = body.stateCode
    ? String(body.stateCode).trim()
    : (cleanGstin && cleanGstin.length >= 2 ? cleanGstin.slice(0, 2) : null);
  const derivedState = body.state
    ? String(body.state).trim()
    : (derivedStateCode ? GST_STATES[derivedStateCode] || null : null);
  const derivedPan = body.pan
    ? String(body.pan).trim().toUpperCase()
    : (cleanGstin && cleanGstin.length >= 12 ? cleanGstin.slice(2, 12) : null);
  const name = String(body.name || '').trim();
  const dueDaysNum = body.dueDays !== undefined && body.dueDays !== ''
    ? Number(body.dueDays)
    : (body.creditDays !== undefined && body.creditDays !== '' ? Number(body.creditDays) : 45);
  const mobile = body.mobile || body.contactPhone || null;
  const head = body.head || (body.partyType === 'Customer'
    ? 'Sundry Debtors (Customer)'
    : body.partyType === 'Supplier'
      ? 'Sundry Creditors (Supplier)'
      : 'Both (Debtor & Creditor)');

  return {
    name,
    shortCode: body.shortCode ? String(body.shortCode).trim().toUpperCase() : null,
    printName: body.printName ? String(body.printName).trim() : name,
    head,
    partyType: derivePartyTypeFromHead(head, body.partyType),
    gstin: cleanGstin,
    pan: derivedPan,
    address: body.address ? String(body.address).trim() : null,
    pincode: body.pincode ? String(body.pincode).trim() : null,
    city: body.city ? String(body.city).trim() : null,
    stateCode: derivedStateCode,
    state: derivedState,
    dueDays: dueDaysNum,
    creditDays: dueDaysNum,
    broker: body.broker ? String(body.broker).trim() : null,
    tdsRate: Number(body.tdsRate || 0),
    interestRate: Number(body.interestRate || 15),
    openingBalance: Number(body.openingBalance || 0),
    openingType: body.openingType === 'Cr' ? 'Cr' : 'Dr',
    whatsapp: body.whatsapp ? String(body.whatsapp).trim() : null,
    mobile: mobile ? String(mobile).trim() : null,
    contactPhone: mobile ? String(mobile).trim() : null,
    email: body.email ? String(body.email).trim() : null,
    partyGroup: body.partyGroup ? String(body.partyGroup).trim() : null,
    subGroup: body.subGroup ? String(body.subGroup).trim() : null,
    bankName: body.bankName ? String(body.bankName).trim() : null,
    bankBranch: body.bankBranch ? String(body.bankBranch).trim() : null,
    bankIfsc: body.bankIfsc ? String(body.bankIfsc).trim().toUpperCase() : null,
    bankAccountNo: body.bankAccountNo ? String(body.bankAccountNo).trim() : null,
    bankUpiId: body.bankUpiId ? String(body.bankUpiId).trim() : null,
    msmeRegNo: body.msmeRegNo ? String(body.msmeRegNo).trim().toUpperCase() : null,
    msmeType: body.msmeType ? String(body.msmeType).trim() : null,
    msmeActivity: body.msmeActivity ? String(body.msmeActivity).trim() : null,
    remark: body.remark ? String(body.remark).trim() : null
  };
}

function formatPartyRecord(p, compMap = {}) {
  const due = Number(p.dueDays ?? p.creditDays ?? 45);
  return {
    ...p,
    companyName: compMap[p.companyId]?.name || '',
    shortCode: p.shortCode || '',
    printName: p.printName || p.name,
    head: p.head || (p.partyType === 'Customer'
      ? 'Sundry Debtors (Customer)'
      : p.partyType === 'Supplier'
        ? 'Sundry Creditors (Supplier)'
        : 'Both (Debtor & Creditor)'),
    dueDays: due,
    creditDays: due,
    tdsRate: Number(p.tdsRate || 0),
    interestRate: Number(p.interestRate || 15),
    openingBalance: Number(p.openingBalance || 0),
    openingType: p.openingType || 'Dr',
    mobile: p.mobile || p.contactPhone || '',
    stateCode: p.stateCode || (p.gstin ? String(p.gstin).slice(0, 2) : '')
  };
}

function requireAnyPartyReader(req, res, next) {
  if (
    req.auth?.isMainAdmin
    || req.auth?.isSuperAdmin
    || ['ledger', 'purchase', 'sales', 'vouchers', 'outstanding'].some((m) => req.auth?.hasModuleAccess?.(m, 'viewer'))
  ) {
    return next();
  }
  return res.status(403).json({ error: 'Access denied to Party Master.' });
}

// 1. PARTY MASTER
router.get('/parties', requireAuth, requireAnyPartyReader, async (req, res) => {
  const filters = analytics.parseFilters(req.query, req.auth, 'ledger');
  const ds = await analytics.loadBaseDatasets(filters, req.auth);
  const q = String(req.query.q || '').trim().toLowerCase();

  const parties = ds.parties.filter((p) => {
    if (filters.companyIds.length > 0 && !filters.companyIds.includes(p.companyId)) return false;
    if (q) {
      const hay = `${p.name} ${p.shortCode || ''} ${p.printName || ''} ${p.gstin || ''} ${p.city || ''} ${p.mobile || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).map((p) => formatPartyRecord(p, ds.compMap))
    .sort((a, b) => a.name.localeCompare(b.name));

  res.json(parties);
});

router.post('/parties', requireAuth, requireModuleAccess('ledger', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const { companyId } = req.body || {};
    const fields = normalizePartyPayload(req.body);
    if (!companyId || !fields.name) return res.status(400).json({ error: 'Company and Party Name are required.' });
    if (!assertCompanyAccess(req, companyId, 'ledger', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const rec = await db.party.upsert({
      where: { companyId_name: { companyId, name: fields.name } },
      create: { companyId, ...fields },
      update: fields
    });
    res.status(201).json(formatPartyRecord(rec));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/parties/:id', requireAuth, requireModuleAccess('ledger', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const existing = await db.party.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Party not found.' });
    if (!assertCompanyAccess(req, existing.companyId, 'ledger', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const nextCid = req.body?.companyId || existing.companyId;
    if (nextCid !== existing.companyId && !assertCompanyAccess(req, nextCid, 'ledger', 'editor')) {
      return res.status(403).json({ error: 'Access denied to target company.' });
    }

    const fields = normalizePartyPayload({ ...existing, ...req.body });
    if (!fields.name) return res.status(400).json({ error: 'Party Name is required.' });

    const updated = await db.party.update({
      where: { id: existing.id },
      data: { companyId: nextCid, ...fields }
    });
    res.json(formatPartyRecord(updated));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/parties/:id', requireAuth, requireModuleAccess('ledger', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const existing = await db.party.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Party not found.' });
    if (!assertCompanyAccess(req, existing.companyId, 'ledger', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const [pCount, sCount] = await Promise.all([
      db.purchaseBill.count({ where: { partyId: existing.id, isDeleted: false } }),
      db.salesBill.count({ where: { partyId: existing.id, isDeleted: false } })
    ]);
    if (pCount + sCount > 0) {
      return res.status(400).json({
        error: `Cannot delete "${existing.name}": linked to ${pCount} purchase bill(s) and ${sCount} sales invoice(s).`
      });
    }

    await db.party.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 2. PARTY LEDGER & ACCOUNT STATEMENT
async function buildPartyStatement(query, auth) {
  const filters = analytics.parseFilters(query, auth, 'ledger');
  const ds = await analytics.loadBaseDatasets(filters, auth);
  const db = getDb();
  const vouchers = (await db.voucher.findMany()).filter((v) => !v.isDeleted);

  const partyName = String(query.partyName || '').trim();
  const partyId = query.partyId || '';
  const targetParty = ds.parties.find((p) => (partyId && p.id === partyId) || (partyName && p.name.toLowerCase() === partyName.toLowerCase()));
  const searchPartyName = targetParty?.name || partyName;

  if (!searchPartyName) {
    return { party: null, openingBalance: 0, openingType: 'Dr', entries: [], closingBalance: 0, closingType: 'Dr', totalDebit: 0, totalCredit: 0 };
  }

  const sales = analytics.filterByDateAndScope(ds.salesBills, filters, 'billDate', ds.fyMap)
    .filter((b) => b.partyName.toLowerCase() === searchPartyName.toLowerCase());
  const purchases = analytics.filterByDateAndScope(ds.purchaseBills, filters, 'billDate', ds.fyMap)
    .filter((b) => b.partyName.toLowerCase() === searchPartyName.toLowerCase());
  const pVouchers = vouchers.filter((v) => {
    if (filters.companyIds.length > 0 && !filters.companyIds.includes(v.companyId)) return false;
    if (filters.firmIds.length > 0 && !filters.firmIds.includes(v.firmId)) return false;
    const dt = toDateStr(v.voucherDate);
    if (filters.startDate && dt < filters.startDate) return false;
    if (filters.endDate && dt > filters.endDate) return false;
    return String(v.partyName || '').toLowerCase() === searchPartyName.toLowerCase();
  });

  // Opening balance signed: Dr = +, Cr = -
  const openAmt = Number(targetParty?.openingBalance || 0);
  const signedOpen = (targetParty?.openingType || 'Dr') === 'Cr' ? -openAmt : openAmt;

  const rawItems = [];
  for (const s of sales) {
    rawItems.push({
      date: toDateStr(s.billDate),
      voucherNo: s.billNumber,
      voucherType: 'Sales Invoice',
      companyName: ds.compMap[s.companyId]?.name || '',
      firmName: ds.firmMap[s.firmId]?.name || '',
      narration: `${s.qualityName} (${s.quantity} ${s.unit})`,
      debit: Number(s.totalAmount || 0),
      credit: 0
    });
    // If initial receivedAmount wasn't tracked via a separate Receipt voucher, include implicit receipt if no receipt voucher exists
    const hasReceiptVoucher = pVouchers.some((v) => v.voucherType === 'Receipt' && v.billId === s.id);
    if (!hasReceiptVoucher && Number(s.receivedAmount || 0) > 0) {
      rawItems.push({
        date: toDateStr(s.billDate),
        voucherNo: `REC-${s.billNumber}`,
        voucherType: 'Receipt',
        companyName: ds.compMap[s.companyId]?.name || '',
        firmName: ds.firmMap[s.firmId]?.name || '',
        narration: `Against Invoice ${s.billNumber}`,
        debit: 0,
        credit: Number(s.receivedAmount || 0)
      });
    }
  }

  for (const p of purchases) {
    rawItems.push({
      date: toDateStr(p.billDate),
      voucherNo: p.billNumber,
      voucherType: 'Purchase Bill',
      companyName: ds.compMap[p.companyId]?.name || '',
      firmName: ds.firmMap[p.firmId]?.name || '',
      narration: `${p.qualityName} (${p.quantity} ${p.unit})`,
      debit: 0,
      credit: Number(p.totalAmount || 0)
    });
    const hasPayVoucher = pVouchers.some((v) => v.voucherType === 'Payment' && v.billId === p.id);
    if (!hasPayVoucher && Number(p.paidAmount || 0) > 0) {
      rawItems.push({
        date: toDateStr(p.billDate),
        voucherNo: `PAY-${p.billNumber}`,
        voucherType: 'Payment',
        companyName: ds.compMap[p.companyId]?.name || '',
        firmName: ds.firmMap[p.firmId]?.name || '',
        narration: `Against Bill ${p.billNumber}`,
        debit: Number(p.paidAmount || 0),
        credit: 0
      });
    }
  }

  for (const v of pVouchers) {
    const amt = Number(v.totalAmount || v.amount || 0);
    let debit = 0;
    let credit = 0;
    if (v.voucherType === 'Payment' || v.voucherType === 'DebitNote') debit = amt;
    else if (v.voucherType === 'Receipt' || v.voucherType === 'CreditNote') credit = amt;
    rawItems.push({
      date: toDateStr(v.voucherDate),
      voucherNo: v.voucherNumber,
      voucherType: v.voucherType,
      companyName: ds.compMap[v.companyId]?.name || '',
      firmName: ds.firmMap[v.firmId]?.name || '',
      narration: v.narration || `${v.paymentMode || ''} ${v.referenceNo || ''}`.trim(),
      debit,
      credit
    });
  }

  rawItems.sort((a, b) => a.date.localeCompare(b.date));

  let running = signedOpen;
  let totalDebit = 0;
  let totalCredit = 0;
  const entries = rawItems.map((it) => {
    totalDebit += it.debit;
    totalCredit += it.credit;
    running += it.debit - it.credit;
    return {
      ...it,
      balance: Math.abs(running),
      balanceType: running >= 0 ? 'Dr' : 'Cr'
    };
  });

  return {
    party: targetParty || { name: searchPartyName, partyType: 'Party', gstin: '' },
    openingBalance: Math.abs(signedOpen),
    openingType: signedOpen >= 0 ? 'Dr' : 'Cr',
    entries,
    totalDebit,
    totalCredit,
    closingBalance: Math.abs(running),
    closingType: running >= 0 ? 'Dr' : 'Cr'
  };
}

router.get('/ledger', requireAuth, requireModuleAccess('ledger', 'viewer'), async (req, res) => {
  res.json(await buildPartyStatement(req.query, req.auth));
});

router.get('/ledger/export', requireAuth, requireModuleAccess('ledger', 'viewer'), async (req, res) => {
  const stmt = await buildPartyStatement(req.query, req.auth);
  const cols = [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Voucher No', key: 'voucherNo', width: 20 },
    { header: 'Type', key: 'voucherType', width: 16 },
    { header: 'Firm', key: 'firmName', width: 22 },
    { header: 'Particulars / Narration', key: 'narration', width: 34 },
    { header: 'Debit (INR)', key: 'debit', width: 16 },
    { header: 'Credit (INR)', key: 'credit', width: 16 },
    { header: 'Running Balance', key: 'balText', width: 18 }
  ];
  const rows = stmt.entries.map((e) => ({ ...e, balText: `${e.balance} ${e.balanceType}` }));
  await exportRowsToExcel(res, `ledger_${(stmt.party?.name || 'statement').replace(/[^a-z0-9]/gi, '_')}.xlsx`, 'Party Ledger', cols, rows);
});

// 3. VOUCHERS & EXPENSES (Receipt, Payment, Expense, CreditNote, DebitNote, Journal)
router.get('/vouchers', requireAuth, requireModuleAccess('vouchers', 'viewer'), async (req, res) => {
  const filters = analytics.parseFilters(req.query, req.auth, 'vouchers');
  const ds = await analytics.loadBaseDatasets(filters, req.auth);
  const db = getDb();
  const list = (await db.voucher.findMany({ orderBy: { voucherDate: 'desc' } }))
    .filter((v) => !v.isDeleted)
    .filter((v) => {
      if (filters.companyIds.length > 0 && !filters.companyIds.includes(v.companyId)) return false;
      const compFirmRes = filters.allowedFirmsByCompany?.[v.companyId];
      if (compFirmRes && (!v.firmId || !compFirmRes.has(v.firmId))) return false;
      if (filters.firmIds.length > 0 && !filters.firmIds.includes(v.firmId)) return false;
      const dt = toDateStr(v.voucherDate);
      if (filters.startDate && dt < filters.startDate) return false;
      if (filters.endDate && dt > filters.endDate) return false;
      return true;
    })
    .map((v) => ({
      ...v,
      voucherDate: toDateStr(v.voucherDate),
      companyName: ds.compMap[v.companyId]?.name || '',
      firmName: ds.firmMap[v.firmId]?.name || ''
    }));

  res.json(list);
});

router.post('/vouchers', requireAuth, requireModuleAccess('vouchers', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const {
      companyId, firmId, voucherNumber, voucherDate, voucherType,
      partyName, category, billId, amount, gstRate, paymentMode, referenceNo, narration, itcEligible
    } = req.body || {};

    let cid = companyId || null;
    if (firmId && !cid) {
      const f = await db.firm.findUnique({ where: { id: firmId } });
      if (f) cid = f.companyId;
    }
    if (!cid) return res.status(400).json({ error: 'Company / Group is required.' });
    if (!assertCompanyAccess(req, cid, 'vouchers', 'editor')) return res.status(403).json({ error: 'Access denied.' });
    if (!voucherDate || !voucherType || !amount) return res.status(400).json({ error: 'Date, voucher type, and amount are required.' });

    const firm = firmId ? await db.firm.findUnique({ where: { id: firmId } }) : null;
    const baseAmt = Number(amount || 0);
    const gRate = Number(gstRate || 0);
    const gstAmt = Math.round((baseAmt * gRate) / 100);
    const totalAmt = baseAmt + gstAmt;
    const split = splitGstAmounts({ firm, gstAmount: gstAmt, gstRate: gRate });

    const created = await db.$transaction(async (tx) => {
      const vNo = String(voucherNumber || `${voucherType.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-5)}`).trim();
      const voucher = await tx.voucher.create({
        data: {
          companyId: cid,
          firmId: firmId || null,
          voucherNumber: vNo,
          voucherDate: new Date(`${voucherDate}T00:00:00Z`),
          financialYear: deriveFinancialYear(voucherDate),
          voucherType,
          partyName: partyName ? String(partyName).trim() : null,
          category: category || voucherType,
          billId: billId || null,
          amount: baseAmt,
          gstRate: gRate,
          gstAmount: gstAmt,
          cgstAmount: split.cgstAmount,
          sgstAmount: split.sgstAmount,
          igstAmount: split.igstAmount,
          totalAmount: totalAmt,
          itcEligible: Boolean(itcEligible && gstAmt > 0),
          paymentMode: paymentMode || 'Bank Transfer',
          referenceNo: referenceNo || null,
          narration: narration || null,
          isDeleted: false
        }
      });

      // Update linked Sales / Purchase Bill if billId provided
      if (billId && voucherType === 'Receipt') {
        const sBill = await tx.salesBill.findUnique({ where: { id: billId } });
        if (sBill) {
          const total = Number(sBill.totalAmount || 0);
          const nextRec = Math.min(total, Number(sBill.receivedAmount || 0) + totalAmt);
          const nextPen = Math.max(0, total - nextRec);
          await tx.salesBill.update({
            where: { id: billId },
            data: { receivedAmount: nextRec, pendingAmount: nextPen, status: nextPen <= 0.5 ? 'Paid' : 'Partial' }
          });
        }
      } else if (billId && voucherType === 'Payment') {
        const pBill = await tx.purchaseBill.findUnique({ where: { id: billId } });
        if (pBill) {
          const total = Number(pBill.totalAmount || 0);
          const nextPaid = Math.min(total, Number(pBill.paidAmount || 0) + totalAmt);
          const nextPen = Math.max(0, total - nextPaid);
          await tx.purchaseBill.update({
            where: { id: billId },
            data: { paidAmount: nextPaid, pendingAmount: nextPen, status: nextPen <= 0.5 ? 'Paid' : 'Partial' }
          });
        }
      }

      await tx.auditLog.create({
        data: {
          companyId: cid,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: `CREATED_${voucherType.toUpperCase()}`,
          resource: voucher.voucherNumber,
          details: `Amount: ₹${totalAmt}${partyName ? ` (${partyName})` : ''}`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });
      return voucher;
    });

    markDataUpdated();
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/vouchers/:id', requireAuth, requireModuleAccess('vouchers', 'editor'), async (req, res) => {
  const db = getDb();
  const v = await db.voucher.findUnique({ where: { id: req.params.id } });
  if (!v) return res.status(404).json({ error: 'Not found.' });
  if (!assertCompanyAccess(req, v.companyId, 'vouchers', 'editor')) return res.status(403).json({ error: 'Access denied.' });
  await db.voucher.update({ where: { id: v.id }, data: { isDeleted: true } });
  markDataUpdated();
  res.json({ ok: true });
});

// 4. GST & TAX RETURNS (GSTR-1, GSTR-2B / ITC, GSTR-3B)
async function buildGstSummary(query, auth) {
  const filters = analytics.parseFilters(query, auth, 'gst');
  const ds = await analytics.loadBaseDatasets(filters, auth);
  const db = getDb();
  const vouchers = (await db.voucher.findMany()).filter((v) => !v.isDeleted);

  const sales = analytics.filterByDateAndScope(ds.salesBills, filters, 'billDate', ds.fyMap);
  const purchases = analytics.filterByDateAndScope(ds.purchaseBills, filters, 'billDate', ds.fyMap);
  const gstExpenses = vouchers.filter((v) => {
    if (v.voucherType !== 'Expense' || !v.itcEligible) return false;
    if (filters.companyIds.length > 0 && !filters.companyIds.includes(v.companyId)) return false;
    if (filters.firmIds.length > 0 && !filters.firmIds.includes(v.firmId)) return false;
    return true;
  });

  const enrichBillGst = (b, isSale) => {
    const firm = ds.firmMap[b.firmId];
    const party = ds.partyMap[`${b.companyId}__${b.partyName}`];
    const partyGstin = b.partyGstin || party?.gstin || '';
    const partyState = b.partyState || party?.state || '';
    const gstTotal = Number(b.gstAmount || 0);
    const split = (b.cgstAmount !== undefined || b.igstAmount !== undefined)
      ? {
          supplyType: b.supplyType || (Number(b.igstAmount || 0) > 0 ? 'InterState' : 'IntraState'),
          cgstAmount: Number(b.cgstAmount || 0),
          sgstAmount: Number(b.sgstAmount || 0),
          igstAmount: Number(b.igstAmount || 0)
        }
      : splitGstAmounts({ firm, partyGstin, partyState, gstAmount: gstTotal, gstRate: b.gstRate || 5 });

    return {
      id: b.id,
      billNumber: b.billNumber,
      billDate: toDateStr(b.billDate),
      firmName: firm?.name || '',
      firmGstin: firm?.gstin || '',
      partyName: b.partyName,
      partyGstin: partyGstin || 'Unregistered (B2C)',
      invoiceType: partyGstin ? 'B2B' : 'B2C',
      supplyType: split.supplyType,
      taxableAmount: Number(b.taxableAmount || 0),
      cgstAmount: split.cgstAmount,
      sgstAmount: split.sgstAmount,
      igstAmount: split.igstAmount,
      totalGst: split.cgstAmount + split.sgstAmount + split.igstAmount,
      totalAmount: Number(b.totalAmount || 0),
      kind: isSale ? 'Outward' : 'Inward'
    };
  };

  const gstr1 = sales.map((s) => enrichBillGst(s, true)).sort((a, b) => b.billDate.localeCompare(a.billDate));
  const gstr2b = [
    ...purchases.map((p) => enrichBillGst(p, false)),
    ...gstExpenses.map((e) => ({
      id: e.id,
      billNumber: e.voucherNumber,
      billDate: toDateStr(e.voucherDate),
      firmName: ds.firmMap[e.firmId]?.name || '',
      firmGstin: ds.firmMap[e.firmId]?.gstin || '',
      partyName: e.partyName || e.category,
      partyGstin: 'Expense ITC',
      invoiceType: 'ITC Expense',
      supplyType: Number(e.igstAmount || 0) > 0 ? 'InterState' : 'IntraState',
      taxableAmount: Number(e.amount || 0),
      cgstAmount: Number(e.cgstAmount || 0),
      sgstAmount: Number(e.sgstAmount || 0),
      igstAmount: Number(e.igstAmount || 0),
      totalGst: Number(e.gstAmount || 0),
      totalAmount: Number(e.totalAmount || 0),
      kind: 'Inward'
    }))
  ].sort((a, b) => b.billDate.localeCompare(a.billDate));

  const sum = (arr, k) => arr.reduce((a, b) => a + Number(b[k] || 0), 0);
  const outward = {
    taxable: sum(gstr1, 'taxableAmount'),
    cgst: sum(gstr1, 'cgstAmount'),
    sgst: sum(gstr1, 'sgstAmount'),
    igst: sum(gstr1, 'igstAmount'),
    totalTax: sum(gstr1, 'totalGst')
  };
  const itc = {
    taxable: sum(gstr2b, 'taxableAmount'),
    cgst: sum(gstr2b, 'cgstAmount'),
    sgst: sum(gstr2b, 'sgstAmount'),
    igst: sum(gstr2b, 'igstAmount'),
    totalTax: sum(gstr2b, 'totalGst')
  };

  const netDiff = outward.totalTax - itc.totalTax;
  return {
    gstr3b: {
      outward,
      itc,
      netCgst: outward.cgst - itc.cgst,
      netSgst: outward.sgst - itc.sgst,
      netIgst: outward.igst - itc.igst,
      netGstPayable: Math.max(0, netDiff),
      itcCarryForward: Math.max(0, -netDiff)
    },
    gstr1,
    gstr2b
  };
}

router.get('/gst', requireAuth, requireModuleAccess('gst', 'viewer'), async (req, res) => {
  res.json(await buildGstSummary(req.query, req.auth));
});

router.get('/gst/export', requireAuth, requireModuleAccess('gst', 'viewer'), async (req, res) => {
  const data = await buildGstSummary(req.query, req.auth);
  const type = req.query.returnType === 'gstr2b' ? 'gstr2b' : 'gstr1';
  const rows = data[type];
  const cols = [
    { header: 'Date', key: 'billDate', width: 14 },
    { header: 'Invoice / Bill No', key: 'billNumber', width: 20 },
    { header: 'Party Name', key: 'partyName', width: 28 },
    { header: 'Party GSTIN', key: 'partyGstin', width: 20 },
    { header: 'Type', key: 'invoiceType', width: 12 },
    { header: 'Supply Type', key: 'supplyType', width: 14 },
    { header: 'Taxable (INR)', key: 'taxableAmount', width: 16 },
    { header: 'CGST', key: 'cgstAmount', width: 12 },
    { header: 'SGST', key: 'sgstAmount', width: 12 },
    { header: 'IGST', key: 'igstAmount', width: 12 },
    { header: 'Total Invoice', key: 'totalAmount', width: 16 }
  ];
  await exportRowsToExcel(res, `${type}_${req.query.fy || 'return'}.xlsx`, type.toUpperCase(), cols, rows);
});

// 5. INVENTORY / STOCK SUMMARY
router.get('/inventory', requireAuth, requireModuleAccess('inventory', 'viewer'), async (req, res) => {
  const filters = analytics.parseFilters(req.query, req.auth, 'inventory');
  const ds = await analytics.loadBaseDatasets(filters, req.auth);
  const db = getDb();
  const openings = (await db.stockOpening.findMany()).filter((o) => {
    if (filters.companyIds.length > 0 && !filters.companyIds.includes(o.companyId)) return false;
    if (filters.firmIds.length > 0 && !filters.firmIds.includes(o.firmId)) return false;
    return true;
  });

  const purchases = analytics.filterByDateAndScope(ds.purchaseBills, filters, 'billDate', ds.fyMap);
  const sales = analytics.filterByDateAndScope(ds.salesBills, filters, 'billDate', ds.fyMap);
  const prod = analytics.filterByDateAndScope(ds.productionEntries, filters, 'logDate', ds.fyMap);

  const stockMap = {};
  const ensure = (quality, unit = 'Mtrs') => {
    const key = String(quality || 'Standard').trim();
    if (!stockMap[key]) {
      stockMap[key] = { qualityName: key, unit, openingQty: 0, purchasedQty: 0, producedQty: 0, soldQty: 0, closingQty: 0, avgRate: 0, rateSum: 0, rateCnt: 0, stockValue: 0 };
    }
    return stockMap[key];
  };

  for (const o of openings) {
    const s = ensure(o.qualityName, o.unit);
    s.openingQty += Number(o.openingQty || 0);
    if (o.rate) { s.rateSum += Number(o.rate); s.rateCnt += 1; }
  }
  for (const p of purchases) {
    const s = ensure(p.qualityName, p.unit);
    s.purchasedQty += Number(p.quantity || 0);
    if (p.rate) { s.rateSum += Number(p.rate); s.rateCnt += 1; }
  }
  for (const pr of prod) {
    const s = ensure(pr.qualityName, pr.unit);
    s.producedQty += Number(pr.actualQty || 0);
  }
  for (const sl of sales) {
    const s = ensure(sl.qualityName, sl.unit);
    s.soldQty += Number(sl.quantity || 0);
    if (sl.rate) { s.rateSum += Number(sl.rate); s.rateCnt += 1; }
  }

  const items = Object.values(stockMap).map((s) => {
    const closingQty = Number((s.openingQty + s.purchasedQty + s.producedQty - s.soldQty).toFixed(2));
    const avgRate = s.rateCnt ? Math.round(s.rateSum / s.rateCnt) : 0;
    return {
      qualityName: s.qualityName,
      unit: s.unit,
      openingQty: s.openingQty,
      purchasedQty: s.purchasedQty,
      producedQty: s.producedQty,
      soldQty: s.soldQty,
      closingQty,
      avgRate,
      stockValue: Math.max(0, Math.round(closingQty * avgRate))
    };
  }).sort((a, b) => b.closingQty - a.closingQty);

  res.json({
    kpis: {
      totalQualities: items.length,
      totalInwardQty: items.reduce((a, i) => a + i.openingQty + i.purchasedQty + i.producedQty, 0),
      totalSoldQty: items.reduce((a, i) => a + i.soldQty, 0),
      totalClosingQty: items.reduce((a, i) => a + i.closingQty, 0),
      estimatedValue: items.reduce((a, i) => a + i.stockValue, 0)
    },
    items
  });
});

router.post('/inventory/opening', requireAuth, requireModuleAccess('inventory', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const { companyId, firmId, qualityName, openingQty, unit, rate } = req.body || {};
    if (!companyId || !qualityName) return res.status(400).json({ error: 'Company and Quality Name required.' });
    if (!assertCompanyAccess(req, companyId, 'inventory', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const rec = await db.stockOpening.create({
      data: {
        companyId,
        firmId: firmId || null,
        qualityName: String(qualityName).trim(),
        openingQty: Number(openingQty || 0),
        unit: unit || 'Mtrs',
        rate: Number(rate || 0)
      }
    });
    markDataUpdated();
    res.status(201).json(rec);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 6. MACHINE MASTER (Supports single add & fast 1, 2, 3... sequence add per Group/Firm)
function requireAnyMachineReader(req, res, next) {
  if (
    req.auth?.isMainAdmin
    || req.auth?.isSuperAdmin
    || ['production', 'ledger', 'companies', 'dashboard'].some((m) => req.auth?.hasModuleAccess?.(m, 'viewer'))
  ) {
    return next();
  }
  return res.status(403).json({ error: 'Access denied to Machine Master.' });
}

router.get('/machines', requireAuth, requireAnyMachineReader, async (req, res) => {
  const filters = analytics.parseFilters(req.query, req.auth, 'production');
  const db = getDb();
  const [rows, companies, firms] = await Promise.all([
    db.machine.findMany(),
    db.company.findMany(),
    db.firm.findMany()
  ]);

  const compMap = Object.fromEntries(companies.map((c) => [c.id, c]));
  const firmMap = Object.fromEntries(firms.map((f) => [f.id, f]));

  const expandedIds = filters.companyIds.length > 0
    ? analytics.expandGroupCompanyIds(
        filters.companyIds,
        companies,
        req.auth.allowedCompanyIds || [],
        req.auth.isMainAdmin || req.auth.isSuperAdmin
      )
    : (req.auth.isMainAdmin ? companies.map((c) => c.id) : req.auth.allowedCompanyIds);

  const list = rows
    .filter((m) => {
      if (expandedIds.length > 0 && !expandedIds.includes(m.companyId)) return false;
      if (filters.companyIds.length > 0 && expandedIds.length === 0) return false;
      if (filters.firmIds.length > 0 && m.firmId && !filters.firmIds.includes(m.firmId)) return false;
      return true;
    })
    .map((m) => ({
      ...m,
      companyName: compMap[m.companyId]?.name || '',
      companyCode: compMap[m.companyId]?.code || '',
      firmName: firmMap[m.firmId]?.name || '',
      targetQty: Number(m.targetQty || 0)
    }))
    .sort((a, b) => {
      const grpCmp = String(a.companyName).localeCompare(String(b.companyName));
      if (grpCmp !== 0) return grpCmp;
      return String(a.machineNo).localeCompare(String(b.machineNo), undefined, { numeric: true, sensitivity: 'base' });
    });

  res.json(list);
});

router.post('/machines', requireAuth, requireModuleAccess('production', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const {
      companyId, firmId, machineNo, machineName,
      startNo, endNo, prefix,
      machineType, targetQty, unit, status, remark
    } = req.body || {};

    if (!companyId) return res.status(400).json({ error: 'Company / Group is required.' });
    if (!assertCompanyAccess(req, companyId, 'production', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const cleanPrefix = String(prefix || '').trim().toUpperCase();
    const candidates = [];

    if (startNo !== undefined && startNo !== '' && endNo !== undefined && endNo !== '') {
      const start = parseInt(startNo, 10);
      const end = parseInt(endNo, 10);
      if (Number.isNaN(start) || Number.isNaN(end) || start < 1 || end < start) {
        return res.status(400).json({ error: 'Enter a valid range (e.g. From 1 to 12).' });
      }
      if (end - start + 1 > 500) {
        return res.status(400).json({ error: 'Maximum 500 machines can be added in one batch.' });
      }
      for (let n = start; n <= end; n++) {
        candidates.push(`${cleanPrefix}${n}`);
      }
    } else if (machineNo !== undefined && String(machineNo).trim() !== '') {
      candidates.push(String(machineNo).trim().toUpperCase());
    } else {
      return res.status(400).json({ error: 'Provide either Machine Number or a From–To range (1, 2, 3...).' });
    }

    const existingRows = await db.machine.findMany({ where: { companyId } });
    const existingSet = new Set(existingRows.map((r) => String(r.machineNo).trim().toUpperCase()));

    const toCreate = candidates.filter((no) => !existingSet.has(no));
    if (toCreate.length === 0) {
      return res.status(400).json({ error: `Machine(s) ${candidates.slice(0, 5).join(', ')} already exist in this Group.` });
    }

    const created = await db.$transaction(async (tx) => {
      const list = [];
      for (const no of toCreate) {
        const rec = await tx.machine.create({
          data: {
            companyId,
            firmId: firmId || null,
            machineNo: no,
            machineName: toCreate.length === 1 && machineName ? String(machineName).trim() : `Machine ${no}`,
            machineType: String(machineType || 'Airjet Loom').trim(),
            targetQty: Number(targetQty || 0),
            unit: String(unit || 'Mtrs').trim(),
            status: ['Active', 'Inactive', 'Maintenance'].includes(status) ? status : 'Active',
            remark: remark ? String(remark).trim() : null
          }
        });
        list.push(rec);
      }
      return list;
    });

    res.status(201).json({
      createdCount: created.length,
      skippedCount: candidates.length - created.length,
      machines: created
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/machines/:id', requireAuth, requireModuleAccess('production', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const existing = await db.machine.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Machine not found.' });
    if (!assertCompanyAccess(req, existing.companyId, 'production', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const nextCid = req.body?.companyId || existing.companyId;
    if (nextCid !== existing.companyId && !assertCompanyAccess(req, nextCid, 'production', 'editor')) {
      return res.status(403).json({ error: 'Access denied to target Group.' });
    }

    const cleanNo = req.body?.machineNo ? String(req.body.machineNo).trim().toUpperCase() : existing.machineNo;
    if (cleanNo !== existing.machineNo || nextCid !== existing.companyId) {
      const sibling = (await db.machine.findMany({ where: { companyId: nextCid } }))
        .find((m) => m.id !== existing.id && String(m.machineNo).toUpperCase() === cleanNo);
      if (sibling) return res.status(400).json({ error: `Machine "${cleanNo}" already exists in the selected Group.` });
    }

    const updated = await db.machine.update({
      where: { id: existing.id },
      data: {
        companyId: nextCid,
        firmId: req.body?.firmId !== undefined ? (req.body.firmId || null) : existing.firmId,
        machineNo: cleanNo,
        machineName: req.body?.machineName !== undefined ? (String(req.body.machineName).trim() || `Machine ${cleanNo}`) : existing.machineName,
        machineType: req.body?.machineType || existing.machineType,
        targetQty: req.body?.targetQty !== undefined ? Number(req.body.targetQty || 0) : existing.targetQty,
        unit: req.body?.unit || existing.unit,
        status: ['Active', 'Inactive', 'Maintenance'].includes(req.body?.status) ? req.body.status : existing.status,
        remark: req.body?.remark !== undefined ? (String(req.body.remark).trim() || null) : existing.remark
      }
    });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/machines/:id', requireAuth, requireModuleAccess('production', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const existing = await db.machine.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Machine not found.' });
    if (!assertCompanyAccess(req, existing.companyId, 'production', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    await db.machine.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
