const jwt = require('jsonwebtoken');
const { ENV } = require('../config/env');
const { getDb } = require('../config/prisma');
const { MODULES, LOGIN_TYPES, getDefaultModulePermissions } = require('../config/permissions');

const LEVEL_RANK = { hide: 0, viewer: 1, editor: 2 };

async function loadAuthContext(userId) {
  const db = getDb();
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.status !== 'Active') return null;

  const role = await db.role.findUnique({ where: { id: user.roleId } });
  const loginType = user.loginType || role?.name || LOGIN_TYPES.MAIN_ADMIN;
  const isMainAdmin = loginType === LOGIN_TYPES.MAIN_ADMIN || role?.name === 'Super Admin';
  const perms = await db.permission.findMany({ where: { roleId: user.roleId } });

  const allAccess = await db.userCompanyAccess.findMany({ where: { userId: user.id } });
  const activeAccess = allAccess.filter((a) => (a.status || 'Active') === 'Active');

  const companies = await db.company.findMany();
  const compMap = Object.fromEntries(companies.map((c) => [c.id, c]));

  // Normalize per-company access details
  const normalizedAccess = activeAccess
    .filter((a) => compMap[a.companyId])
    .map((a) => {
      const defaults = getDefaultModulePermissions(loginType);
      const mp = a.modulePermissions && Object.keys(a.modulePermissions).length > 0
        ? { ...defaults, ...a.modulePermissions }
        : defaults;
      return {
        id: a.id,
        companyId: a.companyId,
        companyCode: compMap[a.companyId].code,
        companyName: compMap[a.companyId].name,
        access: a.access || 'viewer',
        firmIds: Array.isArray(a.firmIds) ? a.firmIds : [],
        modulePermissions: mp,
        status: a.status || 'Active'
      };
    });

  // Compute effective module permissions across all active companies
  const effectiveModules = {};
  for (const m of MODULES) {
    if (isMainAdmin) {
      effectiveModules[m.key] = 'editor';
      continue;
    }
    let best = 'hide';
    for (const acc of normalizedAccess) {
      const lvl = acc.modulePermissions[m.key] || 'hide';
      if ((LEVEL_RANK[lvl] || 0) > (LEVEL_RANK[best] || 0)) best = lvl;
    }
    effectiveModules[m.key] = best;
  }

  const allowedCompanyIds = isMainAdmin
    ? companies.map((c) => c.id)
    : normalizedAccess.map((a) => a.companyId);

  const permSet = new Set(perms.map((p) => `${p.resource}:${p.action}`));

  const getCompanyModuleLevel = (companyId, moduleKey) => {
    if (isMainAdmin) return 'editor';
    const acc = normalizedAccess.find((a) => a.companyId === companyId);
    if (!acc) return 'hide';
    return acc.modulePermissions[moduleKey] || 'hide';
  };

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      loginType,
      roleId: user.roleId,
      roleName: role?.name || loginType,
      lastActiveAt: user.lastActiveAt
    },
    loginType,
    isMainAdmin,
    isSuperAdmin: isMainAdmin,
    permissions: perms.map((p) => `${p.resource}:${p.action}`),
    effectiveModules,
    companyAccess: normalizedAccess,
    allowedCompanyIds,
    getCompanyModuleLevel,
    hasModuleAccess: (moduleKey, minLevel = 'viewer') => {
      if (isMainAdmin) return true;
      return (LEVEL_RANK[effectiveModules[moduleKey] || 'hide'] || 0) >= (LEVEL_RANK[minLevel] || 1);
    },
    hasPermission: (resource, action) => {
      if (isMainAdmin) return true;
      const minLevel = ['write', 'sync', 'admin', 'export'].includes(action) ? 'editor' : 'viewer';
      if (effectiveModules[resource]) {
        return (LEVEL_RANK[effectiveModules[resource]] || 0) >= (LEVEL_RANK[minLevel] || 1);
      }
      return permSet.has(`${resource}:${action}`);
    }
  };
}

async function requireAuth(req, res, next) {
  try {
    const cookieToken = req.cookies?.[ENV.AUTH_COOKIE_NAME];
    const header = req.headers.authorization || '';
    const bearerToken = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    const token = cookieToken || bearerToken;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }

    const decoded = jwt.verify(token, ENV.JWT_SECRET);
    const ctx = await loadAuthContext(decoded.sub);
    if (!ctx) {
      return res.status(401).json({ error: 'Session expired or user inactive.' });
    }

    req.auth = ctx;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requirePermission(resource, action = 'read') {
  return (req, res, next) => {
    if (!req.auth) return res.status(401).json({ error: 'Authentication required.' });
    if (!req.auth.hasPermission(resource, action)) {
      return res.status(403).json({ error: `Access denied: ${resource} (${action}) is restricted for your account.` });
    }
    next();
  };
}

function requireModuleAccess(moduleKey, minLevel = 'viewer') {
  return (req, res, next) => {
    if (!req.auth) return res.status(401).json({ error: 'Authentication required.' });
    if (!req.auth.hasModuleAccess(moduleKey, minLevel)) {
      return res.status(403).json({ error: `Access denied: "${moduleKey}" requires ${minLevel} access.` });
    }
    next();
  };
}

function resolveAllowedCompanyIds(req, requestedIds = [], moduleKey = null) {
  if (!req.auth) return [];
  if (req.auth.isMainAdmin) return requestedIds;

  let eligible = req.auth.companyAccess;
  if (moduleKey) {
    eligible = eligible.filter((a) => (LEVEL_RANK[a.modulePermissions[moduleKey] || 'hide'] || 0) >= 1);
  }
  const allowedSet = new Set(eligible.map((a) => a.companyId));
  if (requestedIds.length === 0) return [...allowedSet];
  return requestedIds.filter((id) => allowedSet.has(id));
}

function resolveAllowedFirmIds(req, companyIds = [], requestedFirmIds = []) {
  if (!req.auth || req.auth.isMainAdmin) return requestedFirmIds;
  const targetCompanyIds = companyIds.length > 0 ? companyIds : req.auth.allowedCompanyIds;

  const restrictedSets = [];
  for (const cid of targetCompanyIds) {
    const acc = req.auth.companyAccess.find((a) => a.companyId === cid);
    if (acc && Array.isArray(acc.firmIds) && acc.firmIds.length > 0) {
      restrictedSets.push(acc.firmIds);
    } else {
      // If any selected company allows ALL firms, we shouldn't block other companies' firms here
      return requestedFirmIds;
    }
  }
  if (restrictedSets.length === 0) return requestedFirmIds;
  const allowedFirms = new Set(restrictedSets.flat());
  if (requestedFirmIds.length === 0) return [...allowedFirms];
  return requestedFirmIds.filter((fid) => allowedFirms.has(fid));
}

function assertCompanyAccess(req, companyId, moduleKey = null, minLevel = 'viewer') {
  if (!req.auth) return false;
  if (req.auth.isMainAdmin) return true;
  const acc = req.auth.companyAccess.find((a) => a.companyId === companyId);
  if (!acc) return false;
  if (!moduleKey) return true;
  return (LEVEL_RANK[acc.modulePermissions[moduleKey] || 'hide'] || 0) >= (LEVEL_RANK[minLevel] || 1);
}

module.exports = {
  LEVEL_RANK,
  loadAuthContext,
  requireAuth,
  requirePermission,
  requireModuleAccess,
  resolveAllowedCompanyIds,
  resolveAllowedFirmIds,
  assertCompanyAccess
};
