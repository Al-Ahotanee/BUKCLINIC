// clean-ai-test-data.mjs — remove mock/test residue from AI chat sessions in
// the LIVE embedded DB (repo/db/pglite-data). The e2e fallback tests (this and
// the previous session) run against musa's AI session with mock providers and
// leave 'MOCK …' replies, test questions and error pills behind.
//
//   node scripts/clean-ai-test-data.mjs          # DRY — only prints
//   APPLY=1 node scripts/clean-ai-test-data.mjs  # actually deletes
//
// Run with the dev server STOPPED (PGlite is single-process).
import { PGlite } from "@electric-sql/pglite";

const APPLY = process.env.APPLY === "1";
const db = new PGlite("./db/pglite-data");

// Test-generated message bodies (this session's e2e + previous session's).
const PATTERNS = [
  "MOCK GROQ ANSWER: %",
  "MOCK GEMINI ANSWER: %",
  "Scenario A: %",
  "Scenario B: %",
  "Scenario C: %",
  "Scenario D: %",
  "Sanity hello",
  "Mild sore throat since yesterday%",
  "Mild sore throat, no fever",
  "scenario A second question about cough",
  "Still there?",
  "still there?",
  "One more question about the rash",
  "And if the pain gets worse?",
  "Hello",
  "hI",
  "HI",
  "The AI assistant could not answer just now (%",
  "is not configured on this deployment yet (set GEMINI_API_KEY%",
];

const sessions = await db.query(
  `SELECT s.id, s.status, s.ai_verdict::text AS verdict, s.created_at::date::text AS d,
          (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id)::int AS n
   FROM chat_sessions s WHERE s.channel = 'ai' ORDER BY s.id`
);
console.log("== AI sessions before:");
for (const s of sessions.rows) console.log(`  session ${s.id} [${s.status}] verdict=${s.verdict} msgs=${s.n} created=${s.d}`);

const where = PATTERNS.map((_, i) => `m.body LIKE $${i + 1}`).join(" OR ");
const params = PATTERNS.slice();
const victims = await db.query(
  `SELECT m.id, m.session_id, m.sender_role, LEFT(m.body, 60) AS body
   FROM chat_messages m JOIN chat_sessions s ON s.id = m.session_id
   WHERE s.channel = 'ai' AND (${where}) ORDER BY m.id`,
  params
);
console.log(`== test-generated messages to delete: ${victims.rows.length}`);
for (const v of victims.rows) console.log(`  #${v.id} s${v.session_id} [${v.sender_role}] ${v.body}`);

if (APPLY && victims.rows.length) {
  await db.query(`DELETE FROM chat_messages m USING chat_sessions s
                  WHERE s.id = m.session_id AND s.channel = 'ai' AND (${where})`, params);
  // Drop AI sessions left with no non-system content (pure test residue).
  await db.query(`DELETE FROM chat_messages m USING chat_sessions s
                  WHERE s.id = m.session_id AND s.channel = 'ai'
                    AND NOT EXISTS (SELECT 1 FROM chat_messages x WHERE x.session_id = s.id AND x.sender_role <> 'system')`);
  await db.query(`DELETE FROM chat_sessions s
                  WHERE s.channel = 'ai'
                    AND NOT EXISTS (SELECT 1 FROM chat_messages x WHERE x.session_id = s.id)`);
  console.log("== applied");
} else {
  console.log(APPLY ? "== nothing to delete" : "== DRY RUN (set APPLY=1 to delete)");
}

const after = await db.query(
  `SELECT s.id, s.status, s.ai_verdict::text AS verdict,
          (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id)::int AS n
   FROM chat_sessions s WHERE s.channel = 'ai' ORDER BY s.id`
);
console.log("== AI sessions after:");
for (const s of after.rows) console.log(`  session ${s.id} [${s.status}] verdict=${s.verdict} msgs=${s.n}`);
await db.close();
