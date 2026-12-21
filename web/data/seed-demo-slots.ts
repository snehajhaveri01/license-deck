import { Client } from "pg";

function istDateTime(daysAhead: number, hour: number, minute: number) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const midnight = new Date(`${today}T00:00:00+05:30`);
  midnight.setUTCDate(midnight.getUTCDate() + daysAhead);
  const date = midnight.toISOString().slice(0, 10);
  return new Date(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+05:30`);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL before adding demo slots.");
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("Demo slots are only added to a local database. Remote databases are refused.");
  }

  const client = new Client({ connectionString: url, ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined });
  await client.connect();
  try {
    const table = await client.query("SELECT to_regclass('public.exam_slots') AS name");
    if (!table.rows[0].name) throw new Error("Run `npm run db:migrate` before adding demo slots.");
    const existing = await client.query("SELECT count(*)::int AS count FROM exam_slots");
    if (existing.rows[0].count > 0) {
      console.log(`Left ${existing.rows[0].count} existing exam slots unchanged.`);
      return;
    }

    const slots = [
      { type: "learner", days: 1, hour: 10, minute: 0, capacity: 12, open: true },
      { type: "learner", days: 2, hour: 14, minute: 0, capacity: 8, open: true },
      { type: "permanent", days: 3, hour: 11, minute: 0, capacity: 8, open: true },
      { type: "permanent", days: 4, hour: 15, minute: 0, capacity: 6, open: false },
    ] as const;
    await client.query("BEGIN");
    for (const slot of slots) {
      await client.query(
        "INSERT INTO exam_slots (licence_type, starts_at, capacity, is_open, is_demo) VALUES ($1, $2, $3, $4, TRUE)",
        [slot.type, istDateTime(slot.days, slot.hour, slot.minute), slot.capacity, slot.open],
      );
    }
    await client.query("COMMIT");
    console.log("Added 3 open and 1 closed synthetic exam slots to the local database.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Unable to add local demo slots.");
  process.exit(1);
});
