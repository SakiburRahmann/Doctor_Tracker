/**
 * Turns the `createdFrom` / `createdTo` query values into a Mongo date range.
 *
 * The UI sends plain calendar days (YYYY-MM-DD) together with the browser's
 * timezone offset (`tz`, minutes, the value of Date#getTimezoneOffset). A day is
 * resolved to the caller's local midnight-to-midnight, not the server's: the API
 * runs in UTC on Vercel, so without this a Dhaka user filtering "12 Nov" would
 * miss the first six hours of that day.
 *
 * Values that are not a bare calendar day (full ISO timestamps) are used as-is.
 */
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_OFFSET = 14 * 60;

function parseOffset(tz) {
  const n = Number(tz);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, Math.trunc(n)));
}

/** @returns {{$gte?: Date, $lte?: Date} | null} */
function dateRange(createdFrom, createdTo, tz) {
  const offsetMs = parseOffset(tz) * 60 * 1000;
  const range = {};

  if (createdFrom) {
    const m = DAY.exec(createdFrom);
    range.$gte = m
      ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) + offsetMs)
      : new Date(createdFrom);
  }
  if (createdTo) {
    const m = DAY.exec(createdTo);
    // End of the chosen day = start of the next day minus 1 ms (inclusive).
    range.$lte = m
      ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1) + offsetMs - 1)
      : new Date(createdTo);
  }
  return Object.keys(range).length ? range : null;
}

module.exports = { dateRange };
