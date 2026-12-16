process.env.MONGODB_DB_NAME = 'festpass_test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { ensureDatabaseReady, closeDatabase } = require('../src/config/db');
const {
  User,
  Registration,
  QrCode,
  EmailVerificationToken,
  ScanLog,
  FestAccessLog,
  AdminAuditLog,
  EmailLog,
  ScannerUser,
  SyncRun,
} = require('../src/models');
const { seedDefaultUsers } = require('../src/db/seed');
const { createApp } = require('../src/app');
const env = require('../src/config/env');

let server;
let baseUrl;

async function apiRequest(method, path, { body = null, token = null } = {}) {
  const headers = {};
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    return { status: res.status, headers: res.headers, data };
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buffer };
}

test.before(async () => {
  await ensureDatabaseReady(null, 'festpass_test');
  await seedDefaultUsers();

  await Promise.all([
    FestAccessLog.deleteMany({}),
    ScanLog.deleteMany({}),
    EmailLog.deleteMany({}),
    EmailVerificationToken.deleteMany({}),
    QrCode.deleteMany({}),
    Registration.deleteMany({}),
    User.deleteMany({}),
    AdminAuditLog.deleteMany({}),
    SyncRun.deleteMany({}),
  ]);

  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await closeDatabase();
});

test('Complete FestPass Mongoose lifecycle: health, registration, status tracker, admin review, QR lifecycle, atomic 3-scan enforcement, analytics & exports', async () => {
  // 0. Health check verifies MongoDB connection
  const healthRes = await apiRequest('GET', '/api/health');
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.data.status, 'ok');
  assert.equal(healthRes.data.database.connected, true);
  assert.equal(healthRes.data.database.engine, 'mongodb-mongoose');

  // 1. Public Registration (must stay PENDING with no QR)
  const regRes = await apiRequest('POST', '/api/registrations', {
    body: {
      firstName: 'Ravi Kumar',
      lastName: 'Pandit',
      addressLocation: 'Hazaribagh, Jharkhand',
      email: 'ravikrp208@gmail.com',
      mobileNumber: '9142605833',
      whatsappNumber: '9142605833',
      collegeName: 'Vinoba Bhave University, Hazaribagh',
      department: 'Computer Applications',
      yearOfStudy: '1st Year',
      course: 'MCA',
      rollNumber: 'MCA-2026-042',
      registrationType: 'Individual',
      events: ['Coding', 'Technical Quiz'],
    },
  });

  assert.equal(regRes.status, 201);
  assert.equal(regRes.data.status, 'PENDING');
  assert.ok(regRes.data.registrationCode);
  const regId = regRes.data.id;

  const qrBeforeApproval = await QrCode.find({ registration_id: regId });
  assert.equal(qrBeforeApproval.length, 0);

  // Public status tracker works while PENDING
  const trackPending = await apiRequest('POST', '/api/registrations/track', {
    body: { registrationCode: regRes.data.registrationCode, email: 'ravikrp208@gmail.com' },
  });
  assert.equal(trackPending.status, 200);
  assert.equal(trackPending.data.status, 'PENDING');
  assert.equal(trackPending.data.passSummary, null);

  // 2. Duplicate non-rejected email blocked
  const dupRes = await apiRequest('POST', '/api/registrations', {
    body: {
      firstName: 'Ravi',
      lastName: 'Pandit',
      addressLocation: 'Hazaribagh',
      email: 'ravikrp208@gmail.com',
      mobileNumber: '9142605833',
      whatsappNumber: '9142605833',
      collegeName: 'Vinoba Bhave University, Hazaribagh',
      department: 'Computer Applications',
      yearOfStudy: '1st Year',
      course: 'MCA',
      rollNumber: 'MCA-2026-042',
      registrationType: 'Individual',
      events: ['Coding'],
    },
  });
  assert.equal(dupRes.status, 409);

  // 3. Reject workflow check on second registration (must NOT generate QR)
  const secondReg = await apiRequest('POST', '/api/registrations', {
    body: {
      firstName: 'Ananya',
      lastName: 'Verma',
      addressLocation: 'Ranchi, Jharkhand',
      email: 'ananya.verma@example.com',
      mobileNumber: '9876543210',
      whatsappNumber: '9876543210',
      collegeName: 'Ranchi University, Ranchi',
      department: 'Computer Science & Engineering',
      yearOfStudy: '2nd Year',
      course: 'B.Tech',
      rollNumber: 'BT-2025-110',
      registrationType: 'Team',
      teamName: 'CodeCrafters',
      events: ['Coding', 'Dance'],
    },
  });
  assert.equal(secondReg.status, 201);

  // 4. Auth & RBAC verification
  const unauthAdmin = await apiRequest('GET', '/api/admin/registrations');
  assert.equal(unauthAdmin.status, 401);

  const unauthScan = await apiRequest('POST', '/api/scanner/scan', {
    body: { qrToken: 'FPQR1_invalid_token_123456789012345678901234' },
  });
  assert.equal(unauthScan.status, 401);

  const adminLogin = await apiRequest('POST', '/api/auth/login', {
    body: {
      identifier: env.seed.adminUsername,
      password: env.seed.adminPassword,
      role: 'admin',
    },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  const scannerLogin = await apiRequest('POST', '/api/auth/login', {
    body: {
      identifier: env.seed.scannerUsername,
      password: env.seed.scannerPassword,
      role: 'scanner',
    },
  });
  assert.equal(scannerLogin.status, 200);
  const scannerToken = scannerLogin.data.token;

  const scannerOnAdmin = await apiRequest('GET', '/api/admin/registrations', {
    token: scannerToken,
  });
  assert.equal(scannerOnAdmin.status, 403);

  const adminOnScanner = await apiRequest('POST', '/api/scanner/scan', {
    token: adminToken,
    body: { qrToken: 'FPQR1_invalid_token_123456789012345678901234' },
  });
  assert.equal(adminOnScanner.status, 403);

  // 5. Admin rejects second registration
  const rejectRes = await apiRequest('POST', `/api/admin/registrations/${secondReg.data.id}/reject`, {
    token: adminToken,
    body: { reason: 'Incomplete roll number verification', sendEmail: false },
  });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.data.status, 'REJECTED');

  const qrAfterReject = await QrCode.find({ registration_id: secondReg.data.id });
  assert.equal(qrAfterReject.length, 0);

  // Admin edits first registration before approving
  const editRes = await apiRequest('PATCH', `/api/admin/registrations/${regId}`, {
    token: adminToken,
    body: { rollNumber: 'MCA-2026-099', adminNotes: 'Verified college ID' },
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.data.registration.roll_number, 'MCA-2026-099');
  assert.equal(editRes.data.registration.admin_notes, 'Verified college ID');

  // 6. Admin approves first registration -> generates verification token, QR code, and logs email
  const approveRes = await apiRequest('POST', `/api/admin/registrations/${regId}/approve`, {
    token: adminToken,
  });
  assert.equal(approveRes.status, 200);
  assert.ok(approveRes.data.verificationUrl);

  const verificationToken = approveRes.data.verificationUrl.split('/verify/')[1];
  assert.ok(verificationToken && verificationToken.length > 30);

  // 7. Verification endpoint loads Digital ID Card & Food QR
  const invalidVerify = await apiRequest('GET', '/api/verify/invalid_token_value_12345678901234567890');
  assert.equal(invalidVerify.status, 404);

  const verifyRes = await apiRequest('GET', `/api/verify/${verificationToken}`);
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.data.student.fullName, 'Ravi Kumar Pandit');
  assert.equal(verifyRes.data.foodQr.remainingScans, 3);
  assert.equal(verifyRes.data.foodQr.scanCount, 0);
  const qrPayload = verifyRes.data.foodQr.qrPayload;
  assert.ok(qrPayload.startsWith('FPQR1_'));

  // 7.5 Admin QR Revoke -> Scan Blocked -> Reactivate -> Scan Restored
  const revokeRes = await apiRequest('POST', `/api/admin/registrations/${regId}/qr/revoke`, {
    token: adminToken,
    body: { reason: 'Temporary security hold' },
  });
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.data.qrStatus, 'REVOKED');

  const revokedScan = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Gate A' },
  });
  assert.equal(revokedScan.status, 403);
  assert.equal(revokedScan.data.outcome, 'INVALID');

  const reactivateRes = await apiRequest('POST', `/api/admin/registrations/${regId}/qr/reactivate`, {
    token: adminToken,
  });
  assert.equal(reactivateRes.status, 200);
  assert.equal(reactivateRes.data.qrStatus, 'ACTIVE');

  // 8. Scanner rejects random/forged QR codes and logs INVALID
  const randomScan = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: 'https://random-qr.example.com/12345', deviceInfo: 'Test Phone' },
  });
  assert.equal(randomScan.status, 400);
  assert.equal(randomScan.data.outcome, 'INVALID');

  const forgedScan = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: {
      qrToken: 'FPQR1_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      deviceInfo: 'Test Phone',
    },
  });
  assert.equal(forgedScan.status, 404);
  assert.equal(forgedScan.data.outcome, 'INVALID');

  // 9. Valid Scan 1/3 & Scan 2/3 (including idempotency retry protection)
  const scan1 = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Gate A Pixel', idempotencyKey: 'scan-key-1' },
  });
  assert.equal(scan1.status, 200);
  assert.equal(scan1.data.outcome, 'SUCCESS');
  assert.equal(scan1.data.scanNumber, 1);
  assert.equal(scan1.data.remainingScans, 2);

  const scan1Retry = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Gate A Pixel', idempotencyKey: 'scan-key-1' },
  });
  assert.equal(scan1Retry.status, 200);
  assert.equal(scan1Retry.data.duplicatePrevented, true);
  assert.equal(scan1Retry.data.remainingScans, 2);

  const scan2 = await apiRequest('POST', '/api/scanner/scan', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Gate A Pixel', idempotencyKey: 'scan-key-2' },
  });
  assert.equal(scan2.status, 200);
  assert.equal(scan2.data.outcome, 'SUCCESS');
  assert.equal(scan2.data.scanNumber, 2);
  assert.equal(scan2.data.remainingScans, 1);

  // 10. Concurrency race-condition test on the final 3rd scan: fire 5 parallel scans
  const concurrentResults = await Promise.all(
    Array.from({ length: 5 }, (_, idx) =>
      apiRequest('POST', '/api/scanner/scan', {
        token: scannerToken,
        body: {
          qrToken: qrPayload,
          deviceInfo: `Concurrent Scanner #${idx}`,
          idempotencyKey: `concurrent-${idx}`,
        },
      })
    )
  );

  const successes = concurrentResults.filter((r) => r.data.outcome === 'SUCCESS');
  const limitReached = concurrentResults.filter((r) => r.data.outcome === 'LIMIT_REACHED');
  assert.equal(successes.length, 1);
  assert.equal(successes[0].data.scanNumber, 3);
  assert.equal(successes[0].data.remainingScans, 0);
  assert.equal(limitReached.length, 4);
  assert.equal(limitReached[0].data.message, 'SCAN LIMIT REACHED');

  // 11. Verify student pass after 3/3 shows 0 remaining and no active QR payload
  const verifyAfterExhausted = await apiRequest('GET', `/api/verify/${verificationToken}`);
  assert.equal(verifyAfterExhausted.status, 200);
  assert.equal(verifyAfterExhausted.data.foodQr.scanCount, 3);
  assert.equal(verifyAfterExhausted.data.foodQr.remainingScans, 0);
  assert.equal(verifyAfterExhausted.data.foodQr.isActive, false);
  assert.equal(verifyAfterExhausted.data.foodQr.qrPayload, null);

  // 11.5 Fest Access (1 Access) Inspect -> Grant -> Duplicate Check
  const inspectRes = await apiRequest('POST', '/api/scanner/fest-access/inspect', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Android APK Scanner #1' },
  });
  assert.equal(inspectRes.status, 200);
  assert.equal(inspectRes.data.outcome, 'READY_FOR_ACCESS');

  const grantRes = await apiRequest('POST', '/api/scanner/fest-access/grant', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Android APK Scanner #1' },
  });
  assert.equal(grantRes.status, 200);
  assert.equal(grantRes.data.outcome, 'ACCESS_GRANTED');

  const dupAccessRes = await apiRequest('POST', '/api/scanner/fest-access/grant', {
    token: scannerToken,
    body: { qrToken: qrPayload, deviceInfo: 'Android APK Scanner #2' },
  });
  assert.equal(dupAccessRes.status, 409);
  assert.equal(dupAccessRes.data.outcome, 'ALREADY_ACCESSED');

  // 12. Analytics endpoint, stats, CSV & Excel exports
  const analyticsRes = await apiRequest('GET', '/api/admin/analytics', { token: adminToken });
  assert.equal(analyticsRes.status, 200);
  assert.ok(Array.isArray(analyticsRes.data.eventBreakdown));
  assert.ok(Array.isArray(analyticsRes.data.funnel));
  assert.equal(analyticsRes.data.stats.total_registrations, 2);

  const regCsvRes = await apiRequest('GET', '/api/admin/registrations/export?format=csv', {
    token: adminToken,
  });
  assert.equal(regCsvRes.status, 200);
  assert.ok(regCsvRes.buffer.toString('utf8').includes('Ravi Kumar Pandit'));

  const statsRes = await apiRequest('GET', '/api/admin/stats', { token: adminToken });
  assert.equal(statsRes.status, 200);
  assert.equal(statsRes.data.stats.total_successful_collections, 3);

  // Verify email log stored exact required subject
  const emailRows = await EmailLog.find({ registration_id: regId }).lean();
  assert.equal(emailRows.length, 1);
  assert.equal(emailRows[0].subject, 'Your FestPass Registration Has Been Approved!');

  // Verify expired token rejection
  await EmailVerificationToken.updateMany(
    { registration_id: regId },
    { $set: { expires_at: new Date(Date.now() - 3600 * 1000) } }
  );
  const expiredVerify = await apiRequest('GET', `/api/verify/${verificationToken}`);
  assert.equal(expiredVerify.status, 410);

  // Verify admin scanner provisioning & deactivation
  const createScannerRes = await apiRequest('POST', '/api/admin/scanners', {
    token: adminToken,
    body: {
      username: 'gateb_staff',
      email: 'gateb@festpass.edu',
      fullName: 'Gate B Operator',
      counterName: 'Gate B Counter',
      password: 'GateBPassword123!',
    },
  });
  assert.equal(createScannerRes.status, 201);
  const newScannerId = createScannerRes.data.scanner.id;

  const disableRes = await apiRequest('PATCH', `/api/admin/scanners/${newScannerId}`, {
    token: adminToken,
    body: { isActive: false },
  });
  assert.equal(disableRes.status, 200);
  assert.equal(disableRes.data.scanner.is_active, false);

  const disabledLogin = await apiRequest('POST', '/api/auth/login', {
    body: { identifier: 'gateb_staff', password: 'GateBPassword123!', role: 'scanner' },
  });
  assert.equal(disabledLogin.status, 403);

  const csvRes = await apiRequest('GET', '/api/admin/scans/export?format=csv', {
    token: adminToken,
  });
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.buffer.toString('utf8').includes('Ravi Kumar Pandit'));

  const xlsxRes = await apiRequest('GET', '/api/admin/scans/export?format=xlsx', {
    token: adminToken,
  });
  assert.equal(xlsxRes.status, 200);
  assert.ok(xlsxRes.buffer.length > 500);

  // 13. Bulk approve & bulk delete check
  const bulkReg = await apiRequest('POST', '/api/registrations', {
    body: {
      firstName: 'Bulk',
      lastName: 'Student',
      addressLocation: 'Bokaro',
      email: 'bulk.student@example.com',
      mobileNumber: '9876500001',
      whatsappNumber: '9876500001',
      collegeName: 'NIT Jamshedpur',
      department: 'Computer Science & Engineering',
      yearOfStudy: '3rd Year',
      course: 'B.Tech',
      rollNumber: 'BK-01',
      registrationType: 'Individual',
      events: ['Gaming'],
    },
  });
  assert.equal(bulkReg.status, 201);

  const bulkApprove = await apiRequest('POST', '/api/admin/registrations/bulk', {
    token: adminToken,
    body: { ids: [bulkReg.data.id], action: 'APPROVE' },
  });
  assert.equal(bulkApprove.status, 200);
  assert.equal(bulkApprove.data.succeeded, 1);

  const delRes = await apiRequest('DELETE', `/api/admin/registrations/${secondReg.data.id}`, {
    token: adminToken,
  });
  assert.equal(delRes.status, 200);
  assert.equal(delRes.data.deleted, true);

  await ScannerUser.deleteOne({ _id: newScannerId });
});

test('Multipart photo upload registration succeeds and enforces PENDING status', async () => {
  const form = new FormData();
  form.append('firstName', 'Priya');
  form.append('lastName', 'Sharma');
  form.append('addressLocation', 'Dhanbad, Jharkhand');
  form.append('email', 'priya.sharma@example.com');
  form.append('mobileNumber', '9800112233');
  form.append('whatsappNumber', '9800112233');
  form.append('collegeName', 'NIT Jamshedpur');
  form.append('department', 'Computer Science & Engineering');
  form.append('yearOfStudy', '3rd Year');
  form.append('course', 'B.Tech');
  form.append('rollNumber', 'CS-2024-018');
  form.append('registrationType', 'Individual');
  form.append('events', JSON.stringify(['Coding', 'Photo & Video Editing']));

  const pngBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  );
  form.append('photo', new Blob([pngBytes], { type: 'image/png' }), 'student.png');

  const res = await fetch(`${baseUrl}/api/registrations`, {
    method: 'POST',
    body: form,
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.status, 'PENDING');

  const regRow = await Registration.findById(body.id).lean();
  assert.ok(regRow.photo_path.startsWith('/uploads/photos/'));
});

test('Google Sheet CSV sync & Google Form webhook import rows as PENDING and remain idempotent', async () => {
  const { syncFromGoogleSheet, parseGoogleSheetUrl } = require('../src/services/googleSheetSync.service');

  const pubParsed = parseGoogleSheetUrl(
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vTestPublishedSheetId/pubhtml?gid=12345&single=true'
  );
  assert.equal(
    pubParsed.exportUrl,
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vTestPublishedSheetId/pub?gid=12345&single=true&output=csv'
  );

  const sampleCsv = [
    'Timestamp,Full Name,Last Name,Addess /Location,Email Address,Mobile Number,Whatsapp Number,University & Collage Name,Department,Current year of Study,Course,Student Roll Number,Registration Type,Select Event You Want to Participate,Upload Photo',
    '12/11/2026 10:30:00,Rohan,Mahto,"Hazaribagh, Jharkhand",rohan.gsheet@example.com,9876500112,9876500112,"Vinoba Bhave University, Hazaribagh",Computer Applications,2nd Year,MCA,MCA-25-07,Individual,"Coding, Gamming, Drama /Acting",https://drive.google.com/open?id=1DemoDriveFileId99',
  ].join('\n');

  const firstSync = await syncFromGoogleSheet({
    csvContentOverride: sampleCsv,
    triggerType: 'TEST',
  });
  assert.equal(firstSync.rowsTotal, 1);
  assert.equal(firstSync.rowsImported, 1);
  assert.equal(firstSync.rowsSkipped, 0);
  assert.equal(firstSync.rowsFailed, 0);
  assert.equal(firstSync.importedItems[0].status, 'PENDING');
  assert.equal(firstSync.importedItems[0].source, 'GOOGLE_SHEET_SYNC');

  const rohanUser = await User.findOne({ email: 'rohan.gsheet@example.com' }).lean();
  const syncedRow = await Registration.findOne({ user_id: rohanUser._id }).lean();
  assert.equal(syncedRow.status, 'PENDING');
  assert.deepEqual(syncedRow.events, ['Coding', 'Gaming', 'Drama / Acting']);
  assert.equal(
    syncedRow.photo_path,
    'https://drive.google.com/thumbnail?id=1DemoDriveFileId99&sz=w800'
  );

  const secondSync = await syncFromGoogleSheet({
    csvContentOverride: sampleCsv,
    triggerType: 'TEST',
  });
  assert.equal(secondSync.rowsImported, 0);
  assert.equal(secondSync.rowsSkipped, 1);

  const badWebhook = await fetch(`${baseUrl}/api/integrations/google-form/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-webhook-secret': 'wrong-secret',
    },
    body: JSON.stringify({}),
  });
  assert.equal(badWebhook.status, 401);

  const goodWebhook = await fetch(`${baseUrl}/api/integrations/google-form/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-webhook-secret': env.googleWebhookSecret,
    },
    body: JSON.stringify({
      responseId: 'sheet1:row:99',
      'Full Name': 'Sneha',
      'Last Name': 'Kumari',
      'Addess /Location': 'Ranchi',
      'Email Address': 'sneha.webhook@example.com',
      'Mobile Number': '9123456780',
      'Whatsapp Number': '9123456780',
      'University & Collage Name': 'Ranchi University, Ranchi',
      Department: 'Information Technology',
      'Current year of Study': '3rd Year',
      Course: 'BCA',
      'Student Roll Number': 'BCA-2024-88',
      'Registration Type': 'Individual',
      'Select Event You Want to Participate': 'Technical Quiz, Dance',
    }),
  });
  assert.equal(goodWebhook.status, 201);
  const webhookBody = await goodWebhook.json();
  assert.equal(webhookBody.status, 'imported');
  assert.equal(webhookBody.registration.status, 'PENDING');
  assert.equal(webhookBody.registration.source, 'GOOGLE_FORM_WEBHOOK');

  const adminLogin = await apiRequest('POST', '/api/auth/login', {
    body: {
      identifier: env.seed.adminUsername,
      password: env.seed.adminPassword,
      role: 'admin',
    },
  });
  const adminToken = adminLogin.data.token;

  const saveEmailRes = await apiRequest('PUT', '/api/admin/email-settings', {
    token: adminToken,
    body: {
      provider: 'smtp',
      smtpHost: 'smtp.gmail.com',
      smtpPort: 587,
      smtpSecure: false,
      smtpUser: 'festpass.demo@gmail.com',
      smtpPass: 'abcd efgh ijkl mnop',
    },
  });
  assert.equal(saveEmailRes.status, 200);
  assert.equal(saveEmailRes.data.settings.provider, 'smtp');
  assert.equal(saveEmailRes.data.settings.hasSmtpPass, true);
  assert.equal(saveEmailRes.data.settings.smtpPass, undefined);

  await apiRequest('PUT', '/api/admin/email-settings', {
    token: adminToken,
    body: { provider: 'preview' },
  });
});
