import type { Product, ProductImage, ProductImageType } from "./queries";

/**
 * Universal Crisp SVG Placeholder for Grocery Products
 * Self-contained Data-URI: 0 network requests, 0 404 errors, renders flawlessly anywhere.
 */
export const DEFAULT_PRODUCT_PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200' width='200' height='200'%3E%3Crect width='200' height='200' fill='%23FAF8F5'/%3E%3Cpath d='M60 75 L140 75 L132 155 L68 155 Z' fill='%23EAE5D9' stroke='%23145A45' stroke-width='4' stroke-linejoin='round'/%3E%3Cpath d='M82 75 C82 50 118 50 118 75' fill='none' stroke='%23145A45' stroke-width='4' stroke-linecap='round'/%3E%3Ccircle cx='100' cy='112' r='14' fill='%23145A45' fill-opacity='0.15'/%3E%3Cpath d='M94 112 L106 112 M100 106 L100 118' stroke='%23145A45' stroke-width='3' stroke-linecap='round'/%3E%3Ctext x='100' y='178' text-anchor='middle' font-family='system-ui,-apple-system,sans-serif' font-size='12' font-weight='600' fill='%235A655F'%3Eकिराना सामान%3C/text%3E%3C/svg%3E";

const LEGACY_MISSING_IMAGES = ["/images/packaged.jpg", "/images/spices.jpg"];

function isLegacyMissingImage(url: string): boolean {
  return LEGACY_MISSING_IMAGES.some((legacy) => url.includes(legacy));
}

/**
 * Helper to append or update cache-busting version query parameter on dynamic image URLs.
 */
export function withImageVersion(url: string, updatedAt?: string | null): string {
  if (!url || !updatedAt) return url;
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;

  try {
    const timestamp = new Date(updatedAt).getTime();
    if (isNaN(timestamp)) return url;
    if (/([?&])v=[^&]*/.test(url)) {
      return url.replace(/([?&])v=[^&]*/, `$1v=${timestamp}`);
    }
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}v=${timestamp}`;
  } catch {
    return url;
  }
}

/**
 * Database-driven category thumbnail.
 * Returns the admin-uploaded category image or the clean store icon fallback.
 */
export function getCategoryThumbnail(category: {
  slug?: string;
  name?: string;
  image_url?: string | null;
  icon?: string | null;
}): string {
  const url = (category.image_url ?? "").trim();
  if (url.length > 0 && !isLegacyMissingImage(url)) {
    return url;
  }
  return "/agt-icon.png";
}

/**
 * Smart URL Optimizer: Converts external e-commerce thumbnail URLs into crystal-clear HD packaging photos.
 * - Blinkit/Grofers: w=120, w=180, etc. -> w=1000,q=90 or raw original
 * - BigBasket: resize/100x100 -> resize/1000x1000
 * - Zepto: tr:w-150 -> tr:w-1000
 * - JioMart: 150x150 -> 1200x1200
 */
export function optimizeProductImageUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const url = rawUrl.trim();
  if (!url) return "";

  // 1. Blinkit / Grofers CDN (Cloudflare Image Resizing)
  if (url.includes("cdn.grofers.com")) {
    if (url.includes("/cdn-cgi/image/")) {
      return url.replace(
        /\/cdn-cgi\/image\/[^/]+\//,
        "/cdn-cgi/image/f=auto,fit=scale-down,q=90,metadata=none,w=1000/"
      );
    }
  }

  // 2. BigBasket CDN
  if (url.includes("bbassets.com") || url.includes("bigbasket.com")) {
    return url.replace(/\/resize\/\d+x\d+\//, "/resize/1000x1000/");
  }

  // 3. Zepto CDN
  if (url.includes("zeptonow.com")) {
    return url.replace(/tr:w-\d+/, "tr:w-1000");
  }

  // 4. JioMart CDN
  if (url.includes("jiomart.com")) {
    return url.replace(/\/\d+x\d+\//, "/1200x1200/");
  }

  return url;
}

/**
 * Returns the verified product packaging image.
 * Uses explicit custom image_url (Uploaded Base64, Storage URL, External Web URL).
 * Falls back to clean SVG data placeholder if not set.
 */
export function getProductImage(product?: {
  slug?: string | null;
  name?: string | null;
  image_url?: string | null;
  category_id?: string | null;
  updated_at?: string | null;
}): string {
  if (!product) return DEFAULT_PRODUCT_PLACEHOLDER;

  // 1. Check if product has an explicit image_url
  if (
    product.image_url &&
    typeof product.image_url === "string" &&
    product.image_url.trim().length > 0 &&
    !isLegacyMissingImage(product.image_url)
  ) {
    const cleanUrl = optimizeProductImageUrl(product.image_url);
    if (
      cleanUrl.startsWith("data:image/") ||
      cleanUrl.startsWith("http://") ||
      cleanUrl.startsWith("https://") ||
      cleanUrl.startsWith("blob:") ||
      cleanUrl.startsWith("/")
    ) {
      return withImageVersion(cleanUrl, product.updated_at);
    }
  }

  return DEFAULT_PRODUCT_PLACEHOLDER;
}

/**
 * Returns a list of all images available for a product.
 * Properly parses database `images` (string[] or JSON strings) and relational `product_images`.
 */
export function getProductImages(product?: {
  slug?: string | null;
  name?: string | null;
  image_url?: string | null;
  category_id?: string | null;
  updated_at?: string | null;
  images?: (string | ProductImage)[] | null;
  product_images?: ProductImage[];
}): ProductImage[] {
  if (!product) return [];

  const primaryUrl = getProductImage(product);
  const result: ProductImage[] = [];

  // 1. Check if product has database images in `images` array (Supabase text[] or json[])
  if (Array.isArray(product.images) && product.images.length > 0) {
    product.images.forEach((item, idx) => {
      if (!item) return;

      // Case A: item is already a ProductImage object
      if (typeof item === "object" && "url" in item && item.url) {
        result.push({
          url: optimizeProductImageUrl(item.url),
          type: item.type || (idx === 0 ? "front" : idx === 1 ? "back" : "additional"),
          label: item.label || (idx === 0 ? "Front View" : idx === 1 ? "Back / Nutrition" : `Photo ${idx + 1}`),
          sort_order: typeof item.sort_order === "number" ? item.sort_order : idx,
        });
      }
      // Case B: item is a JSON string or plain URL string
      else if (typeof item === "string" && item.trim()) {
        const trimmed = item.trim();
        if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
          try {
            const parsed = JSON.parse(trimmed) as ProductImage;
            if (parsed && parsed.url) {
              result.push({
                url: optimizeProductImageUrl(parsed.url),
                type: parsed.type || (idx === 0 ? "front" : idx === 1 ? "back" : "additional"),
                label: parsed.label || (idx === 0 ? "Front View" : idx === 1 ? "Back / Nutrition" : `Photo ${idx + 1}`),
                sort_order: typeof parsed.sort_order === "number" ? parsed.sort_order : idx,
              });
              return;
            }
          } catch {
            // Fall back to plain URL string
          }
        }

        // Plain image URL string
        result.push({
          url: optimizeProductImageUrl(trimmed),
          type: idx === 0 ? "front" : idx === 1 ? "back" : "additional",
          label: idx === 0 ? "Front View" : idx === 1 ? "Back / Nutrition" : `Photo ${idx + 1}`,
          sort_order: idx,
        });
      }
    });
  }

  // 2. Check if product has database images in relational `product_images`
  if (result.length === 0 && Array.isArray(product.product_images) && product.product_images.length > 0) {
    return [...product.product_images]
      .map((img) => ({
        ...img,
        url: optimizeProductImageUrl(img.url),
      }))
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }

  // 3. If images were parsed from `product.images`, return them sorted
  if (result.length > 0) {
    return result.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }

  // 4. Fallback to primary image
  return [
    {
      url: primaryUrl,
      type: "front",
      label: "Front View",
      sort_order: 0,
    },
  ];
}

/**
 * Returns localized label for each image type (Front, Back, Detail, Additional).
 */
export function getImageTypeLabel(type: ProductImageType, lang: string = "en"): string {
  if (lang === "hi") {
    switch (type) {
      case "front":
        return "सामने का दृश्य";
      case "back":
        return "पीछे / पोषण विवरण";
      case "detail":
        return "बारीक दृश्य / सील";
      case "additional":
        return "अतिरिक्त तस्वीर";
      default:
        return "तस्वीर";
    }
  }

  switch (type) {
    case "front":
      return "Front View";
    case "back":
      return "Back & Nutrition";
    case "detail":
      return "Detail / Label";
    case "additional":
      return "Additional";
    default:
      return "Photo";
  }
}

/**
 * Returns a guaranteed raster image (JPG/PNG) suitable for WhatsApp, Facebook,
 * Twitter, and other OpenGraph link scrapers that do NOT render SVG graphics.
 */
export function getOpenGraphProductImage(product?: {
  slug?: string | null;
  name?: string | null;
  image_url?: string | null;
  category_id?: string | null;
}): string {
  if (!product) return "/agt-og-image.jpg";

  // If product has custom uploaded or web image that is NOT an SVG and not a raw base64 data URI
  if (
    product.image_url &&
    !product.image_url.toLowerCase().endsWith(".svg") &&
    !product.image_url.startsWith("data:") &&
    !isLegacyMissingImage(product.image_url)
  ) {
    return product.image_url;
  }

  return "/agt-og-image.jpg";
}
