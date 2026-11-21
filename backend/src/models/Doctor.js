/**
 * Doctor model.
 *
 * Index strategy (the collection is the search/filter/pagination hot path):
 *  - searchTerms (lower-cased words of name, specialization, hospital, email) -> one
 *    multikey index, answered by anchored prefix regexes (see utils/searchFields)
 *  - { specialization|hospital|status: 1, createdAt: -1 } -> filter + sort without a
 *    blocking SORT stage
 *  - { createdAt: -1 } -> default pagination order
 *  - unique email -> integrity guard, and exact lookups
 */
const mongoose = require('mongoose');
const { doctorSearchFields } = require('../utils/searchFields');

const PHONE_REGEX = /^\+?[0-9][0-9\s-]{6,19}$/;

const doctorSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Doctor name is required'],
      trim: true,
      maxlength: 120,
    },
    specialization: {
      type: String,
      required: [true, 'Specialization is required'],
      trim: true,
      maxlength: 120,
    },
    hospital: {
      type: String,
      required: [true, 'Hospital is required'],
      trim: true,
      maxlength: 160,
    },
    phone: {
      type: String,
      required: [true, 'Phone is required'],
      match: [PHONE_REGEX, 'Invalid phone number'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email address'],
    },
    consultationFee: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
    // Lower-cased words used only by search (never returned to clients).
    searchTerms: { type: [String], select: false },
  },
  { timestamps: true }
);

// Keep the search terms in step with the real fields on every save/create.
// (findByIdAndUpdate skips document hooks, so the routes add them explicitly.)
doctorSchema.pre('validate', function setSearchFields() {
  Object.assign(this, doctorSearchFields(this));
});

// Prefix search runs against these words (anchored, case-sensitive, lower-cased).
doctorSchema.index({ searchTerms: 1 });

// Compound indexes covering the common filter+sort+paginate combinations.
doctorSchema.index({ specialization: 1, createdAt: -1 });
doctorSchema.index({ hospital: 1, createdAt: -1 });
doctorSchema.index({ status: 1, createdAt: -1 });
doctorSchema.index({ createdAt: -1 }); // default listing order

doctorSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    delete ret.searchTerms;
    return ret;
  },
});

module.exports = mongoose.model('Doctor', doctorSchema);
