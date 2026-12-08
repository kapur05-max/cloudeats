// CloudZio digital products — secure paid downloads.
//
// Two actions (POST JSON):
//   {action:"checkout", product:"prompt-pack"}  -> {url} Stripe Checkout link
//   {action:"download", session_id:"cs_..."}    -> {files:[{name,url}]} links that last 1 hour
//
// Files live in the PRIVATE Supabase Storage bucket "products", so only people
// whose Stripe payment is confirmed ever get a link. Prices are set here (in pence),
// never in the browser.
//
// Secrets used: STRIPE_SECRET_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (all already
// available to Edge Functions). Turn OFF "Verify JWT" for this function.
import Stripe from "npm:stripe@17.4.0";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SITE = "https://www.cloudzio.co.uk";
const CATALOG: Record<string, { name: string; pence: number; files: string[]; success?: string }> = {
  "course-basic": { name: "CloudZio AI Learning: Basic Level (online course with exam and certificate)", pence: 1200, files: [], success: "/ai-learning/course/" },
  "course-intermediate": { name: "CloudZio AI Learning: Intermediate Level (online course with exam and certificate)", pence: 1600, files: [], success: "/ai-learning/course/" },
  "course-advanced": { name: "CloudZio AI Learning: Advanced Level (online course with exam and certificate)", pence: 2000, files: [], success: "/ai-learning/course/" },
  "prompt-pack": { name: "CloudZio AI Prompt Pack: Work Edition", pence: 500, files: ["CloudZio-AI-Prompt-Pack-Work-Edition.pdf"] },
  "invoice-template": { name: "CloudZio Invoice Template", pence: 200, files: ["CloudZio-Invoice-Template.xlsx"] },
  "planners": { name: "CloudZio Weekly and Monthly Planners", pence: 300, files: ["CloudZio-Weekly-and-Monthly-Planners.pdf"] },
  "expense-tracker": { name: "CloudZio Income and Expense Tracker", pence: 400, files: ["CloudZio-Income-Expense-Tracker.xlsx"] },
  "order-log": { name: "CloudZio Customer and Order Log", pence: 400, files: ["CloudZio-Customer-Order-Log.xlsx"] },
  "budget-planner": { name: "CloudZio Monthly Budget Planner", pence: 300, files: ["CloudZio-Monthly-Budget-Planner.xlsx"] },
  "quote-maker": { name: "CloudZio Quote Maker", pence: 300, files: ["CloudZio-Quote-Maker.xlsx"] },
  "stock-list": { name: "CloudZio Stock List", pence: 400, files: ["CloudZio-Stock-List.xlsx"] },
  "mileage-log": { name: "CloudZio Business Mileage Log", pence: 300, files: ["CloudZio-Mileage-Log.xlsx"] },
  "spreadsheet-bundle": { name: "CloudZio Spreadsheet Tools Bundle (all 4)", pence: 1000, files: [
    "CloudZio-Monthly-Budget-Planner.xlsx", "CloudZio-Quote-Maker.xlsx", "CloudZio-Stock-List.xlsx", "CloudZio-Mileage-Log.xlsx"] },
  "job-seeker-pack": { name: "CloudZio Job Seeker Pack", pence: 600, files: [
    "CloudZio-CV-Template.docx", "CloudZio-Cover-Letter-Template.docx", "CloudZio-Job-Application-Tracker.xlsx", "CloudZio-Job-Seeker-Interview-Guide.pdf"] },
  "template-bundle": { name: "CloudZio Business Templates Bundle (all 5)", pence: 800, files: [
    "CloudZio-Invoice-Template.xlsx", "CloudZio-Weekly-and-Monthly-Planners.pdf",
    "CloudZio-Income-Expense-Tracker.xlsx", "CloudZio-Customer-Order-Log.xlsx"] },
};
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Content-Type": "application/json" };
const reply = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: cors });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!);
    const body = await req.json();
    if (body.action === "checkout") {
      const p = CATALOG[body.product];
      if (!p) return reply({ error: "Unknown product" }, 400);
      const s = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [{ quantity: 1, price_data: { currency: "gbp", unit_amount: p.pence, product_data: { name: p.name } } }],
        metadata: { product: body.product },
        success_url: `${SITE}${p.success ?? "/thanks/"}?s={CHECKOUT_SESSION_ID}`,
        cancel_url: `${SITE}/`,
        billing_address_collection: "auto",
        consent_collection: { terms_of_service: "required" },
        custom_text: { terms_of_service_acceptance: { message: "I agree to the [Terms of Service](https://www.cloudzio.co.uk/food/terms-of-service.html). I understand this is a digital download delivered immediately, and that I lose my 14-day right to cancel once the download starts." } },
      });
      return reply({ url: s.url });
    }
    if (body.action === "download") {
      const s = await stripe.checkout.sessions.retrieve(String(body.session_id));
      if (s.payment_status !== "paid") return reply({ error: "Payment not completed" }, 402);
      const p = CATALOG[s.metadata?.product ?? ""];
      if (!p) return reply({ error: "Unknown product" }, 400);
      const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const files = [];
      for (const f of p.files) {
        const { data, error } = await sb.storage.from("products").createSignedUrl(f, 3600, { download: f });
        if (error) throw error;
        files.push({ name: f, url: data.signedUrl });
      }
      return reply({ product: p.name, files });
    }
    return reply({ error: "Bad request" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: "Something went wrong" }, 500);
  }
});
