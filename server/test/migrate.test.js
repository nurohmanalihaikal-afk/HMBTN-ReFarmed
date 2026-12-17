"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { discoverMigrations, migrationBody, runMigrations } = require("../src/migrate");

function fakePool(existing = []) {
  const calls = [];
  let releaseCount = 0;
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.startsWith("SELECT migration_name")) {
        return { rows: existing.map((migration_name) => ({ migration_name })) };
      }
      if (sql.startsWith("INSERT INTO schema_migrations")) {
        existing.push(params[0]);
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release() { releaseCount += 1; }
  };
  return {
    pool: { async connect() { return client; } },
    calls,
    released: () => releaseCount
  };
}

test("migration discovery is ordered and ignores non-migration files", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "hmbtn-migrations-"));
  try {
    fs.writeFileSync(path.join(directory, "002_second.sql"), "SELECT 2;");
    fs.writeFileSync(path.join(directory, "001_first.sql"), "BEGIN; SELECT 1; COMMIT;");
    fs.writeFileSync(path.join(directory, "README.md"), "not a migration");
    assert.deepEqual(discoverMigrations(directory).map((item) => item.name),
      ["001_first.sql", "002_second.sql"]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("migration body is wrapped by runner transaction, not nested BEGIN/COMMIT", () => {
  assert.equal(migrationBody("BEGIN;\nCREATE TABLE sample(id int);\nCOMMIT;"),
    "\nCREATE TABLE sample(id int);\n");
});

test("runner applies migrations once under advisory lock and records them transactionally", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "hmbtn-migrations-"));
  try {
    fs.writeFileSync(path.join(directory, "001_first.sql"), "BEGIN; SELECT 1; COMMIT;");
    fs.writeFileSync(path.join(directory, "002_second.sql"), "SELECT 2;");
    const fake = fakePool();
    assert.deepEqual(await runMigrations(fake.pool, { directory }),
      ["001_first.sql", "002_second.sql"]);
    assert.equal(fake.calls.filter((call) => call.sql === "BEGIN").length, 2);
    assert.equal(fake.calls.filter((call) => call.sql === "COMMIT").length, 2);
    assert.equal(fake.calls.filter((call) => call.sql.startsWith("INSERT INTO schema_migrations")).length, 2);
    assert.match(fake.calls[0].sql, /pg_advisory_lock/);
    assert.match(fake.calls.at(-1).sql, /pg_advisory_unlock/);
    assert.equal(fake.released(), 1);
    assert.deepEqual(await runMigrations(fake.pool, { directory }), []);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("runner rolls back a failed migration and always releases its connection", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "hmbtn-migrations-"));
  try {
    fs.writeFileSync(path.join(directory, "001_broken.sql"), "BROKEN SQL;");
    const calls = [];
    const client = {
      async query(sql) {
        calls.push(sql);
        if (sql === "BROKEN SQL;") throw new Error("syntax error");
        return { rows: [] };
      },
      release() { calls.push("RELEASE"); }
    };
    const pool = { async connect() { return client; } };
    await assert.rejects(runMigrations(pool, { directory }), /syntax error/);
    assert.ok(calls.includes("ROLLBACK"));
    assert.ok(calls.includes("RELEASE"));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
