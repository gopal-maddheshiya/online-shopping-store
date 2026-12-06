import { createServerFn } from "@tanstack/react-start";

/**
 * Server-Side Real Web Image Search for Grocery Products
 * Queries live web image search engines with smart query sanitization
 * to return 50-100 authentic packaging and product photographs.
 */

export interface ServerImageResult {
  id: string;
  url: string;
  title: string;
  source: string;
  thumbnail: string;
  width?: number | undefined;
  height?: number | undefined;
}

/**
 * Builds a search-friendly title combining brand and product name
 * without duplicating words (e.g. 'Nescafe Nescafe Instant Coffee' -> 'Nescafe Instant Coffee')
 */
export function buildProductSearchTitle(name: string, brand?: string): string {
  let cleanName = (name || "").replace(/^generic\s+/i, "").trim();
  const cleanBrand = (brand || "")
    .replace(/^(generic|local|unbranded|n\/a|none|null|लोकल|खुला|देसी|थोक)$/i, "")
    .trim();

  if (cleanBrand) {
    const startsWithBrand = cleanName.toLowerCase().startsWith(cleanBrand.toLowerCase());
    if (!startsWithBrand) {
      cleanName = `${cleanBrand} ${cleanName}`;
    }
  }

  // Deduplicate consecutive repeated words (e.g. "Nescafe Nescafe" -> "Nescafe", "Tata Tata" -> "Tata")
  cleanName = cleanName.replace(/\b(\w+)\s+\1\b/gi, "$1");

  return cleanName.trim();
}

/**
 * Strips noise, stopwords, internal database labels (like 'Generic', 'Loose'),
 * and packaging units to produce clean, high-yield commercial search terms.
 */
export function sanitizeGroceryQuery(raw: string): { primary: string; secondary: string; cleanWord: string } {
  if (!raw) return { primary: "", secondary: "", cleanWord: "" };

  let q = raw.trim();

  // Deduplicate consecutive repeated words (e.g. "Nescafe Nescafe" -> "Nescafe")
  q = q.replace(/\b(\w+)\s+\1\b/gi, "$1");

  // 1. Remove database noise words (case insensitive)
  q = q.replace(/\b(generic|local|unbranded|loose|unpolished|fresh|best|pure|original)\b/gi, " ");
  q = q.replace(/\b(लोकल|थोक|खुला|देसी|अनब्रांडेड)\b/gi, " ");

  // 2. Remove parenthesized/bracketed details: (dhan se bana hua), [1L Pouch], etc.
  q = q.replace(/\(.*?\)/g, " ");
  q = q.replace(/\[.*?\]/g, " ");

  // 3. Remove sizes and weights: 1kg, 500g, 1L, 5L, 250ml, 100gm, etc.
  q = q.replace(/\b\d+(\.\d+)?\s*(kg|gm|g|ltr|litre|l|ml|pcs|piece|pc|पैकेट|किलो|लीटर|ग्राम|बोरी)\b/gi, " ");

  // 4. Remove packaging container words
  q = q.replace(/\b(pouch|packet|bottle|can|box|carton|tin|bori|pack|jar)\b/gi, " ");

  // 5. Clean punctuation and excess whitespace
  q = q.replace(/[^\w\s\u0900-\u097F]/g, " ");
  q = q.replace(/\s+/g, " ").trim();

  // Re-deduplicate words after punctuation strip
  q = q.replace(/\b(\w+)\s+\1\b/gi, "$1");

  // If cleaning stripped too much, fallback to original
  if (!q) q = raw.replace(/[^\w\s\u0900-\u097F]/g, " ").trim();

  // Identify specific commercial grocery keywords
  const lower = q.toLowerCase();
  let cleanWord = q;
  let secondary = `${q} grocery`;

  // Specific smart keyword extraction for common confusing combinations
  if (lower.includes("munakka")) {
    cleanWord = "Munakka";
    secondary = "Munakka dry fruit";
  } else if (lower.includes("chini") || lower.includes("sugar")) {
    cleanWord = "Sugar packet";
    secondary = "Chini packet";
  } else if (lower.includes("sarso") || lower.includes("mustard")) {
    cleanWord = q.includes("bail") || q.includes("kolhu") ? "Bail Kolhu Mustard Oil" : `${q} oil`;
    secondary = "Kacchi Ghani Mustard Oil";
  } else if (lower.includes("chura") || lower.includes("poha")) {
    cleanWord = "Poha Chura";
    secondary = "Poha packet";
  } else if (lower.includes("elaichi")) {
    cleanWord = lower.includes("badi") ? "Badi Elaichi" : "Choti Elaichi Green Cardamom";
    secondary = "Cardamom packet";
  } else if (lower.includes("kaju") || lower.includes("cashew")) {
    cleanWord = "Kaju Cashew";
    secondary = "Cashew nuts packet";
  } else if (lower.includes("badam") || lower.includes("almond")) {
    cleanWord = "Almonds Badam";
    secondary = "Badam packet";
  } else if (lower.includes("haldi") || lower.includes("turmeric")) {
    cleanWord = lower.includes("khad") ? "Whole Turmeric Finger Haldi" : "Turmeric Powder Haldi";
    secondary = "Haldi packet";
  } else if (lower.includes("dhaniya") || lower.includes("coriander")) {
    cleanWord = lower.includes("khad") ? "Whole Coriander Seeds Dhaniya" : "Coriander Powder Dhaniya";
    secondary = "Dhaniya packet";
  } else if (lower.includes("mirch") || lower.includes("marcha")) {
    cleanWord = lower.includes("khad") ? "Dry Red Chilli Khada Mircha" : "Red Chilli Powder Mircha";
    secondary = "Lal Mirch packet";
  } else if (lower.includes("jeera") || lower.includes("cumin")) {
    cleanWord = lower.includes("khad") ? "Whole Cumin Seeds Jeera" : "Cumin Powder Jeera";
    secondary = "Jeera packet";
  } else if (lower.includes("dal") || lower.includes("daal")) {
    cleanWord = `${q} packet`;
    secondary = q;
  } else if (lower.includes("coffee") || lower.includes("nescafe") || lower.includes("bru")) {
    cleanWord = lower.includes("nescafe") ? "Nescafe Coffee" : lower.includes("bru") ? "Bru Coffee" : "Instant Coffee";
    secondary = "Nescafe Classic sachet";
  }

  const primary = `${cleanWord} packet`.trim();

  return { primary, secondary, cleanWord };
}

/**
 * Core search implementation querying DuckDuckGo and fallback engines
 */
export async function executeServerImageSearch(rawQuery: string): Promise<ServerImageResult[]> {
  const cleanQ = rawQuery.trim();
  if (!cleanQ) return [];

  const { primary, secondary, cleanWord } = sanitizeGroceryQuery(cleanQ);
  const results: ServerImageResult[] = [];
  const seenUrls = new Set<string>();

  const browserHeaders = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "sec-ch-ua": '"Chromium";v="122", "Not(A:Brand";v="24", "Google Chrome";v="122"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
  };

  async function fetchDDGForTerm(term: string) {
    if (!term || results.length >= 60) return;
    try {
      const tokenUrl = `https://duckduckgo.com/?q=${encodeURIComponent(term)}&iax=images&ia=images`;
      const tokenRes = await fetch(tokenUrl, {
        headers: {
          ...browserHeaders,
          "sec-fetch-dest": "document",
          "sec-fetch-mode": "navigate",
          "sec-fetch-site": "none",
          "sec-fetch-user": "?1",
        },
      });

      if (!tokenRes.ok) return;

      const html = await tokenRes.text();
      const vqdRegexes = [
        /vqd=([0-9-]+)/,
        /vqd="([0-9-]+)"/,
        /vqd='([0-9-]+)'/,
        /"vqd":\s*"([0-9-]+)"/,
        /'vqd':\s*'([0-9-]+)'/,
        /data-vqd="([0-9-]+)"/,
      ];
      let vqd: string | null = null;
      for (const rx of vqdRegexes) {
        const m = html.match(rx);
        if (m && m[1]) {
          vqd = m[1];
          break;
        }
      }

      if (!vqd) return;

      const imgUrl = `https://duckduckgo.com/i.js?l=in-en&o=json&q=${encodeURIComponent(term)}&vqd=${vqd}&f=,,,`;
      const imgRes = await fetch(imgUrl, {
        headers: {
          ...browserHeaders,
          Accept: "application/json, text/javascript, */*; q=0.01",
          Referer: "https://duckduckgo.com/",
          "x-requested-with": "XMLHttpRequest",
          "sec-fetch-dest": "empty",
          "sec-fetch-mode": "cors",
          "sec-fetch-site": "same-origin",
        },
      });

      if (!imgRes.ok) return;

      const data = (await imgRes.json()) as {
        results?: Array<{
          image?: string;
          url?: string;
          title?: string;
          thumbnail?: string;
          width?: number;
          height?: number;
        }>;
        next?: string;
      };
      const items = Array.isArray(data.results) ? data.results : [];

      for (const it of items) {
        const rawImg = it.image;
        if (
          rawImg &&
          typeof rawImg === "string" &&
          rawImg.startsWith("http") &&
          !/\.(pdf|svg|webm|ogv|ogg|mp4)(\?|$)/i.test(rawImg)
        ) {
          if (!seenUrls.has(rawImg)) {
            seenUrls.add(rawImg);
            let domain = "Web";
            try {
              if (it.url) domain = new URL(it.url).hostname.replace(/^www\./, "");
            } catch {
              // ignore
            }

            results.push({
              id: `ddg-${results.length}-${Date.now()}`,
              url: rawImg,
              title: it.title ? String(it.title).replace(/<[^>]+>/g, "").trim() : cleanWord,
              source: domain,
              thumbnail: it.thumbnail || rawImg,
              width: typeof it.width === "number" ? it.width : undefined,
              height: typeof it.height === "number" ? it.height : undefined,
            });
          }
        }
      }
    } catch (err) {
      console.warn(`[Server Image Search] DDG error for "${term}":`, err);
    }
  }

  // 1. First Pass: Search with the sanitized primary term (e.g. 'Munakka packet')
  await fetchDDGForTerm(primary);

  // 2. Second Pass: If results are under 30, search with clean base word (e.g. 'Munakka')
  if (results.length < 30 && cleanWord !== primary) {
    await fetchDDGForTerm(cleanWord);
  }

  // 3. Third Pass: If still under 30, search with secondary keyword
  if (results.length < 30 && secondary !== cleanWord && secondary !== primary) {
    await fetchDDGForTerm(secondary);
  }

  // 4. Fallback: Wikimedia Commons with clean keyword if still < 20
  if (results.length < 20) {
    try {
      const wikiTerms = encodeURIComponent(cleanWord);
      const wikiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${wikiTerms}&gsrnamespace=6&gsrlimit=50&prop=imageinfo&iiprop=url&iiurlwidth=800&format=json&origin=*`;

      const wikiRes = await fetch(wikiUrl);
      if (wikiRes.ok) {
        const wikiData = (await wikiRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                pageid?: number;
                title?: string;
                imageinfo?: Array<{ thumburl?: string; url?: string }>;
              }
            >;
          };
        };
        const pages = wikiData?.query?.pages || {};

        for (const pageId of Object.keys(pages)) {
          const page = pages[pageId];
          const info = page?.imageinfo?.[0];
          const imgUrl = info?.thumburl || info?.url;

          if (
            page &&
            imgUrl &&
            typeof imgUrl === "string" &&
            imgUrl.startsWith("http") &&
            !/\.(pdf|svg|webm|ogv|ogg|mp4)(\?|$)/i.test(imgUrl) &&
            !seenUrls.has(imgUrl)
          ) {
            seenUrls.add(imgUrl);
            results.push({
              id: `wiki-${page.pageid || pageId}`,
              url: imgUrl,
              title: page.title
                ? page.title.replace(/^File:/i, "").replace(/\.[^/.]+$/, "")
                : cleanWord,
              source: "Wikimedia",
              thumbnail: imgUrl,
            });
          }
        }
      }
    } catch {
      // non-blocking
    }
  }

  return results;
}

/**
 * Official TanStack Start Server Function (RPC).
 * Strictly requires Store Admin authentication to prevent abuse as an open scraping proxy.
 */
export const searchImagesServerFn = createServerFn({ method: "POST" })
  .validator((d: { query?: string; accessToken?: string } | string) => {
    if (typeof d === "string") {
      return { query: d, accessToken: "" };
    }
    return {
      query: String(d?.query || ""),
      accessToken: String(d?.accessToken || ""),
    };
  })
  .handler(async ({ data }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { verifyAdminJwtToken, verifyAdminRequest } = await import(
      "../integrations/supabase/auth-middleware"
    );

    let adminAuth = await verifyAdminRequest(getRequest());
    if (!adminAuth.isAdmin && data.accessToken) {
      adminAuth = await verifyAdminJwtToken(data.accessToken);
    }
    if (!adminAuth.isAdmin) {
      throw new Error("Unauthorized: Store Admin authentication required");
    }

    return await executeServerImageSearch(data.query.trim().slice(0, 120));
  });

function isPrivateOrBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "::1" ||
    host === "::" ||
    host.startsWith("fe80:") ||
    host.startsWith("fc") ||
    host.startsWith("fd")
  ) {
    return true;
  }

  // Block raw numeric / IPv4 loopback, private, link-local, and metadata ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return true;
    }
  }
  return false;
}

function assertSafeExternalImageUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid image URL provided");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http/https image URLs are allowed");
  }
  if (parsed.username || parsed.password || isPrivateOrBlockedHostname(parsed.hostname)) {
    throw new Error("Blocked or unsafe external image host");
  }
  return parsed;
}

/**
 * Server Function: Fetches a verified public external image URL,
 * validates SSRF safety, content-type and size, and uploads to
 * Supabase Storage 'product-images' under authenticated Store Admin permissions.
 */
export const uploadExternalImageServerFn = createServerFn({ method: "POST" })
  .validator((d: { url?: string; accessToken?: string } | string) => {
    if (typeof d === "string") {
      return { url: d, accessToken: "" };
    }
    return {
      url: String(d?.url || ""),
      accessToken: String(d?.accessToken || ""),
    };
  })
  .handler(async ({ data }) => {
    const rawUrl = data.url;
    const { getRequest } = await import("@tanstack/react-start/server");
    const { verifyAdminJwtToken, verifyAdminRequest } = await import(
      "../integrations/supabase/auth-middleware"
    );

    // Require Store Admin authentication via request Authorization header or passed accessToken
    let adminAuth = await verifyAdminRequest(getRequest());
    if (!adminAuth.isAdmin && data.accessToken) {
      adminAuth = await verifyAdminJwtToken(data.accessToken);
    }
    if (!adminAuth.isAdmin || !adminAuth.supabase) {
      throw new Error("Unauthorized: Store Admin authentication required");
    }

    const { optimizeProductImageUrl } = await import("./product-images");
    const cleanUrl = optimizeProductImageUrl(rawUrl);
    const safeUrl = assertSafeExternalImageUrl(cleanUrl);

    const res = await fetch(safeUrl.toString(), {
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/jpeg,image/png,*/*;q=0.8",
      },
    });

    // Re-check final redirected URL against SSRF blocklist
    if (res.url) {
      assertSafeExternalImageUrl(res.url);
    }

    if (!res.ok) {
      throw new Error(`Failed to download image from external source (status: ${res.status})`);
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase().split(";")[0]?.trim() || "";
    const allowedMimeTypes = new Set([
      "image/png",
      "image/jpeg",
      "image/jpg",
      "image/webp",
      "image/gif",
      "image/avif",
    ]);
    if (!allowedMimeTypes.has(contentType)) {
      throw new Error(`Unsupported external file type: ${contentType || "unknown"}`);
    }

    const contentLengthHeader = Number(res.headers.get("content-length") || "0");
    const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
    if (contentLengthHeader > MAX_BYTES) {
      throw new Error("External image exceeds 10 MB size limit");
    }

    const buffer = await res.arrayBuffer();
    if (!buffer || buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
      throw new Error("Invalid external image payload size");
    }

    const fileExt = contentType.includes("png")
      ? "png"
      : contentType.includes("webp")
      ? "webp"
      : contentType.includes("gif")
      ? "gif"
      : "jpg";
    const fileName = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${fileExt}`;
    const filePath = `products/${fileName}`;

    const { error: uploadError } = await adminAuth.supabase.storage
      .from("product-images")
      .upload(filePath, Buffer.from(buffer), {
        contentType,
        cacheControl: "31536000",
        upsert: true,
      });

    if (uploadError) {
      throw new Error(`Storage upload error: ${uploadError.message}`);
    }

    const { data: pubData } = adminAuth.supabase.storage.from("product-images").getPublicUrl(filePath);
    return pubData.publicUrl;
  });

/**
 * Standard HTTP REST Route Handler for /api/search/images?q=...
 * Restricted to authenticated Store Admins (same-origin, no wildcard CORS).
 */
export async function handleWebImageSearchRoute(request: Request): Promise<Response> {
  const jsonHeaders = {
    "Content-Type": "application/json",
  };

  if (request.method !== "GET") {
    return new Response(
      JSON.stringify({ success: false, total: 0, results: [], error: "Method not allowed" }),
      { status: 405, headers: jsonHeaders },
    );
  }

  try {
    const { verifyAdminRequest } = await import("../integrations/supabase/auth-middleware");
    const adminAuth = await verifyAdminRequest(request);
    if (!adminAuth.isAdmin) {
      return new Response(
        JSON.stringify({
          success: false,
          total: 0,
          results: [],
          error: "Admin authentication required",
        }),
        { status: 401, headers: jsonHeaders },
      );
    }

    const url = new URL(request.url);
    const query = (url.searchParams.get("q") || "").trim().slice(0, 120);

    if (!query) {
      return new Response(JSON.stringify({ success: true, total: 0, results: [] }), {
        headers: jsonHeaders,
      });
    }

    const results = await executeServerImageSearch(query);

    return new Response(
      JSON.stringify({
        success: true,
        total: results.length,
        results,
      }),
      {
        headers: jsonHeaders,
      },
    );
  } catch (err) {
    console.error("[Server Image Search] Fatal error:", err);
    return new Response(
      JSON.stringify({ success: false, total: 0, results: [], error: "Image search failed" }),
      {
        headers: jsonHeaders,
        status: 500,
      },
    );
  }
}
