const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const router = express.Router();
const { ENV } = require('../../config/env');
const { getDb } = require('../../config/prisma');
const { LOGIN_TYPES, getDefaultModulePermissions } = require('../../config/permissions');
const { requireAuth, loadAuthContext } = require('../../middleware/auth');

const ALLOWED_SELF_REGISTER = [LOGIN_TYPES.OWNER, LOGIN_TYPES.MANAGER, LOGIN_TYPES.ACCOUNTANT];

function formatAuthResponse(ctx) {
  return {
    user: ctx.user,
    loginType: ctx.loginType,
    isMainAdmin: ctx.isMainAdmin,
    isSuperAdmin: ctx.isMainAdmin,
    permissions: ctx.permissions,
    effectiveModules: ctx.effectiveModules,
    companyAccess: ctx.companyAccess,
    allowedCompanyIds: ctx.allowedCompanyIds
  };
}

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const db = getDb();
    const user = await db.user.findUnique({ where: { email: String(email).trim().toLowerCase() } });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.status !== 'Active') {
      return res.status(403).json({ error: 'Account is disabled. Contact your Main Company Admin.' });
    }

    const valid = await bcrypt.compare(String(password), user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    await db.user.update({
      where: { id: user.id },
      data: { lastActiveAt: new Date() }
    });

    const ctx = await loadAuthContext(user.id);
    const token = jwt.sign(
      { sub: user.id, email: user.email, loginType: ctx.loginType },
      ENV.JWT_SECRET,
      { expiresIn: '12h' }
    );

    res.cookie(ENV.AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: ENV.NODE_ENV === 'production',
      maxAge: 12 * 60 * 60 * 1000
    });

    await db.auditLog.create({
      data: {
        userId: user.id,
        userEmail: user.email,
        action: 'USER_LOGIN',
        resource: 'Authentication',
        details: `Signed in as ${ctx.loginType}`,
        ipAddress: req.ip || '127.0.0.1'
      }
    });

    res.json(formatAuthResponse(ctx));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Register Owner, Manager, or Accountant (with optional Company Join Code)
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, loginType, companyCode } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }

    const chosenType = ALLOWED_SELF_REGISTER.includes(loginType) ? loginType : LOGIN_TYPES.MANAGER;
    const cleanEmail = String(email).trim().toLowerCase();
    const db = getDb();

    const existing = await db.user.findUnique({ where: { email: cleanEmail } });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    let role = await db.role.findUnique({ where: { name: chosenType } });
    if (!role) {
      role = await db.role.create({ data: { name: chosenType, description: `${chosenType} role`, isSystem: true } });
    }

    let targetCompany = null;
    if (companyCode && String(companyCode).trim()) {
      const codeStr = String(companyCode).trim().toUpperCase();
      targetCompany = await db.company.findUnique({ where: { accessCode: codeStr } });
      if (!targetCompany) {
        return res.status(404).json({ error: `Invalid Company Join Code "${codeStr}". Ask the Company Admin for a valid code.` });
      }
    }

    const hash = await bcrypt.hash(String(password), 10);
    const createdUser = await db.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          name: String(name).trim(),
          email: cleanEmail,
          passwordHash: hash,
          loginType: chosenType,
          roleId: role.id,
          status: 'Active',
          lastActiveAt: new Date()
        }
      });

      if (targetCompany) {
        await tx.userCompanyAccess.create({
          data: {
            userId: u.id,
            companyId: targetCompany.id,
            access: chosenType === LOGIN_TYPES.OWNER ? 'admin' : 'viewer',
            firmIds: [],
            modulePermissions: getDefaultModulePermissions(chosenType),
            status: 'Active'
          }
        });
      }

      await tx.auditLog.create({
        data: {
          companyId: targetCompany?.id || null,
          userId: u.id,
          userEmail: u.email,
          action: 'USER_REGISTERED',
          resource: 'Authentication',
          companyName: targetCompany?.name || null,
          details: `Registered as ${chosenType}${targetCompany ? ` and joined ${targetCompany.code}` : ''}`,
          ipAddress: req.ip || '127.0.0.1'
        }
      });

      return u;
    });

    const ctx = await loadAuthContext(createdUser.id);
    const token = jwt.sign(
      { sub: createdUser.id, email: createdUser.email, loginType: ctx.loginType },
      ENV.JWT_SECRET,
      { expiresIn: '12h' }
    );

    res.cookie(ENV.AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: ENV.NODE_ENV === 'production',
      maxAge: 12 * 60 * 60 * 1000
    });

    res.status(201).json(formatAuthResponse(ctx));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/logout', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    await db.auditLog.create({
      data: {
        userId: req.auth.user.id,
        userEmail: req.auth.user.email,
        action: 'USER_LOGOUT',
        resource: 'Authentication',
        details: 'Signed out',
        ipAddress: req.ip || '127.0.0.1'
      }
    });
  } catch {}
  res.clearCookie(ENV.AUTH_COOKIE_NAME);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json(formatAuthResponse(req.auth));
});

module.exports = router;
