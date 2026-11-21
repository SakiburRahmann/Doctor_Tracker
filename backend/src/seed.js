/**
 * Seed script.
 *   node src/seed.js            -> wipe + seed admin, 24 doctors, ~190 patients
 *   node src/seed.js --destroy  -> wipe only
 *
 * Credentials come from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD env vars
 * (defaults below are for local development only).
 */
require('dotenv').config();

const mongoose = require('mongoose');
const Admin = require('./models/Admin');
const Doctor = require('./models/Doctor');
const Patient = require('./models/Patient');

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@doctortracker.com';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin@123';
const ADMIN_NAME = process.env.SEED_ADMIN_NAME || 'Portal Admin';

// ---- deterministic pseudo-random generator (same data on every run) ----
let seedState = 42;
function rand() {
  seedState = (seedState * 1103515245 + 12345) % 2147483648;
  return seedState / 2147483648;
}
function pick(arr) {
  return arr[Math.floor(rand() * arr.length)];
}
function randInt(min, max) {
  return Math.floor(rand() * (max - min + 1)) + min;
}

const SPECIALIZATIONS = [
  'Cardiology',
  'Neurology',
  'Pediatrics',
  'Orthopedics',
  'Dermatology',
  'General Medicine',
  'Gynecology',
  'Oncology',
];

const HOSPITALS = [
  'Square Hospital, Dhaka',
  'United Hospital, Dhaka',
  'Apollo Hospital, Dhaka',
  'Evercare Hospital, Dhaka',
  'Ibn Sina Diagnostic, Dhaka',
  'BSMMU, Shahbag',
];

const LAST_NAMES = ['Hossain', 'Islam', 'Rahman', 'Akter', 'Chowdhury', 'Ahmed', 'Karim', 'Sultana', 'Mia', 'Bhuiyan', 'Khan', 'Uddin'];
// First names are split by gender so a record reads coherently (name, gender, specialty).
const DOCTOR_FIRST = {
  male: ['Arif', 'Tanvir', 'Imran', 'Rakib', 'Shafiq', 'Kamrul', 'Mahmud', 'Nasir', 'Zahid', 'Faisal'],
  female: ['Nusrat', 'Sadia', 'Farhana', 'Mehjabin', 'Rumana', 'Tasnim', 'Nadia', 'Sumaiya', 'Lamia', 'Shabnam'],
};
const PATIENT_FIRST = {
  male: ['Rahim', 'Jamal', 'Omar', 'Hasan', 'Sohel', 'Mizan', 'Karim', 'Anwar', 'Babul', 'Salim', 'Tarek', 'Alamgir'],
  female: ['Karima', 'Selina', 'Laila', 'Rina', 'Parvin', 'Shirin', 'Nargis', 'Taslima', 'Rokeya', 'Sabina', 'Mina', 'Jahanara'],
};

// Roughly how a clinic's census looks: most people are stable or recovering and
// only a small share is critical.
const CONDITION_WEIGHTS = [
  ['Stable', 28],
  ['Recovering', 22],
  ['Chronic', 18],
  ['Under Observation', 14],
  ['Serious', 11],
  ['Critical', 7],
];

// Plausible patient age range per specialty (min, max).
const AGE_RANGE = {
  Pediatrics: [0, 15],
  Gynecology: [18, 62],
  Cardiology: [35, 88],
  Oncology: [30, 85],
  Neurology: [20, 85],
  Orthopedics: [15, 80],
  Dermatology: [12, 70],
  'General Medicine': [18, 85],
};

const NOTE_SAMPLES = [
  'Scheduled for follow-up next week.',
  'Responding well to treatment.',
  'Blood pressure monitored twice daily.',
  'Recommended lifestyle changes.',
  'Referred for additional tests.',
  '',
];

function phone() {
  const p = randInt(1000000000, 9999999999);
  return `+880 1${randInt(1, 9)}${String(p).slice(0, 8)}`;
}

function weighted(pairs) {
  const total = pairs.reduce((sum, [, w]) => sum + w, 0);
  let r = rand() * total;
  for (const [value, w] of pairs) {
    r -= w;
    if (r < 0) return value;
  }
  return pairs[pairs.length - 1][0];
}

/** A date `daysAgo` days back at a plausible working hour. */
function daysAgoDate(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(randInt(8, 20), randInt(0, 59), 0, 0);
  return d;
}

function statusFor(condition) {
  if (condition === 'Critical') return weighted([['admitted', 85], ['follow-up', 15]]);
  if (condition === 'Serious') return weighted([['admitted', 70], ['follow-up', 25], ['discharged', 5]]);
  if (condition === 'Chronic') return weighted([['follow-up', 60], ['admitted', 15], ['discharged', 25]]);
  return weighted([['discharged', 45], ['follow-up', 40], ['admitted', 15]]);
}

async function seed() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('[seed] connected');

  // Wipe
  await Promise.all([
    Admin.deleteMany({}),
    Doctor.deleteMany({}),
    Patient.deleteMany({}),
  ]);
  console.log('[seed] collections cleared');
  if (process.argv.includes('--destroy')) {
    await mongoose.connection.close();
    console.log('[seed] destroy-only run finished');
    return;
  }

  // Admin
  await Admin.create({
    name: ADMIN_NAME,
    email: ADMIN_EMAIL,
    passwordHash: ADMIN_PASSWORD, // hashed by the pre-save hook
  });
  console.log(`[seed] admin created: ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}`);

  // Doctors: registered at different points across the last ~11 months, so the
  // 12-month charts show a real series instead of one recent spike.
  const doctorDocs = [];
  const usedNames = new Set();
  for (let i = 0; i < 24; i += 1) {
    const gender = rand() < 0.55 ? 'male' : 'female';
    let name;
    do {
      name = `Dr. ${pick(DOCTOR_FIRST[gender])} ${pick(LAST_NAMES)}`;
    } while (usedNames.has(name));
    usedNames.add(name);

    doctorDocs.push({
      name,
      specialization: SPECIALIZATIONS[i % SPECIALIZATIONS.length], // every specialty is represented
      hospital: pick(HOSPITALS),
      phone: phone(),
      email: `dr${i + 1}@example-health.com`,
      consultationFee: pick([500, 800, 1000, 1200, 1500, 2000]),
      status: rand() > 0.15 ? 'active' : 'inactive',
      createdAt: daysAgoDate(randInt(25, 335)),
    });
  }
  const doctors = await Doctor.insertMany(doctorDocs);
  console.log(`[seed] ${doctors.length} doctors created`);

  // Patients: 4-12 per doctor. A patient is registered after their doctor joined
  // and registrations skew recent (a practice grows), so the monthly series rises.
  const patientDocs = [];
  doctors.forEach((doc) => {
    const [minAge, maxAge] = AGE_RANGE[doc.specialization] || [18, 85];
    const span = Math.max(Math.floor((Date.now() - new Date(doc.createdAt).getTime()) / 86400000), 1);
    const n = randInt(4, 12);
    for (let j = 0; j < n; j += 1) {
      const gender =
        doc.specialization === 'Gynecology' ? 'female' : weighted([['male', 49], ['female', 49], ['other', 2]]);
      const first = pick(PATIENT_FIRST[gender === 'other' ? pick(['male', 'female']) : gender]);
      const condition = weighted(CONDITION_WEIGHTS);
      const createdAt = daysAgoDate(Math.floor(span * Math.pow(rand(), 1.7)));
      patientDocs.push({
        name: `${first} ${pick(LAST_NAMES)}`,
        age: randInt(minAge, maxAge),
        gender,
        condition,
        doctor: doc._id,
        phone: phone(),
        status: statusFor(condition),
        notes: pick(NOTE_SAMPLES),
        admittedAt: createdAt,
        createdAt,
        updatedAt: createdAt,
      });
    }
  });
  const patients = await Patient.insertMany(patientDocs);
  console.log(`[seed] ${patients.length} patients created`);

  await mongoose.connection.close();
  console.log('[seed] done');
}

seed().catch((err) => {
  console.error('[seed] failed:', err);
  process.exit(1);
});
