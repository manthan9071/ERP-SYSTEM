const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const { getDb, getDbStatus } = require('../../config/prisma');
const { ENV } = require('../../config/env');
const { requireAuth, requirePermission, resolveAllowedCompanyIds, assertCompanyAccess } = require('../../middleware/auth');
const { CATEGORY_SCHEMAS } = require('../googleSheets/sheetsApiService');
const { getQueueStatus } = require('../sync/syncQueue');
const { getLastDataUpdatedAt } = require('../../services/excelService');

// Global Meta for Authenticated User
router.get('/meta', requireAuth, async (req, res) => {
  const db = getDb();
  const allowedIds = resolveAllowedCompanyIds(req, []);
  const compWhere = req.auth.isSuperAdmin ? {} : { id: { in: allowedIds } };
  const scopeWhere = req.auth.isSuperAdmin ? {} : { companyId: { in: allowedIds } };

  const [companies, firms, financialYears, sources, salesBills, purchaseBills] = await Promise.all([
    db.company.findMany({ where: compWhere }),
    db.firm.findMany({ where: scopeWhere }),
    db.financialYear.findMany(),
    db.googleDataSource.findMany({ where: scopeWhere }),
    db.salesBill.findMany({ where: { ...scopeWhere, isDeleted: false } }),
    db.purchaseBill.findMany({ where: { ...scopeWhere, isDeleted: false } })
  ]);

  const mappedFirms = firms.map((f) => ({ ...f, company_id: f.companyId, firm_type: f.firmType }));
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
    permissions: req.auth.permissions,
    companies,
    firms: mappedFirms,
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
router.get('/companies', requireAuth, requirePermission('companies', 'read'), async (req, res) => {
  const db = getDb();
  const allowedIds = resolveAllowedCompanyIds(req, []);
  const compWhere = req.auth.isSuperAdmin ? {} : { id: { in: allowedIds } };
  const firmWhere = req.auth.isSuperAdmin ? {} : { companyId: { in: allowedIds } };

  const [companies, firms] = await Promise.all([
    db.company.findMany({ where: compWhere }),
    db.firm.findMany({ where: firmWhere })
  ]);
  res.json({
    companies: companies.map((c) => ({ ...c, base_currency: c.baseCurrency })),
    firms: firms.map((f) => ({ ...f, company_id: f.companyId, firm_type: f.firmType }))
  });
});

router.post('/companies', requireAuth, requirePermission('companies', 'write'), async (req, res) => {
  try {
    const db = getDb();
    const { code, name, gstin, pan, city, state } = req.body || {};
    if (!code || !name) return res.status(400).json({ error: 'Company code and name are required.' });

    const comp = await db.$transaction(async (tx) => {
      const c = await tx.company.create({
        data: {
          code: String(code).trim().toUpperCase(),
          name: String(name).trim(),
          gstin: gstin || null,
          pan: pan || null,
          city: city || null,
          state: state || null,
          baseCurrency: 'INR',
          status: 'Active'
        }
      });
      await tx.userCompanyAccess.create({
        data: { userId: req.auth.user.id, companyId: c.id, access: 'admin' }
      });
      await tx.auditLog.create({
        data: {
          companyId: c.id,
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'CREATED_COMPANY',
          resource: c.name,
          companyName: c.name,
          details: `Created company ${c.code}`,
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

router.post('/firms', requireAuth, requirePermission('companies', 'write'), async (req, res) => {
  try {
    const db = getDb();
    const { company_id, companyId, code, name, firm_type, firmType, gstin, location } = req.body || {};
    const cid = companyId || company_id;
    if (!cid || !name) return res.status(400).json({ error: 'Company and firm name are required.' });
    if (!assertCompanyAccess(req, cid)) return res.status(403).json({ error: 'Access denied.' });

    const firm = await db.firm.create({
      data: {
        companyId: cid,
        code: String(code || name.slice(0, 6)).trim().toUpperCase(),
        name: String(name).trim(),
        firmType: firmType || firm_type || 'Weaving',
        gstin: gstin || null,
        location: location || null,
        status: 'Active'
      }
    });
    res.status(201).json({ ...firm, company_id: firm.companyId, firm_type: firm.firmType });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Financial Years
router.get('/financial-years', requireAuth, async (req, res) => {
  const db = getDb();
  res.json(await db.financialYear.findMany());
});

router.post('/financial-years', requireAuth, requirePermission('companies', 'write'), async (req, res) => {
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

// Users, Roles & Company Permissions
router.get('/users', requireAuth, requirePermission('users', 'read'), async (req, res) => {
  const db = getDb();
  const [users, roles, permissions, accessList] = await Promise.all([
    db.user.findMany(),
    db.role.findMany(),
    db.permission.findMany(),
    db.userCompanyAccess.findMany()
  ]);
  const roleMap = Object.fromEntries(roles.map((r) => [r.id, r]));

  res.json({
    roles,
    users: users.map((u) => {
      const role = roleMap[u.roleId];
      const uPerms = permissions.filter((p) => p.roleId === u.roleId);
      const uAccess = accessList.filter((a) => a.userId === u.id).map((a) => a.companyId);
      const hasRes = (r) => role?.name === 'Super Admin' || uPerms.some((p) => p.resource === r);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        roleId: u.roleId,
        role: role?.name || 'Viewer',
        company_scope: role?.name === 'Super Admin' ? ['ALL'] : uAccess,
        permissions: {
          dashboard: hasRes('dashboard'),
          analytics: hasRes('analytics'),
          sheets: hasRes('sheets'),
          export: role?.name === 'Super Admin' || uPerms.some((p) => p.action === 'export'),
          admin: role?.name === 'Super Admin' || hasRes('users')
        },
        status: u.status,
        last_active_at: u.lastActiveAt
      };
    })
  });
});

router.post('/users', requireAuth, requirePermission('users', 'admin'), async (req, res) => {
  try {
    const db = getDb();
    const { name, email, password, roleId, roleName, companyIds } = req.body || {};
    if (!name || !email) return res.status(400).json({ error: 'Name and email are required.' });

    const role = roleId
      ? await db.role.findUnique({ where: { id: roleId } })
      : await db.role.findUnique({ where: { name: roleName || 'Viewer' } });
    if (!role) return res.status(400).json({ error: 'Invalid role.' });

    const hash = await bcrypt.hash(String(password || 'Welcome@123'), 10);
    const created = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: String(name).trim(),
          email: String(email).trim().toLowerCase(),
          passwordHash: hash,
          roleId: role.id,
          status: 'Active'
        }
      });

      const targetCompanies = Array.isArray(companyIds) && companyIds.length > 0 && !companyIds.includes('ALL')
        ? companyIds
        : (await tx.company.findMany()).map((c) => c.id);

      for (const cid of targetCompanies) {
        await tx.userCompanyAccess.create({
          data: { userId: user.id, companyId: cid, access: role.name === 'Super Admin' ? 'admin' : 'read' }
        });
      }

      await tx.auditLog.create({
        data: {
          userId: req.auth.user.id,
          userEmail: req.auth.user.email,
          action: 'CREATED_USER',
          resource: user.email,
          details: `Role: ${role.name}, Companies: ${targetCompanies.length}`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });

      return user;
    });

    res.status(201).json({ id: created.id, name: created.name, email: created.email, role: role.name, status: created.status });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/users/:id', requireAuth, requirePermission('users', 'admin'), async (req, res) => {
  try {
    const db = getDb();
    const { roleId, status, companyIds } = req.body || {};
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: req.params.id },
        data: { ...(roleId ? { roleId } : {}), ...(status ? { status } : {}) }
      });
      if (Array.isArray(companyIds)) {
        await tx.userCompanyAccess.deleteMany({ where: { userId: req.params.id } });
        for (const cid of companyIds.filter((x) => x !== 'ALL')) {
          await tx.userCompanyAccess.create({
            data: { userId: req.params.id, companyId: cid, access: 'read' }
          });
        }
      }
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Audit Logs
router.get('/audit-logs', requireAuth, requirePermission('users', 'read'), async (req, res) => {
  const db = getDb();
  const logs = await db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 150 });
  res.json(logs.map((l) => ({
    ...l,
    timestamp: l.createdAt,
    user_email: l.userEmail,
    company_name: l.companyName || 'All Companies',
    ip_address: l.ipAddress
  })));
});

// Settings
router.get('/settings', requireAuth, requirePermission('settings', 'read'), async (req, res) => {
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
      google_oauth_configured: Boolean(ENV.GOOGLE_CLIENT_ID && ENV.GOOGLE_CLIENT_SECRET),
      google_service_account_configured: Boolean(ENV.GOOGLE_SERVICE_ACCOUNT_KEY_PATH)
    },
    dbStatus: { ...getDbStatus(), queue: getQueueStatus() }
  });
});

router.put('/settings', requireAuth, requirePermission('settings', 'admin'), async (req, res) => {
  const db = getDb();
  const next = typeof db.saveSettings === 'function' ? db.saveSettings(req.body || {}) : req.body;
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

router.post('/system/clear', requireAuth, requirePermission('settings', 'admin'), async (req, res) => {
  const db = getDb();
  if (typeof db.clearBusinessData === 'function') {
    db.clearBusinessData();
  }
  res.json({ ok: true, message: 'Business records cleared.' });
});

module.exports = router;
