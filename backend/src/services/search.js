/**
 * Search helpers shared by the doctor and patient queries.
 *
 * A case-insensitive *substring* regex (`/amrul/i`) cannot use an index, so every
 * such query is a full collection scan. Search is therefore two passes:
 *
 *  1. Prefix pass (the common case, and what a type-ahead box needs): each typed
 *     word must be the *start* of some word in the document's `searchTerms`
 *     (lower-cased words, see utils/searchFields). A case-sensitive anchored regex
 *     on that array is answered from one multikey index with tight key bounds. No
 *     collation is involved: $regex ignores collation, which is why a
 *     collation-index design never used its indexes.
 *  2. Fallback pass: only when the prefix pass finds nothing, a substring regex
 *     runs once over the original fields, so a fragment from the middle of a
 *     surname still resolves. Rare, and bounded by the empty result.
 */
const { normalize } = require('../utils/searchFields');

/** Escapes regex metacharacters so input can never be abused as a pattern. */
function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Splits a search term into lower-cased, escaped, prefix-matchable tokens. */
function searchTokens(term, max = 4) {
  const clean = normalize(term);
  if (!clean) return [];
  return clean.split(/\s+/).filter(Boolean).slice(0, max).map(escapeRegex);
}

/**
 * Every token must prefix some entry of the `searchTerms` array. With the
 * multikey index on that array each clause is an index range scan.
 */
function prefixFilter(tokens, field = 'searchTerms') {
  if (tokens.length === 0) return null;
  return { $and: tokens.map((token) => ({ [field]: new RegExp(`^${token}`) })) };
}

/** Substring match across the original `fields` — the fallback, never the first attempt. */
function substringFilter(fields, term) {
  const clean = String(term ?? '').trim();
  if (!clean) return null;
  const escaped = escapeRegex(clean);
  return {
    $or: fields.map((field) => ({ [field]: new RegExp(escaped, 'i') })),
  };
}

module.exports = { escapeRegex, searchTokens, prefixFilter, substringFilter };
