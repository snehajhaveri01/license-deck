import { Client } from "pg";
import fs from "node:fs";
import path from "node:path";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Set DATABASE_URL before running migrations");

  const databaseName = decodeURIComponent(new URL(connectionString).pathname.slice(1));
  if (databaseName === "licence_desk" && process.env.ALLOW_WORKING_DB_MIGRATIONS !== "true") {
    throw new Error("Refusing to migrate licence_desk. After reviewing the migration, set ALLOW_WORKING_DB_MIGRATIONS=true explicitly.");
  }

  const client = new Client({
    connectionString,
    ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const migrationDirectory = path.resolve(process.cwd(), "../db/migrations");
    const migrations = fs.readdirSync(migrationDirectory)
      .filter((file) => /^\d+_[a-z0-9_-]+\.sql$/i.test(file))
      .sort();

    for (const migration of migrations) {
      const existing = await client.query(
        "SELECT 1 FROM schema_migrations WHERE version = $1",
        [migration],
      );
      if (existing.rowCount) {
        console.log(`Already applied: ${migration}`);
        continue;
      }

      await client.query("BEGIN");
      try {
        const sql = fs.readFileSync(path.join(migrationDirectory, migration), "utf8");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [migration]);
        await client.query("COMMIT");
        console.log(`Applied: ${migration}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Migration failed");
  process.exit(1);
});
