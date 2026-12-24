const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const { getDb, getDbStatus } = require('../../config/prisma');
const { ENV } = require('../../config/env');
const {
  MODULES,
  LOGIN_TYPES,
  getDefaultModulePermissions,
  generateCompanyAccessCode
} = require('../../config/permissions');
const {
  requireAuth,
  requireModuleAccess,
  resolveAllowedCompanyIds,
  assertCompanyAccess
} = require('../../middleware/auth');
const { CATEGORY_SCHEMAS } = require('../googleSheets/sheetsApiService');
const { getQueueStatus } = require('../sync/syncQueue');
const { getLastDataUpdatedAt } = require('../../services/excelService');
const { lookupGstinDetails } = require('../../services/gstService');

// Global Meta for Authenticated User
router.get('/meta', requireAuth, async (req, res) => {
  const db = getDb();
  const allowedIds = resolveAllowedCompanyIds(req, []);
  const compWhere = req.auth.isMainAdmin ? {} : { id: { in: allowedIds } };
  const scopeWhere = req.auth.isMainAdmin ? {} : { companyId: { in: allowedIds } };

  const [companies, firms, financialYears, sources, salesBills, purchaseBills] = await Promise.all([
    db.company.findMany({ where: compWhere }),
    db.firm.findMany({ where: scopeWhere }),
    db.financialYear.findMany(),
    db.googleDataSource.findMany({ where: scopeWhere }),
    db.salesBill.findMany({ where: { ...scopeWhere, isDeleted: false } }),
    db.purchaseBill.findMany({ where: { ...scopeWhere, isDeleted: false } })
  ]);

  // Restrict firms per company if UserCompanyAccess specifies firmIds
  const visibleFirms = firms.filter((f) => {
    if (req.auth.isMainAdmin) return true;
    const acc = req.auth.companyAccess.find((a) => a.companyId === f.companyId);
    if (!acc) return false;
    if (!Array.isArray(acc.firmIds) || acc.firmIds.length === 0) return true;
    return acc.firmIds.includes(f.id);
  }).map((f) => ({ ...f, company_id: f.companyId, firm_type: f.firmType }));

  const canSeeAccessCode = (companyId) =>
    req.auth.isMainAdmin || assertCompanyAccess(req, companyId, 'companies', 'editor') || assertCompanyAccess(req, companyId, 'users', 'editor');

  const safeCompanies = companies.map((c) => ({
    ...c,
    accessCode: canSeeAccessCode(c.id) ? c.accessCode : undefined
  }));

  const failedSources = sources.filter((s) => s.status === 'Failed');
  const overdueBills = [...salesBills, ...purchaseBills].filter((b) => b.status === 'Overdue');

  const notifications = [
    ...failedSources.map((s) => ({
      id: `notif-${s.id}`,
      severity: 'danger',
      title: `Sync failed: ${s.spreadsheetName}`,
      subtitle: 'Check worksheet access or column mapping.',
      time: s.lastSyncAt,
      target: 'sync-history'
    })),
    ...(overdueBills.length > 0 ? [{
      id: 'notif-overdue',
      severity: 'warning',
      title: `${overdueBills.length} overdue bills require follow-up`,
      subtitle: 'Review aging buckets in Party Outstanding.',
      time: new Date().toISOString(),
      target: 'outstanding'
    }] : [])
  ];

  const settings = typeof db.getSettings === 'function' ? db.getSettings() : {
    organization_name: 'Maruti Fab Textile Group',
    default_fy: '2026-27',
    currency: 'INR',
    default_interest_rate: 15,
    default_credit_days: 45,
    sync_retry_limit: 3
  };

  res.json({
    user: req.auth.user,
    loginType: req.auth.loginType,
    isMainAdmin: req.auth.isMainAdmin,
    permissions: req.auth.permissions,
    effectiveModules: req.auth.effectiveModules,
    companyAccess: req.auth.companyAccess,
    moduleList: MODULES,
    companies: safeCompanies,
    firms: visibleFirms,
    financialYears: financialYears.map((f) => f.code).sort().reverse(),
    financialYearObjects: financialYears,
    settings,
    dbStatus: { ...getDbStatus(), queue: getQueueStatus() },
    notifications,
    destinationFields: CATEGORY_SCHEMAS,
    lastDataUpdatedAt: getLastDataUpdatedAt()
  });
});

// Companies & Firms
router.get('/companies', requireAuth, async (req, res) => {
  const db = getDb();
  const allowedIds = resolveAllowedCompanyIds(req, []);
  const compWhere = req.auth.isMainAdmin ? {} : { id: { in: allowedIds } };
  const firmWhere = req.auth.isMainAdmin ? {} : { companyId: { in: allowedIds } };

  const [companies, firms] = await Promise.all([
    db.company.findMany({ where: compWhere }),
    db.firm.findMany({ where: firmWhere })
  ]);

  const visibleFirms = firms.filter((f) => {
    if (req.auth.isMainAdmin) return true;
    const acc = req.auth.companyAccess.find((a) => a.companyId === f.companyId);
    if (!acc) return false;
    if (!Array.isArray(acc.firmIds) || acc.firmIds.length === 0) return true;
    return acc.firmIds.includes(f.id);
  }).map((f) => ({ ...f, company_id: f.companyId, firm_type: f.firmType }));

  res.json({
    companies: companies.map((c) => ({
      ...c,
      base_currency: c.baseCurrency,
      accessCode: (req.auth.isMainAdmin || assertCompanyAccess(req, c.id, 'companies', 'editor') || assertCompanyAccess(req, c.id, 'users', 'editor'))
        ? c.accessCode
        : undefined
    })),
    firms: visibleFirms
  });
});

// GSTIN Lookup & Auto-Fill
router.get('/gst/lookup/:gstin', requireAuth, async (req, res) => {
  try {
    const info = await lookupGstinDetails(req.params.gstin);
    res.json(info);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Create Company / Group / Sub-Company (MainAdmin or Owner with companies editor access)
router.post('/companies', requireAuth, async (req, res) => {
  try {
    const canCreate = req.auth.isMainAdmin || req.auth.loginType === LOGIN_TYPES.OWNER || req.auth.hasModuleAccess('companies', 'editor');
    if (!canCreate) {
      return res.status(403).json({ error: 'Only Main Company Admin or authorized Owners can create companies.' });
    }

    const db = getDb();
    const { code, name, city, state, companyType, parentCompanyId } = req.body || {};
    if (!code || !name) return res.status(400).json({ error: 'Company code and name are required.' });

    const validType = ['MainCompany', 'Group', 'Company', 'SubCompany'].includes(companyType) ? companyType : 'MainCompany';
    if (parentCompanyId) {
      const parent = await db.company.findUnique({ where: { id: parentCompanyId } });
      if (!parent) return res.status(400).json({ error: 'Parent Main Company not found.' });
    }

    const cleanCode = String(code).trim().toUpperCase();
    const accessCode = generateCompanyAccessCode(cleanCode);

    const comp = await db.$transaction(async (tx) => {
      const c = await tx.company.create({
        data: {
          code: cleanCode,
          accessCode,
          ownerId: req.auth.user.id,
          companyType: validType,
          parentCompanyId: parentCompanyId || null,
          name: String(name).trim(),
          gstin: null,
          pan: null,
          address: null,
          city: city || null,
          state: state || null,
          baseCurrency: 'INR',
          status: 'Active'
        }
      });

      await tx.userCompanyAccess.create({
        data: {
          userId: req.auth.user.id,
          companyId: c.id,
          access: 'admin',
          firmIds: [],
          modulePermissions: getDefaultModulePermissions(req.auth.loginType),
          status: 'Active',
          grantedByUserId: req.auth.user.id
        }
      });

      await tx.auditLog.create({
        data: {
          companyId: c.id,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'CREATED_COMPANY',
          resource: c.name,
          companyName: c.name,
          details: `Created ${validType} ${c.code} (Join Code: ${accessCode})`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });
      return c;
    });

    res.status(201).json(comp);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Join a Company using Company Join Code / ID (for Manager, Accountant, Owner)
router.post('/companies/join', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const rawCode = String(req.body?.companyCode || '').trim().toUpperCase();
    if (!rawCode) {
      return res.status(400).json({ error: 'Company Join Code is required.' });
    }

    const company = await db.company.findUnique({ where: { accessCode: rawCode } });
    if (!company) {
      return res.status(404).json({ error: `Invalid Company Join Code "${rawCode}". Please check the code from your Company Admin.` });
    }

    const existing = await db.userCompanyAccess.findUnique({
      where: { userId_companyId: { userId: req.auth.user.id, companyId: company.id } }
    });

    if (existing && existing.status === 'Active') {
      return res.json({ alreadyJoined: true, company, access: existing });
    }

    const defaults = getDefaultModulePermissions(req.auth.loginType);
    const accessRec = await db.userCompanyAccess.upsert({
      where: { userId_companyId: { userId: req.auth.user.id, companyId: company.id } },
      create: {
        userId: req.auth.user.id,
        companyId: company.id,
        access: req.auth.loginType === LOGIN_TYPES.OWNER ? 'admin' : 'viewer',
        firmIds: [],
        modulePermissions: defaults,
        status: 'Active',
        grantedByUserId: company.ownerId || req.auth.user.id,
        grantedAt: new Date()
      },
      update: {
        status: 'Active',
        modulePermissions: existing?.modulePermissions && Object.keys(existing.modulePermissions).length > 0 ? existing.modulePermissions : defaults,
        grantedAt: new Date()
      }
    });

    await db.auditLog.create({
      data: {
        companyId: company.id,
        userId: req.auth.user.id,
        userEmail: req.auth.user.email,
        action: 'JOINED_COMPANY_BY_CODE',
        resource: company.name,
        companyName: company.name,
        details: `${req.auth.loginType} joined via code ${rawCode}`,
        ipAddress: req.ip || '127.0.0.1'
      }
    });

    res.status(201).json({ company, access: accessRec });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Rotate Company Join Code (invalidates old shared codes immediately)
router.post('/companies/:id/rotate-code', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const company = await db.company.findUnique({ where: { id: req.params.id } });
    if (!company) return res.status(404).json({ error: 'Company not found.' });

    const allowed = req.auth.isMainAdmin || assertCompanyAccess(req, company.id, 'companies', 'editor') || assertCompanyAccess(req, company.id, 'users', 'editor');
    if (!allowed) return res.status(403).json({ error: 'Access denied.' });

    const nextCode = generateCompanyAccessCode(company.code);
    const updated = await db.company.update({
      where: { id: company.id },
      data: { accessCode: nextCode }
    });

    await db.auditLog.create({
      data: {
        companyId: company.id,
        userId: req.auth.user.id,
        userEmail: req.auth.user.email,
        action: 'ROTATED_COMPANY_CODE',
        resource: company.name,
        companyName: company.name,
        details: 'Generated a new Company Join Code',
        ipAddress: req.ip || '127.0.0.1'
      }
    });

    res.json({ id: updated.id, accessCode: updated.accessCode });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

async function verifyUserPassword(db, userId, password) {
  if (!password || !String(password).trim()) {
    return { ok: false, status: 400, error: 'Account password verification is required.' };
  }
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) {
    return { ok: false, status: 403, error: 'User account not found.' };
  }
  const match = await bcrypt.compare(String(password), user.passwordHash);
  if (!match) {
    return { ok: false, status: 403, error: 'Incorrect password. Verification failed.' };
  }
  return { ok: true, user };
}

function canManageCompanyEntity(req, company) {
  return Boolean(
    req.auth.isMainAdmin
    || assertCompanyAccess(req, company.id, 'companies', 'editor')
    || (req.auth.loginType === LOGIN_TYPES.OWNER && company.ownerId === req.auth.user.id)
  );
}

// Edit Main Company / Group (requires password verification)
router.put('/companies/:id', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const existing = await db.company.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Company / Group not found.' });
    if (!canManageCompanyEntity(req, existing)) {
      return res.status(403).json({ error: 'No editor permission for this Company / Group.' });
    }

    const { password, code, name, city, state, status, parentCompanyId } = req.body || {};
    const authCheck = await verifyUserPassword(db, req.auth.user.id, password);
    if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error });

    if (!code || !name) {
      return res.status(400).json({ error: 'Code and name are required.' });
    }

    const cleanCode = String(code).trim().toUpperCase();
    const cleanName = String(name).trim();
    if (cleanCode !== existing.code) {
      const dup = await db.company.findUnique({ where: { code: cleanCode } });
      if (dup && dup.id !== existing.id) {
        return res.status(400).json({ error: `Company / Group code "${cleanCode}" is already in use.` });
      }
    }

    let nextParentId = existing.parentCompanyId || null;
    if (existing.companyType === 'Group' && parentCompanyId !== undefined) {
      if (parentCompanyId === existing.id) {
        return res.status(400).json({ error: 'A Group cannot be its own parent.' });
      }
      if (parentCompanyId) {
        const parent = await db.company.findUnique({ where: { id: parentCompanyId } });
        if (!parent) return res.status(400).json({ error: 'Selected Main Company not found.' });
        nextParentId = parent.id;
      } else {
        nextParentId = null;
      }
    }

    const updated = await db.$transaction(async (tx) => {
      const c = await tx.company.update({
        where: { id: existing.id },
        data: {
          code: cleanCode,
          name: cleanName,
          city: city !== undefined ? (String(city).trim() || null) : existing.city,
          state: state !== undefined ? (String(state).trim() || null) : existing.state,
          status: ['Active', 'Inactive'].includes(status) ? status : (existing.status || 'Active'),
          parentCompanyId: nextParentId
        }
      });

      await tx.auditLog.create({
        data: {
          companyId: c.id,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: existing.companyType === 'Group' ? 'UPDATED_GROUP' : 'UPDATED_COMPANY',
          resource: c.name,
          companyName: c.name,
          details: `Password-verified edit of ${c.companyType || 'Company'} (${c.code})`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });
      return c;
    });

    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Delete Main Company / Group (requires password verification)
router.delete('/companies/:id', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const existing = await db.company.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Company / Group not found.' });
    if (!canManageCompanyEntity(req, existing)) {
      return res.status(403).json({ error: 'No editor permission for this Company / Group.' });
    }

    const password = req.body?.password || req.headers['x-verify-password'];
    const authCheck = await verifyUserPassword(db, req.auth.user.id, password);
    if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error });

    const [childGroups, childFirms, pCount, sCount, prodCount, vCount] = await Promise.all([
      db.company.count({ where: { parentCompanyId: existing.id } }),
      db.firm.count({ where: { companyId: existing.id } }),
      db.purchaseBill.count({ where: { companyId: existing.id, isDeleted: false } }),
      db.salesBill.count({ where: { companyId: existing.id, isDeleted: false } }),
      db.productionEntry.count({ where: { companyId: existing.id, isDeleted: false } }),
      db.voucher.count({ where: { companyId: existing.id, isDeleted: false } })
    ]);

    if (childGroups > 0) {
      return res.status(400).json({ error: `Cannot delete "${existing.name}": delete or move its ${childGroups} child Group(s) first.` });
    }
    if (childFirms > 0) {
      return res.status(400).json({ error: `Cannot delete "${existing.name}": delete its ${childFirms} Firm(s) first.` });
    }
    const txCount = pCount + sCount + prodCount + vCount;
    if (txCount > 0) {
      return res.status(400).json({ error: `Cannot delete "${existing.name}": it has ${txCount} active transaction(s)/entries.` });
    }

    await db.$transaction(async (tx) => {
      await tx.userCompanyAccess.deleteMany({ where: { companyId: existing.id } });
      await tx.party.deleteMany({ where: { companyId: existing.id } });
      await tx.stockOpening.deleteMany({ where: { companyId: existing.id } });
      await tx.company.delete({ where: { id: existing.id } });
      await tx.auditLog.create({
        data: {
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: existing.companyType === 'Group' ? 'DELETED_GROUP' : 'DELETED_COMPANY',
          resource: existing.name,
          companyName: existing.name,
          details: `Password-verified delete of ${existing.companyType || 'Company'} (${existing.code})`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });
    });

    res.json({ ok: true, id: existing.id });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/firms', requireAuth, requireModuleAccess('companies', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const { company_id, companyId, code, name, firm_type, firmType, gstin, pan, address, city, state, location } = req.body || {};
    const cid = companyId || company_id;
    if (!cid || !name) return res.status(400).json({ error: 'Group / Company and firm name are required.' });
    if (!assertCompanyAccess(req, cid, 'companies', 'editor')) return res.status(403).json({ error: 'Access denied.' });

    const firm = await db.firm.create({
      data: {
        companyId: cid,
        code: String(code || name.slice(0, 6)).trim().toUpperCase(),
        name: String(name).trim(),
        firmType: firmType || firm_type || 'Weaving',
        gstin: gstin ? String(gstin).trim().toUpperCase() : null,
        pan: pan ? String(pan).trim().toUpperCase() : null,
        address: address ? String(address).trim() : null,
        city: city || null,
        state: state || null,
        location: location || [city, state].filter(Boolean).join(', ') || null,
        status: 'Active'
      }
    });
    res.status(201).json({ ...firm, company_id: firm.companyId, firm_type: firm.firmType });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Edit Firm (requires password verification)
router.put('/firms/:id', requireAuth, requireModuleAccess('companies', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const existing = await db.firm.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Firm not found.' });
    if (!assertCompanyAccess(req, existing.companyId, 'companies', 'editor')) {
      return res.status(403).json({ error: 'No editor access for this Firm.' });
    }

    const { password, company_id, companyId, code, name, firm_type, firmType, gstin, pan, address, city, state, location, status } = req.body || {};
    const authCheck = await verifyUserPassword(db, req.auth.user.id, password);
    if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error });

    const nextCid = companyId || company_id || existing.companyId;
    if (nextCid !== existing.companyId && !assertCompanyAccess(req, nextCid, 'companies', 'editor')) {
      return res.status(403).json({ error: 'No editor access for target Group / Company.' });
    }
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Firm name is required.' });
    }

    const nextCity = city !== undefined ? (String(city).trim() || null) : existing.city;
    const nextState = state !== undefined ? (String(state).trim() || null) : existing.state;
    const nextLoc = location !== undefined
      ? (String(location).trim() || [nextCity, nextState].filter(Boolean).join(', ') || null)
      : ([nextCity, nextState].filter(Boolean).join(', ') || existing.location || null);

    const updated = await db.$transaction(async (tx) => {
      const f = await tx.firm.update({
        where: { id: existing.id },
        data: {
          companyId: nextCid,
          code: code ? String(code).trim().toUpperCase() : existing.code,
          name: String(name).trim(),
          firmType: firmType || firm_type || existing.firmType || 'Weaving',
          gstin: gstin !== undefined ? (String(gstin).trim().toUpperCase() || null) : existing.gstin,
          pan: pan !== undefined ? (String(pan).trim().toUpperCase() || null) : existing.pan,
          address: address !== undefined ? (String(address).trim() || null) : existing.address,
          city: nextCity,
          state: nextState,
          location: nextLoc,
          status: ['Active', 'Inactive'].includes(status) ? status : (existing.status || 'Active')
        }
      });

      await tx.auditLog.create({
        data: {
          companyId: f.companyId,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'UPDATED_FIRM',
          resource: f.name,
          details: `Password-verified edit of Firm ${f.code}${f.gstin ? ` (GSTIN: ${f.gstin})` : ''}`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });
      return f;
    });

    res.json({ ...updated, company_id: updated.companyId, firm_type: updated.firmType });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Delete Firm (requires password verification)
router.delete('/firms/:id', requireAuth, requireModuleAccess('companies', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const existing = await db.firm.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Firm not found.' });
    if (!assertCompanyAccess(req, existing.companyId, 'companies', 'editor')) {
      return res.status(403).json({ error: 'No editor access for this Firm.' });
    }

    const password = req.body?.password || req.headers['x-verify-password'];
    const authCheck = await verifyUserPassword(db, req.auth.user.id, password);
    if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error });

    const [pCount, sCount, prodCount, vCount, stockCount] = await Promise.all([
      db.purchaseBill.count({ where: { firmId: existing.id, isDeleted: false } }),
      db.salesBill.count({ where: { firmId: existing.id, isDeleted: false } }),
      db.productionEntry.count({ where: { firmId: existing.id, isDeleted: false } }),
      db.voucher.count({ where: { firmId: existing.id, isDeleted: false } }),
      db.stockOpening.count({ where: { firmId: existing.id } })
    ]);

    const linkedTotal = pCount + sCount + prodCount + vCount + stockCount;
    if (linkedTotal > 0) {
      return res.status(400).json({
        error: `Cannot delete Firm "${existing.name}": it has ${linkedTotal} linked record(s) (Purchase: ${pCount}, Sales: ${sCount}, Production: ${prodCount}, Vouchers: ${vCount}, Opening Stock: ${stockCount}).`
      });
    }

    await db.$transaction(async (tx) => {
      const accessRows = await tx.userCompanyAccess.findMany({ where: { companyId: existing.companyId } });
      for (const acc of accessRows) {
        if (Array.isArray(acc.firmIds) && acc.firmIds.includes(existing.id)) {
          await tx.userCompanyAccess.update({
            where: { id: acc.id },
            data: { firmIds: acc.firmIds.filter((fid) => fid !== existing.id) }
          });
        }
      }
      await tx.firm.delete({ where: { id: existing.id } });
      await tx.auditLog.create({
        data: {
          companyId: existing.companyId,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'DELETED_FIRM',
          resource: existing.name,
          details: `Password-verified delete of Firm ${existing.code}${existing.gstin ? ` (GSTIN: ${existing.gstin})` : ''}`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });
    });

    res.json({ ok: true, id: existing.id });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Financial Years
router.get('/financial-years', requireAuth, async (req, res) => {
  const db = getDb();
  res.json(await db.financialYear.findMany());
});

router.post('/financial-years', requireAuth, requireModuleAccess('companies', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const { code, label, startDate, endDate } = req.body || {};
    if (!code || !startDate || !endDate) return res.status(400).json({ error: 'Code, startDate, and endDate required.' });
    const fy = await db.financialYear.create({
      data: {
        code,
        label: label || `FY ${code}`,
        startDate: new Date(`${startDate}T00:00:00Z`),
        endDate: new Date(`${endDate}T23:59:59Z`),
        isDefault: false,
        status: 'Active'
      }
    });
    res.status(201).json(fy);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Users, Roles, Per-Company Firm & Viewer/Editor/Hide Permissions
router.get('/users', requireAuth, requireModuleAccess('users', 'viewer'), async (req, res) => {
  const db = getDb();
  const [users, roles, accessList, companies, firms] = await Promise.all([
    db.user.findMany(),
    db.role.findMany(),
    db.userCompanyAccess.findMany(),
    db.company.findMany(),
    db.firm.findMany()
  ]);
  const roleMap = Object.fromEntries(roles.map((r) => [r.id, r]));
  const compMap = Object.fromEntries(companies.map((c) => [c.id, c]));

  const myAdminCompanyIds = req.auth.isMainAdmin
    ? new Set(companies.map((c) => c.id))
    : new Set(req.auth.companyAccess.filter((a) => (a.modulePermissions?.users || 'hide') !== 'hide').map((a) => a.companyId));

  const enrichedUsers = users
    .map((u) => {
      const loginType = u.loginType || roleMap[u.roleId]?.name || LOGIN_TYPES.MANAGER;
      const uAccess = accessList
        .filter((a) => a.userId === u.id && (a.status || 'Active') === 'Active')
        .filter((a) => req.auth.isMainAdmin || myAdminCompanyIds.has(a.companyId))
        .map((a) => ({
          id: a.id,
          companyId: a.companyId,
          companyCode: compMap[a.companyId]?.code || '',
          companyName: compMap[a.companyId]?.name || '',
          firmIds: Array.isArray(a.firmIds) ? a.firmIds : [],
          modulePermissions: a.modulePermissions || getDefaultModulePermissions(loginType),
          status: a.status || 'Active',
          grantedAt: a.grantedAt
        }));

      return {
        id: u.id,
        name: u.name,
        email: u.email,
        loginType,
        roleId: u.roleId,
        role: loginType,
        company_scope: loginType === LOGIN_TYPES.MAIN_ADMIN ? ['ALL'] : uAccess.map((a) => a.companyId),
        companyAccessList: uAccess,
        status: u.status,
        last_active_at: u.lastActiveAt
      };
    })
    .filter((u) => req.auth.isMainAdmin || u.loginType !== LOGIN_TYPES.MAIN_ADMIN);

  res.json({
    roles,
    modules: MODULES,
    companies: companies.filter((c) => myAdminCompanyIds.has(c.id)),
    firms: firms.filter((f) => myAdminCompanyIds.has(f.companyId)),
    users: enrichedUsers
  });
});

// Create User (MainAdmin can create any; Owner can create Owner/Manager/Accountant for their companies)
router.post('/users', requireAuth, requireModuleAccess('users', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const { name, email, password, loginType, companyIds, firmIds, modulePermissions } = req.body || {};
    if (!name || !email) return res.status(400).json({ error: 'Name and email are required.' });

    const chosenType = loginType || LOGIN_TYPES.MANAGER;
    if (chosenType === LOGIN_TYPES.MAIN_ADMIN && !req.auth.isMainAdmin) {
      return res.status(403).json({ error: 'Only Main Company Admin can create another MainAdmin.' });
    }

    const role = await db.role.findUnique({ where: { name: chosenType } });
    if (!role) return res.status(400).json({ error: `Invalid loginType: ${chosenType}` });

    const cleanEmail = String(email).trim().toLowerCase();
    const existing = await db.user.findUnique({ where: { email: cleanEmail } });
    if (existing) return res.status(409).json({ error: 'User with this email already exists.' });

    const hash = await bcrypt.hash(String(password || 'Welcome@123'), 10);
    const created = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: String(name).trim(),
          email: cleanEmail,
          passwordHash: hash,
          loginType: chosenType,
          roleId: role.id,
          status: 'Active'
        }
      });

      const allComps = await tx.company.findMany();
      const targetCompanies = Array.isArray(companyIds) && companyIds.length > 0 && !companyIds.includes('ALL')
        ? companyIds
        : (req.auth.isMainAdmin ? allComps.map((c) => c.id) : req.auth.allowedCompanyIds);

      const defaultMp = modulePermissions || getDefaultModulePermissions(chosenType);

      for (const cid of targetCompanies) {
        if (!req.auth.isMainAdmin && !assertCompanyAccess(req, cid, 'users', 'editor')) continue;
        await tx.userCompanyAccess.create({
          data: {
            userId: user.id,
            companyId: cid,
            access: chosenType === LOGIN_TYPES.OWNER || chosenType === LOGIN_TYPES.MAIN_ADMIN ? 'admin' : 'viewer',
            firmIds: Array.isArray(firmIds) ? firmIds : [],
            modulePermissions: defaultMp,
            status: 'Active',
            grantedByUserId: req.auth.user.id
          }
        });
      }

      await tx.auditLog.create({
        data: {
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'CREATED_USER',
          resource: user.email,
          details: `Login Type: ${chosenType}, Companies: ${targetCompanies.length}`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });

      return user;
    });

    res.status(201).json({ id: created.id, name: created.name, email: created.email, loginType: chosenType, status: created.status });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Grant or Update a User's Company Access (Firm Ownership + Per-Function Viewer/Editor/Hide)
router.put('/users/:userId/company-access', requireAuth, requireModuleAccess('users', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const { companyId, firmIds, modulePermissions, status } = req.body || {};
    if (!companyId) return res.status(400).json({ error: 'companyId is required.' });
    if (!req.auth.isMainAdmin && !assertCompanyAccess(req, companyId, 'users', 'editor')) {
      return res.status(403).json({ error: 'You do not have permission to manage access for this company.' });
    }

    const targetUser = await db.user.findUnique({ where: { id: req.params.userId } });
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    const defaults = getDefaultModulePermissions(targetUser.loginType || LOGIN_TYPES.MANAGER);
    const mergedModules = { ...defaults, ...(modulePermissions || {}) };

    const rec = await db.userCompanyAccess.upsert({
      where: { userId_companyId: { userId: targetUser.id, companyId } },
      create: {
        userId: targetUser.id,
        companyId,
        access: targetUser.loginType === LOGIN_TYPES.OWNER ? 'admin' : 'viewer',
        firmIds: Array.isArray(firmIds) ? firmIds : [],
        modulePermissions: mergedModules,
        status: status || 'Active',
        grantedByUserId: req.auth.user.id,
        grantedAt: new Date()
      },
      update: {
        ...(Array.isArray(firmIds) ? { firmIds } : {}),
        ...(modulePermissions ? { modulePermissions: mergedModules } : {}),
        ...(status ? { status } : { status: 'Active' }),
        grantedByUserId: req.auth.user.id
      }
    });

    const comp = await db.company.findUnique({ where: { id: companyId } });
    await db.auditLog.create({
      data: {
        companyId,
        userId: req.auth.user.id,
        userEmail: req.auth.user.email,
        action: 'UPDATED_COMPANY_ACCESS',
        resource: targetUser.email,
        companyName: comp?.name || '',
        details: `Updated firm scope (${(rec.firmIds || []).length || 'All'}) & module permissions`,
        ipAddress: req.ip || '127.0.0.1'
      }
    });

    res.json(rec);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Instantly Revoke / Remove a User's Access to a Company (Security Control)
router.delete('/users/company-access/:accessId', requireAuth, requireModuleAccess('users', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const acc = await db.userCompanyAccess.findUnique({ where: { id: req.params.accessId } });
    if (!acc) return res.status(404).json({ error: 'Company access record not found.' });
    if (!req.auth.isMainAdmin && !assertCompanyAccess(req, acc.companyId, 'users', 'editor')) {
      return res.status(403).json({ error: 'Access denied to revoke for this company.' });
    }
    if (acc.userId === req.auth.user.id && req.auth.isMainAdmin) {
      return res.status(400).json({ error: 'MainAdmin cannot revoke own access.' });
    }

    const [targetUser, comp] = await Promise.all([
      db.user.findUnique({ where: { id: acc.userId } }),
      db.company.findUnique({ where: { id: acc.companyId } })
    ]);

    await db.userCompanyAccess.delete({ where: { id: acc.id } });

    await db.auditLog.create({
      data: {
        companyId: acc.companyId,
        userId: req.auth.user.id,
        userEmail: req.auth.user.email,
        action: 'REVOKED_COMPANY_ACCESS',
        resource: targetUser?.email || acc.userId,
        companyName: comp?.name || '',
        details: `Immediately revoked access to ${comp?.name || acc.companyId}`,
        ipAddress: req.ip || '127.0.0.1'
      }
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/users/:id', requireAuth, requireModuleAccess('users', 'editor'), async (req, res) => {
  try {
    const db = getDb();
    const { status } = req.body || {};
    await db.user.update({
      where: { id: req.params.id },
      data: { ...(status ? { status } : {}) }
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Audit Logs
router.get('/audit-logs', requireAuth, requireModuleAccess('audit_logs', 'viewer'), async (req, res) => {
  const db = getDb();
  const allowedIds = resolveAllowedCompanyIds(req, [], 'audit_logs');
  const logs = await db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 150 });
  const visible = req.auth.isMainAdmin
    ? logs
    : logs.filter((l) => !l.companyId || allowedIds.includes(l.companyId));

  res.json(visible.map((l) => ({
    ...l,
    timestamp: l.createdAt,
    user_email: l.userEmail,
    company_name: l.companyName || 'All Companies',
    ip_address: l.ipAddress
  })));
});

// Settings
router.get('/settings', requireAuth, requireModuleAccess('settings', 'viewer'), async (req, res) => {
  const db = getDb();
  const settings = typeof db.getSettings === 'function' ? db.getSettings() : {
    organization_name: 'Maruti Fab Textile Group',
    default_fy: '2026-27',
    currency: 'INR',
    default_interest_rate: 15,
    default_credit_days: 45,
    sync_retry_limit: 3
  };
  res.json({
    settings: {
      ...settings,
      gst_api_key: settings.gst_api_key ? '••••••••' + String(settings.gst_api_key).slice(-4) : '',
      gst_api_configured: Boolean(settings.gst_api_key || ENV.GST_API_KEY),
      google_oauth_configured: Boolean(ENV.GOOGLE_CLIENT_ID && ENV.GOOGLE_CLIENT_SECRET),
      google_service_account_configured: Boolean(ENV.GOOGLE_SERVICE_ACCOUNT_KEY_PATH)
    },
    dbStatus: { ...getDbStatus(), queue: getQueueStatus() }
  });
});

router.put('/settings', requireAuth, requireModuleAccess('settings', 'editor'), async (req, res) => {
  const db = getDb();
  const payload = { ...(req.body || {}) };
  // Preserve existing gst_api_key if masked placeholder sent back
  if (typeof payload.gst_api_key === 'string' && payload.gst_api_key.startsWith('••••')) {
    delete payload.gst_api_key;
  }
  const next = typeof db.saveSettings === 'function' ? db.saveSettings(payload) : payload;
  await db.auditLog.create({
    data: {
      userId: req.auth.user.id,
      userEmail: req.auth.user.email,
      action: 'UPDATED_SETTINGS',
      resource: 'Workspace Settings',
      details: 'Updated system configuration',
      ipAddress: req.ip || '127.0.0.1'
    }
  });
  res.json(next);
});

router.post('/system/clear', requireAuth, requireModuleAccess('settings', 'editor'), async (req, res) => {
  const db = getDb();
  if (typeof db.clearBusinessData === 'function') {
    db.clearBusinessData();
  }
  res.json({ ok: true, message: 'Business records cleared.' });
});

module.exports = router;
