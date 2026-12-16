const env = require('../config/env');
const { withTransaction } = require('../config/db');
const {
  User,
  Registration,
  QrCode,
  EmailVerificationToken,
  ScanLog,
  FestAccessLog,
  EmailLog,
} = require('../models');
const { AppError } = require('../middleware/errorHandler');
const {
  generateSecureToken,
  hashToken,
  maskTokenRef,
  generateRegistrationCode,
  encryptSecret,
} = require('../utils/crypto');
const { logAdminAction } = require('../utils/audit');
const { sendApprovalEmail, sendRejectionEmail } = require('./email.service');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFullName(firstName, lastName) {
  const first = String(firstName || '').trim();
  const last = String(lastName || '').trim();
  if (!last) return first;
  if (!first) return last;
  const lowerFirst = first.toLowerCase();
  const lowerLast = last.toLowerCase();
  if (lowerFirst === lowerLast || lowerFirst.endsWith(` ${lowerLast}`)) {
    return first;
  }
  return `${first} ${last}`;
}

async function generateUniqueRegistrationCode(session = null) {
  for (let i = 0; i < 12; i += 1) {
    const code = generateRegistrationCode(10);
    const exists = await Registration.exists({ registration_code: code }).session(session);
    if (!exists) return code;
  }
  throw new AppError('Could not generate a unique registration code. Please try again.', 500);
}

function flattenRegistrationRecord(reg, userDoc, qrDoc) {
  const user = userDoc || reg.user_id || {};
  return {
    id: String(reg._id),
    registration_code: reg.registration_code,
    user_id: user._id ? String(user._id) : String(reg.user_id),
    first_name: user.first_name || '',
    last_name: user.last_name || '',
    full_name: user.full_name || '',
    email: user.email || '',
    mobile_number: user.mobile_number || '',
    whatsapp_number: user.whatsapp_number || '',
    address_location: user.address_location || '',
    college_name: reg.college_name,
    department: reg.department,
    year_of_study: reg.year_of_study,
    course: reg.course,
    roll_number: reg.roll_number,
    registration_type: reg.registration_type,
    team_name: reg.team_name || null,
    events: reg.events || [],
    other_event_note: reg.other_event_note || null,
    photo_path: reg.photo_path || null,
    source: reg.source || 'WEBSITE',
    external_submission_id: reg.external_submission_id || null,
    status: reg.status,
    rejection_reason: reg.rejection_reason || null,
    admin_notes: reg.admin_notes || null,
    approved_by: reg.approved_by ? String(reg.approved_by) : null,
    approved_at: reg.approved_at || null,
    rejected_by: reg.rejected_by ? String(reg.rejected_by) : null,
    rejected_at: reg.rejected_at || null,
    created_at: reg.created_at,
    updated_at: reg.updated_at,
    qr_code_id: qrDoc ? String(qrDoc._id) : null,
    token_preview: qrDoc?.token_preview || null,
    scan_count: qrDoc?.scan_count ?? null,
    max_scans: qrDoc?.max_scans ?? null,
    qr_is_active: qrDoc ? Boolean(qrDoc.is_active) : null,
    qr_status: qrDoc?.status || null,
    last_scanned_at: qrDoc?.last_scanned_at || null,
    exhausted_at: qrDoc?.exhausted_at || null,
    revoked_at: qrDoc?.revoked_at || null,
    revocation_reason: qrDoc?.revocation_reason || null,
    fest_access_granted: qrDoc ? Boolean(qrDoc.fest_access_granted) : false,
    fest_access_at: qrDoc?.fest_access_at || null,
    qr_created_at: qrDoc?.created_at || null,
  };
}

async function createRegistration(
  data,
  photoPath = null,
  { source = 'WEBSITE', externalSubmissionId = null } = {}
) {
  const normalizedEmail = data.email.trim().toLowerCase();
  const fullName = buildFullName(data.firstName, data.lastName);

  return withTransaction(async (session) => {
    if (externalSubmissionId) {
      const existingExt = await Registration.findOne({
        external_submission_id: externalSubmissionId,
      })
        .select('registration_code status')
        .session(session)
        .lean();

      if (existingExt) {
        throw new AppError(
          `Google Form submission already synced (${existingExt.registration_code} · ${existingExt.status}).`,
          409
        );
      }
    }

    const existingUser = await User.findOne({ email: normalizedEmail })
      .select('_id')
      .session(session)
      .lean();

    if (existingUser) {
      const existingReg = await Registration.findOne({
        user_id: existingUser._id,
        status: { $in: ['PENDING', 'APPROVED'] },
      })
        .select('registration_code status')
        .session(session)
        .lean();

      if (existingReg) {
        throw new AppError(
          `A registration for ${normalizedEmail} already exists (${existingReg.registration_code} · ${existingReg.status}).`,
          409
        );
      }
    }

    const userDoc = await User.findOneAndUpdate(
      { email: normalizedEmail },
      {
        $set: {
          first_name: data.firstName,
          last_name: data.lastName,
          full_name: fullName,
          email: normalizedEmail,
          mobile_number: data.mobileNumber,
          whatsapp_number: data.whatsappNumber,
          address_location: data.addressLocation,
        },
      },
      { upsert: true, returnDocument: 'after', session, setDefaultsOnInsert: true }
    );

    const registrationCode = await generateUniqueRegistrationCode(session);

    const regPayload = {
      registration_code: registrationCode,
      user_id: userDoc._id,
      college_name: data.collegeName,
      department: data.department,
      year_of_study: data.yearOfStudy,
      course: data.course,
      roll_number: data.rollNumber,
      registration_type: data.registrationType,
      team_name: data.registrationType === 'Team' ? data.teamName || null : null,
      events: data.events,
      other_event_note: data.events.includes('Others') ? data.otherEventNote || null : null,
      photo_path: photoPath,
      source,
      external_submission_id: externalSubmissionId || null,
      status: 'PENDING',
    };

    const createdDocs = await Registration.create([regPayload], { session });
    const reg = createdDocs[0];

    return {
      id: String(reg._id),
      registrationCode: reg.registration_code,
      fullName,
      email: normalizedEmail,
      source: reg.source,
      status: reg.status,
      createdAt: reg.created_at,
      message:
        'Your registration has been submitted successfully. Your details are pending verification.',
    };
  });
}

async function getDashboardStats() {
  const [regGroups, qrAgg, invalidScans, limitReachedScans] = await Promise.all([
    Registration.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    QrCode.aggregate([
      {
        $group: {
          _id: null,
          total_successful_collections: { $sum: '$scan_count' },
          total_remaining_collections: {
            $sum: {
              $cond: [
                { $ne: ['$status', 'REVOKED'] },
                { $max: [{ $subtract: ['$max_scans', '$scan_count'] }, 0] },
                0,
              ],
            },
          },
          total_fest_access_granted: {
            $sum: { $cond: ['$fest_access_granted', 1, 0] },
          },
          total_revoked_qrs: {
            $sum: { $cond: [{ $eq: ['$status', 'REVOKED'] }, 1, 0] },
          },
        },
      },
    ]),
    ScanLog.countDocuments({ scan_result: 'INVALID' }),
    ScanLog.countDocuments({ scan_result: 'LIMIT_REACHED' }),
  ]);

  const statusMap = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
  for (const row of regGroups) {
    if (row._id in statusMap) statusMap[row._id] = row.count;
  }
  const totalRegistrations = statusMap.PENDING + statusMap.APPROVED + statusMap.REJECTED;
  const qrStats = qrAgg[0] || {};

  return {
    total_registrations: totalRegistrations,
    pending_registrations: statusMap.PENDING,
    approved_registrations: statusMap.APPROVED,
    rejected_registrations: statusMap.REJECTED,
    total_successful_collections: qrStats.total_successful_collections || 0,
    total_remaining_collections: qrStats.total_remaining_collections || 0,
    total_invalid_scans: invalidScans,
    total_limit_reached_scans: limitReachedScans,
    total_fest_access_granted: qrStats.total_fest_access_granted || 0,
    total_revoked_qrs: qrStats.total_revoked_qrs || 0,
  };
}

async function getAnalyticsSummary() {
  const [
    stats,
    eventBreakdown,
    collegeBreakdown,
    sourceBreakdown,
    yearBreakdown,
    counterLeaderboard,
    dailyScanTrend,
    scanMealBuckets,
  ] = await Promise.all([
    getDashboardStats(),
    Registration.aggregate([
      { $unwind: '$events' },
      { $group: { _id: '$events', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $project: { _id: 0, event: '$_id', count: 1 } },
    ]),
    Registration.aggregate([
      { $group: { _id: '$college_name', count: { $sum: 1 }, approved: { $sum: { $cond: [{ $eq: ['$status', 'APPROVED'] }, 1, 0] } } } },
      { $sort: { count: -1 } },
      { $limit: 8 },
      { $project: { _id: 0, college: '$_id', count: 1, approved: 1 } },
    ]),
    Registration.aggregate([
      { $group: { _id: '$source', count: { $sum: 1 } } },
      { $project: { _id: 0, source: '$_id', count: 1 } },
    ]),
    Registration.aggregate([
      { $group: { _id: '$year_of_study', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, year: '$_id', count: 1 } },
    ]),
    ScanLog.aggregate([
      { $match: { scanner_username: { $ne: null } } },
      {
        $group: {
          _id: '$scanner_username',
          totalScans: { $sum: 1 },
          successScans: { $sum: { $cond: [{ $eq: ['$scan_result', 'SUCCESS'] }, 1, 0] } },
          invalidScans: { $sum: { $cond: [{ $eq: ['$scan_result', 'INVALID'] }, 1, 0] } },
          counterName: { $last: '$counter_name' },
        },
      },
      { $sort: { successScans: -1, totalScans: -1 } },
      { $limit: 8 },
      { $project: { _id: 0, username: '$_id', counterName: 1, totalScans: 1, successScans: 1, invalidScans: 1 } },
    ]),
    ScanLog.aggregate([
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$scanned_at' } },
          success: { $sum: { $cond: [{ $eq: ['$scan_result', 'SUCCESS'] }, 1, 0] } },
          blocked: { $sum: { $cond: [{ $ne: ['$scan_result', 'SUCCESS'] }, 1, 0] } },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 10 },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, date: '$_id', success: 1, blocked: 1 } },
    ]),
    QrCode.aggregate([
      {
        $group: {
          _id: null,
          unused: { $sum: { $cond: [{ $eq: ['$scan_count', 0] }, 1, 0] } },
          oneMeal: { $sum: { $cond: [{ $eq: ['$scan_count', 1] }, 1, 0] } },
          twoMeals: { $sum: { $cond: [{ $eq: ['$scan_count', 2] }, 1, 0] } },
          exhausted: { $sum: { $cond: [{ $gte: ['$scan_count', '$max_scans'] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const buckets = scanMealBuckets[0] || { unused: 0, oneMeal: 0, twoMeals: 0, exhausted: 0 };

  return {
    stats,
    funnel: [
      { stage: 'Registered', count: stats.total_registrations },
      { stage: 'Approved Passes', count: stats.approved_registrations },
      { stage: 'Fest Gate Entry (1x)', count: stats.total_fest_access_granted },
      { stage: 'Meal 1+ Redeemed', count: buckets.oneMeal + buckets.twoMeals + buckets.exhausted },
      { stage: 'All Meals Exhausted', count: buckets.exhausted },
    ],
    mealUsageDistribution: [
      { label: '0 Scans Used', count: buckets.unused },
      { label: '1 Scan Used', count: buckets.oneMeal },
      { label: '2 Scans Used', count: buckets.twoMeals },
      { label: '3+ Exhausted', count: buckets.exhausted },
    ],
    eventBreakdown,
    collegeBreakdown,
    sourceBreakdown,
    yearBreakdown,
    counterLeaderboard,
    dailyScanTrend,
  };
}

async function listRegistrations({
  status = 'ALL',
  source = 'ALL',
  event = 'ALL',
  search = '',
  page = 1,
  limit = 25,
}) {
  const filter = {};

  if (status && status !== 'ALL') {
    filter.status = String(status).toUpperCase();
  }

  if (source && source !== 'ALL') {
    filter.source = String(source).toUpperCase();
  }

  if (event && event !== 'ALL') {
    filter.events = event;
  }

  if (search && search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    const matchingUsers = await User.find({
      $or: [
        { full_name: regex },
        { email: regex },
        { mobile_number: regex },
        { whatsapp_number: regex },
      ],
    })
      .select('_id')
      .lean();

    const userIds = matchingUsers.map((u) => u._id);
    filter.$or = [
      { registration_code: regex },
      { roll_number: regex },
      { college_name: regex },
      ...(userIds.length > 0 ? [{ user_id: { $in: userIds } }] : []),
    ];
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 200);
  const safePage = Math.max(Number(page) || 1, 1);
  const skip = (safePage - 1) * safeLimit;

  const [total, regDocs, stats] = await Promise.all([
    Registration.countDocuments(filter),
    Registration.find(filter)
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(safeLimit)
      .populate('user_id')
      .lean(),
    getDashboardStats(),
  ]);

  const regIds = regDocs.map((r) => r._id);
  const qrDocs =
    regIds.length > 0
      ? await QrCode.find({ registration_id: { $in: regIds } }).lean()
      : [];

  const qrByRegId = new Map(qrDocs.map((q) => [String(q.registration_id), q]));

  const items = regDocs.map((r) =>
    flattenRegistrationRecord(r, r.user_id, qrByRegId.get(String(r._id)) || null)
  );

  return {
    items,
    total,
    page: safePage,
    limit: safeLimit,
    stats,
  };
}

async function getRegistrationDetails(id) {
  const regDoc = await Registration.findById(id).populate('user_id').lean();
  if (!regDoc) {
    throw new AppError('Registration not found.', 404);
  }

  const [qrDoc, scanLogs, festAccessLogs, emailLogs] = await Promise.all([
    QrCode.findOne({ registration_id: regDoc._id }).lean(),
    ScanLog.find({ registration_id: regDoc._id })
      .sort({ scanned_at: -1 })
      .select('qr_token_ref scanner_user_id scanner_username counter_name device_info scan_result reason scan_number scanned_at')
      .lean(),
    FestAccessLog.find({ registration_id: regDoc._id })
      .sort({ accessed_at: -1 })
      .select('qr_token_ref scanner_user_id scanner_username counter_name device_info access_result reason accessed_at')
      .lean(),
    EmailLog.find({ registration_id: regDoc._id })
      .sort({ sent_at: -1 })
      .select('recipient_email subject provider delivery_status verification_url_preview error_message sent_at')
      .lean(),
  ]);

  return {
    registration: flattenRegistrationRecord(regDoc, regDoc.user_id, qrDoc),
    scanLogs: scanLogs.map((s) => ({ id: String(s._id), ...s })),
    festAccessLogs: festAccessLogs.map((f) => ({ id: String(f._id), ...f })),
    emailLogs: emailLogs.map((e) => ({ id: String(e._id), ...e })),
  };
}

async function updateRegistration(id, updates, adminUser, ipAddress) {
  return withTransaction(async (session) => {
    const reg = await Registration.findById(id).session(session);
    if (!reg) {
      throw new AppError('Registration not found.', 404);
    }

    const user = await User.findById(reg.user_id).session(session);
    if (!user) {
      throw new AppError('Associated student user record not found.', 404);
    }

    const nextFirstName = updates.firstName ?? user.first_name;
    const nextLastName = updates.lastName ?? user.last_name;
    const nextFullName = buildFullName(nextFirstName, nextLastName);
    const nextEmail = (updates.email ?? user.email).trim().toLowerCase();

    if (nextEmail !== user.email) {
      const emailConflict = await User.exists({ email: nextEmail, _id: { $ne: user._id } }).session(
        session
      );
      if (emailConflict) {
        throw new AppError('Another user already uses that email address.', 409);
      }
    }

    user.first_name = nextFirstName;
    user.last_name = nextLastName;
    user.full_name = nextFullName;
    user.email = nextEmail;
    user.mobile_number = updates.mobileNumber ?? user.mobile_number;
    user.whatsapp_number = updates.whatsappNumber ?? user.whatsapp_number;
    user.address_location = updates.addressLocation ?? user.address_location;
    await user.save({ session });

    const nextRegType = updates.registrationType ?? reg.registration_type;
    const nextEvents = updates.events ?? reg.events;

    reg.college_name = updates.collegeName ?? reg.college_name;
    reg.department = updates.department ?? reg.department;
    reg.year_of_study = updates.yearOfStudy ?? reg.year_of_study;
    reg.course = updates.course ?? reg.course;
    reg.roll_number = updates.rollNumber ?? reg.roll_number;
    reg.registration_type = nextRegType;
    reg.team_name = nextRegType === 'Team' ? updates.teamName ?? reg.team_name : null;
    reg.events = nextEvents;
    reg.other_event_note = nextEvents.includes('Others')
      ? updates.otherEventNote ?? reg.other_event_note
      : null;
    if (updates.adminNotes !== undefined) {
      reg.admin_notes = updates.adminNotes || null;
    }
    await reg.save({ session });

    await logAdminAction(session, {
      adminUser,
      action: 'EDIT_REGISTRATION',
      targetType: 'registration',
      targetId: reg.registration_code,
      details: { registrationId: id, updatedFields: Object.keys(updates) },
      ipAddress,
    });

    return { updated: true };
  });
}

async function issueVerificationToken(session, registrationId) {
  await EmailVerificationToken.updateMany(
    { registration_id: registrationId, is_revoked: false },
    { $set: { is_revoked: true } },
    { session }
  );

  const rawVerifyToken = generateSecureToken('FPV1');
  const verifyTokenHash = hashToken(rawVerifyToken);
  const expiresAt = new Date(Date.now() + env.verificationTokenTtlHours * 60 * 60 * 1000);

  await EmailVerificationToken.create(
    [
      {
        registration_id: registrationId,
        token_hash: verifyTokenHash,
        expires_at: expiresAt,
      },
    ],
    { session }
  );

  return { rawVerifyToken, expiresAt };
}

async function approveRegistration(id, adminUser, ipAddress, frontendBaseUrl = env.frontendUrl) {
  const txResult = await withTransaction(async (session) => {
    const reg = await Registration.findById(id).populate('user_id').session(session);
    if (!reg) {
      throw new AppError('Registration not found.', 404);
    }

    if (reg.status === 'APPROVED') {
      throw new AppError('This registration is already approved.', 409);
    }

    const existingQr = await QrCode.exists({ registration_id: reg._id }).session(session);
    if (existingQr) {
      throw new AppError('A QR code already exists for this registration.', 409);
    }

    const rawQrToken = generateSecureToken('FPQR1');
    const qrTokenHash = hashToken(rawQrToken);
    const qrCiphertext = encryptSecret(rawQrToken);
    const tokenPreview = `${rawQrToken.slice(0, 12)}...${maskTokenRef(rawQrToken).slice(-6)}`;

    await QrCode.create(
      [
        {
          registration_id: reg._id,
          token_hash: qrTokenHash,
          token_ciphertext: qrCiphertext,
          token_preview: tokenPreview,
          scan_count: 0,
          max_scans: env.maxFoodScans,
          is_active: true,
          status: 'ACTIVE',
        },
      ],
      { session }
    );

    const { rawVerifyToken, expiresAt } = await issueVerificationToken(session, reg._id);

    reg.status = 'APPROVED';
    reg.rejection_reason = null;
    reg.rejected_by = null;
    reg.rejected_at = null;
    reg.approved_by = adminUser.id;
    reg.approved_at = new Date();
    await reg.save({ session });

    const user = reg.user_id || {};

    await logAdminAction(session, {
      adminUser,
      action: 'APPROVE_REGISTRATION',
      targetType: 'registration',
      targetId: reg.registration_code,
      details: { registrationId: id, email: user.email, verificationExpiresAt: expiresAt },
      ipAddress,
    });

    return {
      registrationId: String(reg._id),
      registrationCode: reg.registration_code,
      studentName: user.full_name,
      email: user.email,
      verificationUrl: `${(frontendBaseUrl || env.frontendUrl).replace(/\/+$/, '')}/verify/${rawVerifyToken}`,
      verificationExpiresAt: expiresAt,
    };
  });

  const emailDelivery = await sendApprovalEmail({
    registrationId: txResult.registrationId,
    to: txResult.email,
    studentName: txResult.studentName,
    registrationCode: txResult.registrationCode,
    verificationUrl: txResult.verificationUrl,
  });

  return {
    ...txResult,
    emailDelivery,
  };
}

async function resendVerificationEmail(
  id,
  adminUser,
  ipAddress,
  frontendBaseUrl = env.frontendUrl
) {
  const txResult = await withTransaction(async (session) => {
    const reg = await Registration.findById(id).populate('user_id').session(session);
    if (!reg) {
      throw new AppError('Registration not found.', 404);
    }

    if (reg.status !== 'APPROVED') {
      throw new AppError(
        'Only approved registrations can receive a FestPass verification link.',
        400
      );
    }

    const { rawVerifyToken, expiresAt } = await issueVerificationToken(session, reg._id);
    const user = reg.user_id || {};

    await logAdminAction(session, {
      adminUser,
      action: 'RESEND_VERIFICATION_EMAIL',
      targetType: 'registration',
      targetId: reg.registration_code,
      details: { registrationId: id, email: user.email },
      ipAddress,
    });

    return {
      registrationId: String(reg._id),
      registrationCode: reg.registration_code,
      studentName: user.full_name,
      email: user.email,
      verificationUrl: `${(frontendBaseUrl || env.frontendUrl).replace(/\/+$/, '')}/verify/${rawVerifyToken}`,
      verificationExpiresAt: expiresAt,
    };
  });

  const emailDelivery = await sendApprovalEmail({
    registrationId: txResult.registrationId,
    to: txResult.email,
    studentName: txResult.studentName,
    registrationCode: txResult.registrationCode,
    verificationUrl: txResult.verificationUrl,
  });

  return {
    ...txResult,
    emailDelivery,
  };
}

async function rejectRegistration(id, { reason, sendEmail }, adminUser, ipAddress) {
  const txResult = await withTransaction(async (session) => {
    const reg = await Registration.findById(id).populate('user_id').session(session);
    if (!reg) {
      throw new AppError('Registration not found.', 404);
    }

    if (reg.status === 'APPROVED') {
      throw new AppError(
        'Approved registrations cannot be rejected directly. Delete the registration if needed.',
        409
      );
    }

    reg.status = 'REJECTED';
    reg.rejection_reason = reason || null;
    reg.rejected_by = adminUser.id;
    reg.rejected_at = new Date();
    await reg.save({ session });

    const user = reg.user_id || {};

    await logAdminAction(session, {
      adminUser,
      action: 'REJECT_REGISTRATION',
      targetType: 'registration',
      targetId: reg.registration_code,
      details: { registrationId: id, reason: reason || null, sendEmail },
      ipAddress,
    });

    return {
      registrationId: String(reg._id),
      registrationCode: reg.registration_code,
      studentName: user.full_name,
      email: user.email,
      status: 'REJECTED',
      reason: reason || null,
    };
  });

  let emailDelivery = null;
  if (sendEmail) {
    emailDelivery = await sendRejectionEmail({
      registrationId: txResult.registrationId,
      to: txResult.email,
      studentName: txResult.studentName,
      registrationCode: txResult.registrationCode,
      reason: txResult.reason,
    });
  }

  return {
    ...txResult,
    emailDelivery,
  };
}

async function deleteRegistration(id, adminUser, ipAddress) {
  return withTransaction(async (session) => {
    const reg = await Registration.findById(id).populate('user_id').session(session);
    if (!reg) {
      throw new AppError('Registration not found.', 404);
    }

    const user = reg.user_id || {};

    await logAdminAction(session, {
      adminUser,
      action: 'DELETE_REGISTRATION',
      targetType: 'registration',
      targetId: reg.registration_code,
      details: {
        registrationId: id,
        studentName: user.full_name,
        email: user.email,
        previousStatus: reg.status,
      },
      ipAddress,
    });

    // Clean up pass tokens and email logs tied to this registration while preserving historical scan logs
    await Promise.all([
      QrCode.deleteOne({ registration_id: reg._id }, { session }),
      EmailVerificationToken.deleteMany({ registration_id: reg._id }, { session }),
      EmailLog.deleteMany({ registration_id: reg._id }, { session }),
      Registration.deleteOne({ _id: reg._id }, { session }),
    ]);

    return { deleted: true, registrationCode: reg.registration_code };
  });
}

async function bulkProcessRegistrations(
  { ids, action, reason = '', sendEmail = false },
  adminUser,
  ipAddress,
  frontendBaseUrl = env.frontendUrl
) {
  const uniqueIds = [...new Set(ids.map((x) => String(x).trim()).filter(Boolean))];
  const results = {
    action,
    totalRequested: uniqueIds.length,
    succeeded: 0,
    failed: 0,
    items: [],
  };

  for (const id of uniqueIds) {
    try {
      if (action === 'APPROVE') {
        const res = await approveRegistration(id, adminUser, ipAddress, frontendBaseUrl);
        results.succeeded += 1;
        results.items.push({ id, ok: true, registrationCode: res.registrationCode });
      } else if (action === 'REJECT') {
        const res = await rejectRegistration(id, { reason, sendEmail }, adminUser, ipAddress);
        results.succeeded += 1;
        results.items.push({ id, ok: true, registrationCode: res.registrationCode });
      } else if (action === 'DELETE') {
        const res = await deleteRegistration(id, adminUser, ipAddress);
        results.succeeded += 1;
        results.items.push({ id, ok: true, registrationCode: res.registrationCode });
      }
    } catch (err) {
      results.failed += 1;
      results.items.push({ id, ok: false, error: err.message || 'Operation failed' });
    }
  }

  await logAdminAction(null, {
    adminUser,
    action: `BULK_${action}_REGISTRATIONS`,
    targetType: 'registration',
    targetId: `${results.succeeded}/${results.totalRequested}`,
    details: { ids: uniqueIds, succeeded: results.succeeded, failed: results.failed },
    ipAddress,
  });

  return results;
}

async function revokeQrCode(registrationId, reason, adminUser, ipAddress) {
  const reg = await Registration.findById(registrationId).lean();
  if (!reg) throw new AppError('Registration not found.', 404);

  const qr = await QrCode.findOneAndUpdate(
    { registration_id: reg._id },
    {
      $set: {
        is_active: false,
        status: 'REVOKED',
        revoked_at: new Date(),
        revocation_reason: reason || 'Revoked by administrator',
      },
    },
    { returnDocument: 'after' }
  );

  if (!qr) throw new AppError('No QR code found for this registration.', 404);

  await logAdminAction(null, {
    adminUser,
    action: 'REVOKE_QR_CODE',
    targetType: 'qr_code',
    targetId: reg.registration_code,
    details: { reason: qr.revocation_reason },
    ipAddress,
  });

  return { revoked: true, qrStatus: qr.status };
}

async function reactivateQrCode(registrationId, adminUser, ipAddress) {
  const reg = await Registration.findById(registrationId).lean();
  if (!reg) throw new AppError('Registration not found.', 404);
  if (reg.status !== 'APPROVED') {
    throw new AppError('Only approved registrations can have an active QR pass.', 400);
  }

  const qr = await QrCode.findOne({ registration_id: reg._id });
  if (!qr) throw new AppError('No QR code found for this registration.', 404);

  const exhausted = qr.scan_count >= qr.max_scans;
  qr.status = exhausted ? 'EXHAUSTED' : 'ACTIVE';
  qr.is_active = !exhausted;
  qr.revoked_at = null;
  qr.revocation_reason = null;
  await qr.save();

  await logAdminAction(null, {
    adminUser,
    action: 'REACTIVATE_QR_CODE',
    targetType: 'qr_code',
    targetId: reg.registration_code,
    details: { qrStatus: qr.status, scanCount: qr.scan_count, maxScans: qr.max_scans },
    ipAddress,
  });

  return { reactivated: true, qrStatus: qr.status };
}

async function updateQrQuota(registrationId, maxScans, adminUser, ipAddress) {
  const reg = await Registration.findById(registrationId).lean();
  if (!reg) throw new AppError('Registration not found.', 404);

  const qr = await QrCode.findOne({ registration_id: reg._id });
  if (!qr) throw new AppError('No QR code found for this registration.', 404);

  if (maxScans < qr.scan_count) {
    throw new AppError(
      `Cannot set quota to ${maxScans} because student has already completed ${qr.scan_count} scans.`,
      400
    );
  }

  qr.max_scans = maxScans;
  if (qr.status !== 'REVOKED') {
    const exhausted = qr.scan_count >= maxScans;
    qr.status = exhausted ? 'EXHAUSTED' : 'ACTIVE';
    qr.is_active = !exhausted;
    if (!exhausted) {
      qr.exhausted_at = null;
    }
  }
  await qr.save();

  await logAdminAction(null, {
    adminUser,
    action: 'UPDATE_QR_QUOTA',
    targetType: 'qr_code',
    targetId: reg.registration_code,
    details: { maxScans, scanCount: qr.scan_count, status: qr.status },
    ipAddress,
  });

  return { updated: true, maxScans: qr.max_scans, qrStatus: qr.status };
}

async function regenerateQrCode(registrationId, adminUser, ipAddress) {
  const reg = await Registration.findById(registrationId).lean();
  if (!reg) throw new AppError('Registration not found.', 404);
  if (reg.status !== 'APPROVED') {
    throw new AppError('Only approved registrations can regenerate a QR code.', 400);
  }

  const qr = await QrCode.findOne({ registration_id: reg._id });
  if (!qr) throw new AppError('No QR code found for this registration.', 404);

  const rawQrToken = generateSecureToken('FPQR1');
  const qrTokenHash = hashToken(rawQrToken);
  const qrCiphertext = encryptSecret(rawQrToken);
  const tokenPreview = `${rawQrToken.slice(0, 12)}...${maskTokenRef(rawQrToken).slice(-6)}`;

  qr.token_hash = qrTokenHash;
  qr.token_ciphertext = qrCiphertext;
  qr.token_preview = tokenPreview;
  if (qr.status === 'REVOKED') {
    const exhausted = qr.scan_count >= qr.max_scans;
    qr.status = exhausted ? 'EXHAUSTED' : 'ACTIVE';
    qr.is_active = !exhausted;
    qr.revoked_at = null;
    qr.revocation_reason = null;
  }
  await qr.save();

  await logAdminAction(null, {
    adminUser,
    action: 'REGENERATE_QR_CODE',
    targetType: 'qr_code',
    targetId: reg.registration_code,
    details: { tokenPreview },
    ipAddress,
  });

  return { regenerated: true, tokenPreview };
}

async function trackRegistrationStatus({ registrationCode, email }) {
  const normalizedCode = String(registrationCode || '').trim().toUpperCase();
  const normalizedEmail = String(email || '').trim().toLowerCase();

  const reg = await Registration.findOne({ registration_code: normalizedCode })
    .populate('user_id')
    .lean();

  if (!reg || !reg.user_id || reg.user_id.email !== normalizedEmail) {
    throw new AppError(
      'No registration matched that Registration ID and Email combination.',
      404
    );
  }

  const qr = await QrCode.findOne({ registration_id: reg._id }).lean();

  return {
    registrationCode: reg.registration_code,
    status: reg.status,
    rejectionReason: reg.rejection_reason || null,
    submittedAt: reg.created_at,
    approvedAt: reg.approved_at || null,
    rejectedAt: reg.rejected_at || null,
    source: reg.source,
    student: {
      fullName: reg.user_id.full_name,
      collegeName: reg.college_name,
      department: reg.department,
      course: reg.course,
      yearOfStudy: reg.year_of_study,
      rollNumber: reg.roll_number,
      registrationType: reg.registration_type,
      teamName: reg.team_name,
      events: reg.events || [],
    },
    passSummary: qr
      ? {
          qrStatus: qr.status,
          scanCount: qr.scan_count,
          maxScans: qr.max_scans,
          remainingScans: Math.max(qr.max_scans - qr.scan_count, 0),
          festAccessGranted: Boolean(qr.fest_access_granted),
          festAccessAt: qr.fest_access_at || null,
        }
      : null,
  };
}

module.exports = {
  createRegistration,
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
  trackRegistrationStatus,
};
