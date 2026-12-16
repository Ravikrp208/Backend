const express = require('express');
const {
  EmailVerificationToken,
  Registration,
  QrCode,
  ScanLog,
} = require('../models');
const { hashToken, decryptSecret } = require('../utils/crypto');

const router = express.Router();

router.get('/:token', async (req, res, next) => {
  try {
    const rawToken = String(req.params.token || '').trim();
    if (rawToken.length < 24 || rawToken.length > 256) {
      return res.status(404).json({ error: 'Invalid verification link.' });
    }

    const tokenHash = hashToken(rawToken);
    const tokenDoc = await EmailVerificationToken.findOne({ token_hash: tokenHash });

    if (!tokenDoc) {
      return res.status(404).json({ error: 'Invalid or unknown verification link.' });
    }

    if (tokenDoc.is_revoked) {
      return res.status(403).json({ error: 'This verification link has been superseded or revoked.' });
    }

    if (new Date(tokenDoc.expires_at) <= new Date()) {
      return res.status(410).json({
        error: 'This verification link has expired. Please ask the FestPass admin to resend your link.',
      });
    }

    const reg = await Registration.findById(tokenDoc.registration_id)
      .populate('user_id')
      .lean();

    if (!reg || !reg.user_id) {
      return res.status(404).json({ error: 'Associated student registration no longer exists.' });
    }

    if (reg.status !== 'APPROVED') {
      return res.status(403).json({ error: 'This registration is not approved.' });
    }

    tokenDoc.access_count += 1;
    tokenDoc.last_accessed_at = new Date();
    await tokenDoc.save();

    const [qr, scanHistory] = await Promise.all([
      QrCode.findOne({ registration_id: reg._id }).lean(),
      ScanLog.find({ registration_id: reg._id, scan_result: 'SUCCESS' })
        .sort({ scan_number: 1 })
        .select('scan_number scanned_at scanner_username counter_name')
        .lean(),
    ]);

    const scanCount = Number(qr?.scan_count ?? 0);
    const maxScans = Number(qr?.max_scans ?? 3);
    const remainingScans = Math.max(maxScans - scanCount, 0);
    const isQrActive = Boolean(qr?.is_active) && qr?.status === 'ACTIVE' && remainingScans > 0;

    let qrPayload = null;
    if (isQrActive && qr?.token_ciphertext) {
      qrPayload = decryptSecret(qr.token_ciphertext);
    }

    const user = reg.user_id;

    return res.json({
      verified: true,
      expiresAt: tokenDoc.expires_at,
      student: {
        fullName: user.full_name,
        registrationCode: reg.registration_code,
        course: reg.course,
        department: reg.department,
        yearOfStudy: reg.year_of_study,
        rollNumber: reg.roll_number,
        email: user.email,
        phone: user.mobile_number,
        collegeName: reg.college_name,
        registrationType: reg.registration_type,
        teamName: reg.team_name,
        events: reg.events,
        photoPath: reg.photo_path,
        approvedAt: reg.approved_at,
        foodCollectionEligible: true,
      },
      foodQr: {
        qrPayload,
        status: qr?.status || 'ACTIVE',
        isActive: isQrActive,
        scanCount,
        maxScans,
        remainingScans,
        lastScannedAt: qr?.last_scanned_at || null,
        exhaustedAt: qr?.exhausted_at || null,
        festAccessGranted: Boolean(qr?.fest_access_granted),
        festAccessAt: qr?.fest_access_at || null,
        redemptions: scanHistory.map((item) => ({
          id: String(item._id),
          scan_number: item.scan_number,
          scanned_at: item.scanned_at,
          scanner_username: item.scanner_username,
          counter_name: item.counter_name || null,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
