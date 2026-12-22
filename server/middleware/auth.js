const jwt = require('jsonwebtoken');
const { ENV } = require('../config/env');
const { getDb } = require('../config/prisma');

async function loadAuthContext(userId) {
  const db = getDb();
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.status !== 'Active') return null;

  const role = await db.role.findUnique({ where: { id: user.roleId } });
  const perms = await db.permission.findMany({ where: { roleId: user.roleId } });
  const companyAccess = await db.userCompanyAccess.findMany({ where: { userId: user.id } });

  const isSuperAdmin = role?.name === 'Super Admin';
  const permSet = new Set(perms.map((p) => `${p.resource}:${p.action}`));
  const allowedCompanyIds = companyAccess.map((a) => a.companyId);

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      roleId: user.roleId,
      roleName: role?.name || 'Viewer',
      lastActiveAt: user.lastActiveAt
    },
    isSuperAdmin,
    permissions: perms.map((p) => `${p.resource}:${p.action}`),
    hasPermission: (resource, action) => isSuperAdmin || permSet.has(`${resource}:${action}`),
    allowedCompanyIds,
    companyAccess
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
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requirePermission(resource, action) {
  return (req, res, next) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!req.auth.hasPermission(resource, action)) {
      return res.status(403).json({
        error: `Forbidden: requires ${resource}:${action} permission.`
      });
    }
    next();
  };
}

function resolveAllowedCompanyIds(req, requestedIds = []) {
  if (!req.auth) return [];
  if (req.auth.isSuperAdmin) return requestedIds;
  const allowed = new Set(req.auth.allowedCompanyIds);
  if (requestedIds.length === 0) return [...allowed];
  return requestedIds.filter((id) => allowed.has(id));
}

function assertCompanyAccess(req, companyId) {
  if (!req.auth) return false;
  if (req.auth.isSuperAdmin) return true;
  return req.auth.allowedCompanyIds.includes(companyId);
}

module.exports = {
  loadAuthContext,
  requireAuth,
  requirePermission,
  resolveAllowedCompanyIds,
  assertCompanyAccess
};
