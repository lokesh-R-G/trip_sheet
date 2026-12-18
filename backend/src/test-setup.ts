import 'dotenv/config';

/**
 * Fail-closed test database isolation guard.
 * Ensures Vitest NEVER connects to the operational database (trip_new)
 * or TLCM database (new_db).
 */
const testDbUrl = process.env.TEST_DATABASE_URL?.trim();
if (!testDbUrl) {
  throw new Error(
    '[TEST ISOLATION GUARD] TEST_DATABASE_URL is not set. Refusing to run tests against operational DATABASE_URL.'
  );
}

let dbName = '';
try {
  const parsed = new URL(testDbUrl);
  dbName = parsed.pathname.replace(/^\//, '').toLowerCase();
} catch {
  throw new Error('[TEST ISOLATION GUARD] TEST_DATABASE_URL is not a valid URL.');
}

const FORBIDDEN_DBS = new Set(['trip_new', 'trip', 'new_db', 'tlcm1', 'postgres']);
if (!dbName || FORBIDDEN_DBS.has(dbName) || !dbName.endsWith('_test')) {
  throw new Error(
    `[TEST ISOLATION GUARD] Unsafe test database "${dbName}". TEST_DATABASE_URL must target an isolated *_test database.`
  );
}

process.env.DATABASE_URL = testDbUrl;
