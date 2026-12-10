const SUFFIX = "_test";

/** Name of the database the tests run on: `${DB_NAME}_test` (unchanged if it already ends so). */
export const testDatabaseName = (baseName = process.env["DB_NAME"] ?? "app"): string =>
  baseName.endsWith(SUFFIX) ? baseName : `${baseName}${SUFFIX}`;
