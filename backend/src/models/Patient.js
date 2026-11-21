/**
 * Patient model.
 * A patient belongs to exactly one doctor (classic 1:N referenced relationship).
 *
 * Index strategy mirrors the Doctor model because this collection carries the same
 * search / filter / paginate load:
 *  - searchTerms (lower-cased words of name and notes) -> one multikey index, answered
 *    by anchored prefix regexes (see utils/searchFields)
 *  - { doctor: 1, createdAt: -1 } -> "patients of doctor X, newest first" (used by the doctor detail view)
 *  - { condition: 1, createdAt: -1 } and { status: 1, createdAt: -1 } -> filter+sort covered
 */
const mongoose = require('mongoose');
const { patientSearchFields } = require('../utils/searchFields');

const PHONE_REGEX = /^\+?[0-9][0-9\s-]{6,19}$/;

const CONDITIONS = [
  'Critical',
  'Serious',
  'Stable',
  'Recovering',
  'Chronic',
  'Under Observation',
];

const patientSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Patient name is required'],
      trim: true,
      maxlength: 120,
    },
    age: {
      type: Number,
      required: [true, 'Age is required'],
      min: [0, 'Age cannot be negative'],
      max: [130, 'Age looks invalid'],
    },
    gender: {
      type: String,
      enum: ['male', 'female', 'other'],
      required: true,
    },
    condition: {
      type: String,
      enum: CONDITIONS,
      required: [true, 'Condition is required'],
    },
    doctor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
      required: [true, 'Patient must belong to a doctor'],
      index: true,
    },
    phone: {
      type: String,
      match: [PHONE_REGEX, 'Invalid phone number'],
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email address'],
    },
    status: {
      type: String,
      enum: ['admitted', 'discharged', 'follow-up'],
      default: 'admitted',
    },
    admittedAt: { type: Date, default: Date.now },
    notes: { type: String, maxlength: 500, trim: true },
    // Lower-cased words used only by search (never returned to clients).
    searchTerms: { type: [String], select: false },
  },
  { timestamps: true }
);

// Keep the search terms in step with the real fields on every save/create.
// (findByIdAndUpdate skips document hooks, so the routes add them explicitly.)
patientSchema.pre('validate', function setSearchFields() {
  Object.assign(this, patientSearchFields(this));
});

// Prefix search runs against these words (anchored, case-sensitive, lower-cased).
patientSchema.index({ searchTerms: 1 });
patientSchema.index({ doctor: 1, createdAt: -1 });
patientSchema.index({ doctor: 1, condition: 1 }); // doctor detail mix: match by doctor, group by condition
patientSchema.index({ condition: 1, createdAt: -1 });
patientSchema.index({ status: 1, createdAt: -1 });
patientSchema.index({ createdAt: -1 });

patientSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    delete ret.searchTerms;
    return ret;
  },
});

module.exports = mongoose.model('Patient', patientSchema);
