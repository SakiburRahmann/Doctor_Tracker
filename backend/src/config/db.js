/**
 * MongoDB connection (Mongoose 8).
 * - Keeps a single cached connection (serverless-friendly if reused).
 * - Exits loudly on failure so the process manager can restart the dyno.
 */
const mongoose = require('mongoose');
const { backfillSearchFields } = require('../services/searchBackfill');

const connectDB = async () => {
  const uri = process.env.MONGODB_URI;
  mongoose.set('strictQuery', true); // explicit behaviour for undefined fields in filters

  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000, // fail fast instead of hanging on a bad URI
    maxPoolSize: 10, // sane default; avoids connection exhaustion on free tiers
  });

  console.log(`[db] MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);

  // Documents written before the lower-cased search fields existed get them now.
  // A no-op once migrated; never allowed to stop the API from starting.
  try {
    const { doctors, patients } = await backfillSearchFields();
    if (doctors || patients) {
      console.log(`[db] backfilled search fields: ${doctors} doctor(s), ${patients} patient(s)`);
    }
  } catch (err) {
    console.warn('[db] search-field backfill skipped:', err.message);
  }
  return conn;
};

const disconnectDB = async () => {
  await mongoose.connection.close();
  console.log('[db] MongoDB disconnected');
};

module.exports = { connectDB, disconnectDB };
