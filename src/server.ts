import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { dispatchPaymentApiRoute } from "./lib/server-payment-api";
import { handleTelegramNotify } from "./lib/server-telegram-api";
import { handleWebImageSearchRoute } from "./lib/server-image-search";
import { handleGeminiProxyRoute } from "./lib/server-ai-api";
import { handleSitemapRoute } from "./lib/server-sitemap";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

function applySecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      // 1. Intercept backend Payment Gateway API routes (/api/payment/*)
      const paymentApiResponse = await dispatchPaymentApiRoute(request, env);
      if (paymentApiResponse) {
        return paymentApiResponse;
      }

      // 2. Intercept Telegram notification route (/api/notify/telegram)
      const url = new URL(request.url);
      if (request.method === "POST" && url.pathname === "/api/notify/telegram") {
        return await handleTelegramNotify(request, env);
      }

      // 3. Intercept Gemini AI Proxy route (/api/ai/gemini)
      if (request.method === "POST" && url.pathname === "/api/ai/gemini") {
        return await handleGeminiProxyRoute(request, env);
      }

      // 4. Intercept Web Image Search route (/api/search/images)
      if (url.pathname === "/api/search/images") {
        return await handleWebImageSearchRoute(request);
      }

      // 4. Intercept Dynamic XML Sitemap (/sitemap.xml)
      if (url.pathname === "/sitemap.xml") {
        return await handleSitemapRoute();
      }

      // 5. Main SSR & TanStack Start Request Handler
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return applySecurityHeaders(await normalizeCatastrophicSsrResponse(response));
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
