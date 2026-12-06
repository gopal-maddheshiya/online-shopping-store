/**
 * Server-Side Telegram Notification API Handler
 * Endpoint: POST /api/notify/telegram
 *
 * Security rules:
 * - Bot token and chat ID are NEVER accepted from browser requests.
 * - Credentials come ONLY from server env vars (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID)
 *   or admin-only `store_secrets` via authenticated/service client.
 * - Order alerts reconstruct order summary from PostgreSQL via lookup_order/DB (no forged amounts).
 * - Custom test messages require a verified Admin Bearer JWT.
 */

import { verifyAdminRequest } from "../integrations/supabase/auth-middleware";
import { inr, formatDate } from "./format";
import { SITE_URL } from "./site-config";
import { createClient } from "@supabase/supabase-js";

interface TelegramNotifyBody {
  action?: "order_alert" | "upi_claimed" | "order_cancelled" | "test";
  orderNo?: string;
  phone?: string;
  utrRef?: string | undefined;
  reason?: string | undefined;
  message?: string;
}

const TELEGRAM_IP_WINDOW_MS = 60 * 1000;
const TELEGRAM_IP_MAX_REQUESTS = 15;
const TELEGRAM_ORDER_COOLDOWN_MS = 60 * 1000;
const MAX_RATE_MAP_SIZE = 2000;

const telegramIpRateMap = new Map<string, { count: number; resetAt: number }>();
const telegramOrderCooldownMap = new Map<string, number>();

function pruneExpiredEntries(now: number) {
  if (telegramIpRateMap.size >= MAX_RATE_MAP_SIZE) {
    for (const [k, v] of telegramIpRateMap.entries()) {
      if (now > v.resetAt) telegramIpRateMap.delete(k);
    }
    if (telegramIpRateMap.size >= MAX_RATE_MAP_SIZE) {
      telegramIpRateMap.clear();
    }
  }
  if (telegramOrderCooldownMap.size >= MAX_RATE_MAP_SIZE) {
    for (const [k, exp] of telegramOrderCooldownMap.entries()) {
      if (now > exp) telegramOrderCooldownMap.delete(k);
    }
    if (telegramOrderCooldownMap.size >= MAX_RATE_MAP_SIZE) {
      telegramOrderCooldownMap.clear();
    }
  }
}

function checkTelegramIpRateLimit(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const ip = (forwarded.split(",")[0] || request.headers.get("x-real-ip") || "local").trim();
  const now = Date.now();
  pruneExpiredEntries(now);

  const entry = telegramIpRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    telegramIpRateMap.set(ip, { count: 1, resetAt: now + TELEGRAM_IP_WINDOW_MS });
    return true;
  }
  if (entry.count >= TELEGRAM_IP_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

function isOrderEventOnCooldown(action: string, orderNo: string): boolean {
  const now = Date.now();
  const key = `${action}:${orderNo.trim().toUpperCase()}`;
  const expiresAt = telegramOrderCooldownMap.get(key);
  if (expiresAt && now < expiresAt) {
    return true;
  }
  telegramOrderCooldownMap.set(key, now + TELEGRAM_ORDER_COOLDOWN_MS);
  return false;
}

function escapeTelegramMarkdown(value: string): string {
  return value.replace(/([_*`[\]])/g, "\\$1");
}

function getServerEnvVar(key: string, env?: unknown): string {
  const envObj = (env || {}) as Record<string, string | undefined>;
  return (
    envObj[key] ||
    (typeof process !== "undefined" && process.env ? process.env[key] : undefined) ||
    ""
  ).trim();
}

async function resolveTelegramCredentials(
  env?: unknown,
  adminClient?: ReturnType<typeof createClient>,
): Promise<{ token: string; chatId: string }> {
  let token = getServerEnvVar("TELEGRAM_BOT_TOKEN", env);
  let chatId = getServerEnvVar("TELEGRAM_CHAT_ID", env);

  if ((!token || !chatId) && getServerEnvVar("SUPABASE_SERVICE_ROLE_KEY", env)) {
    try {
      const { supabaseAdmin } = await import("../integrations/supabase/client.server");
      const { data } = await supabaseAdmin
        .from("store_secrets" as never)
        .select("telegram_bot_token, telegram_chat_id")
        .eq("id", 1)
        .maybeSingle();
      const row = data as { telegram_bot_token?: string | null; telegram_chat_id?: string | null } | null;
      if (!token && row?.telegram_bot_token) token = row.telegram_bot_token.trim();
      if (!chatId && row?.telegram_chat_id) chatId = row.telegram_chat_id.trim();
    } catch {
      // Optional service role lookup
    }
  }

  if ((!token || !chatId) && adminClient) {
    try {
      const { data } = await adminClient
        .from("store_secrets" as never)
        .select("telegram_bot_token, telegram_chat_id")
        .eq("id", 1)
        .maybeSingle();
      const row = data as { telegram_bot_token?: string | null; telegram_chat_id?: string | null } | null;
      if (!token && row?.telegram_bot_token) token = row.telegram_bot_token.trim();
      if (!chatId && row?.telegram_chat_id) chatId = row.telegram_chat_id.trim();
    } catch {
      // Ignore fallback
    }
  }

  return { token, chatId };
}

function buildVerifiedOrderTelegramText(
  order: Record<string, unknown>,
  event: "order_alert" | "upi_claimed" | "order_cancelled",
  utrRef?: string | undefined,
  reason?: string | undefined,
): string {
  const orderType = String(order["order_type"] || "delivery");
  const isDelivery = orderType === "delivery";
  const addr = (order["address"] || {}) as Record<string, string | undefined>;
  const addressText = isDelivery
    ? escapeTelegramMarkdown(
        [addr["house"], addr["area"], addr["landmark"], addr["city"] || "महराजगंज", addr["pincode"]]
          .filter(Boolean)
          .join(", "),
      )
    : "दुकान से पिकअप (रामनगर, अड्डा बाजार रोड, महराजगंज)";

  const itemsList = (Array.isArray(order["order_items"]) ? order["order_items"] : []) as Array<Record<string, unknown>>;
  const itemsText = itemsList
    .map((it) => {
      const name = escapeTelegramMarkdown(String(it["name_hi"] || it["name"] || "सामान"));
      const variant = escapeTelegramMarkdown(String(it["variant_label_hi"] || it["variant_label"] || ""));
      const qty = Number(it["qty"] || 1);
      const price = Number(it["price"] || 0);
      return ` • ${name}${variant ? ` (${variant})` : ""} - ${qty} x ${inr(price)} = ${inr(qty * price)}`;
    })
    .join("\n");

  const method = String(order["payment_method"] || "cod");
  const methodLabel =
    method === "cod"
      ? "कैश ऑन डिलीवरी"
      : method === "pay_at_store"
      ? "दुकान काउंटर पर भुगतान"
      : method === "qr"
      ? "डायनामिक UPI QR"
      : method === "upi"
      ? "UPI"
      : "ऑनलाइन भुगतान";

  const paymentStatus = String(order["payment_status"] || "pending");
  const safeUtr = utrRef ? escapeTelegramMarkdown(utrRef.trim().slice(0, 64)) : "";
  const safeReason = reason ? escapeTelegramMarkdown(reason.trim().slice(0, 300)) : "";
  const statusBanner =
    event === "order_cancelled"
      ? `❌ *ऑर्डर रद्द किया गया • अरुण गोपाल ट्रेडर्स*\n⚠️ *ग्राहक ने ऑर्डर रद्द कर दिया है — कृपया यह सामान पैक या डिस्पैच न करें!*${safeReason ? `\n📝 *कारण:* ${safeReason}` : ""}`
      : event === "upi_claimed"
      ? `💸 *ग्राहक ने UPI/QR भुगतान की पुष्टि की (जांच बाकी)*\n⚠️ कृपया PhonePe/GPay ऐप में *${inr(Number(order["total"] || 0))}* आने की जांच करके Admin पैनल से Paid मार्क करें।${safeUtr ? `\n🔖 *UTR / Ref:* \`${safeUtr}\`` : ""}`
      : `🔔 *${isDelivery ? "नया डिलीवरी ऑर्डर!" : "नया पिकअप ऑर्डर!"} • अरुण गोपाल ट्रेडर्स*`;

  const phone = String(order["customer_phone"] || "").replace(/\D/g, "").slice(-10);
  const safeCustomerName = escapeTelegramMarkdown(String(order["customer_name"] || "Customer"));
  const safeNotes = order["notes"] ? escapeTelegramMarkdown(String(order["notes"]).slice(0, 500)) : "";

  return `${statusBanner}
━━━━━━━━━━━━━━━━━━━━━━━━
📦 *ऑर्डर नंबर:* #${escapeTelegramMarkdown(String(order["order_no"] || ""))}
👤 *ग्राहक:* ${safeCustomerName}
📞 *मोबाइल:* +91 ${phone}
${isDelivery ? `📍 *डिलीवरी पता:* ${addressText}` : `🏪 *ऑर्डर प्रकार:* दुकान से पिकअप`}
💳 *भुगतान स्थिति:* ${paymentStatus === "paid" ? "✅ PAID" : "⏳ PENDING VERIFICATION"} (${methodLabel})

🛒 *सामान की सूची:*
${itemsText || " • किराना सामान"}

💰 *कुल राशि:* ${inr(Number(order["total"] || 0))}
⏰ *समय:* ${formatDate(String(order["created_at"] || new Date().toISOString()))}
${safeNotes ? `📝 *नोट:* ${safeNotes}\n` : ""}━━━━━━━━━━━━━━━━━━━━━━━━
👉 *एडमिन पैनल में देखें:*
${SITE_URL}/admin`;
}

export async function handleTelegramNotify(request: Request, env?: unknown): Promise<Response> {
  const jsonHeaders = { "Content-Type": "application/json" };

  try {
    if (request.method !== "POST") {
      return new Response(JSON.stringify({ success: false, error: "Method not allowed" }), {
        status: 405,
        headers: jsonHeaders,
      });
    }

    const body = (await request.json()) as TelegramNotifyBody;
    const action = body.action || "order_alert";
    let textToSend = "";
    let adminClient: ReturnType<typeof createClient> | undefined;

    if (action === "test") {
      const admin = await verifyAdminRequest(request);
      if (!admin.isAdmin) {
        return new Response(JSON.stringify({ success: false, error: "Admin authorization required" }), {
          status: 401,
          headers: jsonHeaders,
        });
      }
      adminClient = admin.supabase as unknown as ReturnType<typeof createClient>;
      if (!body.message || typeof body.message !== "string" || !body.message.trim()) {
        return new Response(JSON.stringify({ success: false, error: "message is required" }), {
          status: 400,
          headers: jsonHeaders,
        });
      }
      textToSend = body.message.trim().slice(0, 2000);
    } else if (action === "order_alert" || action === "upi_claimed" || action === "order_cancelled") {
      if (!checkTelegramIpRateLimit(request)) {
        return new Response(
          JSON.stringify({ success: false, error: "Too many notification requests. Please wait a minute." }),
          { status: 429, headers: jsonHeaders },
        );
      }

      const orderNo = (body.orderNo || "").trim();
      const cleanPhone = (body.phone || "").replace(/\D/g, "").slice(-10);
      if (!orderNo || cleanPhone.length !== 10) {
        return new Response(
          JSON.stringify({ success: false, error: "Valid orderNo and 10-digit phone required" }),
          { status: 400, headers: jsonHeaders },
        );
      }

      const supabaseUrl =
        getServerEnvVar("SUPABASE_URL", env) ||
        getServerEnvVar("VITE_SUPABASE_URL", env) ||
        "https://rvpskkgrobztgcfznawl.supabase.co";
      const anonKey =
        getServerEnvVar("SUPABASE_PUBLISHABLE_KEY", env) ||
        getServerEnvVar("VITE_SUPABASE_PUBLISHABLE_KEY", env) ||
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ2cHNra2dyb2J6dGdjZnpuYXdsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc4NDc0MzAsImV4cCI6MjEwMzQyMzQzMH0.FCO6H2AWcHQ_QznsOVBsAuJxOUjMLs_qTjvrnsCxK4k";

      const publicClient = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: orderData, error: lookupErr } = await publicClient.rpc("lookup_order", {
        _order_no: orderNo,
        _phone: cleanPhone,
      });

      if (lookupErr || !orderData || typeof orderData !== "object") {
        return new Response(JSON.stringify({ success: false, error: "Order verification failed" }), {
          status: 404,
          headers: jsonHeaders,
        });
      }

      const orderRecord = orderData as Record<string, unknown>;
      if (action === "order_cancelled" && String(orderRecord["status"] || "") !== "cancelled") {
        return new Response(JSON.stringify({ success: false, error: "Order is not cancelled" }), {
          status: 409,
          headers: jsonHeaders,
        });
      }

      if (isOrderEventOnCooldown(action, orderNo)) {
        return new Response(
          JSON.stringify({ success: true, skipped: true, reason: "Duplicate notification suppressed" }),
          { status: 200, headers: jsonHeaders },
        );
      }

      textToSend = buildVerifiedOrderTelegramText(
        orderRecord,
        action,
        body.utrRef,
        body.reason,
      );
    } else {
      return new Response(JSON.stringify({ success: false, error: "Invalid notification action" }), {
        status: 400,
        headers: jsonHeaders,
      });
    }

    const { token, chatId } = await resolveTelegramCredentials(env, adminClient);
    if (!token || !chatId) {
      console.warn("[Telegram] Bot token or chat ID not configured on server. Skipping notification.");
      return new Response(
        JSON.stringify({ success: true, skipped: true, reason: "Telegram not configured" }),
        { status: 200, headers: jsonHeaders },
      );
    }

    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: textToSend,
        parse_mode: "Markdown",
        disable_web_page_preview: true,
      }),
    });

    const tgData = (await tgRes.json()) as { ok?: boolean; description?: string };
    if (!tgRes.ok || !tgData.ok) {
      console.warn("[Telegram] Send error:", tgData);
      return new Response(
        JSON.stringify({
          success: false,
          error: tgData.description || "Telegram send failed",
        }),
        { status: 502, headers: jsonHeaders },
      );
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: jsonHeaders,
    });
  } catch (err: unknown) {
    console.error("[Telegram] handleTelegramNotify error:", err);
    return new Response(
      JSON.stringify({
        success: false,
        error: err instanceof Error ? err.message : "Internal error",
      }),
      { status: 500, headers: jsonHeaders },
    );
  }
}
