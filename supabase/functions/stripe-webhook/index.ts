// CloudZio AI — Stripe -> Supabase webhook
//
// Listens for Stripe checkout/subscription events and keeps the
// `customer_access` table in sync, so a customer's account page shows
// which assistants they've paid for.
//
// Required secrets (set in Supabase: Edge Functions -> stripe-webhook -> Secrets):
//   STRIPE_SECRET_KEY    - Stripe secret key (sk_live_... or sk_test_...)
//   STRIPE_WEBHOOK_SECRET - signing secret for this endpoint (from Stripe, created after first deploy)
//   SB_URL                - Supabase project URL (not prefixed SUPABASE_, that prefix is reserved)
//   SB_SECRET_KEY          - Supabase secret API key (sb_secret_...)
// Optional, for the workbook "your download" email (uses the Zoho mailbox):
//   ZOHO_SMTP_HOST        - e.g. smtp.zoho.eu (or smtp.zoho.com), port 465
//   ZOHO_SMTP_USER        - support@cloudzio.co.uk
//   ZOHO_SMTP_PASS        - the Zoho application-specific password

import Stripe from "npm:stripe@17.4.0";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import nodemailer from "npm:nodemailer@6.9.16";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  apiVersion: "2024-06-20",
});

const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET")!;

const supabaseAdmin = createClient(
  Deno.env.get("SB_URL")!,
  Deno.env.get("SB_SECRET_KEY")!,
);

// The full set of assistants CloudZio AI currently sells.
const ALL_ASSISTANTS = [
  "Parenting",
  "Shopping",
  "Yoga",
  "Unwind",
  "Admin",
  "Tutor",
  "Companion",
];


const esc = (t: string) =>
  t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/**
 * Emails a workbook buyer a permanent link to their download page.
 * The page makes a fresh download link every time it is opened, so this link
 * keeps working. Never throws: a failed email must not fail the webhook.
 */
async function sendWorkbookEmail(session: Stripe.Checkout.Session) {
  try {
    const host = Deno.env.get("ZOHO_SMTP_HOST");
    const user = Deno.env.get("ZOHO_SMTP_USER");
    const pass = Deno.env.get("ZOHO_SMTP_PASS");
    const to = session.customer_details?.email ?? session.customer_email;
    if (!host || !user || !pass || !to) {
      console.warn("Workbook email skipped (missing SMTP secrets or email)");
      return;
    }
    const items = await stripe.checkout.sessions.listLineItems(session.id);
    const names = items.data.map((i) => i.description).filter(Boolean) as string[];
    const link =
      `https://www.cloudzio.co.uk/learn/thanks.html?session_id=${session.id}`;
    const list = names.length ? names.join(", ") : "your workbook";

    const text =
      `Thank you for your order from CloudZio Children's Digital Learning!\n\n` +
      `Your download: ${list}\n\n` +
      `Download page: ${link}\n\n` +
      `Keep this email. The link above works any time, so you can download again whenever you need to.\n\n` +
      `Any problem? Email support@cloudzio.co.uk or go to cloudzio.co.uk and click "Chat to us".\n\n` +
      `CloudZio Ltd`;
    const html =
      `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#05081c;line-height:1.5">` +
      `<h2 style="color:#0b3d91">Thank you for your order!</h2>` +
      `<p>Your download: <b>${esc(list)}</b></p>` +
      `<p><a href="${link}" style="display:inline-block;background:#0b3d91;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold">Download your workbook (PDF)</a></p>` +
      `<p style="font-size:14px;color:#555">Keep this email. The link works any time, so you can download again whenever you need to.</p>` +
      `<p style="font-size:14px;color:#555">Any problem? Email support@cloudzio.co.uk or go to cloudzio.co.uk and click &ldquo;Chat to us&rdquo;.</p>` +
      `<p style="font-size:14px;color:#555">CloudZio Ltd</p></div>`;

    const transport = nodemailer.createTransport({
      host,
      port: 465,
      secure: true,
      auth: { user, pass },
    });
    await transport.sendMail({
      from: `CloudZio <${user}>`,
      to,
      subject: "Your CloudZio workbook download",
      text,
      html,
    });
  } catch (e) {
    console.error("Workbook email failed:", e);
  }
}


/**
 * Emails a buyer of a CloudZio digital product (templates, spreadsheets, Prompt Pack,
 * Job Seeker Pack, AI Learning courses) a permanent link to their download / course page.
 * The page makes fresh download links every time it is opened, so the email link keeps working.
 * Never throws: a failed email must not fail the webhook.
 */
async function sendDigitalEmail(session: Stripe.Checkout.Session) {
  try {
    const host = Deno.env.get("ZOHO_SMTP_HOST");
    const user = Deno.env.get("ZOHO_SMTP_USER");
    const pass = Deno.env.get("ZOHO_SMTP_PASS");
    const to = session.customer_details?.email ?? session.customer_email;
    if (!host || !user || !pass || !to) {
      console.warn("Digital product email skipped (missing SMTP secrets or email)");
      return;
    }
    const items = await stripe.checkout.sessions.listLineItems(session.id);
    const names = items.data.map((i) => i.description).filter(Boolean) as string[];
    const list = names.length ? names.join(", ") : "your purchase";
    const isCourse = (session.metadata?.product ?? "").startsWith("course-");
    const link = isCourse
      ? `https://www.cloudzio.co.uk/ai-learning/course/?s=${session.id}`
      : `https://www.cloudzio.co.uk/thanks/?s=${session.id}`;
    const button = isCourse ? "Open your course" : "Download your files";
    const subject = isCourse ? "Your CloudZio course" : "Your CloudZio download";

    const text =
      `Thank you for your order from CloudZio!\n\n` +
      `You bought: ${list}\n\n` +
      `${button}: ${link}\n\n` +
      `Keep this email. The link above works any time, so you can come back whenever you need to.\n\n` +
      `Any problem? Email support@cloudzio.co.uk or go to cloudzio.co.uk and click "Chat to us".\n\n` +
      `CloudZio Ltd`;
    const html =
      `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#05081c;line-height:1.5">` +
      `<h2 style="color:#0b3d91">Thank you for your order!</h2>` +
      `<p>You bought: <b>${esc(list)}</b></p>` +
      `<p><a href="${link}" style="display:inline-block;background:#0b3d91;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold">${button}</a></p>` +
      `<p style="font-size:14px;color:#555">Keep this email. The link works any time, so you can come back whenever you need to.</p>` +
      `<p style="font-size:14px;color:#555">Any problem? Email support@cloudzio.co.uk or go to cloudzio.co.uk and click &ldquo;Chat to us&rdquo;.</p>` +
      `<p style="font-size:14px;color:#555">CloudZio Ltd</p></div>`;

    const transport = nodemailer.createTransport({ host, port: 465, secure: true, auth: { user, pass } });
    await transport.sendMail({ from: `CloudZio <${user}>`, to, subject, text, html });
  } catch (e) {
    console.error("Digital product email failed:", e);
  }
}

/**
 * Works out which assistants a purchase grants access to, based on the
 * Stripe product name and (for pick-and-mix bundles) the free-text
 * custom field the customer filled in at checkout.
 */
// Old names still accepted (customers may type them, or an old Stripe
// product may still carry the old name) and mapped to the current name.
const ALIASES: Record<string, string> = { calm: "Unwind" };
function canon(n: string): string {
  const t = n.trim();
  return ALIASES[t.toLowerCase()] ?? t;
}

function assistantsFromProduct(
  productName: string,
  customFieldText: string | null,
): string[] {
  // Strip a leading "CloudZio AI" prefix, with or without a dash after it
  // (bundles are named "CloudZio AI — 3 Assistants", single assistants are
  // named "CloudZio AI Tutor" with no dash).
  const name = productName.replace(/^CloudZio AI\s*(?:[—-]\s*)?/i, "").trim();

  if (/^all 7 assistants$/i.test(name)) {
    return ALL_ASSISTANTS;
  }

  // Pick-and-mix bundles are named like "2 Assistants", "6 Assistants", etc.
  const bundleMatch = name.match(/^(\d+)\s+assistants?$/i);
  if (bundleMatch) {
    if (!customFieldText) return [];
    const allowed = parseInt(bundleMatch[1], 10); // how many the customer paid for
    const typed = customFieldText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    // Only keep names that match a real assistant, in case of typos.
    const valid = typed.map(canon).filter((t) =>
      ALL_ASSISTANTS.some((a) => a.toLowerCase() === t.toLowerCase())
    ).map((t) => ALL_ASSISTANTS.find((a) => a.toLowerCase() === t.toLowerCase())!);
    // Remove duplicates, then never grant more than the plan includes.
    return Array.from(new Set(valid)).slice(0, allowed);
  }

  // Otherwise it's a single assistant product, e.g. "Admin", "Companion".
  const match = ALL_ASSISTANTS.find((a) => a.toLowerCase() === canon(name).toLowerCase());
  return match ? [match] : [];
}

/**
 * Mum's Healthy Bites orders (created by the create-mhb-checkout function,
 * tagged with metadata.source = "mhb") are saved in the `mhb_orders` table
 * so the order can be packed and posted. They are NOT AI-assistant
 * purchases, so they never touch `customer_access`.
 */
async function recordMhbOrder(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") {
    console.warn("MHB session not paid yet, skipping", session.id);
    return;
  }

  const lineItems = await stripe.checkout.sessions.listLineItems(session.id, {
    expand: ["data.price.product"],
    limit: 100,
  });
  const items = lineItems.data.map((li) => {
    const product = li.price?.product as Stripe.Product | undefined;
    return {
      sku: product?.metadata?.sku ?? null,
      name: li.description,
      qty: li.quantity,
      unit_pence: li.price?.unit_amount ?? null,
      line_pence: li.amount_subtotal,
    };
  });

  // Newer Stripe API versions moved the delivery address to
  // collected_information.shipping_details; older ones use shipping_details.
  // deno-lint-ignore no-explicit-any
  const sess = session as any;
  const ship = sess.shipping_details ?? sess.collected_information?.shipping_details ?? null;
  const { error } = await supabaseAdmin.from("mhb_orders").upsert({
    stripe_session_id: session.id,
    stripe_payment_intent: typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id ?? null,
    email: (session.customer_details?.email ?? session.customer_email ?? "").toLowerCase() || null,
    customer_name: session.customer_details?.name ?? null,
    phone: session.customer_details?.phone ?? null,
    shipping_name: ship?.name ?? null,
    shipping_address: ship?.address ?? null,
    items,
    subtotal_pence: session.amount_subtotal,
    discount_pence: session.total_details?.amount_discount ?? 0,
    delivery_pence: session.total_details?.amount_shipping ?? 0,
    total_pence: session.amount_total,
    updated_at: new Date().toISOString(),
  }, { onConflict: "stripe_session_id", ignoreDuplicates: false });

  // Throwing makes the webhook answer 500, so Stripe retries later.
  if (error) throw new Error("mhb_orders upsert failed: " + error.message);
}

Deno.serve(async (req) => {
  const signature = req.headers.get("stripe-signature");
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature!,
      webhookSecret,
    );
  } catch (err) {
    console.error("Signature verification failed:", err);
    return new Response(`Webhook signature verification failed`, {
      status: 400,
    });
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;

      // Children's Digital Learning workbook sale — Stripe emails the receipt,
      // the buyer gets their download on the thanks page, and we also email
      // them a permanent link to that page. Must not run the AI-assistant logic.
      if (session.metadata?.source === "workbook") {
        await sendWorkbookEmail(session);
        return new Response("ok (workbook sale)", { status: 200 });
      }

      // CloudZio digital product (templates, spreadsheets, Prompt Pack, Job Seeker Pack, courses):
      // email the buyer a permanent link to their download / course page.
      if (session.metadata?.product && !session.metadata?.source) {
        await sendDigitalEmail(session);
        return new Response("ok (digital product sale)", { status: 200 });
      }

      // Mum's Healthy Bites shop order — record it and stop here.
      if (session.metadata?.source === "mhb") {
        await recordMhbOrder(session);
        return new Response("ok (mhb order)", { status: 200 });
      }

      const email = session.customer_details?.email ?? session.customer_email;
      if (!email) {
        console.warn("No email on checkout session", session.id);
        return new Response("ok (no email)", { status: 200 });
      }

      const lineItems = await stripe.checkout.sessions.listLineItems(
        session.id,
        { expand: ["data.price.product"] },
      );

      const firstItem = lineItems.data[0];
      const product = firstItem?.price?.product as Stripe.Product | undefined;
      const productName = product?.name ?? "";

      let customFieldText: string | null = null;
      if (session.custom_fields && session.custom_fields.length > 0) {
        customFieldText = session.custom_fields[0].text?.value ?? null;
      }

      const assistants = assistantsFromProduct(productName, customFieldText);

      const { error } = await supabaseAdmin.from("customer_access").upsert({
        email: email.toLowerCase(),
        assistants,
        plan_name: productName,
        stripe_customer_id: typeof session.customer === "string"
          ? session.customer
          : session.customer?.id ?? null,
        stripe_subscription_id: typeof session.subscription === "string"
          ? session.subscription
          : session.subscription?.id ?? null,
        status: "active",
        updated_at: new Date().toISOString(),
      });

      if (error) console.error("Upsert failed:", error);

      // After a successful purchase, email the customer a one-click sign-in
      // ("magic") link so they can open their assistants straight away.
      // Supabase sends it using the Zoho SMTP already set up for auth emails.
      // A failure here must never make the webhook fail (Stripe would retry
      // and the payment record is already saved), so it is only logged.
      if (!error && assistants.length > 0) {
        try {
          const { error: linkError } = await supabaseAdmin.auth.signInWithOtp({
            email: email.toLowerCase(),
            options: {
              emailRedirectTo: "https://www.cloudzio.co.uk/ai/account.html",
              shouldCreateUser: true,
            },
          });
          if (linkError) console.error("Magic link email failed:", linkError.message);
        } catch (e) {
          console.error("Magic link email threw:", e);
        }
      }
    }

    if (
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const subscription = event.data.object as Stripe.Subscription;
      const status =
        subscription.status === "active" || subscription.status === "trialing"
          ? "active"
          : "canceled";

      const { error } = await supabaseAdmin
        .from("customer_access")
        .update({ status, updated_at: new Date().toISOString() })
        .eq("stripe_subscription_id", subscription.id);

      if (error) console.error("Status update failed:", error);
    }

    return new Response("ok", { status: 200 });
  } catch (err) {
    console.error("Webhook handler error:", err);
    return new Response("internal error", { status: 500 });
  }
});
