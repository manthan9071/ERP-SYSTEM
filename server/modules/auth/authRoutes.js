const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const router = express.Router();
const { ENV } = require('../../config/env');
const { getDb } = require('../../config/prisma');
const { requireAuth, loadAuthContext } = require('../../middleware/auth');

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
      return res.status(403).json({ error: 'Account is disabled. Contact your administrator.' });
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
      { sub: user.id, email: user.email, role: ctx.user.roleName },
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
        details: `Signed in as ${ctx.user.roleName}`,
        ipAddress: req.ip || '127.0.0.1'
      }
    });

    res.json({
      user: ctx.user,
      permissions: ctx.permissions,
      allowedCompanyIds: ctx.allowedCompanyIds,
      isSuperAdmin: ctx.isSuperAdmin
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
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
  res.json({
    user: req.auth.user,
    permissions: req.auth.permissions,
    allowedCompanyIds: req.auth.allowedCompanyIds,
    isSuperAdmin: req.auth.isSuperAdmin
  });
});

module.exports = router;
