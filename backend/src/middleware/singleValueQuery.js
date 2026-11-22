/**
 * Rejects query strings that repeat a parameter (`?status=a&status=b`).
 *
 * The app parses queries with Express's flat parser (see app.js), which turns a
 * repeated key into an array. Every filter in this API is a single value, and an
 * array silently changes what Mongo is asked: a status filter given twice used to
 * match nothing while the count still said 24, and a repeated date filter reached
 * the driver as an invalid date and became a 500. Refusing the request up front
 * with a 400, for every endpoint at once, is clearer than patching each field, and
 * it covers parameters added later.
 */
module.exports = function singleValueQuery(req, res, next) {
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value !== 'string') {
      return res.status(400).json({
        success: false,
        message: `Query parameter "${key}" must be provided once, as plain text.`,
      });
    }
  }
  return next();
};
