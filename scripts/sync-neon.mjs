#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// sync-neon.mjs — bring the Neon database up to date with the local database.
//
//   SCHEMA (tables + columns): the app applies src/lib/migrations.mjs
//   automatically on the first query of every server instance (Neon or local
//   PGlite). This script also runs the same migrations on BOTH ends first, so
//   a Neon database that is behind gets its new tables and columns immediately.
//
//   ROWS (data): reads every row from the local embedded Postgres
//   (./db/pglite-data) and writes it to Neon (DATABASE_URL) — or to a scratch
//   PGlite directory (--pglite-target) for a full rehearsal without a cloud.
//
// Usage (from the repo root):
//   npm run db:sync                          # upsert mode (merge by primary key)
//   npm run db:sync -- --mode=replace        # exact mirror (truncates first)
//   npm run db:sync -- --dry-run             # plan + row counts, no writes
//   npm run db:sync -- --verify              # row-count comparison only
//   node scripts/sync-neon.mjs --pglite-target=/tmp/rehearsal   # no cloud needed
//
// Flags:
//   --mode=upsert|replace   upsert (default): merge by primary key — rows that
//                           exist only on the target are kept (safe for a live
//                           database). replace: truncate every table first —
//                           the target becomes an exact mirror of the local DB.
//   --tables=a,b            copy only these tables (their dependencies are
//                           ordered first automatically).
//   --dry-run               show the plan and row counts, write nothing.
//   --verify                after syncing, compare row counts per table.
//   --pglite-source=DIR     local source database (default ./db/pglite-data).
//   --pglite-target=DIR     rehearsal target (scratch PGlite) instead of Neon.
//   --batch-size=N          max bind parameters per INSERT (default 30000).
//
// NOTE: stop the local dev server first — PGlite allows a single process
// (`pkill -f "next dev"`); restart it afterwards.
// ─────────────────────────────────────────────────────────────────────────────
import { neon } from "@neondatabase/serverless";
import { PGlite } from "@electric-sql/pglite";
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { runMigrations } from "../src/lib/migrations.mjs";

// ── CLI ──────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const flags = { mode: "upsert", dryRun: false, verify: false, batchSize: 30000,
  tables: null, pgliteSource: "./db/pglite-data", pgliteTarget: null, help: false };
for (const a of argv) {
  const m = a.match(/^--([a-z-]+)(?:=(.*))?$/i);
  if (!m) { console.error(`Unknown argument: ${a}`); process.exit(2); }
  const [, k, v = "true"] = m;
  if (k === "mode") flags.mode = v.toLowerCase();
  else if (k === "dry-run") flags.dryRun = true;
  else if (k === "verify") flags.verify = true;
  else if (k === "tables") flags.tables = v.split(",").map((s) => s.trim()).filter(Boolean);
  else if (k === "pglite-source") flags.pgliteSource = v;
  else if (k === "pglite-target") flags.pgliteTarget = v;
  else if (k === "batch-size") flags.batchSize = Math.max(1, parseInt(v, 10) || 30000);
  else if (k === "help" || k === "h") flags.help = true;
  else { console.error(`Unknown flag: --${k}`); process.exit(2); }
}
if (flags.help) {
  console.log(await import("node:fs").then((fs) => fs.readFileSync(new URL(import.meta.url), "utf8").split("// ── CLI")[0].replace(/^#![^\n]*\n/, "")));
  process.exit(0);
}
if (!["upsert", "replace"].includes(flags.mode)) {
  console.error(`--mode must be upsert or replace (got "${flags.mode}")`); process.exit(2);
}

const log = (msg) => console.log(msg);
const die = (msg) => { console.error(`\nERROR: ${msg}`); process.exit(1); };

// ── Clients ──────────────────────────────────────────────────────────────
// Both ends speak the same interface: (text, params) -> rows[].
// PGlite answers with { rows } while the Neon driver answers with a bare
// array — normalise both so every helper below receives rows[].
const rowsOf = (res) => (Array.isArray(res) ? res : res.rows);

async function openPglite(dir, label) {
  const abs = path.resolve(dir);
  if (!existsSync(abs)) {
    die(`${label} database not found at ${abs}. Start the app once (npm run dev) to create it, or pass --pglite-source=<dir>.`);
  }
  try {
    return new PGlite(abs);
  } catch (e) {
    if (/lock|in use/i.test(String(e))) {
      die(`${label} database is locked by another process. Stop the dev server first: pkill -f "next dev" (restart it afterwards).`);
    }
    throw e;
  }
}

function targetDescription() {
  if (flags.pgliteTarget) return `scratch PGlite at ${path.resolve(flags.pgliteTarget)} (rehearsal, no cloud)`;
  return `Neon ${process.env.DATABASE_URL ? "(from DATABASE_URL)" : ""}`.trim();
}

async function openTarget() {
  if (flags.pgliteTarget) {
    await mkdir(path.resolve(flags.pgliteTarget), { recursive: true });
    return new PGlite(path.resolve(flags.pgliteTarget));
  }
  const url = process.env.DATABASE_URL || "";
  if (!/^postgres(ql)?:\/\//i.test(url)) {
    die("DATABASE_URL is not set (or is not a postgres:// URL). Add it to .env.local, or use --pglite-target=<dir> for a cloud-free rehearsal.");
  }
  const sql = neon(url); // one client instance for the whole run
  return { query: (text, params = []) => sql.query(text, params) };
}

// ── Introspection (run on the source; the target gets the same schema via migrations) ──

async function introspect(exec) {
  const tables = (await exec(`
    SELECT c.relname AS name FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r' AND n.nspname = 'public' AND c.relname <> 'schema_migrations'
    ORDER BY 1`)).map((r) => r.name);

  const columns = await exec(`
    SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
    FROM information_schema.columns WHERE table_schema = 'public'
    ORDER BY table_name, ordinal_position`);

  const pkRows = await exec(`
    SELECT kc.table_name, kc.column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kc
      ON tc.constraint_name = kc.constraint_name AND tc.table_schema = kc.table_schema
    WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = 'public'
    ORDER BY kc.table_name, kc.ordinal_position`);
  const pks = {};
  for (const r of pkRows) (pks[r.table_name] ||= []).push(r.column_name);

  const fkRows = await exec(`
    SELECT conrelid::regclass::text AS table_name, confrelid::regclass::text AS ref_table
    FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`);

  // Every sequence -> the (table, column) it feeds. Two sources: pg_depend
  // (SERIAL columns) and column defaults that call nextval() (bare sequences
  // such as patient_no_seq, which PGlite does not record in pg_depend).
  const seqRows = await exec(`
    SELECT DISTINCT seq.relname AS seq_name, tbl.relname AS table_name, col.attname AS col_name
    FROM pg_class seq
    JOIN pg_depend d ON d.objid = seq.oid AND d.classid = 'pg_class'::regclass
    JOIN pg_class tbl ON tbl.oid = d.refobjid
    JOIN pg_attribute col ON col.attrelid = tbl.oid AND col.attnum = d.refobjsubid
    JOIN pg_namespace n ON n.oid = seq.relnamespace
    WHERE seq.relkind = 'S' AND n.nspname = 'public' AND d.refobjsubid > 0`);
  const defaults = await exec(`
    SELECT table_name, column_name, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND column_default ILIKE '%nextval%'`);
  const seenSeq = new Set(seqRows.map((r) => r.seq_name));
  for (const d of defaults) {
    const m = String(d.column_default).match(/nextval\('([^']+)'/);
    if (!m) continue;
    const seqName = m[1].split(".").pop(); // handles schema-qualified nextval('public.x')
    if (!seenSeq.has(seqName)) {
      seenSeq.add(seqName);
      seqRows.push({ seq_name: seqName, table_name: d.table_name, col_name: d.column_name });
    }
  }

  const colMap = {};
  for (const c of columns) (colMap[c.table_name] ||= []).push(c);

  // Topological order: referenced (parent) tables before their children.
  const indeg = Object.fromEntries(tables.map((t) => [t, 0]));
  const children = Object.fromEntries(tables.map((t) => [t, []]));
  for (const f of fkRows) {
    if (!(f.table_name in indeg) || !(f.ref_table in indeg) || f.table_name === f.ref_table) continue;
    indeg[f.table_name] += 1;
    children[f.ref_table].push(f.table_name);
  }
  const order = [];
  const ready = tables.filter((t) => indeg[t] === 0).sort();
  while (ready.length) {
    const t = ready.shift();
    order.push(t);
    for (const ch of children[t].sort()) if (--indeg[ch] === 0) ready.push(ch);
  }
  if (order.length !== tables.length) {
    die(`Cannot order tables (circular foreign keys between: ${tables.filter((t) => !order.includes(t)).join(", ")})`);
  }
  return { tables: order, colMap, pks, seqs: seqRows };
}

// ── Value normalisation (PGlite JS values -> portable bind values) ───────────

function normalise(value, col) {
  if (value === undefined) return null;
  if (value === null) return null;
  if (typeof value === "bigint") return value <= Number.MAX_SAFE_INTEGER ? Number(value) : value.toString();
  if (value instanceof Date) {
    if (col.data_type === "date") {
      const y = value.getUTCFullYear(), m = String(value.getUTCMonth() + 1).padStart(2, "0"), d = String(value.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
    return value.toISOString(); // timestamptz etc.
  }
  if ((col.data_type === "jsonb" || col.data_type === "json") && typeof value !== "string") {
    return JSON.stringify(value);
  }
  return value;
}

// ── Copy engine ──────────────────────────────────────────────────────────────

function chunkRows(rows, nCols, budget) {
  const maxByParams = Math.max(1, Math.floor(budget / nCols));
  const chunks = [];
  let cur = [], bytes = 0;
  for (const r of rows) {
    const rb = r.__bytes;
    if (cur.length && (cur.length + 1 > maxByParams || bytes + rb > 4_000_000)) {
      chunks.push(cur); cur = []; bytes = 0;
    }
    cur.push(r); bytes += rb;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

async function copyTable(name, cols, pk, mode, src, dst, batchBudget) {
  const raw = await src.query(`SELECT * FROM "${name}"`);
  const rows = raw.map((r) => {
    const values = cols.map((c) => normalise(r[c.column_name], c));
    return { values, __bytes: JSON.stringify(values).length };
  });
  if (rows.length === 0) return { rows: 0, statements: 0 };

  const colList = cols.map((c) => `"${c.column_name}"`).join(", ");
  const conflictCols = pk.map((c) => `"${c}"`).join(", ");
  const updatable = cols.filter((c) => !pk.includes(c.column_name));
  let conflictSql = "";
  if (mode === "upsert" && pk.length) {
    conflictSql = updatable.length
      ? ` ON CONFLICT (${conflictCols}) DO UPDATE SET ${updatable.map((c) => `"${c.column_name}" = EXCLUDED."${c.column_name}"`).join(", ")}`
      : ` ON CONFLICT (${conflictCols}) DO NOTHING`;
  }
  const chunks = chunkRows(rows, cols.length, batchBudget);
  for (const ch of chunks) {
    const valuesSql = ch
      .map((_, j) => `(${cols.map((_, i) => `$${j * cols.length + i + 1}`).join(",")})`)
      .join(", ");
    const sql = `INSERT INTO "${name}" (${colList}) VALUES ${valuesSql}${conflictSql}`;
    await dst.query(sql, ch.flatMap((r) => r.values));
  }
  return { rows: rows.length, statements: chunks.length };
}

async function fixSequences(seqs, tableFilter, dst) {
  for (const s of seqs) {
    if (tableFilter && !tableFilter.includes(s.table_name)) continue;
    const col = s.col_name;
    // patient_no feeds a TEXT column (BUKC-YYYY-000xx): take the trailing digits.
    const maxExpr = `COALESCE(MAX(NULLIF((regexp_match("${col}"::text, '(\\d+)\\s*$'))[1], '')::bigint), 0)`;
    const r = await dst.query(`SELECT ${maxExpr} AS m FROM "${s.table_name}"`);
    const next = Number(r[0].m) + 1;
    await dst.query(`SELECT setval('public."${s.seq_name}"', $1, false)`, [next]);
    log(`    sequence ${s.seq_name} -> next value ${next} (feeds ${s.table_name}.${col})`);
  }
}

// ── Verify ───────────────────────────────────────────────────────────────────

async function verify(tables, src, dst) {
  log("\nRow-count verification (local source vs target):");
  let bad = 0;
  for (const t of tables) {
    const a = Number((await src.query(`SELECT COUNT(*)::bigint AS c FROM "${t}"`))[0].c);
    const b = Number((await dst.query(`SELECT COUNT(*)::bigint AS c FROM "${t}"`))[0].c);
    const ok = a === b;
    if (!ok) bad += 1;
    log(`  ${t.padEnd(22)} local ${String(a).padStart(6)}  target ${String(b).padStart(6)}  ${ok ? "OK" : "MISMATCH"}`);
  }
  if (bad) die(`${bad} table(s) differ after sync.`);
  log("  All tables match.");
}

// ── Main ─────────────────────────────────────────────────────────────────────

const source = await openPglite(flags.pgliteSource, "Local source");
const src = { query: async (text, params = []) => rowsOf(await source.query(text, params)) };
await runMigrations(src.query);
log("Source schema up to date (migrations applied).");
const meta = await introspect(src.query);
let order = meta.tables;
if (flags.tables) {
  const unknown = flags.tables.filter((t) => !order.includes(t));
  if (unknown.length) die(`Unknown table(s): ${unknown.join(", ")}. Known: ${order.join(", ")}`);
  order = flags.tables; // caller-selected subset (parents may be skipped if already present on the target)
}

log(`\nSync plan: LOCAL (${path.resolve(flags.pgliteSource)}) -> ${targetDescription()}`);
log(`  mode: ${flags.mode}${flags.dryRun ? "  (dry run — nothing will be written)" : ""}`);
log(`  tables in dependency order: ${order.join(", ")}`);
for (const t of order) {
  const c = Number((await src.query(`SELECT COUNT(*)::bigint AS n FROM "${t}"`))[0].n);
  log(`  ${t.padEnd(22)} ${String(c).padStart(6)} row(s)`);
}

if (flags.dryRun) {
  log("\nDry run complete — no data was written. Remove --dry-run to perform the sync.");
  process.exit(0);
}

const rawTarget = await openTarget();
const dst = { query: async (text, params = []) => rowsOf(await rawTarget.query(text, params)) };
await runMigrations(dst.query);
log("Target schema up to date (migrations applied).");

if (flags.mode === "replace") {
  const all = meta.tables; // everything, so CASCADE can clear the whole graph in one statement
  await dst.query(`TRUNCATE TABLE ${all.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`);
  log(`Truncated ${all.length} tables (replace mode — target is now an exact mirror).`);
}

log("");
let total = 0;
for (const t of order) {
  const cols = meta.colMap[t];
  if (!cols) { log(`  ${t}: skipped (no columns found — view?)`); continue; }
  const { rows, statements } = await copyTable(t, cols, meta.pks[t] || [], flags.mode, src, dst, flags.batchSize);
  total += rows;
  log(`  ${t.padEnd(22)} ${String(rows).padStart(6)} row(s) written${statements > 1 ? ` in ${statements} batches` : ""}`);
}
await fixSequences(meta.seqs, flags.tables, dst);
log(`\nDone — ${total} row(s) copied (${flags.mode} mode).`);

if (flags.verify) await verify(order, src, dst);
log("\nNext: the deployed app picks the data up immediately — set DATABASE_URL + JWT_SECRET on Vercel (or in .env.local for local runs against Neon).");
// PGlite keeps worker threads alive after completion — exit explicitly.
try { await source.close(); } catch { /* already closing */ }
try { await rawTarget.close?.(); } catch { /* already closing */ }
process.exit(0);
