import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, useEffect, useRef } from "react";
import { useLenis } from "@/components/providers/SmoothScrollProvider";
import { markImageLoaded } from "@/lib/image-cache";
import { SlidersHorizontal, X, ArrowUpDown, Search, Filter, Sparkles, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { searchSemanticKiranaQuery } from "@/lib/gemini-admin";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ProductCard, ProductCardSkeleton } from "@/components/ProductCard";
import { useLanguage } from "@/lib/i18n";
import { getCategoryThumbnail } from "@/lib/product-images";
import {
  categoriesQuery,
  cheapestVariant,
  productsQuery,
  totalStock,
  settingsQuery,
} from "@/lib/queries";
import { getCategoryHeadings, type CategoryHeading } from "@/lib/category-headings";
import { SITE_URL } from "@/lib/site-config";
import { getBreadcrumbSchema, LOCAL_GEO_META, PUBLIC_ROBOTS_META } from "@/lib/seo";

type ShopSearch = {
  q?: string | undefined;
  category?: string | undefined;
  subcategory?: string | undefined;
  sort?: ("relevance" | "price-asc" | "price-desc" | "discount" | "popular") | undefined;
  min?: number | undefined;
  max?: number | undefined;
  instock?: boolean | undefined;
};

export const Route = createFileRoute("/shop")({
  validateSearch: (search: Record<string, unknown>): ShopSearch => ({
    q: typeof search["q"] === "string" ? search["q"] : undefined,
    category: typeof search["category"] === "string" ? search["category"] : undefined,
    subcategory: typeof search["subcategory"] === "string" ? search["subcategory"] : undefined,
    sort: (["price-asc", "price-desc", "discount", "popular", "relevance"] as const).includes(
      search["sort"] as never,
    )
      ? (search["sort"] as ShopSearch["sort"])
      : undefined,
    min: typeof search["min"] === "number" ? search["min"] : undefined,
    max: typeof search["max"] === "number" ? search["max"] : undefined,
    instock: search["instock"] === true || search["instock"] === "true" ? true : undefined,
  }),
  staleTime: 1000 * 60,
  loader: async ({ context }) => {
    if (typeof window === "undefined") {
      await Promise.allSettled([
        context.queryClient.ensureQueryData(categoriesQuery),
        context.queryClient.ensureQueryData(productsQuery()),
        context.queryClient.ensureQueryData(settingsQuery),
      ]);
    }
  },
  head: () => ({
    links: [{ rel: "canonical", href: `${SITE_URL}/shop` }],
    meta: [
      { title: "किराना कैटलॉग एवं दैनिक राशन | Arun Gopal Traders Maharajganj" },
      {
        name: "description",
        content:
          "दुकान का पूरा किराना सामान: आटा, चावल, दाल, तेल, मसाले, पूजा सामग्री व घरेलू उत्पाद। लाइव रेट व स्टॉक देखें — रामनगर चौराहा, महराजगंज।",
      },
      ...PUBLIC_ROBOTS_META,
      ...LOCAL_GEO_META,
      { property: "og:site_name", content: "अरुण गोपाल ट्रेडर्स — Arun Gopal Traders" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE_URL}/shop` },
      { property: "og:title", content: "किराना कैटलॉग एवं दैनिक राशन | Arun Gopal Traders" },
      {
        property: "og:description",
        content: "सर्च करें, फ़िल्टर करें और घर बैठे शुद्ध राशन मंगाएं। रामनगर, महराजगंज।",
      },
      {
        property: "og:image",
        content:
          "https://rvpskkgrobztgcfznawl.supabase.co/storage/v1/object/public/product-images/og/agt-og-banner.jpg",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "किराना कैटलॉग एवं दैनिक राशन | Arun Gopal Traders" },
      {
        name: "twitter:description",
        content: "सर्च करें, फ़िल्टर करें और घर बैठे शुद्ध राशन मंगाएं। रामनगर, महराजगंज।",
      },
      {
        name: "twitter:image",
        content:
          "https://rvpskkgrobztgcfznawl.supabase.co/storage/v1/object/public/product-images/og/agt-og-banner.jpg",
      },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              "@id": `${SITE_URL}/shop#collection`,
              name: "Grocery & Provisions Catalogue — Arun Gopal Traders",
              description: "Browse the full grocery and daily essentials catalogue in Maharajganj.",
              url: `${SITE_URL}/shop`,
            },
            getBreadcrumbSchema([
              { name: "Home", url: "/" },
              { name: "Shop", url: "/shop" },
            ]),
          ],
        }),
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <div className="container-page py-16 text-center">
      <div className="mx-auto max-w-md space-y-4 rounded-3xl border border-[#E8E4DA] bg-white p-8 shadow-xs">
        <h2 className="font-sans text-xl font-bold text-[#1F2924]">
          Unable to load shop catalogue
        </h2>
        <p className="text-xs text-[#3D4C44]">
          Please check your network connection and try again.
        </p>
        <Button onClick={() => reset()} className="rounded-xl bg-[#145A45] text-white">
          Retry Loading
        </Button>
      </div>
    </div>
  ),
  component: Shop,
});

const LEGACY_CATEGORY_REDIRECTS: Record<string, string> = {
  "pet-supplies": "dhoop-batti",
  "kitchen-essentials": "bathroom-cleaning",
  stationery: "agarbatti",
  "pots-cceaners": "pots-cleaners",
  "flour-atta": "atta-flour",
  "atta-flour-grains": "atta-flour",
  "rice-grains": "rice",
  "salt-sugar-jaggery": "salt-sugar",
  "sugar-salt": "salt-sugar",
  "cleaning-supplies": "household-cleaning",
  "snacks-namkeen": "namkeen-snacks",
  "puja-samagri": "dhoop-batti",
  "pooja-items": "dhoop-batti",
};

function RailCategoryThumbnail({
  category,
  name,
}: {
  category: { slug?: string; name?: string; image_url?: string | null };
  name: string;
}) {
  const src = getCategoryThumbnail(category);

  return (
    <img
      src={src}
      alt={name}
      width={56}
      height={56}
      loading="eager"
      decoding="async"
      onLoad={() => {
        markImageLoaded(src);
      }}
      onError={(e) => {
        e.currentTarget.src = "/agt-icon.png";
      }}
      className="size-full object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.10)] opacity-100"
    />
  );
}

function Shop() {
  const { lenis } = useLenis();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/shop" });
  const { data: settings } = useQuery(settingsQuery);
  const { data: categories } = useQuery(categoriesQuery);
  const { data: products, isLoading } = useQuery(productsQuery());
  const { lang, t, getCategoryName, getProductName } = useLanguage();
  const [term, setTerm] = useState(search.q ?? "");
  const [isAiSearching, setIsAiSearching] = useState(false);
  const [semanticProductIds, setSemanticProductIds] = useState<string[] | null>(null);
  const [semanticReason, setSemanticReason] = useState<string | null>(null);
  const categoryRailRef = useRef<HTMLElement | null>(null);
  const shopBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = shopBarRef.current;
    if (!el || typeof window === "undefined") return;
    const syncBarHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty("--agt-shop-bar-h", `${h}px`);
      }
    };
    syncBarHeight();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(syncBarHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Smoothly center the active category inside the left rail (scrolling only the rail, never the window)
  useEffect(() => {
    const rail = categoryRailRef.current;
    if (!rail || !search.category) return;
    const scrollRail = () => {
      const activeBtn = rail.querySelector<HTMLElement>("[data-active-cat='true']");
      if (!activeBtn) return;
      const targetTop = Math.max(
        0,
        activeBtn.offsetTop - rail.clientHeight / 2 + activeBtn.offsetHeight / 2,
      );
      rail.scrollTo({ top: targetTop, behavior: "smooth" });
    };
    const raf = requestAnimationFrame(scrollRail);
    const timer = setTimeout(scrollRail, 120);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [search.category, categories]);

  // Progressive Batching for Ultra-Fast Initial Render (16 items first, auto-expand on scroll)
  const [displayLimit, setDisplayLimit] = useState(16);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDisplayLimit(16);
  }, [
    search.category,
    search.subcategory,
    search.q,
    search.sort,
    search.min,
    search.max,
    search.instock,
  ]);

  // Auto-redirect legacy mismatched slugs only when not an active category slug
  useEffect(() => {
    if (
      search.category &&
      categories &&
      categories.length > 0 &&
      !categories.some((c) => c.slug === search.category) &&
      LEGACY_CATEGORY_REDIRECTS[search.category]
    ) {
      const target = LEGACY_CATEGORY_REDIRECTS[search.category];
      void navigate({
        search: (prev) => ({ ...prev, category: target }),
        replace: true,
      });
    }
  }, [search.category, categories, navigate]);

  // Dynamic Headings & Database Categories (synchronized with Homepage & Supabase store_settings)
  const [headings, setHeadings] = useState<CategoryHeading[]>(() =>
    getCategoryHeadings(settings?.category_headings as CategoryHeading[] | undefined),
  );

  useEffect(() => {
    if (
      settings?.category_headings &&
      Array.isArray(settings.category_headings) &&
      settings.category_headings.length > 0
    ) {
      setHeadings(getCategoryHeadings(settings.category_headings as CategoryHeading[]));
    }
  }, [settings?.category_headings]);

  useEffect(() => {
    const handleUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<CategoryHeading[]>;
      if (
        customEvent.detail &&
        Array.isArray(customEvent.detail) &&
        customEvent.detail.length > 0
      ) {
        setHeadings(customEvent.detail);
      } else {
        setHeadings(getCategoryHeadings());
      }
    };
    window.addEventListener("agt:headings-updated", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("agt:headings-updated", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  const allCategories = useMemo(() => categories ?? [], [categories]);
  const allProducts = useMemo(() => products ?? [], [products]);

  const parentCategories = useMemo(
    () => allCategories.filter((c) => !c.parent_id),
    [allCategories],
  );
  const allAssignedSlugs = useMemo(() => new Set(headings.flatMap((h) => h.slugs)), [headings]);
  const uncategorizedCategories = useMemo(
    () => parentCategories.filter((c) => !allAssignedSlugs.has(c.slug)),
    [parentCategories, allAssignedSlugs],
  );

  // Group categories exactly matching the homepage configuration
  const groupedCategories = useMemo(() => {
    const groups: { heading: CategoryHeading; items: typeof parentCategories }[] = [];
    for (const h of headings) {
      const items = parentCategories
        .filter((c) => h.slugs.includes(c.slug))
        .sort((a, b) => h.slugs.indexOf(a.slug) - h.slugs.indexOf(b.slug));
      if (items.length > 0) {
        groups.push({ heading: h, items });
      }
    }
    if (uncategorizedCategories.length > 0) {
      groups.push({
        heading: {
          id: "other",
          title_hi: "अन्य श्रेणियाँ",
          title_en: "Other Categories",
          icon: "📦",
          sort_order: 999,
          slugs: uncategorizedCategories.map((c) => c.slug),
        },
        items: uncategorizedCategories,
      });
    }
    return groups;
  }, [headings, parentCategories, uncategorizedCategories]);

  // Flattened ordered categories in exact homepage order
  const orderedCategories = useMemo(() => {
    return groupedCategories.flatMap((g) => g.items);
  }, [groupedCategories]);

  const activeCategory = useMemo(() => {
    const raw = search.category;
    if (!raw) return undefined;
    const direct = allCategories.find((c) => c.slug === raw || c.id === raw);
    if (direct) return direct;
    const target = LEGACY_CATEGORY_REDIRECTS[raw];
    if (!target) return undefined;
    return allCategories.find((c) => c.slug === target || c.id === target);
  }, [allCategories, search.category]);

  const subs = useMemo(
    () =>
      allCategories.filter(
        (c) =>
          c.parent_id &&
          (c.parent_id === activeCategory?.id || c.parent_id === activeCategory?.slug),
      ),
    [allCategories, activeCategory],
  );

  function update(patch: Partial<ShopSearch>) {
    setSemanticProductIds(null);
    setSemanticReason(null);
    void navigate({ search: (prev) => ({ ...prev, ...patch }) });
  }

  async function handleAiSemanticSearch() {
    const q = (search.q ?? term).trim();
    if (!q) return;
    setIsAiSearching(true);
    try {
      const res = await searchSemanticKiranaQuery({
        query: q,
        availableProducts: allProducts,
      });
      if (res.success && res.matchedProductIds.length > 0) {
        setSemanticProductIds(res.matchedProductIds);
        setSemanticReason(res.reason || null);
        toast.success(`✨ AI ने "${q}" से जुड़े जरूरी सामान ढूंढ निकाले!`);
      } else {
        toast.info(`AI को "${q}" के लिए कोई विशेष सामान नहीं मिला।`);
      }
    } catch {
      toast.error("AI किराना खोज में समस्या आई।");
    } finally {
      setIsAiSearching(false);
    }
  }

  const results = useMemo(() => {
    if (semanticProductIds && semanticProductIds.length > 0) {
      return allProducts.filter((p) => semanticProductIds.includes(p.id));
    }

    let list = allProducts;
    const catId = activeCategory?.id;
    const catSlug = activeCategory?.slug;
    const subCategory = allCategories.find((c) => c.slug === search.subcategory);
    const subId = subCategory?.id;
    const subSlug = subCategory?.slug;

    if (activeCategory) {
      list = list.filter(
        (p) =>
          p.category_id === catId ||
          p.category_id === catSlug ||
          (catSlug && p.tags?.includes(catSlug)),
      );
    }
    if (subCategory) {
      list = list.filter(
        (p) =>
          p.subcategory_id === subId ||
          p.subcategory_id === subSlug ||
          (subSlug && p.tags?.includes(subSlug)),
      );
    }

    const q = (search.q ?? "").trim().toLowerCase();
    if (q) {
      list = list.filter((p) => {
        const hindiName = getProductName(p);
        const englishName = p.name_en || p.name;
        const brand = p.brand ?? "";
        const desc = p.description ?? "";
        const descHi = p.description_hi ?? "";
        const descEn = p.description_en ?? "";
        const tags = p.tags ?? [];
        return [p.name, englishName, p.name_hi, hindiName, brand, desc, descHi, descEn, ...tags]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q);
      });
    }
    if (search.instock) list = list.filter((p) => totalStock(p) > 0);
    if (search.min != null)
      list = list.filter((p) => Number(cheapestVariant(p)?.price ?? 0) >= search.min!);
    if (search.max != null)
      list = list.filter((p) => Number(cheapestVariant(p)?.price ?? 0) <= search.max!);

    const price = (p: (typeof list)[number]) => Number(cheapestVariant(p)?.price ?? 0);
    const disc = (p: (typeof list)[number]) => {
      const v = cheapestVariant(p);
      if (!v || !v.mrp) return 0;
      return (Number(v.mrp) - Number(v.price)) / Number(v.mrp);
    };
    const sorted = [...list];
    if (search.sort === "price-asc") sorted.sort((a, b) => price(a) - price(b));
    else if (search.sort === "price-desc") sorted.sort((a, b) => price(b) - price(a));
    else if (search.sort === "discount") sorted.sort((a, b) => disc(b) - disc(a));
    else if (search.sort === "popular") sorted.sort((a, b) => b.sold_count - a.sold_count);
    return sorted;
  }, [allProducts, allCategories, activeCategory, search, getProductName, semanticProductIds]);

  const visibleResults = useMemo(() => {
    return results.slice(0, displayLimit);
  }, [results, displayLimit]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setDisplayLimit((prev) => {
            if (prev < results.length) {
              return Math.min(prev + 16, results.length);
            }
            return prev;
          });
        }
      },
      { rootMargin: "600px 0px" },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [results.length]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products ?? []) {
      if (p.category_id) {
        map.set(p.category_id, (map.get(p.category_id) ?? 0) + 1);
      }
    }
    return map;
  }, [products]);

  const priceAndStockFilters = (
    <div className="space-y-4">
      {/* Quick Price Presets */}
      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#3D4C44]">
          {lang === "hi" ? "झटपट कीमत फ़िल्टर" : "Quick Budget"}
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: lang === "hi" ? "₹50 तक" : "Under ₹50", min: undefined, max: 50 },
            { label: lang === "hi" ? "₹50 – ₹200" : "₹50 – ₹200", min: 50, max: 200 },
            { label: lang === "hi" ? "₹200 – ₹500" : "₹200 – ₹500", min: 200, max: 500 },
            { label: lang === "hi" ? "₹500+" : "Above ₹500", min: 500, max: undefined },
          ].map((preset) => {
            const isActive = search.min === preset.min && search.max === preset.max;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  update({
                    min: isActive ? undefined : preset.min,
                    max: isActive ? undefined : preset.max,
                  })
                }
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? "bg-[#145A45] text-white border-[#145A45] shadow-2xs"
                    : "bg-white text-[#16201A] border-[#E4DFD5] hover:border-[#145A45]/40 hover:bg-[#F3F8F5]"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Price Range */}
      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#3D4C44]">
          {t.priceRangeLabel}
        </h3>
        <div className="flex items-center gap-2">
          <Input
            id="shop-min-price"
            name="min_price"
            type="number"
            inputMode="numeric"
            placeholder={t.minPricePlaceholder}
            value={search.min ?? ""}
            onChange={(e) => update({ min: e.target.value ? Number(e.target.value) : undefined })}
            className="rounded-lg text-xs border-[#E4DFD5] bg-white h-8 shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)]"
          />
          <span className="text-[#3D4C44]">–</span>
          <Input
            id="shop-max-price"
            name="max_price"
            type="number"
            inputMode="numeric"
            placeholder={t.maxPricePlaceholder}
            value={search.max ?? ""}
            onChange={(e) => update({ max: e.target.value ? Number(e.target.value) : undefined })}
            className="rounded-lg text-xs border-[#E4DFD5] bg-white h-8 shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)]"
          />
        </div>
      </div>

      {/* In Stock Only */}
      <div className="flex items-center gap-2">
        <Checkbox
          id="instock"
          checked={!!search.instock}
          onCheckedChange={(v) => update({ instock: v ? true : undefined })}
        />
        <Label htmlFor="instock" className="text-xs font-semibold text-[#16201A]">
          {t.inStockOnlyLabel}
        </Label>
      </div>

      <Button
        variant="outline"
        size="sm"
        className="w-full rounded-lg text-xs border-[#E4DFD5] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03),inset_0_1px_0_rgba(255,255,255,1)] hover:bg-[#FAF8F2]"
        onClick={() => void navigate({ search: {} })}
      >
        {t.clearAllFiltersBtn}
      </Button>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] overflow-x-clip">
      <div className="container-page px-2 sm:px-4 lg:px-6 py-4 sm:py-7 pb-32 sm:pb-36">
        {/* Top Header Row — Locked cleanly below measured sticky header (`z-30` always above cards) */}
        <div
          ref={shopBarRef}
          style={{ top: "var(--agt-header-h, 126px)" }}
          className="sticky z-30 bg-white/95 backdrop-blur-md border-b border-[rgba(20,90,69,0.12)] py-2 sm:py-2.5 -mx-2 sm:-mx-4 lg:-mx-6 px-2 sm:px-4 lg:px-6 shadow-[0_2px_8px_-2px_rgba(20,90,69,0.05)] transition-all"
        >
          {/* Tier 1: Title & Desktop Filter/Sort */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-sans text-base sm:text-lg lg:text-xl font-bold text-[#16201A] truncate tracking-normal leading-snug py-0.5">
                  {search.q
                    ? `${lang === "hi" ? "खोज:" : "Search:"} “${search.q}”`
                    : activeCategory
                      ? getCategoryName(activeCategory)
                      : t.allGroceries}
                </h1>
                {search.q && (
                  <button
                    type="button"
                    onClick={() => update({ q: undefined })}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#DC2626] bg-red-50 hover:bg-red-100 border border-red-200 px-2 py-0.5 rounded-lg shadow-2xs transition-colors cursor-pointer"
                    title={lang === "hi" ? "खोज हटाएं" : "Clear search"}
                  >
                    <span>{lang === "hi" ? "हटाएं" : "Clear"}</span>
                    <X className="size-3" />
                  </button>
                )}
              </div>
              <p className="text-xs text-[#526058]">
                {lang === "hi"
                  ? results.length === 1
                    ? "कुल 1 सामान उपलब्ध है"
                    : `कुल ${results.length} सामान उपलब्ध हैं`
                  : `Showing ${results.length} ${results.length === 1 ? "item" : "items"}`}
              </p>
            </div>

            {/* Desktop Only Sort and Filters */}
            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <Sheet>
                <SheetTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-lg text-xs font-semibold border-[#E4DFD5] text-[#0F4A38] bg-white shadow-2xs h-8.5 px-3 inline-flex items-center hover:bg-[#FAF8F2] cursor-pointer"
                  >
                    <Filter className="mr-1.5 size-3.5 text-[#145A45]" /> {t.filterBtn}
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-72 p-5 bg-[#FAF8F2]">
                  <SheetHeader className="mb-4 pr-10 text-left">
                    <SheetTitle className="text-base font-bold text-[#0F4A38]">
                      {t.filterCatalogueTitle}
                    </SheetTitle>
                  </SheetHeader>
                  {priceAndStockFilters}
                </SheetContent>
              </Sheet>

              {(() => {
                const sortVal = search.sort ?? "relevance";
                const sortLabel =
                  sortVal === "price-asc"
                    ? t.sortPriceLowToHigh
                    : sortVal === "price-desc"
                      ? t.sortPriceHighToLow
                      : sortVal === "discount"
                        ? t.sortHighestDiscount
                        : sortVal === "popular"
                          ? t.sortBestSelling
                          : t.sortRelevance;
                return (
                  <Select
                    name="shop_sort_desktop"
                    value={sortVal}
                    onValueChange={(v) => update({ sort: v as ShopSearch["sort"] })}
                  >
                    <SelectTrigger className="h-8.5 min-w-[170px] rounded-lg border-[#E4DFD5] bg-white text-xs font-semibold text-[#16201A] shadow-2xs">
                      <ArrowUpDown className="mr-1.5 size-3.5 text-[#145A45] shrink-0" />
                      <SelectValue placeholder="Sort by">{sortLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="relevance">{t.sortRelevance}</SelectItem>
                      <SelectItem value="price-asc">{t.sortPriceLowToHigh}</SelectItem>
                      <SelectItem value="price-desc">{t.sortPriceHighToLow}</SelectItem>
                      <SelectItem value="discount">{t.sortHighestDiscount}</SelectItem>
                      <SelectItem value="popular">{t.sortBestSelling}</SelectItem>
                    </SelectContent>
                  </Select>
                );
              })()}
            </div>
          </div>

          {/* Tier 2: Dedicated Mobile Controls Strip (< sm) with strict min-w-0 fit */}
          <div className="mt-2 flex items-center gap-2 sm:hidden pt-2 border-t border-[rgba(20,90,69,0.08)]">
            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 min-w-0 h-8.5 rounded-xl border-[#E4DFD5] text-[#0F4A38] bg-white text-xs font-bold shadow-2xs gap-1.5 justify-center cursor-pointer active:scale-98"
                >
                  <Filter className="size-3.5 text-[#145A45] shrink-0" />
                  <span className="truncate">{t.filterBtn}</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-5 bg-[#FAF8F2]">
                <SheetHeader className="mb-4 pr-10 text-left">
                  <SheetTitle className="text-base font-bold text-[#0F4A38]">
                    {t.filterCatalogueTitle}
                  </SheetTitle>
                </SheetHeader>
                {priceAndStockFilters}
              </SheetContent>
            </Sheet>

            {(() => {
              const sortVal = search.sort ?? "relevance";
              const sortLabel =
                sortVal === "price-asc"
                  ? t.sortPriceLowToHigh
                  : sortVal === "price-desc"
                    ? t.sortPriceHighToLow
                    : sortVal === "discount"
                      ? t.sortHighestDiscount
                      : sortVal === "popular"
                        ? t.sortBestSelling
                        : t.sortRelevance;
              return (
                <Select
                  name="shop_sort_mobile"
                  value={sortVal}
                  onValueChange={(v) => update({ sort: v as ShopSearch["sort"] })}
                >
                  <SelectTrigger className="flex-1 min-w-0 h-8.5 rounded-xl border-[#E4DFD5] bg-white text-xs font-bold text-[#16201A] shadow-2xs gap-1 justify-between px-2.5">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <ArrowUpDown className="size-3.5 text-[#145A45] shrink-0" />
                      <SelectValue placeholder="Sort by">{sortLabel}</SelectValue>
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="relevance">{t.sortRelevance}</SelectItem>
                    <SelectItem value="price-asc">{t.sortPriceLowToHigh}</SelectItem>
                    <SelectItem value="price-desc">{t.sortPriceHighToLow}</SelectItem>
                    <SelectItem value="discount">{t.sortHighestDiscount}</SelectItem>
                    <SelectItem value="popular">{t.sortBestSelling}</SelectItem>
                  </SelectContent>
                </Select>
              );
            })()}
          </div>
        </div>

        {/* Main Layout: Unified Blinkit Category Rail + Products Feed */}
        <div className="mt-2 sm:mt-3 flex flex-row items-start gap-2 sm:gap-3.5 lg:gap-5 w-full min-w-0">
          {/* Category Left Rail (Dynamic sticky offset below header + shop bar; desktop group labels + counts) */}
          <aside
            ref={categoryRailRef}
            data-lenis-prevent
            style={{
              top: "calc(var(--agt-header-h, 126px) + var(--agt-shop-bar-h, 72px) + 8px)",
              maxHeight: "calc(100dvh - var(--agt-header-h, 126px) - var(--agt-shop-bar-h, 72px) - 24px)",
            }}
            className="w-[72px] sm:w-[98px] lg:w-[136px] xl:w-[152px] shrink-0 bg-white -ml-2 sm:-ml-4 lg:ml-0 border-r lg:border lg:rounded-2xl border-[rgba(20,90,69,0.10)] py-2 sm:py-3 pb-24 sm:pb-10 px-1 sm:px-1.5 sticky self-start z-20 overflow-y-auto category-nav-scrollbar space-y-1.5 sm:space-y-2 select-none shadow-[0_2px_10px_-3px_rgba(20,90,69,0.05)]"
          >
            {/* All Categories Button */}
            <button
              type="button"
              data-active-cat={!search.category ? "true" : undefined}
              onClick={() => {
                update({ category: undefined, subcategory: undefined });
                if (lenis) {
                  lenis.scrollTo(0, { immediate: true });
                } else {
                  window.scrollTo(0, 0);
                }
              }}
              className={`group relative flex flex-col items-center justify-center py-2 sm:py-2.5 px-1 w-full rounded-xl transition-all cursor-pointer select-none ${
                !search.category ? "bg-[#F0F9F3]" : "bg-transparent hover:bg-black/[0.02]"
              }`}
            >
              {!search.category && (
                <span className="absolute right-0 top-2 bottom-2 w-[3.5px] bg-[#145A45] rounded-l-full" />
              )}
              <div
                className={`relative w-13 h-13 sm:w-15 sm:h-15 lg:w-[66px] lg:h-[66px] rounded-[14px] p-1.5 flex items-center justify-center transition-all duration-200 shrink-0 group-hover:scale-105 ${!search.category
                  ? "bg-gradient-to-b from-[#E7F8EE] via-[#D5F0E0] to-[#BEE6CD] border-2 border-[#1E7D50] shadow-[0_4px_12px_-2px_rgba(20,90,69,0.22),inset_0_1.5px_0_rgba(255,255,255,0.95),inset_0_-2px_0_rgba(16,78,60,0.18)] -translate-y-[1px]"
                  : "bg-gradient-to-b from-[#F2FAF5] via-[#E8F6ED] to-[#D5EFE0] border border-[#BEE7CE] shadow-[0_3px_8px_-2px_rgba(20,90,69,0.12),inset_0_1.5px_0_rgba(255,255,255,0.85),inset_0_-1.5px_0_rgba(20,90,69,0.08)] group-hover:border-[#98D8AF] group-hover:shadow-[0_5px_12px_-2px_rgba(20,90,69,0.18)]"
                  }`}
              >
                <img
                  src="/agt-icon.png"
                  alt="All"
                  loading="eager"
                  decoding="async"
                  className="size-full object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.10)]"
                />
                {allProducts.length > 0 && (
                  <span
                    className={`hidden lg:inline-flex items-center justify-center absolute -top-1 -right-1 min-w-4.5 h-4 px-1 rounded-full text-[9px] font-extrabold leading-none border ${
                      !search.category
                        ? "bg-[#145A45] text-white border-white shadow-2xs"
                        : "bg-white/95 text-[#35433B] border-[#CFE1D6]"
                    }`}
                  >
                    {allProducts.length}
                  </span>
                )}
              </div>
              <span
                className={`text-xs sm:text-[13px] font-semibold text-center line-clamp-2 leading-tight mt-1.5 break-words w-full px-0.5 tracking-tight transition-colors ${!search.category
                  ? "font-extrabold text-[#111827]"
                  : "font-bold text-[#35433B] group-hover:text-[#111827]"
                  }`}
              >
                {t.allCategoriesLabel}
              </span>
            </button>

            {/* Categories Grouped by Homepage Headings */}
            {groupedCategories.map((group, gIdx) => {
              const groupLabel =
                lang === "hi"
                  ? group.heading.title_hi
                  : group.heading.title_en || group.heading.title_hi;
              return (
                <div key={group.heading.id} className="space-y-1.5 sm:space-y-2">
                  {gIdx > 0 && (
                    <div className="w-8 sm:w-10 lg:w-full h-[1px] bg-[#E5EBE7] my-1.5 sm:my-2 mx-auto" />
                  )}
                  <p className="hidden lg:block px-1.5 pt-1 text-[10px] font-extrabold uppercase tracking-wider text-[#5A7065] truncate">
                    {groupLabel}
                  </p>
                  {group.items.map((c) => {
                    const isSelected = search.category === c.slug || search.category === c.id;
                    const count = categoryCounts.get(c.id) ?? 0;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        data-active-cat={isSelected ? "true" : undefined}
                        onClick={() => {
                          update({ category: c.slug, subcategory: undefined });
                          if (lenis) {
                            lenis.scrollTo(0, { immediate: true });
                          } else {
                            window.scrollTo(0, 0);
                          }
                        }}
                        className={`group relative flex flex-col items-center justify-center py-2 sm:py-2.5 px-1 w-full rounded-xl transition-all cursor-pointer select-none ${
                          isSelected ? "bg-[#F0F9F3]" : "bg-transparent hover:bg-black/[0.02]"
                        }`}
                      >
                        {isSelected && (
                          <span className="absolute right-0 top-2 bottom-2 w-[3.5px] bg-[#145A45] rounded-l-full" />
                        )}
                        <div
                          className={`relative w-13 h-13 sm:w-15 sm:h-15 lg:w-[66px] lg:h-[66px] rounded-[14px] p-1.5 flex items-center justify-center transition-all duration-200 shrink-0 group-hover:scale-105 ${isSelected
                            ? "bg-gradient-to-b from-[#E7F8EE] via-[#D5F0E0] to-[#BEE6CD] border-2 border-[#1E7D50] shadow-[0_4px_12px_-2px_rgba(20,90,69,0.22),inset_0_1.5px_0_rgba(255,255,255,0.95),inset_0_-2px_0_rgba(16,78,60,0.18)] -translate-y-[1px]"
                            : "bg-gradient-to-b from-[#F2FAF5] via-[#E8F6ED] to-[#D5EFE0] border border-[#BEE7CE] shadow-[0_3px_8px_-2px_rgba(20,90,69,0.12),inset_0_1.5px_0_rgba(255,255,255,0.85),inset_0_-1.5px_0_rgba(20,90,69,0.08)] group-hover:border-[#98D8AF] group-hover:shadow-[0_5px_12px_-2px_rgba(20,90,69,0.18)]"
                            }`}
                        >
                          <RailCategoryThumbnail category={c} name={getCategoryName(c)} />
                          {count > 0 && (
                            <span
                              className={`hidden lg:inline-flex items-center justify-center absolute -top-1 -right-1 min-w-4.5 h-4 px-1 rounded-full text-[9px] font-extrabold leading-none border ${
                                isSelected
                                  ? "bg-[#145A45] text-white border-white shadow-2xs"
                                  : "bg-white/95 text-[#35433B] border-[#CFE1D6]"
                              }`}
                            >
                              {count}
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-xs sm:text-[13px] font-semibold text-center line-clamp-2 leading-tight mt-1.5 break-words w-full px-0.5 tracking-tight transition-colors ${isSelected
                            ? "font-extrabold text-[#0B4635]"
                            : "font-medium text-[#46544D] group-hover:text-[#111827]"
                            }`}
                          title={getCategoryName(c)}
                        >
                          {getCategoryName(c)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </aside>

          {/* 3. Products Main Area (`isolate` ensures product card tags never escape above sticky top bar/rail) */}
          <main className="flex-1 min-w-0 w-full space-y-3 sm:space-y-4 isolate pt-0.5">
            {/* Subcategories Horizontal Scroll Row (Squircle rounded-[10px] chips matching design system - no rounded-full) */}
            {subs.length > 0 && (
              <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-0.5 w-full">
                <button
                  type="button"
                  onClick={() => update({ subcategory: undefined })}
                  className={`shrink-0 px-3.5 py-1.5 rounded-[10px] text-xs sm:text-[13px] font-bold transition-all cursor-pointer border ${!search.subcategory
                    ? "bg-[#145A45] border-[#145A45] text-white shadow-xs"
                    : "bg-[#EFF8F3] border-[#C5E7D2] text-[#1C3A2B] hover:bg-[#E2F4EA]"
                    }`}
                >
                  {lang === "hi" ? "सभी प्रकार" : "All Types"}
                </button>
                {subs.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      update({ subcategory: search.subcategory === s.slug ? undefined : s.slug })
                    }
                    className={`shrink-0 px-3.5 py-1.5 rounded-[10px] text-xs sm:text-[13px] font-bold transition-all cursor-pointer border ${search.subcategory === s.slug
                      ? "bg-[#145A45] border-[#145A45] text-white shadow-xs"
                      : "bg-[#EFF8F3] border-[#C5E7D2] text-[#1C3A2B] hover:bg-[#E2F4EA]"
                      }`}
                  >
                    {getCategoryName(s)}
                  </button>
                ))}
              </div>
            )}
            {/* Semantic Search Explainer Banner */}
            {semanticReason && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-3.5 flex items-center justify-between gap-3 text-xs text-emerald-950 shadow-2xs mb-4">
                <div className="flex items-center gap-2">
                  <span className="size-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Sparkles className="size-3.5" />
                  </span>
                  <span>
                    <strong>✨ AI किराना खोज:</strong> {semanticReason}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSemanticProductIds(null);
                    setSemanticReason(null);
                  }}
                  className="text-[11px] font-bold text-emerald-800 hover:underline shrink-0 bg-emerald-100 px-2 py-1 rounded-md"
                >
                  सामान्य कैटलॉग देखें ✕
                </button>
              </div>
            )}

            {isLoading && allProducts.length === 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 lg:gap-4">
                {Array.from({ length: 10 }).map((_, i) => (
                  <ProductCardSkeleton key={i} />
                ))}
              </div>
            ) : results.length === 0 ? (
              <div className="card-base p-8 sm:p-12 text-center bg-white border border-[rgba(20,90,69,0.12)] shadow-[0_4px_16px_-4px_rgba(20,90,69,0.06),inset_0_1px_0_rgba(255,255,255,1)] space-y-3">
                <p className="font-sans text-base font-bold text-[#16201A]">
                  {t.noProductsFoundTitle}
                </p>
                <p className="text-xs text-[#3D4C44]">
                  {search.q
                    ? `"${search.q}" नाम से कोई सीधा प्रोडक्ट नहीं मिला।`
                    : t.noProductsFoundDesc}
                </p>

                <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                  {search.q && (
                    <Button
                      type="button"
                      disabled={isAiSearching}
                      onClick={handleAiSemanticSearch}
                      className="rounded-xl text-xs bg-gradient-to-r from-[#145A45] to-[#1F7A5E] text-white hover:opacity-95 shadow-xs gap-1.5 h-10 px-5 font-bold"
                    >
                      {isAiSearching ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin" /> AI किराना खोज कर रहा है...
                        </>
                      ) : (
                        <>
                          <Sparkles className="size-3.5 text-amber-300" /> ✨ AI से ढूंढें: "
                          {search.q}" की सामग्री
                        </>
                      )}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl text-xs border-[#E4DFD5] bg-white text-[#0F4A38] shadow-[0_1px_2px_rgba(0,0,0,0.03)] h-10 px-4"
                    onClick={() => {
                      setSemanticProductIds(null);
                      setSemanticReason(null);
                      void navigate({ search: {} });
                    }}
                  >
                    {t.resetFiltersBtn}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 lg:gap-4">
                  {visibleResults.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
                {visibleResults.length < results.length && (
                  <div
                    ref={sentinelRef}
                    className="h-10 w-full flex items-center justify-center py-4"
                  >
                    <div className="size-5 border-2 border-[#145A45] border-t-transparent rounded-full animate-spin opacity-50" />
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
