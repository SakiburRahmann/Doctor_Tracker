/**
 * The `searchTerms` array: lower-cased words of the searchable text fields.
 *
 * Why it exists: MongoDB's $regex ignores collation, so a case-insensitive regex
 * on `name` can never use an index (every keystroke would scan the collection).
 * Matching an anchored, case-sensitive prefix (`/^kam/`) against pre-lower-cased
 * *words* is the shape MongoDB answers from an ordinary multikey index with tight
 * key bounds, and it lets each typed word match the start of any word in any
 * field ("kam" finds "Dr. Kamrul Chowdhury", "square dhaka" finds the hospital).
 *
 * The array is written by the model's `validate` hook and by the routes that use
 * findByIdAndUpdate (which skips document hooks); `searchBackfill` fills it for
 * documents created before the field existed.
 */
const MAX_TERMS = 60;
const MAX_TERM_LENGTH = 80;

const normalize = (value) => String(value ?? '').trim().toLowerCase();

/**
 * Words of `values`, lower-cased and de-duplicated. Each value is split on
 * whitespace (so "dr." and "hospital," are kept as typed) and again on any
 * non-alphanumeric run (so "dr" and "hospital" also match); an email's pieces
 * are indexed too, alongside the whole address.
 */
function termsFrom(values) {
  const out = new Set();
  const add = (word) => {
    const w = word.slice(0, MAX_TERM_LENGTH);
    if (w) out.add(w);
  };
  values.forEach((value) => {
    const text = normalize(value);
    if (!text) return;
    text.split(/\s+/).forEach(add);
    text.split(/[^\p{L}\p{N}]+/u).forEach(add);
  });
  return [...out].slice(0, MAX_TERMS);
}

/** @param {{name?: string, specialization?: string, hospital?: string, email?: string}} doctor */
function doctorSearchFields(doctor = {}) {
  return {
    searchTerms: termsFrom([doctor.name, doctor.specialization, doctor.hospital, doctor.email]),
  };
}

/** @param {{name?: string, notes?: string}} patient */
function patientSearchFields(patient = {}) {
  return { searchTerms: termsFrom([patient.name, patient.notes]) };
}

module.exports = { normalize, termsFrom, doctorSearchFields, patientSearchFields };
