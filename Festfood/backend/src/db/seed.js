const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { ensureDatabaseReady, closeDatabase } = require('../config/db');
const { AdminUser, ScannerUser } = require('../models');
const { runMigrations } = require('./migrate');

async function seedDefaultUsers() {
  await runMigrations();
  await ensureDatabaseReady();

  const adminPasswordHash = await bcrypt.hash(env.seed.adminPassword, 12);
  const adminEmail = env.seed.adminEmail.toLowerCase();

  let adminDoc = await AdminUser.findOne({
    $or: [
      { username: new RegExp(`^${env.seed.adminUsername}$`, 'i') },
      { email: adminEmail },
    ],
  });

  if (adminDoc) {
    adminDoc.username = env.seed.adminUsername;
    adminDoc.email = adminEmail;
    adminDoc.full_name = env.seed.adminName;
    adminDoc.password_hash = adminPasswordHash;
    adminDoc.is_active = true;
    await adminDoc.save();
  } else {
    adminDoc = await AdminUser.create({
      username: env.seed.adminUsername,
      email: adminEmail,
      full_name: env.seed.adminName,
      password_hash: adminPasswordHash,
      role_level: 'SUPER_ADMIN',
      is_active: true,
    });
  }

  const scannerPasswordHash = await bcrypt.hash(env.seed.scannerPassword, 12);
  const scannerEmail = env.seed.scannerEmail.toLowerCase();

  let scannerDoc = await ScannerUser.findOne({
    $or: [
      { username: new RegExp(`^${env.seed.scannerUsername}$`, 'i') },
      { email: scannerEmail },
    ],
  });

  if (scannerDoc) {
    scannerDoc.username = env.seed.scannerUsername;
    scannerDoc.email = scannerEmail;
    scannerDoc.full_name = env.seed.scannerName;
    scannerDoc.counter_name = env.seed.scannerCounter;
    scannerDoc.password_hash = scannerPasswordHash;
    scannerDoc.created_by = scannerDoc.created_by || adminDoc._id;
    scannerDoc.is_active = true;
    await scannerDoc.save();
  } else {
    await ScannerUser.create({
      username: env.seed.scannerUsername,
      email: scannerEmail,
      full_name: env.seed.scannerName,
      counter_name: env.seed.scannerCounter,
      gate_zone: 'ALL_ZONES',
      password_hash: scannerPasswordHash,
      is_active: true,
      created_by: adminDoc._id,
    });
  }
}

if (require.main === module) {
  seedDefaultUsers()
    .then(async () => {
      console.log('Seeded default admin and scanner accounts in MongoDB successfully.');
      await closeDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seeding failed:', err);
      await closeDatabase();
      process.exit(1);
    });
}

module.exports = { seedDefaultUsers };
