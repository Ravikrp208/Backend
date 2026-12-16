const express = require('express');
const bcrypt = require('bcryptjs');
const { AdminUser, ScannerUser } = require('../models');
const { signAuthToken, requireRole } = require('../middleware/auth');
const { loginSchema, formatZodError } = require('../middleware/validate');
const env = require('../config/env');

const router = express.Router();

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function findAccountByIdentifier(Model, identifier) {
  const normalized = identifier.trim();
  const exactInsensitive = new RegExp(`^${escapeRegex(normalized)}$`, 'i');
  return Model.findOne({
    $or: [{ username: exactInsensitive }, { email: normalized.toLowerCase() }],
  });
}

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    const { identifier, password, role: requestedRole } = parsed.data;

    let account = null;
    let role = null;

    if (requestedRole === 'admin') {
      account = await findAccountByIdentifier(AdminUser, identifier);
      role = 'admin';
    } else if (requestedRole === 'scanner') {
      account = await findAccountByIdentifier(ScannerUser, identifier);
      role = 'scanner';
    } else {
      const adminAcc = await findAccountByIdentifier(AdminUser, identifier);
      if (adminAcc) {
        account = adminAcc;
        role = 'admin';
      } else {
        const scannerAcc = await findAccountByIdentifier(ScannerUser, identifier);
        if (scannerAcc) {
          account = scannerAcc;
          role = 'scanner';
        }
      }
    }

    if (!account) {
      if (requestedRole === 'admin') {
        const scannerMatch = await findAccountByIdentifier(ScannerUser, identifier);
        if (scannerMatch && (await bcrypt.compare(password, scannerMatch.password_hash))) {
          return res.status(403).json({
            error: 'This account belongs to Food Scanner. Please switch to the Food Scanner tab to sign in.',
          });
        }
      } else if (requestedRole === 'scanner') {
        const adminMatch = await findAccountByIdentifier(AdminUser, identifier);
        if (adminMatch && (await bcrypt.compare(password, adminMatch.password_hash))) {
          return res.status(403).json({
            error: 'This account belongs to Admin. Please switch to the "Admin" tab above to sign in.',
          });
        }
      }
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    if (!account.is_active) {
      return res.status(403).json({ error: 'This account has been deactivated.' });
    }

    const validPassword = await bcrypt.compare(password, account.password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    account.last_login_at = new Date();
    await account.save();

    const token = signAuthToken(account, role);

    res.cookie('festpass_token', token, {
      httpOnly: true,
      sameSite: env.nodeEnv === 'production' ? 'none' : 'lax',
      secure: env.nodeEnv === 'production',
      maxAge: 12 * 60 * 60 * 1000,
    });

    return res.json({
      token,
      user: {
        id: String(account._id),
        role,
        username: account.username,
        email: account.email,
        fullName: account.full_name,
        counterName: account.counter_name || null,
        gateZone: account.gate_zone || null,
        roleLevel: account.role_level || null,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireRole('admin', 'scanner'), (req, res) => {
  res.json({ user: req.user });
});

router.post('/logout', (_req, res) => {
  res.clearCookie('festpass_token', {
    httpOnly: true,
    sameSite: env.nodeEnv === 'production' ? 'none' : 'lax',
    secure: env.nodeEnv === 'production',
  });
  res.json({ message: 'Signed out successfully.' });
});

module.exports = router;
