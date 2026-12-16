const { ensureDatabaseReady, closeDatabase } = require('../config/db');
const models = require('../models');

async function runMigrations() {
  await ensureDatabaseReady();

  const modelList = [
    models.User,
    models.AdminUser,
    models.ScannerUser,
    models.Registration,
    models.QrCode,
    models.EmailVerificationToken,
    models.ScanLog,
    models.FestAccessLog,
    models.AdminAuditLog,
    models.EmailLog,
    models.IntegrationSetting,
    models.SyncRun,
  ];

  await Promise.all(modelList.map((Model) => Model.createCollection().catch(() => {})));
  await Promise.all(modelList.map((Model) => Model.syncIndexes()));
}

if (require.main === module) {
  runMigrations()
    .then(async () => {
      console.log('MongoDB collections and Mongoose indexes synchronized successfully.');
      await closeDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('MongoDB index sync failed:', err);
      await closeDatabase();
      process.exit(1);
    });
}

module.exports = { runMigrations };
