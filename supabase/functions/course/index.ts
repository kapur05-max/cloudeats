// CloudZio courses — lessons, exam, certificate.
// Actions (POST JSON): access, exam_start, exam_submit, certificate_pdf, verify.
// Lessons and exam questions (with answers) live in the PRIVATE storage bucket "products",
// never in the public website code. Exam is graded here. Turn OFF "Verify JWT".
// Rules: pass mark 60%, 20 questions per attempt (random from a pool of 30),
// maximum 5 attempts, 24-hour wait after a failed attempt.
import Stripe from "npm:stripe@17.4.0";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const COURSES: Record<string, { title: string; level: string; lessons: string; questions: string }> = {
  "course-basic": { title: "CloudZio AI Learning", level: "Basic Level", lessons: "basic-lessons.json", questions: "basic-questions.json" },
  "course-intermediate": { title: "CloudZio AI Learning", level: "Intermediate Level", lessons: "intermediate-lessons.json", questions: "intermediate-questions.json" },
  "course-advanced": { title: "CloudZio AI Learning", level: "Advanced Level", lessons: "advanced-lessons.json", questions: "advanced-questions.json" },
};
const PASS = 0.6, PER_EXAM = 20, MAX_ATTEMPTS = 5, WAIT_MS = 24 * 3600 * 1000, SITE = "https://www.cloudzio.co.uk";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Content-Type": "application/json" };
const reply = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: cors });
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!);

async function json(file: string) {
  const { data, error } = await sb.storage.from("products").download(file);
  if (error) throw error;
  return JSON.parse(await data.text());
}
async function enrol(session_id: string) {
  const s = await stripe.checkout.sessions.retrieve(session_id);
  if (s.payment_status !== "paid") throw new Error("unpaid");
  const product = s.metadata?.product ?? "";
  if (!COURSES[product]) throw new Error("not a course");
  await sb.from("course_enrolments").upsert({ session_id, email: s.customer_details?.email ?? null, product }, { onConflict: "session_id" });
  return { product, course: COURSES[product] };
}
function code() {
  const a = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; const r = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(r, (x) => a[x % a.length]).join("");
}
async function status(session_id: string) {
  const { data: at } = await sb.from("course_attempts").select("score,total,passed,created_at").eq("session_id", session_id).order("created_at");
  const { data: ce } = await sb.from("course_certificates").select("code,name").eq("session_id", session_id).maybeSingle();
  const last = at?.length ? new Date(at[at.length - 1].created_at).getTime() : 0;
  const passed = !!ce;
  const nextAt = !passed && at?.length ? last + WAIT_MS : 0;
  return { attempts: at ?? [], used: at?.length ?? 0, max: MAX_ATTEMPTS, certificate: ce ?? null, next_attempt_at: nextAt > Date.now() ? new Date(nextAt).toISOString() : null };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json();
    if (b.action === "verify") {
      const { data } = await sb.from("course_certificates").select("code,name,course,level,score,issued_at").eq("code", String(b.code).toUpperCase()).maybeSingle();
      return data ? reply({ valid: true, ...data }) : reply({ valid: false });
    }
    if (b.action === "certificate_pdf") {
      const { data: c } = await sb.from("course_certificates").select("*").eq("code", String(b.code).toUpperCase()).maybeSingle();
      if (!c) return reply({ error: "Not found" }, 404);
      const pdf = await PDFDocument.create(); const p = pdf.addPage([842, 595]);
      const H = await pdf.embedFont(StandardFonts.HelveticaBold), R = await pdf.embedFont(StandardFonts.Helvetica);
      const blue = rgb(0, 0.255, 0.988), navy = rgb(0.02, 0.03, 0.11);
      const mid = (t: string, y: number, size: number, f = R, col = navy) => p.drawText(t, { x: (842 - f.widthOfTextAtSize(t, size)) / 2, y, size, font: f, color: col });
      p.drawRectangle({ x: 20, y: 20, width: 802, height: 555, borderColor: blue, borderWidth: 4 });
      mid("CloudZio", 500, 30, H, blue);
      mid("Certificate of Completion", 440, 34, H);
      mid("This is to certify that", 395, 14);
      mid(c.name, 340, 34, H, blue);
      mid("has successfully completed", 295, 14);
      mid(`${c.course}: ${c.level}`, 255, 22, H);
      mid(`Final exam score: ${c.score}%`, 220, 14);
      mid(`Date issued: ${new Date(c.issued_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, 195, 14);
      mid(`Certificate number: ${c.code}`, 150, 12);
      mid(`Verify at ${SITE}/verify/?c=${c.code}`, 130, 12, R, blue);
      mid("Issued by CloudZio Ltd (company no. 17308005). Not a regulated qualification and not issued or endorsed by any exam board or professional body.", 60, 8);
      const bytes = await pdf.save();
      return new Response(bytes, { headers: { ...cors, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="CloudZio-Certificate-${c.code}.pdf"` } });
    }
    const { course } = await enrol(String(b.session_id));
    if (b.action === "access") {
      return reply({ course: { title: course.title, level: course.level }, lessons: await json(course.lessons), status: await status(b.session_id) });
    }
    if (b.action === "exam_start") {
      const st = await status(b.session_id);
      if (st.certificate) return reply({ error: "You have already passed.", status: st }, 400);
      if (st.used >= MAX_ATTEMPTS) return reply({ error: "You have used all 5 attempts. Please email support@cloudzio.co.uk.", status: st }, 400);
      if (st.next_attempt_at) return reply({ error: "Please wait before your next attempt.", status: st }, 400);
      const pool = await json(course.questions);
      const idx = pool.map((_: unknown, i: number) => i).sort(() => Math.random() - 0.5).slice(0, PER_EXAM);
      return reply({ questions: idx.map((i: number) => ({ i, q: pool[i].q, options: pool[i].options })), pass_mark: PASS * 100 });
    }
    if (b.action === "exam_submit") {
      const st = await status(b.session_id);
      if (st.certificate || st.used >= MAX_ATTEMPTS || st.next_attempt_at) return reply({ error: "Not allowed", status: st }, 400);
      const name = String(b.name ?? "").trim().slice(0, 60);
      if (name.length < 2) return reply({ error: "Please enter your full name." }, 400);
      const ans = Array.isArray(b.answers) ? b.answers : [];
      const pool = await json(course.questions);
      const seen = new Set<number>();
      let right = 0;
      for (const a of ans) { if (Number.isInteger(a.i) && pool[a.i] && !seen.has(a.i)) { seen.add(a.i); if (a.a === pool[a.i].answer) right++; } }
      if (seen.size !== PER_EXAM) return reply({ error: "Please answer all 20 questions." }, 400);
      const score = Math.round((right / PER_EXAM) * 100), passed = right / PER_EXAM >= PASS;
      await sb.from("course_attempts").insert({ session_id: b.session_id, name, score, total: PER_EXAM, passed });
      let cert = null;
      if (passed) {
        const c = code();
        await sb.from("course_certificates").insert({ code: c, session_id: b.session_id, name, course: course.title, level: course.level, score });
        cert = { code: c, name };
      }
      return reply({ score, right, total: PER_EXAM, passed, certificate: cert, status: await status(b.session_id) });
    }
    return reply({ error: "Bad request" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: "Something went wrong. Please try again or email support@cloudzio.co.uk." }, 500);
  }
});
