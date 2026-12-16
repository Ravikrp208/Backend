const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { AdminUser, ScannerUser } = require('../models');

function signAuthToken(user, role) {
  const id = String(user.id || user._id);
  return jwt.sign(
    {
      sub: id,
      role,
      username: user.username,
      email: user.email,
      fullName: user.full_name,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.festpass_token) {
    return req.cookies.festpass_token;
  }
  return null;
}

function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    try {
      const token = extractToken(req);
      if (!token) {
        return res.status(401).json({ error: 'Authentication required.' });
      }

      let payload;
      try {
        payload = jwt.verify(token, env.jwtSecret);
      } catch (_) {
        return res.status(401).json({ error: 'Session expired or invalid token.' });
      }

      if (!allowedRoles.includes(payload.role)) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions.' });
      }

      const Model = payload.role === 'admin' ? AdminUser : ScannerUser;
      const user = await Model.findById(payload.sub)
        .select('username email full_name is_active counter_name gate_zone role_level')
        .lean();

      if (!user || !user.is_active) {
        return res.status(401).json({ error: 'Account is disabled or no longer exists.' });
      }

      req.user = {
        id: String(user._id),
        role: payload.role,
        username: user.username,
        email: user.email,
        fullName: user.full_name,
        counterName: user.counter_name || null,
        gateZone: user.gate_zone || null,
        roleLevel: user.role_level || null,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  signAuthToken,
  requireRole,
  extractToken,
};
