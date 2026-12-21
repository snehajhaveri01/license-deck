// Loads the schema and the 20 sample applications into Postgres.
// Usage: from web/, copy .env.example to .env, set DATABASE_URL, then run `npm run db:seed`.
// WARNING: this DROPS and recreates the Licence Desk tables.
import { Client } from "pg";
import fs from "node:fs";
import path from "node:path";
import { sampleApplications } from "../data/sample-application";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL (see .env.example)");
  const databaseName = decodeURIComponent(new URL(url).pathname.slice(1));
  if (databaseName === "licence_desk") {
    throw new Error("Refusing to seed the working licence_desk database. Use a disposable database.");
  }

  const client = new Client({
    connectionString: url,
    ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  try {
    await client.query("BEGIN");

    await client.query(`
      DROP VIEW IF EXISTS officer_queue;
      DROP TABLE IF EXISTS schema_migrations, applicant_sessions, correction_requests, application_documents,
        application_events, applications, exam_slots, officers CASCADE;
      DROP TYPE IF EXISTS application_status, licence_type;
      DROP FUNCTION IF EXISTS require_return_event_for_correction();
      DROP FUNCTION IF EXISTS prevent_application_event_mutation();
    `);

    const schema = fs.readFileSync(path.resolve(process.cwd(), "../db/schema.sql"), "utf8");
    await client.query(schema);

    // One demo officer
    await client.query(
      `INSERT INTO officers (id, name, email, preferred_language) VALUES (1, 'Demo Officer', 'officer@example.com', 'gu')`
    );

    for (const a of sampleApplications) {
      await client.query(
        `INSERT INTO applications
           (id, applicant_name, phone, email, date_of_birth, address, licence_type, status,
            queue_since, return_count, exam_slot, previous_application_id, photo_url, aadhaar_url, ai_flags, created_at,
            applicant_language)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [
          a.id, a.applicantName, a.phone, a.email, a.dateOfBirth, a.address, a.licenceType, a.status,
          a.queueSince, a.returnCount, a.examSlot ?? null, a.previousApplicationId ?? null,
          a.photoUrl, a.aadhaarUrl, a.aiFlags, a.events[0].at, a.applicantLanguage ?? "en",
        ]
      );
    }

    for (const a of sampleApplications) {
      for (const e of a.events) {
        await client.query(
          `INSERT INTO application_events
             (application_id, event_type, from_status, to_status, actor_type, officer_id,
              ai_suggestion, officer_choice, reason, exam_score, failure_type, attempt, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            a.id, e.type, e.from, e.to, e.actor, e.actor === "officer" ? 1 : null,
            e.aiSuggestion ?? null, e.officerChoice ?? null, e.reason ?? null,
            e.examScore ?? null, e.failureType ?? null, e.attempt ?? 1, e.at,
          ]
        );
      }
    }

    await client.query(
      `SELECT setval(pg_get_serial_sequence('applications','id'), (SELECT MAX(id) FROM applications))`
    );

    await client.query("COMMIT");

    const apps = await client.query("SELECT count(*)::int AS n FROM applications");
    const events = await client.query("SELECT count(*)::int AS n FROM application_events");
    const queue = await client.query("SELECT count(*)::int AS n FROM officer_queue");
    console.log(`Loaded ${apps.rows[0].n} applications, ${events.rows[0].n} events. Officer queue: ${queue.rows[0].n}.`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
