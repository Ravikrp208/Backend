const {
  QrCode,
  Registration,
  ScanLog,
  FestAccessLog,
  ScannerUser,
} = require('../models');
const { hashToken, maskTokenRef } = require('../utils/crypto');

const QR_FORMAT_REGEX = /^FPQR1_[A-Za-z0-9_-]{32,128}$/;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function recordScanLog(payload) {
  return ScanLog.create({
    qr_code_id: payload.qrCodeId || null,
    registration_id: payload.registrationId || null,
    registration_code: payload.registrationCode || null,
    student_name: payload.studentName || null,
    qr_token_ref: payload.qrTokenRef,
    scanner_user_id: payload.scannerUserId || null,
    scanner_username: payload.scannerUsername || null,
    counter_name: payload.counterName || null,
    device_info: payload.deviceInfo || null,
    ip_address: payload.ipAddress || null,
    idempotency_key: payload.idempotencyKey || null,
    scan_result: payload.scanResult,
    reason: payload.reason || null,
    scan_number: payload.scanNumber ?? null,
    scanned_at: new Date(),
  });
}

async function recordFestAccessLog(payload) {
  return FestAccessLog.create({
    qr_code_id: payload.qrCodeId || null,
    registration_id: payload.registrationId || null,
    registration_code: payload.registrationCode || null,
    student_name: payload.studentName || null,
    college_name: payload.collegeName || null,
    course: payload.course || null,
    qr_token_ref: payload.qrTokenRef,
    scanner_user_id: payload.scannerUserId || null,
    scanner_username: payload.scannerUsername || null,
    counter_name: payload.counterName || null,
    device_info: payload.deviceInfo || null,
    ip_address: payload.ipAddress || null,
    access_result: payload.accessResult,
    reason: payload.reason || null,
    accessed_at: new Date(),
  });
}

async function loadQrWithStudent(tokenHash) {
  const qr = await QrCode.findOne({ token_hash: tokenHash }).lean();
  if (!qr) return null;

  const reg = await Registration.findById(qr.registration_id)
    .populate('user_id', 'full_name email mobile_number')
    .lean();

  if (!reg) return null;

  return {
    qr,
    reg,
    user: reg.user_id || {},
  };
}

async function verifyAndConsumeFoodQr({
  rawQrToken,
  scannerUser,
  deviceInfo = '',
  ipAddress = null,
  idempotencyKey = null,
}) {
  const token = String(rawQrToken || '').trim();
  const tokenHash = hashToken(token);
  const qrTokenRef = maskTokenRef(token);

  if (!QR_FORMAT_REGEX.test(token)) {
    await recordScanLog({
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      scanResult: 'INVALID',
      reason: 'Non-FestPass or malformed QR payload',
    });

    return {
      httpStatus: 400,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'This QR code was not issued by FestPass.',
      scanNumber: null,
      maxScans: 3,
      remainingScans: null,
      student: null,
    };
  }

  const bundle = await loadQrWithStudent(tokenHash);
  if (!bundle) {
    await recordScanLog({
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      scanResult: 'INVALID',
      reason: 'QR token not found in database',
    });

    return {
      httpStatus: 404,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'Unrecognized or counterfeit QR code.',
      scanNumber: null,
      maxScans: 3,
      remainingScans: null,
      student: null,
    };
  }

  const { qr, reg, user } = bundle;
  const studentInfo = {
    fullName: user.full_name,
    registrationCode: reg.registration_code,
    collegeName: reg.college_name,
    course: reg.course,
    department: reg.department,
  };

  if (reg.status !== 'APPROVED') {
    await recordScanLog({
      qrCodeId: qr._id,
      registrationId: reg._id,
      registrationCode: reg.registration_code,
      studentName: user.full_name,
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      scanResult: 'INVALID',
      reason: `Registration status is ${reg.status}`,
    });

    return {
      httpStatus: 403,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'Student registration is not approved.',
      scanNumber: null,
      maxScans: qr.max_scans,
      remainingScans: null,
      student: null,
    };
  }

  if (qr.status === 'REVOKED') {
    await recordScanLog({
      qrCodeId: qr._id,
      registrationId: reg._id,
      registrationCode: reg.registration_code,
      studentName: user.full_name,
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      scanResult: 'INVALID',
      reason: qr.revocation_reason || 'QR code was revoked by admin',
    });

    return {
      httpStatus: 403,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'This QR code has been revoked.',
      scanNumber: null,
      maxScans: qr.max_scans,
      remainingScans: null,
      student: null,
    };
  }

  // Idempotency protection on network retries
  if (idempotencyKey) {
    const priorSuccess = await ScanLog.findOne({
      qr_code_id: qr._id,
      idempotency_key: idempotencyKey,
      scan_result: 'SUCCESS',
    }).lean();

    if (priorSuccess) {
      const latestQr = await QrCode.findById(qr._id).lean();
      const currentCount = latestQr?.scan_count ?? qr.scan_count;
      const currentMax = latestQr?.max_scans ?? qr.max_scans;
      return {
        httpStatus: 200,
        outcome: 'SUCCESS',
        duplicatePrevented: true,
        message: 'FOOD COLLECTION VERIFIED',
        scanNumber: priorSuccess.scan_number,
        maxScans: currentMax,
        remainingScans: Math.max(currentMax - currentCount, 0),
        isExhausted: !latestQr?.is_active || currentCount >= currentMax,
        student: studentInfo,
      };
    }
  }

  // Atomic document-level conditional increment: guarantees zero race-condition overscans
  const now = new Date();
  const updatedQr = await QrCode.findOneAndUpdate(
    {
      _id: qr._id,
      is_active: true,
      status: 'ACTIVE',
      $expr: { $lt: ['$scan_count', '$max_scans'] },
    },
    {
      $inc: { scan_count: 1 },
      $set: { last_scanned_at: now },
    },
    { returnDocument: 'after' }
  );

  if (!updatedQr) {
    const currentQr = await QrCode.findById(qr._id).lean();
    const currentCount = currentQr?.scan_count ?? qr.scan_count;
    const currentMax = currentQr?.max_scans ?? qr.max_scans;

    await recordScanLog({
      qrCodeId: qr._id,
      registrationId: reg._id,
      registrationCode: reg.registration_code,
      studentName: user.full_name,
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      scanResult: 'LIMIT_REACHED',
      reason: `QR code has already reached the ${currentMax}-scan maximum limit`,
      scanNumber: currentCount,
    });

    return {
      httpStatus: 409,
      outcome: 'LIMIT_REACHED',
      message: 'SCAN LIMIT REACHED',
      reason: `This QR code has already been scanned ${currentMax} times.`,
      scanNumber: currentCount,
      maxScans: currentMax,
      remainingScans: 0,
      isExhausted: true,
      student: studentInfo,
    };
  }

  const nextScanCount = updatedQr.scan_count;
  const maxScans = updatedQr.max_scans;
  const remainingScans = Math.max(maxScans - nextScanCount, 0);
  const isNowExhausted = nextScanCount >= maxScans;

  if (isNowExhausted) {
    await QrCode.updateOne(
      { _id: updatedQr._id, scan_count: { $gte: maxScans } },
      {
        $set: {
          is_active: false,
          status: 'EXHAUSTED',
          exhausted_at: now,
        },
      }
    );
  }

  await recordScanLog({
    qrCodeId: updatedQr._id,
    registrationId: reg._id,
    registrationCode: reg.registration_code,
    studentName: user.full_name,
    qrTokenRef,
    scannerUserId: scannerUser.id,
    scannerUsername: scannerUser.username,
    counterName: scannerUser.counterName,
    deviceInfo,
    ipAddress,
    idempotencyKey,
    scanResult: 'SUCCESS',
    reason: isNowExhausted
      ? `Scan ${nextScanCount}/${maxScans} completed; QR permanently deactivated`
      : `Scan ${nextScanCount}/${maxScans} completed`,
    scanNumber: nextScanCount,
  });

  return {
    httpStatus: 200,
    outcome: 'SUCCESS',
    message: isNowExhausted
      ? `FOOD COLLECTION VERIFIED (FINAL SCAN ${nextScanCount}/${maxScans})`
      : 'FOOD COLLECTION VERIFIED',
    scanNumber: nextScanCount,
    maxScans,
    remainingScans,
    isExhausted: isNowExhausted,
    student: studentInfo,
  };
}

async function listScanLogs({
  result = 'ALL',
  search = '',
  dateFrom = '',
  dateTo = '',
  scannerId = '',
  page = 1,
  limit = 50,
}) {
  const filter = {};

  if (result && result !== 'ALL') {
    filter.scan_result = String(result).toUpperCase();
  }

  if (search && search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { registration_code: regex },
      { student_name: regex },
      { qr_token_ref: regex },
      { scanner_username: regex },
    ];
  }

  if (dateFrom || dateTo) {
    filter.scanned_at = {};
    if (dateFrom) {
      filter.scanned_at.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
    }
    if (dateTo) {
      const end = new Date(`${dateTo}T00:00:00.000Z`);
      end.setUTCDate(end.getUTCDate() + 1);
      filter.scanned_at.$lt = end;
    }
  }

  if (scannerId) {
    filter.scanner_user_id = scannerId;
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 500);
  const safePage = Math.max(Number(page) || 1, 1);
  const skip = (safePage - 1) * safeLimit;

  const [total, logs] = await Promise.all([
    ScanLog.countDocuments(filter),
    ScanLog.find(filter)
      .sort({ scanned_at: -1 })
      .skip(skip)
      .limit(safeLimit)
      .populate('scanner_user_id', 'full_name counter_name')
      .lean(),
  ]);

  const items = logs.map((s) => ({
    id: String(s._id),
    registration_id: s.registration_id ? String(s.registration_id) : null,
    registration_code: s.registration_code,
    student_name: s.student_name,
    qr_token_ref: s.qr_token_ref,
    scanner_user_id: s.scanner_user_id?._id ? String(s.scanner_user_id._id) : s.scanner_user_id ? String(s.scanner_user_id) : null,
    scanner_username: s.scanner_username,
    scanner_full_name: s.scanner_user_id?.full_name || null,
    counter_name: s.scanner_user_id?.counter_name || s.counter_name || null,
    device_info: s.device_info,
    scan_result: s.scan_result,
    reason: s.reason,
    scan_number: s.scan_number,
    scanned_at: s.scanned_at,
  }));

  return {
    items,
    total,
    page: safePage,
    limit: safeLimit,
  };
}

async function inspectFestAccessQr({
  rawQrToken,
  scannerUser,
  deviceInfo = '',
  ipAddress = null,
}) {
  const token = String(rawQrToken || '').trim();
  const tokenHash = hashToken(token);
  const qrTokenRef = maskTokenRef(token);

  if (!QR_FORMAT_REGEX.test(token)) {
    await recordFestAccessLog({
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      accessResult: 'INVALID',
      reason: 'Non-FestPass or malformed QR payload',
    });
    return {
      httpStatus: 400,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'This QR code was not issued by FestPass.',
      student: null,
    };
  }

  const bundle = await loadQrWithStudent(tokenHash);
  if (!bundle) {
    await recordFestAccessLog({
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      accessResult: 'INVALID',
      reason: 'QR token not found in database',
    });
    return {
      httpStatus: 404,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'Unrecognized or counterfeit QR code.',
      student: null,
    };
  }

  const { qr, reg, user } = bundle;
  if (reg.status !== 'APPROVED' || qr.status === 'REVOKED') {
    await recordFestAccessLog({
      qrCodeId: qr._id,
      registrationId: reg._id,
      registrationCode: reg.registration_code,
      studentName: user.full_name,
      collegeName: reg.college_name,
      course: reg.course,
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      accessResult: 'INVALID',
      reason:
        qr.status === 'REVOKED'
          ? 'QR code was revoked by admin'
          : `Registration status is ${reg.status}`,
    });
    return {
      httpStatus: 403,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'Student pass is not approved or has been revoked.',
      student: null,
    };
  }

  const student = {
    fullName: user.full_name,
    registrationCode: reg.registration_code,
    collegeName: reg.college_name,
    course: reg.course,
    department: reg.department,
    events: reg.events,
  };

  if (qr.fest_access_granted) {
    return {
      httpStatus: 200,
      outcome: 'ALREADY_ACCESSED',
      message: 'ALREADY ACCESSED',
      reason: 'This student has already used their 1 Fest Access.',
      festAccessGranted: true,
      previouslyAccessedAt: qr.fest_access_at,
      student,
    };
  }

  return {
    httpStatus: 200,
    outcome: 'READY_FOR_ACCESS',
    message: 'VERIFIED FESTPASS STUDENT',
    reason: 'Ready to grant 1 Fest Access.',
    festAccessGranted: false,
    qrToken: token,
    student,
  };
}

async function grantFestAccessQr({
  rawQrToken,
  scannerUser,
  deviceInfo = '',
  ipAddress = null,
}) {
  const token = String(rawQrToken || '').trim();
  const tokenHash = hashToken(token);
  const qrTokenRef = maskTokenRef(token);

  if (!QR_FORMAT_REGEX.test(token)) {
    await recordFestAccessLog({
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      accessResult: 'INVALID',
      reason: 'Non-FestPass or malformed QR payload',
    });
    return {
      httpStatus: 400,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'This QR code was not issued by FestPass.',
      student: null,
    };
  }

  const bundle = await loadQrWithStudent(tokenHash);
  if (!bundle) {
    await recordFestAccessLog({
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      accessResult: 'INVALID',
      reason: 'QR token not found in database',
    });
    return {
      httpStatus: 404,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'Unrecognized or counterfeit QR code.',
      student: null,
    };
  }

  const { qr, reg, user } = bundle;
  const student = {
    fullName: user.full_name,
    registrationCode: reg.registration_code,
    collegeName: reg.college_name,
    course: reg.course,
    department: reg.department,
  };

  if (reg.status !== 'APPROVED' || qr.status === 'REVOKED') {
    await recordFestAccessLog({
      qrCodeId: qr._id,
      registrationId: reg._id,
      registrationCode: reg.registration_code,
      studentName: user.full_name,
      collegeName: reg.college_name,
      course: reg.course,
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      accessResult: 'INVALID',
      reason:
        qr.status === 'REVOKED'
          ? 'QR code was revoked by admin'
          : `Registration status is ${reg.status}`,
    });
    return {
      httpStatus: 403,
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'Student pass is not approved or has been revoked.',
      student: null,
    };
  }

  const accessNow = new Date();
  const updatedQr = await QrCode.findOneAndUpdate(
    {
      _id: qr._id,
      fest_access_granted: false,
      status: { $ne: 'REVOKED' },
    },
    {
      $set: {
        fest_access_granted: true,
        fest_access_at: accessNow,
        fest_access_by: scannerUser.id,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updatedQr) {
    const latestQr = await QrCode.findById(qr._id).lean();
    await recordFestAccessLog({
      qrCodeId: qr._id,
      registrationId: reg._id,
      registrationCode: reg.registration_code,
      studentName: user.full_name,
      collegeName: reg.college_name,
      course: reg.course,
      qrTokenRef,
      scannerUserId: scannerUser.id,
      scannerUsername: scannerUser.username,
      counterName: scannerUser.counterName,
      deviceInfo,
      ipAddress,
      accessResult: 'ALREADY_ACCESSED',
      reason: '1 Fest Access already granted previously',
    });

    return {
      httpStatus: 409,
      outcome: 'ALREADY_ACCESSED',
      message: 'ALREADY ACCESSED',
      reason: '1 Fest Access has already been granted to this student.',
      festAccessGranted: true,
      previouslyAccessedAt: latestQr?.fest_access_at || qr.fest_access_at,
      student,
    };
  }

  const logDoc = await recordFestAccessLog({
    qrCodeId: updatedQr._id,
    registrationId: reg._id,
    registrationCode: reg.registration_code,
    studentName: user.full_name,
    collegeName: reg.college_name,
    course: reg.course,
    qrTokenRef,
    scannerUserId: scannerUser.id,
    scannerUsername: scannerUser.username,
    counterName: scannerUser.counterName,
    deviceInfo,
    ipAddress,
    accessResult: 'ACCESS_GRANTED',
    reason: '1 Fest Access granted at entry',
  });

  return {
    httpStatus: 200,
    outcome: 'ACCESS_GRANTED',
    message: '1 FEST ACCESS GRANTED',
    reason: 'Student entry access recorded in Fest Access QR History.',
    festAccessGranted: true,
    accessedAt: logDoc.accessed_at || updatedQr.fest_access_at,
    student,
  };
}

async function listFestAccessLogs({
  result = 'ALL',
  search = '',
  dateFrom = '',
  dateTo = '',
  scannerId = '',
  page = 1,
  limit = 50,
}) {
  const filter = {};

  if (result && result !== 'ALL') {
    filter.access_result = String(result).toUpperCase();
  }

  if (search && search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { registration_code: regex },
      { student_name: regex },
      { college_name: regex },
    ];
  }

  if (dateFrom || dateTo) {
    filter.accessed_at = {};
    if (dateFrom) {
      filter.accessed_at.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
    }
    if (dateTo) {
      const end = new Date(`${dateTo}T00:00:00.000Z`);
      end.setUTCDate(end.getUTCDate() + 1);
      filter.accessed_at.$lt = end;
    }
  }

  if (scannerId) {
    filter.scanner_user_id = scannerId;
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 500);
  const safePage = Math.max(Number(page) || 1, 1);
  const skip = (safePage - 1) * safeLimit;

  const [
    total,
    totalGranted,
    totalAlreadyAccessed,
    totalInvalid,
    totalPendingAccess,
    logs,
  ] = await Promise.all([
    FestAccessLog.countDocuments(filter),
    FestAccessLog.countDocuments({ access_result: 'ACCESS_GRANTED' }),
    FestAccessLog.countDocuments({ access_result: 'ALREADY_ACCESSED' }),
    FestAccessLog.countDocuments({ access_result: 'INVALID' }),
    QrCode.countDocuments({ fest_access_granted: false, status: { $ne: 'REVOKED' } }),
    FestAccessLog.find(filter)
      .sort({ accessed_at: -1 })
      .skip(skip)
      .limit(safeLimit)
      .populate('scanner_user_id', 'full_name counter_name')
      .lean(),
  ]);

  const items = logs.map((f) => ({
    id: String(f._id),
    registration_id: f.registration_id ? String(f.registration_id) : null,
    registration_code: f.registration_code,
    student_name: f.student_name,
    college_name: f.college_name,
    course: f.course,
    qr_token_ref: f.qr_token_ref,
    scanner_user_id: f.scanner_user_id?._id ? String(f.scanner_user_id._id) : f.scanner_user_id ? String(f.scanner_user_id) : null,
    scanner_username: f.scanner_username,
    scanner_full_name: f.scanner_user_id?.full_name || null,
    counter_name: f.scanner_user_id?.counter_name || f.counter_name || null,
    device_info: f.device_info,
    access_result: f.access_result,
    reason: f.reason,
    accessed_at: f.accessed_at,
  }));

  return {
    items,
    total,
    page: safePage,
    limit: safeLimit,
    summary: {
      total_granted: totalGranted,
      total_already_accessed: totalAlreadyAccessed,
      total_invalid: totalInvalid,
      total_pending_access: totalPendingAccess,
    },
  };
}

module.exports = {
  verifyAndConsumeFoodQr,
  listScanLogs,
  inspectFestAccessQr,
  grantFestAccessQr,
  listFestAccessLogs,
};
