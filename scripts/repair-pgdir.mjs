#!/usr/bin/env node
// Repair a PGlite data directory whose EMPTY runtime directories were lost during
// upload/download (file transfers commonly skip empty dirs; PG then fails with
// FATAL "could not open directory pg_notify" etc.).
// Usage: node scripts/repair-pgdir.mjs [dataDir=./db/pglite-data]
// Loop: try to open with PGlite -> read the FATAL "could not open directory X" -> mkdir X -> retry.
import { PGlite } from "@electric-sql/pglite";
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const dir = process.argv[2] || "./db/pglite-data";
for (let attempt = 1; attempt <= 15; attempt++) {
  const run = spawnSync(process.execPath, ["-e", `
    (async () => {
      const { PGlite } = await import('@electric-sql/pglite');
      const pg = new PGlite(${JSON.stringify(dir)}, { debug: 1 });
      try { await pg.query('SELECT 1'); console.log('OPEN_OK'); }
      catch (e) { console.log('OPEN_FAIL'); }
      process.exit(0);
    })();`], { encoding: "utf8", timeout: 60000 });
  const out = run.stdout + run.stderr;
  if (out.includes("OPEN_OK")) { console.log("Database opens after repair."); process.exit(0); }
  const m = out.match(/FATAL:\s+could not open directory "([^"]+)"/);
  if (!m) {
    console.log("No more missing-directory errors. Last output:");
    console.log(out.split("\n").filter(l => /FATAL|PANIC|ERROR|invalid|corrupt/i.test(l)).slice(-5).join("\n"));
    process.exit(1);
  }
  const rel = m[1].replace(/\/+$/, "");
  mkdirSync(`${dir}/${rel}`, { recursive: true });
  console.log(`attempt ${attempt}: created ${rel}`);
}
console.log("Too many attempts");
process.exit(1);
