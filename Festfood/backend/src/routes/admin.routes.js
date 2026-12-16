const express = require('express');
const bcrypt = require('bcryptjs');
const { requireRole } = require('../middleware/auth');
const {
  adminUpdateRegistrationSchema,
  bulkRegistrationSchema,
  qrQuotaSchema,
  qrRevokeSchema,
  rejectSchema,
  createScannerSchema,
  updateScannerSchema,
  formatZodError,
} = require('../middleware/validate');
const {
  getDashboardStats,
  getAnalyticsSummary,
  listRegistrations,
  getRegistrationDetails,
  updateRegistration,
  approveRegistration,
  resendVerificationEmail,
  rejectRegistration,
  deleteRegistration,
  bulkProcessRegistrations,
  revokeQrCode,
  reactivateQrCode,
  updateQrQuota,
  regenerateQrCode,
} = require('../services/registration.service');
const { listScanLogs, listFestAccessLogs } = require('../services/qr.service');
const {
  generateCsvBuffer,
  generateXlsxBuffer,
  generateFestAccessCsvBuffer,
  generateFestAccessXlsxBuffer,
  generateRegistrationsCsvBuffer,
  generateRegistrationsXlsxBuffer,
} = require('../services/export.service');
const { ScannerUser, AdminAuditLog } = require('../models');
const { logAdminAction } = require('../utils/audit');
const { AppError } = require('../middleware/errorHandler');
const env = require('../config/env');
const {
  getGoogleSheetSettings,
  updateGoogleSheetSettings,
  syncFromGoogleSheet,
  listSyncRuns,
  buildAppsScriptTemplate,
} = require('../services/googleSheetSync.service');
const {
  getEmailSettingsForAdmin,
  saveEmailSettings,
  sendTestEmail,
} = require('../services/email.service');

const router = express.Router();

router.use(requireRole('admin'));

function getClientIp(req) {
  return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || null;
}

function getPublicFrontendUrl(req) {
  const configured = env.frontendUrl || '';
  const isLocalConfigured = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured);
  if (configured && !isLocalConfigured) {
    return configured;
  }
  const host = req.get('host');
  if (host && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
    const proto = req.headers['x-forwarded-proto']?.split(',')[0]?.trim() || req.protocol || 'https';
    return `${proto}://${host}`;
  }
  return configured;
}

router.get('/stats', async (_req, res, next) => {
  try {
    const stats = await getDashboardStats();
    res.json({ stats });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics', async (_req, res, next) => {
  try {
    const analytics = await getAnalyticsSummary();
    res.json(analytics);
  } catch (err) {
    next(err);
  }
});

router.get('/registrations', async (req, res, next) => {
  try {
    const data = await listRegistrations({
      status: req.query.status,
      source: req.query.source,
      event: req.query.event,
      search: req.query.search,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/registrations/export', async (req, res, next) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    const data = await listRegistrations({
      status: req.query.status || 'ALL',
      source: req.query.source || 'ALL',
      event: req.query.event || 'ALL',
      search: req.query.search || '',
      page: 1,
      limit: 200,
    });

    const timestamp = new Date().toISOString().slice(0, 10);
    if (format === 'xlsx' || format === 'excel') {
      const buffer = generateRegistrationsXlsxBuffer(data.items);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="festpass-registrations-${timestamp}.xlsx"`
      );
      return res.send(buffer);
    }

    const buffer = generateRegistrationsCsvBuffer(data.items);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="festpass-registrations-${timestamp}.csv"`
    );
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/bulk', async (req, res, next) => {
  try {
    const parsed = bulkRegistrationSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    const result = await bulkProcessRegistrations(
      parsed.data,
      req.user,
      getClientIp(req),
      getPublicFrontendUrl(req)
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/registrations/:id', async (req, res, next) => {
  try {
    const details = await getRegistrationDetails(req.params.id);
    res.json(details);
  } catch (err) {
    next(err);
  }
});

router.patch('/registrations/:id', async (req, res, next) => {
  try {
    const parsed = adminUpdateRegistrationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    await updateRegistration(req.params.id, parsed.data, req.user, getClientIp(req));
    const updated = await getRegistrationDetails(req.params.id);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/:id/approve', async (req, res, next) => {
  try {
    const result = await approveRegistration(
      req.params.id,
      req.user,
      getClientIp(req),
      getPublicFrontendUrl(req)
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/:id/resend-email', async (req, res, next) => {
  try {
    const result = await resendVerificationEmail(
      req.params.id,
      req.user,
      getClientIp(req),
      getPublicFrontendUrl(req)
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/:id/reject', async (req, res, next) => {
  try {
    const parsed = rejectSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    const result = await rejectRegistration(
      req.params.id,
      parsed.data,
      req.user,
      getClientIp(req)
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/:id/qr/revoke', async (req, res, next) => {
  try {
    const parsed = qrRevokeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }
    const result = await revokeQrCode(
      req.params.id,
      parsed.data.reason,
      req.user,
      getClientIp(req)
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/:id/qr/reactivate', async (req, res, next) => {
  try {
    const result = await reactivateQrCode(req.params.id, req.user, getClientIp(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/registrations/:id/qr/quota', async (req, res, next) => {
  try {
    const parsed = qrQuotaSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }
    const result = await updateQrQuota(
      req.params.id,
      parsed.data.maxScans,
      req.user,
      getClientIp(req)
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/:id/qr/regenerate', async (req, res, next) => {
  try {
    const result = await regenerateQrCode(req.params.id, req.user, getClientIp(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/registrations/:id', async (req, res, next) => {
  try {
    const result = await deleteRegistration(req.params.id, req.user, getClientIp(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/scans', async (req, res, next) => {
  try {
    const data = await listScanLogs({
      result: req.query.result,
      search: req.query.search,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      scannerId: req.query.scannerId,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/scans/export', async (req, res, next) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    const data = await listScanLogs({
      result: req.query.result,
      search: req.query.search,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      scannerId: req.query.scannerId,
      page: 1,
      limit: 500,
    });

    const timestamp = new Date().toISOString().slice(0, 10);
    if (format === 'xlsx' || format === 'excel') {
      const buffer = generateXlsxBuffer(data.items);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="festpass-scan-report-${timestamp}.xlsx"`
      );
      return res.send(buffer);
    }

    const buffer = generateCsvBuffer(data.items);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="festpass-scan-report-${timestamp}.csv"`
    );
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.get('/scanners', async (_req, res, next) => {
  try {
    const rows = await ScannerUser.find({})
      .sort({ created_at: -1 })
      .select('username email full_name counter_name gate_zone is_active last_login_at created_at')
      .lean();

    res.json({
      items: rows.map((s) => ({
        id: String(s._id),
        username: s.username,
        email: s.email,
        full_name: s.full_name,
        counter_name: s.counter_name,
        gate_zone: s.gate_zone || 'ALL_ZONES',
        is_active: s.is_active,
        last_login_at: s.last_login_at,
        created_at: s.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/scanners', async (req, res, next) => {
  try {
    const parsed = createScannerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    const { username, email, fullName, counterName, gateZone, password } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 12);

    const created = await ScannerUser.create({
      username: username.trim(),
      email: email.toLowerCase(),
      full_name: fullName,
      counter_name: counterName,
      gate_zone: gateZone || 'ALL_ZONES',
      password_hash: passwordHash,
      is_active: true,
      created_by: req.user.id,
    });

    await logAdminAction(null, {
      adminUser: req.user,
      action: 'CREATE_SCANNER_USER',
      targetType: 'scanner_user',
      targetId: created.username,
      details: { email: created.email, counterName, gateZone: created.gate_zone },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({
      scanner: {
        id: String(created._id),
        username: created.username,
        email: created.email,
        full_name: created.full_name,
        counter_name: created.counter_name,
        gate_zone: created.gate_zone,
        is_active: created.is_active,
        created_at: created.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/scanners/:id', async (req, res, next) => {
  try {
    const parsed = updateScannerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: formatZodError(parsed.error),
      });
    }

    const current = await ScannerUser.findById(req.params.id);
    if (!current) {
      throw new AppError('Scanner user not found.', 404);
    }

    if (parsed.data.fullName !== undefined) current.full_name = parsed.data.fullName;
    if (parsed.data.counterName !== undefined) current.counter_name = parsed.data.counterName;
    if (parsed.data.gateZone !== undefined) current.gate_zone = parsed.data.gateZone;
    if (parsed.data.isActive !== undefined) current.is_active = parsed.data.isActive;
    if (parsed.data.password) {
      current.password_hash = await bcrypt.hash(parsed.data.password, 12);
    }
    await current.save();

    await logAdminAction(null, {
      adminUser: req.user,
      action: 'UPDATE_SCANNER_USER',
      targetType: 'scanner_user',
      targetId: current.username,
      details: {
        isActive: current.is_active,
        counterName: current.counter_name,
        gateZone: current.gate_zone,
      },
      ipAddress: getClientIp(req),
    });

    res.json({
      scanner: {
        id: String(current._id),
        username: current.username,
        email: current.email,
        full_name: current.full_name,
        counter_name: current.counter_name,
        gate_zone: current.gate_zone,
        is_active: current.is_active,
        last_login_at: current.last_login_at,
        created_at: current.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const logs = await AdminAuditLog.find({})
      .sort({ created_at: -1 })
      .limit(limit)
      .select('admin_email action target_type target_id details ip_address created_at')
      .lean();

    res.json({
      items: logs.map((l) => ({
        id: String(l._id),
        admin_email: l.admin_email,
        action: l.action,
        target_type: l.target_type,
        target_id: l.target_id,
        details: l.details,
        ip_address: l.ip_address,
        created_at: l.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/google-sheet', async (req, res, next) => {
  try {
    const [settings, syncRuns] = await Promise.all([
      getGoogleSheetSettings(),
      listSyncRuns(20),
    ]);
    const backendOrigin = `${req.protocol}://${req.get('host')}`;
    res.json({
      settings,
      syncRuns,
      webhookEndpoint: `${backendOrigin}/api/integrations/google-form/webhook`,
      webhookSecret: env.googleWebhookSecret,
      appsScriptCode: buildAppsScriptTemplate({
        backendPublicUrl: backendOrigin,
        webhookSecret: env.googleWebhookSecret,
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.put('/google-sheet', async (req, res, next) => {
  try {
    const updated = await updateGoogleSheetSettings(req.body || {}, req.user, getClientIp(req));
    res.json({ settings: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/google-sheet/sync', async (req, res, next) => {
  try {
    const sheetUrlOverride = req.body?.sheetUrl ? String(req.body.sheetUrl).trim() : null;
    if (sheetUrlOverride) {
      await updateGoogleSheetSettings({ sheetUrl: sheetUrlOverride }, req.user, getClientIp(req));
    }
    const result = await syncFromGoogleSheet({
      sheetUrlOverride,
      triggerType: 'MANUAL',
      adminUser: req.user,
      ipAddress: getClientIp(req),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/email-settings', async (_req, res, next) => {
  try {
    const data = await getEmailSettingsForAdmin();
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.put('/email-settings', async (req, res, next) => {
  try {
    const data = await saveEmailSettings(req.body || {}, req.user, getClientIp(req));
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.post('/email-settings/test', async (req, res, next) => {
  try {
    const result = await sendTestEmail(req.body?.to);
    res.json({ sent: true, ...result });
  } catch (err) {
    next(err);
  }
});

router.get('/fest-access', async (req, res, next) => {
  try {
    const data = await listFestAccessLogs({
      result: req.query.result,
      search: req.query.search,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      scannerId: req.query.scannerId,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/fest-access/export', async (req, res, next) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    const data = await listFestAccessLogs({
      result: req.query.result,
      search: req.query.search,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      scannerId: req.query.scannerId,
      page: 1,
      limit: 500,
    });

    const timestamp = new Date().toISOString().slice(0, 10);
    if (format === 'xlsx' || format === 'excel') {
      const buffer = generateFestAccessXlsxBuffer(data.items);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="festpass-fest-access-history-${timestamp}.xlsx"`
      );
      return res.send(buffer);
    }

    const buffer = generateFestAccessCsvBuffer(data.items);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="festpass-fest-access-history-${timestamp}.csv"`
    );
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
