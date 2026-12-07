import bcrypt from "bcryptjs";
import { query } from "@/lib/db";
import { createSession, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

// Mirrors the records-officer photo rules (src/app/api/patients/[id]/photo).
const MAX_DATA_URL = 400_000;
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

// Public self-registration creates a patient (student) account and its patient record. Staff are created by the admin.
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as {
    name?: string;
    email?: string;
    password?: string;
    matric_no?: string;
    phone?: string;
    sex?: string;
    photo?: string;
  };
  const name = (b.name || "").trim();
  const email = (b.email || "").trim().toLowerCase();
  const password = b.password || "";
  const matric = (b.matric_no || "").trim();
  const phone = (b.phone || "").trim();
  const sex = (b.sex || "").trim().toLowerCase();
  const photo = typeof b.photo === "string" ? b.photo : "";

  if (name.length < 2) return fail("Enter your full name");
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail("Enter a valid email");
  if (password.length < 8) return fail("Password must be at least 8 characters");
  if (!matric) return fail("Matric / registration number is required");
  if (sex !== "male" && sex !== "female") return fail("Choose your sex");
  if (photo && !PHOTO_RE.test(photo)) return fail("Send the photo as a JPEG, PNG or WebP image");
  if (photo && photo.length > MAX_DATA_URL) return fail("That photo is too large after resizing — try a smaller image");

  const dup = await query("SELECT id FROM users WHERE email = $1", [email]);
  if (dup.length) return fail("An account with this email already exists", 409);

  const hash = await bcrypt.hash(password, 10);
  const rows = await query<{ id: number; role: string }>(
    "INSERT INTO users (role, name, email, password_hash, matric_no, phone) VALUES ('patient', $1, $2, $3, $4, $5) RETURNING id, role",
    [name, email, hash, matric, phone || null]
  );
  const [first, ...rest] = name.split(/\s+/);
  await query(
    "INSERT INTO patients (user_id, category, first_name, last_name, sex, phone, email, id_no, photo_url) VALUES ($1, 'student', $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (user_id) DO NOTHING",
    [rows[0].id, first, rest.join(" ") || "-", sex, phone || null, email, matric, photo || null]
  );
  await audit({ id: rows[0].id, name, role: "patient" }, "register", "user", rows[0].id, "self-registration");
  await createSession(rows[0]);
  return json({ ok: true });
}
