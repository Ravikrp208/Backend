const mongoose = require('mongoose');
const env = require('./env');

const READY_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let connectPromise = null;
let listenersBound = false;

function bindConnectionListeners() {
  if (listenersBound) return;
  listenersBound = true;

  mongoose.connection.on('connected', () => {
    console.log(
      `[MongoDB] Connected to ${mongoose.connection.host}/${mongoose.connection.name}`
    );
  });

  mongoose.connection.on('reconnected', () => {
    console.log('[MongoDB] Reconnected to cluster.');
  });

  mongoose.connection.on('error', (err) => {
    console.error('[MongoDB Error]', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected.');
  });
}

async function ensureDatabaseReady(uriOverride = null, dbNameOverride = null) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (connectPromise) {
    return connectPromise;
  }

  const uri = (uriOverride || env.mongoUri || '').trim();
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not configured. Set MONGODB_URI in backend/.env before starting the server.'
    );
  }

  const dbName = (dbNameOverride || env.mongoDbName || 'festpass').trim();

  bindConnectionListeners();
  mongoose.set('strictQuery', true);

  connectPromise = mongoose
    .connect(uri, {
      dbName,
      maxPoolSize: 20,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 20000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 20000,
      retryWrites: true,
      w: 'majority',
    })
    .then(() => mongoose.connection)
    .finally(() => {
      connectPromise = null;
    });

  return connectPromise;
}

function getDatabaseStatus() {
  const state = mongoose.connection.readyState;
  return {
    connected: state === 1,
    readyState: state,
    stateLabel: READY_STATES[state] || 'unknown',
    engine: 'mongodb-mongoose',
    host: mongoose.connection.host || null,
    dbName: mongoose.connection.name || env.mongoDbName,
  };
}

/**
 * Runs an operation inside a MongoDB session transaction when supported
 * (Atlas / replica set), or falls back cleanly when running on a standalone server.
 */
async function withTransaction(fn) {
  await ensureDatabaseReady();
  const session = await mongoose.startSession();
  try {
    let result;
    try {
      await session.withTransaction(async () => {
        result = await fn(session);
      });
      return result;
    } catch (err) {
      const msg = String(err?.message || '');
      // Standalone mongod (non-replica set) rejects transactions with code 20 / IllegalOperation
      if (
        err?.code === 20 ||
        msg.includes('Transaction numbers are only allowed on a replica set member or mongos')
      ) {
        return await fn(null);
      }
      throw err;
    }
  } finally {
    await session.endSession();
  }
}

async function closeDatabase() {
  connectPromise = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = {
  mongoose,
  ensureDatabaseReady,
  getDatabaseStatus,
  withTransaction,
  closeDatabase,
};
