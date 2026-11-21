/**
 * Fills `searchTerms` for documents written before the field existed (an existing
 * database, or data inserted outside the API).
 *
 * Idempotent and cheap once everything is migrated: the `$exists: false` filter is
 * answered from the field's index and matches nothing. It runs on connect, so a
 * deployment upgrades its own data and never needs a manual migration step. Work
 * is capped per run so a cold start can never be held up by a huge collection;
 * the remainder is picked up on the next connect (or by `npm run db:indexes`).
 * Uses the native driver: Mongoose would re-run validation hooks per document.
 */
const Doctor = require('../models/Doctor');
const Patient = require('../models/Patient');
const { doctorSearchFields, patientSearchFields } = require('../utils/searchFields');

const BATCH = 500;
const MAX_PER_RUN = 5000;

async function backfillCollection(model, build, projection) {
  const col = model.collection;
  let done = 0;
  while (done < MAX_PER_RUN) {
    const docs = await col
      .find({ searchTerms: { $exists: false } }, { projection })
      .limit(BATCH)
      .toArray();
    if (docs.length === 0) break;
    await col.bulkWrite(
      docs.map((doc) => ({
        updateOne: { filter: { _id: doc._id }, update: { $set: build(doc) } },
      })),
      { ordered: false }
    );
    done += docs.length;
    if (docs.length < BATCH) break;
  }
  return done;
}

async function backfillSearchFields() {
  const [doctors, patients] = await Promise.all([
    backfillCollection(Doctor, doctorSearchFields, { name: 1, specialization: 1, hospital: 1, email: 1 }),
    backfillCollection(Patient, patientSearchFields, { name: 1, notes: 1 }),
  ]);
  return { doctors, patients };
}

module.exports = { backfillSearchFields };
