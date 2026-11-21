/**
 * Shared JSDoc types. The app is plain JavaScript; these typedefs document the
 * API contract in one place and give editors (and `// @ts-check` files) real
 * completion without a TypeScript migration.
 */

/**
 * @typedef {Object} SessionUser
 * @property {string} id
 * @property {string} name
 * @property {string} email
 * @property {string} role
 */

/**
 * @typedef {Object} Doctor
 * @property {string} _id
 * @property {string} name
 * @property {string} specialization
 * @property {string} hospital
 * @property {string} phone
 * @property {string} email
 * @property {number} consultationFee
 * @property {'active'|'inactive'} status
 * @property {number} [patientCount]
 * @property {string} createdAt
 */

/**
 * @typedef {Object} Patient
 * @property {string} _id
 * @property {string} name
 * @property {number} age
 * @property {'male'|'female'|'other'} gender
 * @property {string} condition
 * @property {'admitted'|'discharged'|'follow-up'} status
 * @property {string} [phone]
 * @property {string} [notes]
 * @property {Pick<Doctor, '_id'|'name'|'specialization'>} doctor
 * @property {string} createdAt
 */

/**
 * @typedef {Object} PageMeta
 * @property {number} page
 * @property {number} limit
 * @property {number} total
 * @property {number} totalPages
 */

/**
 * Every successful API response.
 * @template T
 * @typedef {Object} ApiEnvelope
 * @property {true} success
 * @property {T} data
 * @property {PageMeta} [meta]
 * @property {string} [message]
 */

/**
 * @typedef {Object} FieldError
 * @property {string} field
 * @property {string} message
 */

export {};
