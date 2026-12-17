"use strict";

const fs = require("node:fs");
const path = require("node:path");

const LOCK_KEY = "hmbtn-refarmed-schema-migrations-v1";

function discoverMigrations(directory) {
  return fs.readdirSync(directory)
    .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
    .sort()
    .map((name) => ({ name, sql: fs.readFileSync(path.join(directory, name), "utf8") }));
}

function migrationBody(sql) {
  return sql.replace(/^\s*BEGIN\s*;?/i, "").replace(/COMMIT\s*;?\s*$/i, "");
}

async function runMigrations(pool, options = {}) {
  if (!pool || typeof pool.connect !== "function") {
    throw new TypeError("A PostgreSQL pool is required");
  }
  const directory = options.directory || path.join(__dirname, "..", "migrations");
  const migrations = discoverMigrations(directory);
  const client = await pool.connect();
  const applied = [];
  let locked = false;
  try {
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [LOCK_KEY]);
    locked = true;
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    const existing = await client.query("SELECT migration_name FROM schema_migrations");
    const done = new Set(existing.rows.map((row) => row.migration_name));
    for (const migration of migrations) {
      if (done.has(migration.name)) continue;
      await client.query("BEGIN");
      try {
        await client.query(migrationBody(migration.sql));
        await client.query(
          "INSERT INTO schema_migrations (migration_name) VALUES ($1)",
          [migration.name]
        );
        await client.query("COMMIT");
        applied.push(migration.name);
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { /* preserve original error */ }
        throw error;
      }
    }
    return applied;
  } finally {
    if (locked) {
      try { await client.query("SELECT pg_advisory_unlock(hashtext($1))", [LOCK_KEY]); }
      finally { client.release(); }
    } else {
      client.release();
    }
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required; refusing to run migrations without an explicit database");
  }
  const { Pool } = require("pg");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ...(process.env.DATABASE_SSL === "1"
      ? { ssl: { rejectUnauthorized: true } }
      : {})
  });
  try {
    const applied = await runMigrations(pool);
    process.stdout.write(applied.length
      ? "Applied migrations: " + applied.join(", ") + "\n"
      : "Database schema is already up to date.\n");
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write("Migration failed: " + error.message + "\n");
    process.exitCode = 1;
  });
}

module.exports = { discoverMigrations, migrationBody, runMigrations };
