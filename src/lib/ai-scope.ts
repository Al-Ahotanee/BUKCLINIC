// Server-side scope guard for the AI health assistant.
//
// Layer 1 (this file): a cheap keyword pre-filter that blocks CLEARLY off-topic
// questions (politics, sport, betting, entertainment, coding, homework, …)
// before any Gemini/Groq call — so they never reach the model and never burn
// free-tier quota.
// Layer 2: the "SCOPE — HEALTH ONLY" rule in aiSystemPrompt() (telemed.ts)
// catches everything the keywords miss ("capital of France?", etc.).
//
// Design rule: a message is blocked only when it hits an off-topic term AND has
// NO health term. "I twisted my ankle playing football" or "election stress is
// stopping me sleeping" contain health terms, so they pass and the model answers
// the health part only. False negatives are fine (layer 2 handles them); false
// positives would deny a patient care, so health terms always win.

const HEALTH_TERMS = [
  // symptoms & conditions
  "pain", "ache", "aching", "hurt", "hurts", "sore", "fever", "temperature", "cough", "flu", "catarrh",
  "headache", "migraine", "dizzy", "dizziness", "faint", "fainted", "vomit", "vomiting", "nausea", "diarrh(o)?ea",
  "stool", "urine", "urinat\\w*", "bleed\\w*", "blood", "rash", "itch\\w*", "swell\\w*", "swollen", "infection",
  "infected", "malaria", "typhoid", "ulcer", "asthma", "allerg\\w*", "diabet\\w*", "hypertension", "cholera", "covid", "hiv", "sti", "std", "tuberculosis", "tb", "anaemia", "anemia", "sickle", "cancer",
  "sick", "ill", "illness", "disease", "symptom\\w*", "injur\\w*", "wound", "fracture", "sprain\\w*",
  "twist\\w*", "bruise\\w*", "breath\\w*", "chest", "stomach", "belly", "tooth", "teeth", "eye", "eyes", "ear",
  "throat", "skin", "knee", "ankle", "joint\\w*", "muscle\\w*", "bone\\w*", "menstrua\\w*",
  "pregnan\\w*", "contracept\\w*", "tired", "fatigue", "weakness", "insomnia", "sleep\\w*",
  // mind
  "stress\\w*", "anxi\\w*", "depress\\w*", "sad", "lonely", "panic", "mental", "suicid\\w*", "self-harm",
  // care & lifestyle
  "health\\w*", "medic\\w*", "drug\\w*", "tablet\\w*", "pill\\w*", "dose", "vaccin\\w*", "immuni\\w*",
  "diet", "nutrition\\w*", "blood pressure", "back pain", "lab test\\w*", "drinking water", "lose weight", "gain weight", "weight loss", "body (odou?r|temperature)", "cold sore\\w*", "common cold", "hydrat\\w*", "exercise", "fitness",
  "hygiene", "doctor", "nurse", "clinic", "hospital", "appointment", "pharmacy", "treatment",
  "first aid", "emergency", "smok\\w*", "alcohol", 
];

const OFF_TOPIC_TERMS = [
  // politics
  "politic\\w*", "election\\w*", "elect", "vote", "voting", "voter\\w*", "ballot", "campaign\\w*", "senator\\w*",
  "senate", "governor\\w*", "president\\w*", "presidency", "minister\\w*", "parliament", "national assembly",
  "political party", "apc", "pdp", "labour party", "nnpp", "inec", "tinubu", "atiku", "peter obi", "kwankwaso",
  "trump", "biden", "democra\\w*", "republican\\w*", "coup", "manifesto",
  // sport & betting
  "sport\\w*", "football", "soccer", "premier league", "champions league", "la liga", "laliga", "serie a",
  "bundesliga", "fifa", "uefa", "afcon", "world cup", "super eagles", "arsenal", "chelsea", "liverpool",
  "man(chester)? (united|city)", "barcelona", "real madrid", "messi", "ronaldo", "basketball", "nba", "tennis",
  "boxing", "ufc", "wrestling", "cricket", "formula 1", "f1", "fixture\\w*", "goalkeeper", "striker",
  "transfer window", "who (won|will win)", "bet\\w*", "betting", "sportybet", "bet9ja", "odds",
  // other clearly non-health topics
  "movie\\w*", "film\\w*", "nollywood", "celebrit\\w*", "song\\w*", "lyrics", "music", "album", "rapper",
  "crypto\\w*", "bitcoin", "forex", "stock market", "invest\\w*", "programming", "javascript", "python",
  "write (me )?(a |an )?(code|essay|poem|story)", "homework", "assignment", "recipe", "joke\\w*",
];

const toRegex = (terms: string[]) => new RegExp(`\\b(?:${terms.join("|")})\\b`, "i");
const HEALTH_RE = toRegex(HEALTH_TERMS);
const OFF_TOPIC_RE = toRegex(OFF_TOPIC_TERMS);

export type ScopeCheck = { inScope: boolean; matched?: string };

/** True = send to the model; false = clearly off-topic, answer with AI_SCOPE_REFUSAL without calling a provider. */
export function checkAiScope(message: string): ScopeCheck {
  const text = message.replace(/\s+/g, " ").trim();
  const off = text.match(OFF_TOPIC_RE);
  if (!off) return { inScope: true };
  if (HEALTH_RE.test(text)) return { inScope: true };
  return { inScope: false, matched: off[0].toLowerCase() };
}
