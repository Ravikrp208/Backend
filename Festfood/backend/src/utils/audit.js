const { AdminAuditLog } = require('../models');

async function logAdminAction(
  sessionOrNull,
  { adminUser, action, targetType, targetId = null, details = {}, ipAddress = null }
) {
  const payload = {
    admin_user_id: adminUser?.id || null,
    admin_email: adminUser?.email || null,
    action,
    target_type: targetType,
    target_id: targetId ? String(targetId) : null,
    details,
    ip_address: ipAddress,
  };

  if (sessionOrNull) {
    await AdminAuditLog.create([payload], { session: sessionOrNull });
  } else {
    await AdminAuditLog.create(payload);
  }
}

module.exports = { logAdminAction };
