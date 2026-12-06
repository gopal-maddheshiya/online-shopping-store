import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useEffect, useRef } from "react";
import {
  Phone,
  Search,
  ShoppingBag,
  User,
  MapPin,
  Clock,
  PhoneCall,
  Store,
  ChevronRight,
  ShieldCheck,
  X,
  Sparkles,
  Megaphone,
  Home,
  Package,
  HelpCircle,
  MessageCircle,
  Zap,
  Truck,
  Lock,
  Camera,
  Mic,
  ClipboardList,
  ArrowRight,
  LayoutGrid,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { useLanguage } from "@/lib/i18n";
import { settingsQuery, categoriesQuery, productsQuery, isOpenNow } from "@/lib/queries";
import { getCategoryThumbnail, getProductImage } from "@/lib/product-images";
import { telHref, inr, waHref } from "@/lib/format";
import { PhoneOrderModal } from "@/components/PhoneOrderModal";
import { RotatingSearchInput } from "@/components/layout/RotatingSearchInput";

export function Header() {
  const { data: settings } = useQuery(settingsQuery);
  const { user, profile } = useAuth();
  const { count: cartCount } = useCart();
  const { lang, setLang, t, formatStatus, getCategoryName, getProductName } = useLanguage();
  const navigate = useNavigate();
  const currentPath = useRouterState({ select: (s) => s.location.pathname });
  const currentSearchStr = useRouterState({ select: (s) => s.location.searchStr });
  const isCheckoutRoute = currentPath === "/checkout";

  const [term, setTerm] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const status = isOpenNow(settings);

  // Measure sticky <header> height dynamically so /shop bars and category rail never tuck beneath it
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof window === "undefined") return;
    const syncHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty("--agt-header-h", `${h}px`);
      }
    };
    syncHeight();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(syncHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isCheckoutRoute]);

  const handleAIMode = (mode: "photo" | "text" | "voice") => {
    if (typeof window !== "undefined") {
      if (window.location.pathname === "/") {
        window.dispatchEvent(new CustomEvent("open-smart-ration", { detail: { mode } }));
      } else {
        void navigate({ to: "/", search: { smartRation: mode } as never });
      }
    }
  };

  // Automatically dismiss suggestions & sync search input with URL ?q= across route/category transitions
  useEffect(() => {
    setShowSuggestions(false);
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(currentSearchStr);
    const urlQ = params.get("q");
    setTerm(urlQ ? urlQ : "");
  }, [currentPath, currentSearchStr]);

  // Dismiss suggestions on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowSuggestions(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const { data: categories = [] } = useQuery(categoriesQuery);
  const { data: products = [] } = useQuery(productsQuery());

  const normalizedTerm = term.trim().toLowerCase();

  const matchingCategories =
    normalizedTerm.length >= 2
      ? categories
          .filter((c) => {
            const localized = getCategoryName(c).toLowerCase();
            return (
              c.name.toLowerCase().includes(normalizedTerm) ||
              (c.name_hi && c.name_hi.toLowerCase().includes(normalizedTerm)) ||
              (c.name_en && c.name_en.toLowerCase().includes(normalizedTerm)) ||
              localized.includes(normalizedTerm) ||
              c.slug.toLowerCase().includes(normalizedTerm)
            );
          })
          .slice(0, 3)
      : [];

  const categoryById = new Map(categories.map((c) => [c.id, c]));

  const matchingProducts =
    normalizedTerm.length >= 2
      ? products
          .filter((p) => {
            const hName = getProductName(p).toLowerCase();
            const enName = (p.name_en || p.name).toLowerCase();
            const cat = p.category_id ? categoryById.get(p.category_id) : undefined;
            const catText = cat
              ? `${cat.name} ${cat.name_hi ?? ""} ${cat.name_en ?? ""} ${getCategoryName(cat)}`.toLowerCase()
              : "";
            return (
              p.name.toLowerCase().includes(normalizedTerm) ||
              enName.includes(normalizedTerm) ||
              hName.includes(normalizedTerm) ||
              (p.brand && p.brand.toLowerCase().includes(normalizedTerm)) ||
              (catText && catText.includes(normalizedTerm))
            );
          })
          .slice(0, 5)
      : [];

  function submitSearch(e?: React.FormEvent, customTerm?: string) {
    e?.preventDefault();
    setShowSuggestions(false);
    const q = (customTerm !== undefined ? customTerm : term).trim();
    void navigate({ to: "/shop", search: { q: q || undefined } as never });
  }

  const trendingSearches = [
    { hi: "बैल कोल्हू तेल", en: "Bail Kolhu Oil" },
    { hi: "गुड़ और चीनी", en: "Gud & Chini" },
    { hi: "चायपत्ती", en: "Chaypatti" },
    { hi: "बासमती चावल", en: "Basmati Chawal" },
    { hi: "बेसन व मैदा", en: "Besan & Maida" },
    { hi: "जीरा व मरीच", en: "Jira & Marich" },
    { hi: "खड़े मसाले", en: "Khade Masale" },
    { hi: "पिसे मसाले", en: "Pise Masale" },
    { hi: "नमकीन", en: "Namkeen" },
    { hi: "बिस्कुट", en: "Biscuits" },
    { hi: "चाउमीन", en: "Chowmein" },
    { hi: "चिप्स", en: "Chips" },
    { hi: "डिटर्जेंट", en: "Detergent" },
    { hi: "अमूल दूध", en: "Amul Doodh" },
  ];

  const storePhone = settings?.phone ?? "+91 6388354988";
  const cleanPhone = storePhone.replace(/\s+/g, "");
  const storeWhatsApp = settings?.whatsapp ?? "916388354988";
  const isDeliveryEnabled = Boolean(settings?.delivery_enabled);

  const navLinks = [
    { to: "/", label: t.home },
    { to: "/shop", label: t.allGroceries },
    { to: "/track", label: t.trackOrder },
    { to: "/contact", label: t.helpCenter },
  ] as const;

  const parentCategories = categories.filter((c) => !c.parent_id);

  return (
    <>
      {/* 1. Premium Top Announcement Bar */}
      <div className="relative overflow-hidden border-b border-[#0A3628] bg-gradient-to-r from-[#07271D] via-[#0E4635] to-[#07271D] text-white shadow-xs select-none">
        <div className="container-page relative flex items-center justify-between py-1.5 md:py-2 text-xs gap-2.5 sm:gap-3 lg:gap-4">
          {(() => {
            const rawText =
              lang === "hi"
                ? settings?.announcement_hi || settings?.announcement || ""
                : settings?.announcement || settings?.announcement_hi || "";
            let activeText = rawText.trim();
            if (activeText.includes("आपका अपना किराने की दुकान")) {
              activeText = activeText.replace(
                "आपका अपना किराने की दुकान",
                "आपकी अपनी किराना दुकान",
              );
            } else if (activeText.includes("Aapka Apna Kirane Ki Dukan")) {
              activeText = activeText.replace(
                "Aapka Apna Kirane Ki Dukan",
                "Aapki Apni Kirana Dukan",
              );
            }
            if (lang === "en") {
              if (
                /ramnagar\s+chaurahe/i.test(activeText) ||
                /kirane?\s+ki\s+dukan/i.test(activeText) ||
                /kirana\s+dukan/i.test(activeText)
              ) {
                activeText = "Your Trusted Local Grocery Store • Ramnagar Chauraha, Adda Bazar";
              } else if (/[\u0900-\u097F]/.test(activeText)) {
                activeText = "100% Pure & Genuine Daily Groceries • Ramnagar Chauraha, Maharajganj";
              }
            }

            // Clean compact fulfillment status on left (desktop) — no chunky pill border clutter
            const fulfillmentInline = isDeliveryEnabled ? (
              <div className="flex items-center gap-2 text-[11.5px] font-medium text-white shrink-0 pr-3.5 border-r border-white/15">
                <span className="grid size-5 place-items-center rounded-full shrink-0 bg-emerald-400/20 text-[#34D399]">
                  <Truck className="size-3" />
                </span>
                <span className="font-bold text-white tracking-tight">
                  {lang === "hi" ? "30-मिनट होम डिलीवरी" : "30-Min Home Delivery"}
                </span>
                {settings?.free_delivery_threshold ? (
                  <span className="hidden xl:inline text-emerald-200/90 font-semibold">
                    •{" "}
                    {lang === "hi"
                      ? `₹${settings.free_delivery_threshold}+ पर मुफ़्त`
                      : `Free ₹${settings.free_delivery_threshold}+`}
                  </span>
                ) : null}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[11.5px] font-medium text-white shrink-0 pr-3.5 border-r border-white/15">
                <span className="grid size-5 place-items-center rounded-full shrink-0 bg-[#F5D061]/20 text-[#F5D061]">
                  <Store className="size-3" />
                </span>
                <span className="font-bold text-amber-200 tracking-tight">
                  {lang === "hi" ? "दुकान से पिकअप" : "Store Pickup"}
                </span>
                <span className="hidden lg:inline text-[#F5D061] font-semibold">
                  • {lang === "hi" ? "15 मिनट में तैयार" : "Ready in 15m"}
                </span>
              </div>
            );

            const languageSwitch = (
              <div className="flex items-center rounded-full bg-black/35 border border-white/20 p-0.5 shadow-2xs shrink-0">
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider transition-all cursor-pointer ${
                    lang === "en"
                      ? "bg-white text-[#0A3628] shadow-xs"
                      : "text-white/80 hover:text-white"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang("hi")}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider transition-all cursor-pointer ${
                    lang === "hi"
                      ? "bg-white text-[#0A3628] shadow-xs"
                      : "text-white/80 hover:text-white"
                  }`}
                >
                  हिन्दी
                </button>
              </div>
            );

            const rightControlsDesktop = (
              <div className="flex items-center gap-3 text-xs font-medium shrink-0 pl-3.5 border-l border-white/15 z-20">
                {/* Clean Live Store Timing Indicator (no heavy dark pill box) */}
                <span className="inline-flex items-center gap-1.5 text-white/95 text-[11.5px]">
                  <span className="relative flex size-2 shrink-0">
                    <span
                      className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                        status.open ? "bg-emerald-400" : "bg-rose-400 animate-pulse"
                      }`}
                    />
                    <span
                      className={`relative inline-flex size-2 rounded-full ${
                        status.open ? "bg-emerald-400" : "bg-rose-400"
                      }`}
                    />
                  </span>
                  <Clock className="size-3 text-[#E3B341] shrink-0" />
                  <span className="font-semibold text-white whitespace-nowrap">
                    {formatStatus(status)}
                  </span>
                </span>

                {languageSwitch}
              </div>
            );

            const parts = activeText ? activeText.split("•") : [];

            const mobileSnippet = activeText ? (
              <span className="inline-flex items-center gap-1.5">
                {parts.length > 1 ? (
                  <>
                    <span className="text-white/95 font-medium">{parts[0]?.trim()}</span>
                    <span className="text-[#E3B341] font-bold">•</span>
                    <span className="text-[#F5D061] font-bold">
                      {parts.slice(1).join(" • ").trim()}
                    </span>
                  </>
                ) : (
                  <span className="text-[#F5D061] font-bold">{activeText}</span>
                )}
              </span>
            ) : null;

            const marqueeItems = [
              activeText
                ? {
                    key: "announcement",
                    highlight: true,
                    icon: "megaphone" as const,
                    text: activeText,
                  }
                : null,
              {
                key: "purity",
                highlight: false,
                icon: "shield" as const,
                text:
                  lang === "hi"
                    ? "100% शुद्ध व असली ब्रांडेड राशन • उचित दाम"
                    : "100% Pure & Genuine Branded Groceries • Honest Prices",
              },
              {
                key: "location",
                highlight: false,
                icon: "pin" as const,
                text:
                  lang === "hi"
                    ? "रामनगर चौराहा, अड्डा बाजार, महराजगंज"
                    : "Ramnagar Chauraha, Adda Bazar, Maharajganj",
              },
            ].filter((item): item is NonNullable<typeof item> => Boolean(item));

            const renderDesktopMarqueeTrack = (copyPrefix: string) => (
              <div className="flex items-center gap-5 pr-5 whitespace-nowrap">
                {marqueeItems.map((item) => (
                  <span
                    key={`${copyPrefix}-${item.key}`}
                    className="inline-flex items-center gap-2 text-[11.5px]"
                  >
                    {item.icon === "megaphone" ? (
                      <Megaphone className="size-3.5 text-[#F5D061] shrink-0" strokeWidth={2.2} />
                    ) : item.icon === "shield" ? (
                      <ShieldCheck className="size-3.5 text-[#34D399] shrink-0" />
                    ) : (
                      <MapPin className="size-3.5 text-[#F5D061]/90 shrink-0" />
                    )}
                    <span
                      className={
                        item.highlight
                          ? "font-bold text-[#F5D061]"
                          : "font-medium text-emerald-50/90"
                      }
                    >
                      {item.text}
                    </span>
                    <span className="text-[#E3B341]/60 font-bold pl-2" aria-hidden="true">
                      •
                    </span>
                  </span>
                ))}
              </div>
            );

            return (
              <>
                {/* ─── MOBILE VIEW (Auto-Marquee with fulfillment status & snug spacing) ─── */}
                <div className="flex md:hidden items-center gap-1.5 min-w-0 flex-1">
                  <span className="grid size-5 place-items-center rounded-lg bg-gradient-to-br from-[#E3B341]/30 via-[#E3B341]/20 to-[#F5D061]/10 border border-[#E3B341]/50 text-[#F5D061] shrink-0 shadow-[0_1px_4px_rgba(227,179,65,0.25)]">
                    {isDeliveryEnabled ? (
                      <Truck className="size-2.5 text-[#F5D061]" />
                    ) : (
                      <Store className="size-2.5 text-[#F5D061]" />
                    )}
                  </span>
                  <div className="relative flex-1 overflow-hidden min-w-0 marquee-mask-x">
                    <div className="animate-marquee-smooth flex items-center gap-2.5 px-6 py-0.5 text-[11px] whitespace-nowrap">
                      {mobileSnippet}
                      {mobileSnippet ? (
                        <span className="text-[#E3B341]/60 font-bold">•</span>
                      ) : null}
                      {isDeliveryEnabled ? (
                        <span className="text-emerald-200 font-bold">
                          {lang === "hi"
                            ? `तेज़ होम डिलीवरी (₹${settings?.free_delivery_threshold ?? 499}+ पर मुफ़्त)`
                            : `Express Delivery (Free ₹${settings?.free_delivery_threshold ?? 499}+)`}
                        </span>
                      ) : (
                        <span className="text-amber-200 font-bold">
                          {lang === "hi"
                            ? "दुकान से पिकअप उपलब्ध (रामनगर चौराहा)"
                            : "Store Pickup Available"}
                        </span>
                      )}
                      {mobileSnippet ? (
                        <span className="text-[#E3B341]/60 font-bold">•</span>
                      ) : null}
                      {mobileSnippet}
                    </div>
                  </div>
                </div>

                {/* ─── DESKTOP MARQUEE VIEW (Clean margin separator prevents ticker colliding with static badge) ─── */}
                <div className="hidden md:flex items-center shrink-0 mr-2">{fulfillmentInline}</div>

                <div className="hidden md:flex items-center flex-1 min-w-0 overflow-hidden marquee-mask-x">
                  <div className="animate-marquee-desktop px-6">
                    {renderDesktopMarqueeTrack("a")}
                    <div aria-hidden="true">{renderDesktopMarqueeTrack("b")}</div>
                  </div>
                </div>

                <div className="hidden md:flex items-center justify-end shrink-0 ml-1">
                  {rightControlsDesktop}
                </div>

                {/* Mobile Right Controls */}
                <div className="flex md:hidden items-center justify-end shrink-0">
                  {languageSwitch}
                </div>
              </>
            );
          })()}
        </div>
      </div>

      {/* 2. Main Sticky Header — clean premium crystal glass */}
      <header
        ref={headerRef}
        className="sticky top-0 z-40 border-b border-[rgba(20,90,69,0.12)] bg-white/95 backdrop-blur-xl shadow-[0_4px_16px_-4px_rgba(20,90,69,0.06),inset_0_-1px_0_rgba(255,255,255,0.9)]"
        style={{ fontFeatureSettings: '"ss01", "cv11"' }}
      >
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <div className="container-page flex h-15 sm:h-16 items-center justify-between gap-2 sm:gap-3 lg:gap-6">
            {/* Mobile & Tablet Menu Trigger (Drawer — aligns seamlessly with lg:hidden MobileNav) */}
            <div className="flex lg:hidden items-center shrink-0">
              <SheetTrigger asChild>
                <button
                  type="button"
                  aria-label={lang === "hi" ? "मेन्यू खोलें" : "Open menu"}
                  aria-expanded={menuOpen}
                  aria-controls="mobile-nav-drawer"
                  className="group relative flex size-10 items-center justify-center rounded-full border border-[#145A45]/20 bg-gradient-to-b from-white to-[#EDF7F0] hover:from-[#E7F5EC] hover:to-[#DCF0E4] hover:border-[#145A45]/45 text-[#145A45] shadow-[0_2px_8px_rgba(20,90,69,0.12),inset_0_1px_0_rgba(255,255,255,1)] active:scale-92 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145A45]/40"
                  title={lang === "hi" ? "मेन्यू खोलें" : "Open Menu"}
                >
                  <span
                    className="flex flex-col items-start justify-center gap-[4px] w-[17px]"
                    aria-hidden="true"
                  >
                    <span className="h-[2px] w-full rounded-full bg-[#145A45] transition-all duration-200 group-hover:w-[14px]" />
                    <span className="h-[2px] w-[13px] rounded-full bg-[#D97706] transition-all duration-200 group-hover:w-full" />
                    <span className="h-[2px] w-full rounded-full bg-[#145A45] transition-all duration-200 group-hover:w-[15px]" />
                  </span>
                </button>
              </SheetTrigger>
            </div>

            {/* Brand Identity with Store Emblem (Desktop Left, Mobile/Tablet Centered & Unclipped) */}
            <Link
              to="/"
              preload="intent"
              className="flex items-center gap-2.5 text-center lg:text-left justify-center lg:justify-start group shrink-0 min-w-0 py-0.5 flex-1 lg:flex-initial"
            >
              <div className="hidden lg:grid size-10 place-items-center rounded-xl bg-gradient-to-br from-[#145A45] via-[#104A38] to-[#0A3628] text-[#F5D061] shadow-[0_2px_8px_rgba(10,54,40,0.22),inset_0_1px_0_rgba(255,255,255,0.2)] border border-[#1E6B53] shrink-0 group-hover:scale-105 transition-transform duration-200">
                <Store className="size-5 text-[#F5D061]" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-brand-hindi text-[17.5px] sm:text-[20px] lg:text-[22px] font-bold text-[#0B4635] tracking-normal leading-[1.2] whitespace-nowrap group-hover:text-[#145A45] transition-colors drop-shadow-[0_1px_1px_rgba(11,70,53,0.08)]">
                  {t.storeName}
                </span>
                <span className="text-[9.5px] sm:text-[10.5px] lg:text-[11px] font-medium text-[#667085] flex items-center justify-center lg:justify-start gap-1 leading-tight tracking-normal truncate mt-0.5">
                  <MapPin className="size-3 text-[#D97706] shrink-0" />
                  <span>
                    {lang === "hi" ? "रामनगर चौराहा, अड्डा बाजार" : "Ramnagar Chauraha, Adda Bazar"}
                  </span>
                </span>
              </div>
            </Link>

            {/* ─── DESKTOP NAVIGATION TABS (lg+ only so 768px Tablet never wraps nav pills or duplicates bottom bar) ─── */}
            <nav className="hidden lg:flex items-center justify-center gap-1 lg:gap-1.5 flex-1 max-w-xl mx-auto px-2">
              <Link
                to="/"
                preload="intent"
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                  currentPath === "/"
                    ? "bg-[#EBF3ED] text-[#145A45] border border-[#145A45]/20 shadow-2xs"
                    : "text-[#4A5568] hover:text-[#145A45] hover:bg-[#FAF8F5] border border-transparent"
                }`}
              >
                <Home
                  className={`size-3.5 ${currentPath === "/" ? "text-[#145A45]" : "text-[#718096]"}`}
                />
                <span>{t.home}</span>
              </Link>

              <Link
                to="/shop"
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                  currentPath.startsWith("/shop")
                    ? "bg-[#EBF3ED] text-[#145A45] border border-[#145A45]/20 shadow-2xs"
                    : "text-[#4A5568] hover:text-[#145A45] hover:bg-[#FAF8F5] border border-transparent"
                }`}
              >
                <ShoppingBag
                  className={`size-3.5 ${currentPath.startsWith("/shop") ? "text-[#145A45]" : "text-[#718096]"}`}
                />
                <span>{t.allGroceries}</span>
              </Link>

              <Link
                to="/track"
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                  currentPath === "/track"
                    ? "bg-[#EBF3ED] text-[#145A45] border border-[#145A45]/20 shadow-2xs"
                    : "text-[#4A5568] hover:text-[#145A45] hover:bg-[#FAF8F5] border border-transparent"
                }`}
              >
                <Package
                  className={`size-3.5 ${currentPath === "/track" ? "text-[#145A45]" : "text-[#718096]"}`}
                />
                <span>{lang === "hi" ? "ऑर्डर ट्रैक" : "Track Order"}</span>
              </Link>

              <Link
                to="/contact"
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                  currentPath === "/contact"
                    ? "bg-[#EBF3ED] text-[#145A45] border border-[#145A45]/20 shadow-2xs"
                    : "text-[#4A5568] hover:text-[#145A45] hover:bg-[#FAF8F5] border border-transparent"
                }`}
              >
                <HelpCircle
                  className={`size-3.5 ${currentPath === "/contact" ? "text-[#145A45]" : "text-[#718096]"}`}
                />
                <span>{lang === "hi" ? "सहायता" : "Help"}</span>
              </Link>
            </nav>

            {/* Clean Right Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Quick Call & Phone Order Button */}
              <button
                type="button"
                onClick={() => setOrderModalOpen(true)}
                className="hidden xl:flex items-center gap-1.5 rounded-full border border-[rgba(20,90,69,0.14)] bg-[#FAF8F5] px-3.5 py-1.5 text-xs font-bold text-[#0F4A38] hover:bg-[#EBF3ED] hover:border-[#145A45]/40 transition-all shadow-[0_1px_3px_rgba(0,0,0,0.03)] cursor-pointer"
                title={lang === "hi" ? "फोन पर ऑर्डर करें" : "Order on Call"}
              >
                <PhoneCall className="size-3.5 text-[#145A45]" />
                <span>{storePhone}</span>
              </button>

              {/* Quick WhatsApp Button */}
              <a
                href={waHref(
                  storeWhatsApp,
                  lang === "hi"
                    ? "नमस्ते अरुण गोपाल ट्रेडर्स, मुझे सामान ऑर्डर करना है।"
                    : "Hello Arun Gopal Traders, I want to send my grocery list.",
                )}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Order on WhatsApp"
                title={lang === "hi" ? "व्हाट्सएप पर ऑर्डर करें" : "Order on WhatsApp"}
                className="hidden lg:flex size-9 items-center justify-center rounded-full border border-[#25D366]/35 bg-[#25D366]/10 hover:bg-[#25D366]/20 shadow-xs transition-all cursor-pointer shrink-0"
              >
                <svg viewBox="0 0 24 24" className="size-4.5 fill-[#25D366]" aria-hidden="true">
                  <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2ZM12.04 20.15C10.56 20.15 9.11 19.76 7.85 19.01L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 14.99 3.8 13.47 3.8 11.91C3.8 7.37 7.5 3.67 12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15ZM16.56 14.43C16.31 14.31 15.08 13.7 14.85 13.62C14.62 13.53 14.46 13.49 14.29 13.74C14.13 13.99 13.64 14.56 13.49 14.73C13.34 14.89 13.2 14.91 12.95 14.79C12.7 14.67 11.89 14.4 10.93 13.55C10.18 12.89 9.68 12.07 9.53 11.82C9.38 11.57 9.51 11.44 9.64 11.31C9.75 11.2 9.89 11.02 10.01 10.87C10.13 10.72 10.18 10.62 10.26 10.45C10.34 10.28 10.3 10.14 10.24 10.02C10.18 9.9 9.69 8.69 9.48 8.19C9.28 7.7 9.07 7.77 8.92 7.76C8.78 7.75 8.61 7.75 8.45 7.75C8.28 7.75 8.01 7.81 7.79 8.05C7.56 8.3 6.93 8.89 6.93 10.09C6.93 11.29 7.8 12.45 7.92 12.61C8.04 12.77 9.64 15.25 12.1 16.31C12.68 16.56 13.14 16.71 13.49 16.82C14.07 17.01 14.6 16.98 15.02 16.92C15.49 16.85 16.47 16.33 16.67 15.75C16.88 15.18 16.88 14.69 16.81 14.58C16.75 14.47 16.58 14.41 16.33 14.29L16.56 14.43Z" />
                </svg>
              </a>

              {/* Desktop & Tablet Cart Pill Button */}
              <Link
                to="/cart"
                preload="intent"
                className={`hidden sm:flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-all shadow-xs shrink-0 whitespace-nowrap ${
                  cartCount > 0
                    ? "bg-[#145A45] text-white border border-[#145A45] hover:bg-[#0E4333]"
                    : "border border-[rgba(20,90,69,0.14)] bg-[#FAF8F5] text-[#16201A] hover:bg-[#EBF3ED] hover:border-[#145A45]/30"
                }`}
                aria-label={lang === "hi" ? `थैला (${cartCount})` : `Cart (${cartCount})`}
                title={lang === "hi" ? "मेरा थैला देखें" : "View Basket"}
              >
                <ShoppingBag className={`size-3.5 ${cartCount > 0 ? "text-amber-300" : "text-[#145A45]"}`} />
                <span>{lang === "hi" ? "थैला" : "Cart"}</span>
                {cartCount > 0 && (
                  <span className="inline-flex min-w-4.5 h-4.5 items-center justify-center rounded-full bg-amber-400 text-[#0A3628] px-1 text-[10px] font-black leading-none">
                    {cartCount > 99 ? "99+" : cartCount}
                  </span>
                )}
              </Link>

              {/* Account Link (Desktop) */}
              <Link
                to="/account"
                className="hidden lg:flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-[#2D3748] hover:text-[#145A45] hover:bg-[#EBF3ED] hover:border-[#145A45]/30 border border-[rgba(20,90,69,0.14)] bg-[#FAF8F5] transition-all shadow-xs whitespace-nowrap"
                title={user ? t.myAccount : t.login}
              >
                <User className="size-3.5 text-[#145A45]" />
                <span>
                  {profile?.full_name
                    ? profile.full_name.split(" ")[0]
                    : user?.phone
                      ? user.phone.slice(-4)
                      : t.login.split(" / ")[0]}
                </span>
              </Link>

              {/* Mobile & Tablet Quick Phone & WhatsApp Actions */}
              <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                {/* Phone Order Direct Button */}
                <button
                  type="button"
                  onClick={() => setOrderModalOpen(true)}
                  title={lang === "hi" ? "फोन पर ऑर्डर करें" : "Order on Phone"}
                  aria-label="Order on Phone"
                  className="flex size-8.5 items-center justify-center rounded-full border border-[rgba(20,90,69,0.14)] bg-white hover:bg-[#FAF8F2] text-[#145A45] shadow-[0_1px_3px_rgba(0,0,0,0.04),inset_0_1px_0_rgba(255,255,255,1)] active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  <PhoneCall className="size-4 text-[#145A45]" />
                </button>

                {/* WhatsApp Quick Order Button */}
                <a
                  href={waHref(
                    storeWhatsApp,
                    lang === "hi"
                      ? "नमस्ते अरुण गोपाल ट्रेडर्स, मुझे सामान ऑर्डर करना है।"
                      : "Hello Arun Gopal Traders, I want to send my grocery list.",
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Order on WhatsApp"
                  title={lang === "hi" ? "व्हाट्सएप पर ऑर्डर करें" : "Order on WhatsApp"}
                  className="flex size-8.5 items-center justify-center rounded-full border border-[rgba(20,90,69,0.14)] bg-white hover:bg-[#FAF8F2] shadow-[0_1px_3px_rgba(0,0,0,0.04),inset_0_1px_0_rgba(255,255,255,1)] active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  <svg viewBox="0 0 24 24" className="size-4.5 fill-[#25D366]" aria-hidden="true">
                    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2ZM12.04 20.15C10.56 20.15 9.11 19.76 7.85 19.01L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 14.99 3.8 13.47 3.8 11.91C3.8 7.37 7.5 3.67 12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15ZM16.56 14.43C16.31 14.31 15.08 13.7 14.85 13.62C14.62 13.53 14.46 13.49 14.29 13.74C14.13 13.99 13.64 14.56 13.49 14.73C13.34 14.89 13.2 14.91 12.95 14.79C12.7 14.67 11.89 14.4 10.93 13.55C10.18 12.89 9.68 12.07 9.53 11.82C9.38 11.57 9.51 11.44 9.64 11.31C9.75 11.2 9.89 11.02 10.01 10.87C10.13 10.72 10.18 10.62 10.26 10.45C10.34 10.28 10.3 10.14 10.24 10.02C10.18 9.9 9.69 8.69 9.48 8.19C9.28 7.7 9.07 7.77 8.92 7.76C8.78 7.75 8.61 7.75 8.45 7.75C8.28 7.75 8.01 7.81 7.79 8.05C7.56 8.3 6.93 8.89 6.93 10.09C6.93 11.29 7.8 12.45 7.92 12.61C8.04 12.77 9.64 15.25 12.1 16.31C12.68 16.56 13.14 16.71 13.49 16.82C14.07 17.01 14.6 16.98 15.02 16.92C15.49 16.85 16.47 16.33 16.67 15.75C16.88 15.18 16.88 14.69 16.81 14.58C16.75 14.47 16.58 14.41 16.33 14.29L16.56 14.43Z" />
                  </svg>
                </a>
              </div>
            </div>
          </div>

          {/* Mobile Navigation Drawer */}
          <SheetContent
            id="mobile-nav-drawer"
            aria-describedby={undefined}
            data-lenis-prevent
            side="left"
            className="w-[84vw] max-w-[340px] p-0 text-[#16201A] flex flex-col h-[100dvh] bg-[#FAF9F5] border-r border-[#D6E4DB] overflow-hidden"
          >
            {/* 1. Compact Royal Emerald Brand Header + Live Status & Language */}
            <SheetHeader className="p-0 border-b border-[#E3EAE5] bg-[#F7FAF8] text-left shrink-0 space-y-0">
              <div className="bg-gradient-to-br from-[#07271D] via-[#0E4635] to-[#145A45] px-4 pt-3 pb-2.5 text-white relative overflow-hidden">
                <div className="pointer-events-none absolute -right-8 -top-8 size-28 rounded-full bg-[#F5D061]/10 blur-xl" />

                <div className="flex items-center gap-2.5 pr-10 min-w-0 relative">
                  <div className="grid size-9 place-items-center rounded-full bg-white/12 border border-[#F5D061]/45 text-[#F5D061] shadow-[0_2px_10px_rgba(0,0,0,0.22)] shrink-0">
                    <Store className="size-4.5 text-[#F5D061]" />
                  </div>
                  <div className="min-w-0">
                    <SheetTitle className="font-brand-hindi text-[16px] font-bold text-white tracking-normal leading-snug truncate">
                      {t.storeName}
                    </SheetTitle>
                    <p className="text-[10px] font-medium text-emerald-100/85 leading-snug truncate flex items-center gap-1 mt-0.5">
                      <MapPin className="size-2.5 text-[#F5D061] shrink-0" />
                      <span className="truncate">
                        {lang === "hi"
                          ? "रामनगर चौराहा, अड्डा बाजार"
                          : "Ramnagar Chauraha, Adda Bazar"}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Live Store Status + Quick Language Toggle */}
                <div className="mt-2.5 flex items-center justify-between gap-2 relative">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-black/25 border border-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white/95 min-w-0">
                    <span className="relative flex size-2 shrink-0">
                      <span
                        className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                          status.open ? "bg-emerald-400" : "bg-rose-400 animate-pulse"
                        }`}
                      />
                      <span
                        className={`relative inline-flex size-2 rounded-full ${
                          status.open ? "bg-emerald-400" : "bg-rose-400"
                        }`}
                      />
                    </span>
                    <span className="truncate">{formatStatus(status)}</span>
                  </span>

                  <div className="flex items-center rounded-full bg-black/30 p-0.5 border border-white/15 shrink-0">
                    <button
                      type="button"
                      onClick={() => setLang("en")}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition-all cursor-pointer ${
                        lang === "en"
                          ? "bg-white text-[#0A3628] shadow-xs"
                          : "text-white/80 hover:text-white"
                      }`}
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      onClick={() => setLang("hi")}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition-all cursor-pointer ${
                        lang === "hi"
                          ? "bg-white text-[#0A3628] shadow-xs"
                          : "text-white/80 hover:text-white"
                      }`}
                    >
                      हिन्दी
                    </button>
                  </div>
                </div>
              </div>

              {/* Compact User Account Card */}
              <div className="p-2.5 bg-[#F6FAF7]">
                <div className="flex items-center justify-between gap-2 rounded-xl bg-white p-2 border border-[#DCE8E0] shadow-[0_1px_4px_rgba(20,90,69,0.05)]">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="grid size-8 place-items-center rounded-full bg-[#EBF5EE] border border-[#C5E7D2] text-[#145A45] font-extrabold text-xs shrink-0">
                      {user ? (
                        profile?.full_name?.[0]?.toUpperCase() || "U"
                      ) : (
                        <User className="size-3.5 text-[#145A45]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#16201A] truncate">
                        {user
                          ? profile?.full_name ||
                            (user.phone ? `+91 ${user.phone.slice(-10)}` : t.myAccount)
                          : lang === "hi"
                            ? "नमस्ते! स्वागत है"
                            : "Welcome Guest"}
                      </p>
                      <p className="text-[10px] text-[#3D4C44] truncate">
                        {user
                          ? lang === "hi"
                            ? "अकाउंट सक्रिय है"
                            : "Account Active"
                          : lang === "hi"
                            ? "ऑर्डर हिस्ट्री व सेव पता"
                            : "Orders & Saved Addresses"}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/account"
                    onClick={() => setMenuOpen(false)}
                    className="shrink-0 rounded-full bg-[#145A45] hover:bg-[#0E4333] px-3 py-1 text-[11px] font-bold text-white shadow-xs transition-colors"
                  >
                    {user ? (lang === "hi" ? "देखें" : "View") : lang === "hi" ? "लॉगिन" : "Login"}
                  </Link>
                </div>
              </div>
            </SheetHeader>

            {/* 2. Scrollable Drawer Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-[#EAE6DC]">
              {/* Delivery & Trust Strip */}
              <div className="bg-white px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#16201A]">
                <span className="flex items-center gap-1.5 min-w-0">
                  {isDeliveryEnabled ? (
                    <Zap className="size-3.5 text-[#145A45] fill-[#145A45] shrink-0" />
                  ) : (
                    <Store className="size-3.5 text-[#D97706] shrink-0" />
                  )}
                  <span className="font-bold truncate">
                    {isDeliveryEnabled
                      ? lang === "hi"
                        ? "अड्डा बाजार में फास्ट डिलीवरी"
                        : "Fast Local Delivery"
                      : lang === "hi"
                        ? "दुकान से 15-मिनट पिकअप"
                        : "15-Min Store Pickup"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EBF5EE] border border-[#C5E7D2] px-2 py-0.5 text-[10px] font-bold text-[#0B4635] shrink-0">
                  <ShieldCheck className="size-3 text-[#145A45]" />
                  <span>{lang === "hi" ? "100% शुद्ध" : "100% Pure"}</span>
                </span>
              </div>

              {/* Primary Navigation with Active Route State & Live Basket */}
              <nav
                aria-label={lang === "hi" ? "मोबाइल मुख्य मेन्यू" : "Mobile Drawer Navigation"}
                className="p-2.5 space-y-1 bg-white"
              >
                {[
                  {
                    key: "home",
                    to: "/",
                    label: t.home,
                    icon: Home,
                    isActive: currentPath === "/",
                  },
                  {
                    key: "shop",
                    to: "/shop",
                    label: t.allGroceries,
                    icon: LayoutGrid,
                    isActive: currentPath.startsWith("/shop"),
                    pill: lang === "hi" ? "सभी सामान" : "Catalog",
                  },
                  {
                    key: "cart",
                    to: "/cart",
                    label: lang === "hi" ? "मेरा थैला" : "My Cart",
                    icon: ShoppingBag,
                    isActive: currentPath.startsWith("/cart"),
                    badge: cartCount > 0 ? cartCount : undefined,
                  },
                  {
                    key: "track",
                    to: "/track",
                    label: t.trackOrder,
                    icon: Package,
                    isActive: currentPath.startsWith("/track"),
                  },
                  {
                    key: "contact",
                    to: "/contact",
                    label: t.helpCenter,
                    icon: HelpCircle,
                    isActive: currentPath.startsWith("/contact"),
                  },
                ].map((item) => {
                  const IconComp = item.icon;
                  return (
                    <Link
                      key={item.key}
                      to={item.to as never}
                      preload="intent"
                      onClick={() => setMenuOpen(false)}
                      className={`flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-bold transition-all ${
                        item.isActive
                          ? "bg-[#EBF5EE] border border-[#C5E7D2] text-[#0B4635] shadow-2xs"
                          : "border border-transparent text-[#16201A] hover:bg-[#F5F8F6]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`grid size-7.5 place-items-center rounded-full shrink-0 transition-colors ${
                            item.isActive
                              ? "bg-[#145A45] text-white"
                              : "bg-[#F3F6F4] text-[#145A45]"
                          }`}
                        >
                          <IconComp className="size-3.5" strokeWidth={2.2} />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>

                      {item.badge !== undefined ? (
                        <span className="rounded-full bg-gradient-to-r from-[#D97706] to-[#B45309] px-2 py-0.5 text-[10px] font-black text-white shadow-2xs shrink-0">
                          {item.badge}
                        </span>
                      ) : item.pill ? (
                        <span className="rounded-full bg-[#EEF7F1] border border-[#C5E7D2] px-2 py-0.5 text-[10px] font-bold text-[#145A45] shrink-0">
                          {item.pill}
                        </span>
                      ) : (
                        <ChevronRight
                          className={`size-3.5 shrink-0 ${item.isActive ? "text-[#145A45]" : "text-[#8C9690]"}`}
                        />
                      )}
                    </Link>
                  );
                })}
              </nav>

              {/* AI Smart Ration 1-Tap Strip */}
              <div className="p-3 bg-gradient-to-r from-[#F3FAF5] via-[#FAF8F2] to-[#FFF8EC]">
                <div className="flex items-center justify-between mb-2 px-0.5">
                  <span className="text-[11px] font-extrabold text-[#0B4635] flex items-center gap-1.5">
                    <Sparkles className="size-3.5 text-[#D97706]" />
                    <span>
                      {lang === "hi" ? "AI स्मार्ट राशन (10s में)" : "AI Smart Ration (10s)"}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowHowItWorks(true);
                    }}
                    className="text-[10.5px] font-bold text-[#145A45] hover:underline cursor-pointer"
                  >
                    {lang === "hi" ? "कैसे?" : "How?"}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    {
                      mode: "photo" as const,
                      icon: Camera,
                      label: lang === "hi" ? "पर्चा फोटो" : "Slip",
                    },
                    {
                      mode: "voice" as const,
                      icon: Mic,
                      label: lang === "hi" ? "बोलकर" : "Voice",
                    },
                    {
                      mode: "text" as const,
                      icon: ClipboardList,
                      label: lang === "hi" ? "लिस्ट" : "List",
                    },
                  ].map((aiBtn) => {
                    const AiIcon = aiBtn.icon;
                    return (
                      <button
                        key={aiBtn.mode}
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          handleAIMode(aiBtn.mode);
                        }}
                        className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#D4E6DA] bg-white hover:bg-[#EBF5EE] hover:border-[#145A45]/45 py-2 px-1.5 text-center shadow-2xs active:scale-95 transition-all cursor-pointer"
                      >
                        <AiIcon className="size-4 text-[#145A45]" strokeWidth={2.2} />
                        <span className="text-[10.5px] font-bold text-[#16201A] leading-tight">
                          {aiBtn.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* All Categories Grid */}
              <div className="p-3 bg-[#FAF9F5]">
                <div className="flex items-center justify-between mb-2 px-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#3D4C44]">
                    {lang === "hi" ? "किराना श्रेणियां" : "Categories"}
                  </p>
                  <Link
                    to="/shop"
                    onClick={() => setMenuOpen(false)}
                    className="text-[11px] font-bold text-[#145A45] hover:text-[#0B4635] hover:underline"
                  >
                    {lang === "hi" ? "सभी देखें →" : "View all →"}
                  </Link>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {parentCategories.map((c) => (
                    <Link
                      key={c.id}
                      to="/shop"
                      search={{ category: c.slug } as never}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 rounded-xl border border-[#E3EAE5] bg-white p-1.5 text-left hover:border-[#145A45]/45 hover:bg-[#F5FAF7] hover:shadow-2xs active:scale-[0.98] transition-all"
                    >
                      <div className="size-8 rounded-lg bg-[#EEF7F1] border border-[#D4E9DB] p-0.5 flex items-center justify-center shrink-0">
                        <img
                          src={getCategoryThumbnail(c)}
                          alt={getCategoryName(c)}
                          loading="lazy"
                          decoding="async"
                          width={28}
                          height={28}
                          className="size-full object-contain"
                        />
                      </div>
                      <span className="text-[11px] font-bold text-[#16201A] line-clamp-2 leading-[1.38]">
                        {getCategoryName(c)}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            {/* 3. Sticky Drawer Bottom Contact Actions */}
            <div className="px-3 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-[#E3EAE5] bg-white shrink-0 space-y-2.5">
              {/* Live Store Timings */}
              <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#3D4C44]">
                <Clock className="size-3.5 text-[#145A45] shrink-0" />
                <span className="truncate">
                  {lang === "hi"
                    ? `दुकान स्थिति: ${formatStatus(status)}`
                    : `Store: ${formatStatus(status)}`}
                </span>
              </div>

              {/* WhatsApp & Call Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={waHref(
                    storeWhatsApp,
                    lang === "hi"
                      ? "नमस्ते अरुण गोपाल ट्रेडर्स, मुझे राशन/किराना ऑर्डर करना है।"
                      : "Hello Arun Gopal Traders, I want to place an order.",
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 rounded-full bg-[#25D366] hover:bg-[#1EBD5A] py-2 px-3 text-xs font-bold text-white transition-all shadow-xs active:scale-95"
                >
                  <MessageCircle className="size-3.5 fill-white/15" />
                  <span>{lang === "hi" ? "WhatsApp" : "WhatsApp"}</span>
                </a>

                <a
                  href={telHref(cleanPhone)}
                  className="flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#145A45] to-[#0B4635] hover:from-[#0E4333] hover:to-[#07271D] py-2 px-3 text-xs font-bold text-white transition-all shadow-xs active:scale-95"
                >
                  <Phone className="size-3.5" />
                  <span>{lang === "hi" ? "कॉल करें" : "Call Store"}</span>
                </a>
              </div>

              {/* Admin Portal subtle link */}
              <div className="text-center">
                <Link
                  to="/admin"
                  onClick={() => setMenuOpen(false)}
                  className="text-[10.5px] font-semibold text-[#6F7B75] hover:text-[#0B4635] transition-colors inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 hover:bg-[#EEF7F1]"
                >
                  <Lock className="size-2.5" />
                  <span>{lang === "hi" ? "दुकानदार / एडमिन पोर्टल" : "Admin Portal"}</span>
                </Link>
              </div>
            </div>
          </SheetContent>
        </Sheet>

        {/* Desktop Row 2: Search View on Left + AI Quick Actions beside it (hidden on focused /checkout flow) */}
        {!isCheckoutRoute && (
          <div className="border-t border-[#EAE6DC]/75 bg-white/95 backdrop-blur-md hidden md:block relative z-30">
            <div className="container-page py-2 flex items-center justify-between gap-3 lg:gap-4">
              {/* Search View on Left - Expanded & Long */}
              <div className="relative flex-1 min-w-0">
                <RotatingSearchInput
                  term={term}
                  setTerm={(val) => {
                    setTerm(val);
                    setShowSuggestions(true);
                  }}
                  onSubmit={submitSearch}
                  onVoiceSearch={(val) => {
                    setShowSuggestions(false);
                    submitSearch(undefined, val);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  variant="desktop"
                  ariaLabel="Search grocery items"
                />

                {/* Desktop Autocomplete Popover */}
                {showSuggestions && (
                  <>
                    <div
                      className="fixed inset-0 z-40 bg-black/10 backdrop-blur-[0.5px]"
                      onClick={() => setShowSuggestions(false)}
                    />
                    <div
                      className="absolute top-13 left-0 right-0 max-w-2xl z-50 rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-xl space-y-3"
                      onMouseDown={(e) => e.stopPropagation()}
                    >
                      {!term.trim() ? (
                        <div>
                          <div className="flex items-center justify-between px-1 mb-2">
                            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#D97706] flex items-center gap-1.5">
                              <Sparkles className="size-3 text-[#D97706]" />
                              <span>
                                {lang === "hi"
                                  ? "दुकान में सबसे लोकप्रिय खोज"
                                  : "Trending Searches"}
                              </span>
                            </p>
                            <span className="text-[9.5px] font-medium text-[#8C827A]">
                              {lang === "hi" ? "क्लिक करके तुरंत खोजें" : "Click to search"}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {trendingSearches.map((item, idx) => {
                              const val = lang === "hi" ? item.hi : item.en;
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => {
                                    setTerm(val);
                                    submitSearch(undefined, val);
                                  }}
                                  className="group inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F3F4F6] px-2.5 py-1 text-xs font-semibold text-[#16201A] hover:border-[#145A45] hover:bg-[#EBF3ED] hover:text-[#145A45] transition-colors cursor-pointer active:scale-95"
                                >
                                  <Search className="size-2.5 text-[#8C827A] group-hover:text-[#145A45]" />
                                  <span>{val}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <>
                          {matchingCategories.length > 0 && (
                            <div>
                              <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#8C827A] px-1 mb-1.5">
                                {lang === "hi" ? "श्रेणियाँ (Categories)" : "Categories"}
                              </p>
                              <div className="space-y-1">
                                {matchingCategories.map((c) => (
                                  <Link
                                    key={c.id}
                                    to="/shop"
                                    search={{ category: c.slug } as never}
                                    onClick={() => setShowSuggestions(false)}
                                    className="flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-[#F3F4F6] transition-colors group"
                                  >
                                    <div className="size-7 rounded-lg overflow-hidden bg-white border border-[#E5E7EB] shrink-0">
                                      <img
                                        src={getCategoryThumbnail(c)}
                                        alt={getCategoryName(c)}
                                        className="size-full object-cover"
                                      />
                                    </div>
                                    <span className="text-xs font-bold text-[#16201A] group-hover:text-[#145A45] flex-1">
                                      {getCategoryName(c)}
                                    </span>
                                    <span className="text-[10px] text-[#8C827A] font-medium">
                                      {lang === "hi" ? "श्रेणी देखें →" : "View →"}
                                    </span>
                                  </Link>
                                ))}
                              </div>
                            </div>
                          )}

                          {matchingProducts.length > 0 && (
                            <div>
                              <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#8C827A] px-1 mb-1.5">
                                {lang === "hi" ? "सामान (Products)" : "Products"}
                              </p>
                              <div className="space-y-1">
                                {matchingProducts.map((p) => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => {
                                      setShowSuggestions(false);
                                      void navigate({
                                        to: "/product/$slug",
                                        params: { slug: p.slug },
                                      });
                                    }}
                                    className="w-full flex items-center justify-between rounded-xl px-2.5 py-1.5 hover:bg-[#FAF8F2] transition-colors text-left group cursor-pointer"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                      <div className="size-7 rounded-lg overflow-hidden bg-white border border-[#E5E0D5] shrink-0">
                                        <img
                                          src={getProductImage(p)}
                                          alt={getProductName(p)}
                                          className="size-full object-cover"
                                        />
                                      </div>
                                      <span className="text-xs font-bold text-[#16201A] group-hover:text-[#145A45] truncate">
                                        {getProductName(p)}
                                      </span>
                                    </div>
                                    <span className="text-xs font-bold text-[#0F4A38] shrink-0">
                                      {inr(p.product_variants?.[0]?.price ?? 0)}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="border-t border-[#E5E0D5] pt-1.5 text-center">
                            <button
                              type="button"
                              onClick={(e) => submitSearch(e)}
                              className="text-xs font-bold text-[#145A45] hover:underline cursor-pointer"
                            >
                              {lang === "hi"
                                ? `"${term}" के सभी परिणाम देखें →`
                                : `View all results for "${term}" →`}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Subtle Vertical Divider */}
              <div className="h-8 w-px bg-[#EAE6DC] shrink-0 mx-1 lg:mx-2" />

              {/* Right: AI Quick Action Strip */}
              <div className="flex items-center shrink-0 gap-1 sm:gap-2 lg:gap-3 xl:gap-4">
                {/* 1. AI सहायक Direct Launch Capsule */}
                <button
                  type="button"
                  onClick={() => handleAIMode("text")}
                  className="group flex items-center gap-2 rounded-2xl bg-[#E6F5EC] border border-[#C5E7D2] hover:bg-[#DBF0E3] hover:border-[#A6DBB9] px-2.5 py-1 text-left transition-all active:scale-95 cursor-pointer shadow-2xs shrink-0"
                  title={
                    lang === "hi"
                      ? "1-क्लिक में राशन थैला भरें (AI सहायक)"
                      : "1-Click Basket with AI Assistant"
                  }
                >
                  <div className="grid size-7.5 place-items-center rounded-xl bg-white border border-[#C5E7D2] text-[#145A45] shadow-xs shrink-0 group-hover:scale-105 transition-transform">
                    <Store className="size-4" strokeWidth={2.2} />
                  </div>
                  <div className="flex flex-col leading-tight">
                    <div className="flex items-center gap-1">
                      <span className="font-sans text-[13px] sm:text-[14px] font-black text-[#0B4635] tracking-tight whitespace-nowrap">
                        {lang === "hi" ? "AI सहायक" : "AI Assistant"}
                      </span>
                      <span className="text-[9px] font-black text-[#145A45] bg-white border border-[#C5E7D2] px-1.5 py-0.5 rounded-full leading-none shadow-2xs">
                        10s
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-[#1E543D] flex items-center gap-0.5 mt-0.5 whitespace-nowrap">
                      <span>{lang === "hi" ? "1-क्लिक थैला भरें" : "1-Click Basket"}</span>
                    </span>
                  </div>
                </button>

                {/* पर्ची (Camera) */}
                <button
                  type="button"
                  onClick={() => handleAIMode("photo")}
                  className="group flex flex-col items-center justify-center shrink-0 px-2 sm:px-3 lg:px-4 py-1 rounded-xl hover:bg-[#F3F4F6] transition-all cursor-pointer select-none text-center active:scale-95"
                  title={lang === "hi" ? "पर्ची की फोटो भेजें" : "Upload Slip Photo"}
                >
                  <div className="size-8 flex items-center justify-center text-[#16201A] group-hover:text-[#145A45] group-hover:scale-110 transition-transform">
                    <Camera className="size-[22px]" strokeWidth={2.25} />
                  </div>
                  <span className="mt-0.5 font-sans text-[13px] sm:text-[13.5px] font-bold text-[#141A17] group-hover:text-[#145A45] tracking-normal leading-normal py-0.5">
                    {lang === "hi" ? "पर्ची" : "Slip"}
                  </span>
                </button>

                {/* बोलें (Mic) */}
                <button
                  type="button"
                  onClick={() => handleAIMode("voice")}
                  className="group flex flex-col items-center justify-center shrink-0 px-2 sm:px-3 lg:px-4 py-1 rounded-xl hover:bg-[#F3F4F6] transition-all cursor-pointer select-none text-center active:scale-95"
                  title={lang === "hi" ? "बोलकर सामान मंगाएं" : "Speak to Order"}
                >
                  <div className="size-8 flex items-center justify-center text-[#16201A] group-hover:text-[#145A45] group-hover:scale-110 transition-transform">
                    <Mic className="size-[22px]" strokeWidth={2.25} />
                  </div>
                  <span className="mt-0.5 font-sans text-[13px] sm:text-[13.5px] font-bold text-[#141A17] group-hover:text-[#145A45] tracking-normal leading-normal py-0.5">
                    {lang === "hi" ? "बोलें" : "Voice"}
                  </span>
                </button>

                {/* लिस्ट (ClipboardList) */}
                <button
                  type="button"
                  onClick={() => handleAIMode("text")}
                  className="group flex flex-col items-center justify-center shrink-0 px-2 sm:px-3 lg:px-4 py-1 rounded-xl hover:bg-[#F3F4F6] transition-all cursor-pointer select-none text-center active:scale-95"
                  title={
                    lang === "hi" ? "सामान की लिस्ट लिखें या पेस्ट करें" : "Type or Paste List"
                  }
                >
                  <div className="size-8 flex items-center justify-center text-[#16201A] group-hover:text-[#145A45] group-hover:scale-110 transition-transform">
                    <ClipboardList className="size-[22px]" strokeWidth={2.25} />
                  </div>
                  <span className="mt-0.5 font-sans text-[13px] sm:text-[13.5px] font-bold text-[#141A17] group-hover:text-[#145A45] tracking-normal leading-normal py-0.5">
                    {lang === "hi" ? "लिस्ट" : "List"}
                  </span>
                </button>

                {/* Right: कैसे काम करता है? */}
                <button
                  type="button"
                  onClick={() => setShowHowItWorks(true)}
                  className="hidden lg:inline-flex items-center gap-1.5 text-xs font-bold text-[#3D4C44] hover:text-[#145A45] px-3 py-1.5 rounded-full border border-[#E5E7EB] hover:border-[#145A45]/30 bg-[#FAF8F5] hover:bg-white shadow-2xs transition-all cursor-pointer shrink-0 ml-1"
                >
                  <HelpCircle className="size-3.5 text-[#145A45]" />
                  <span>{lang === "hi" ? "कैसे काम करता है?" : "How it works?"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Search Bar Row (Slim, Roomy & Clean White; hidden on /checkout) */}
        {!isCheckoutRoute && (
          <div className="border-t border-[#E5E7EB] bg-white px-3.5 py-2 md:hidden relative">
            <RotatingSearchInput
              term={term}
              setTerm={(val) => {
                setTerm(val);
                setShowSuggestions(true);
              }}
              onSubmit={submitSearch}
              onVoiceSearch={(val) => {
                setShowSuggestions(false);
                submitSearch(undefined, val);
              }}
              onFocus={() => setShowSuggestions(true)}
              variant="mobile"
              ariaLabel="Mobile search"
            />

            {/* Mobile Autocomplete Suggestions */}
            {showSuggestions && (
              <>
                {/* Click-away backdrop to close suggestions */}
                <div
                  className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px]"
                  onClick={() => setShowSuggestions(false)}
                />
                <div
                  className="absolute top-14.5 left-3 right-3 z-50 rounded-2xl border border-[#E5E7EB] bg-white p-3 shadow-xl space-y-2.5 max-h-[70vh] overflow-y-auto"
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  {!term.trim() ? (
                    <div>
                      <div className="flex items-center justify-between px-1 mb-2">
                        <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#D97706] flex items-center gap-1.5">
                          <Sparkles className="size-3 text-[#D97706]" />
                          <span>
                            {lang === "hi" ? "🔥 लोकप्रिय खोजें" : "🔥 Trending Searches"}
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowSuggestions(false)}
                          className="flex size-6 items-center justify-center rounded-full text-[#3D4C44] hover:text-[#16201A] hover:bg-[#F3F4F6] transition-colors cursor-pointer"
                          title={lang === "hi" ? "बंद करें" : "Close"}
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {trendingSearches.map((item) => {
                          const label = lang === "hi" ? item.hi : item.en;
                          return (
                            <button
                              key={item.en}
                              type="button"
                              onClick={() => {
                                setShowSuggestions(false);
                                setTerm(label);
                                submitSearch(undefined, label);
                              }}
                              className="flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-[#F3F4F6] px-2.5 py-1 text-[11px] font-semibold text-[#16201A] hover:bg-[#145A45] hover:text-white transition-all cursor-pointer shadow-2xs"
                            >
                              <span>{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <>
                      {matchingCategories.length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#3D4C44] px-1 mb-1">
                            {lang === "hi" ? "श्रेणियां" : "Categories"}
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {matchingCategories.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  setShowSuggestions(false);
                                  setTerm("");
                                  void navigate({
                                    to: "/shop",
                                    search: { category: c.slug } as never,
                                  });
                                }}
                                className="flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-semibold text-[#0F4A38]"
                              >
                                <span>{getCategoryName(c)}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {matchingProducts.length > 0 && (
                        <div className="divide-y divide-[#E5E0D5]/60">
                          {matchingProducts.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setShowSuggestions(false);
                                setTerm("");
                                void navigate({ to: "/product/$slug", params: { slug: p.slug } });
                              }}
                              className="flex items-center justify-between w-full py-1.5 px-1 text-left"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <img
                                  src={getProductImage(p)}
                                  alt={p.name}
                                  className="size-6 object-contain shrink-0"
                                />
                                <span className="text-xs font-bold text-[#16201A] truncate">
                                  {getProductName(p)}
                                </span>
                              </div>
                              <span className="text-xs font-bold text-[#0F4A38] shrink-0">
                                {inr(p.product_variants?.[0]?.price ?? 0)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="border-t border-[#E5E0D5] pt-1 text-center">
                        <button
                          type="button"
                          onClick={(e) => submitSearch(e)}
                          className="text-xs font-bold text-[#145A45]"
                        >
                          {lang === "hi"
                            ? `"${term}" के सभी परिणाम देखें →`
                            : `View all results for "${term}" →`}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </header>

      <PhoneOrderModal open={orderModalOpen} onOpenChange={setOrderModalOpen} />

      {/* ═══ "How It Works" Dialog ═══ */}
      <Dialog open={showHowItWorks} onOpenChange={setShowHowItWorks}>
        <DialogContent className="max-w-md sm:max-w-lg p-5 sm:p-6 rounded-3xl bg-white border border-[rgba(20,90,69,0.14)]">
          <DialogHeader className="text-left space-y-1 pb-2 border-b border-[#EAE6DC]">
            <div className="flex items-center gap-2">
              <Store className="size-5 sm:size-6 text-[#145A45] shrink-0" strokeWidth={2.3} />
              <DialogTitle className="text-base sm:text-lg font-bold text-[#16201A]">
                {lang === "hi"
                  ? "AI राशन सहायक कैसे काम करता है?"
                  : "How AI Grocery Assistant Works"}
              </DialogTitle>
            </div>
            <p className="text-xs text-[#3D4C44]">
              {lang === "hi"
                ? "दुकान में सामान खोजने का झंझट खत्म — 3 आसान चरणों में 100% सही रेट पर ऑर्डर!"
                : "Skip searching shelf by shelf — fill your cart in 3 quick steps!"}
            </p>
          </DialogHeader>

          <div className="space-y-2.5 py-2 text-xs">
            {/* Step 1 */}
            <div className="flex items-start gap-3 p-3 rounded-2xl bg-[#F0F7F2] border border-[#D6EADB]">
              <div className="size-7 rounded-xl bg-[#145A45] text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                1
              </div>
              <div>
                <p className="font-bold text-[#145A45] text-xs sm:text-sm">
                  {lang === "hi" ? "पर्ची फोटो, आवाज या लिस्ट दें" : "Slip, Voice or Text"}
                </p>
                <p className="text-[11px] sm:text-xs text-[#3D4841] leading-relaxed mt-0.5">
                  {lang === "hi"
                    ? "कागज पर लिखी पर्ची की फोटो खींचें, माइक दबाकर सामान बोलें, या WhatsApp लिस्ट पेस्ट करें।"
                    : "Snap a photo of your handwritten paper slip, tap the mic to speak items, or paste a list from WhatsApp."}
                </p>
              </div>
            </div>

            {/* Step 2 */}
            <div className="flex items-start gap-3 p-3 rounded-2xl bg-[#F2F6FF] border border-[#D3E2FD]">
              <div className="size-7 rounded-xl bg-[#1D4ED8] text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                2
              </div>
              <div>
                <p className="font-bold text-[#1D4ED8] text-xs sm:text-sm">
                  {lang === "hi" ? "AI दुकान से मैच करेगा" : "AI Matches Live Store Items"}
                </p>
                <p className="text-[11px] sm:text-xs text-[#3D4841] leading-relaxed mt-0.5">
                  {lang === "hi"
                    ? "Gemini AI हर सामान का सही वजन, ब्रांड और दुकान का 100% असली रेट अपने आप सेट कर देगा।"
                    : "Gemini AI automatically detects quantities, packs, and maps them to Arun Gopal Traders live inventory."}
                </p>
              </div>
            </div>

            {/* Step 3 */}
            <div className="flex items-start gap-3 p-3 rounded-2xl bg-[#FFF8EE] border border-[#F6DCBA]">
              <div className="size-7 rounded-xl bg-[#D97706] text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                3
              </div>
              <div>
                <p className="font-bold text-[#D97706] text-xs sm:text-sm">
                  {lang === "hi"
                    ? "सीधा थैला तैयार व 1-क्लिक ऑर्डर"
                    : "Instant Cart & Fast Delivery"}
                </p>
                <p className="text-[11px] sm:text-xs text-[#3D4841] leading-relaxed mt-0.5">
                  {lang === "hi"
                    ? "पूरा सामान थैले में जुड़ जाएगा। घर बैठे होम डिलीवरी पाएं या दुकान से सीधा पिकअप लें।"
                    : "Review your items and checkout with 30-min home delivery or in-store pickup."}
                </p>
              </div>
            </div>
          </div>

          {/* Action CTA Button */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                setShowHowItWorks(false);
                handleAIMode("photo");
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#145A45] to-[#258B6D] hover:from-[#0F4A38] hover:to-[#1E7259] px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs cursor-pointer transition-all active:scale-98"
            >
              <span>{lang === "hi" ? "अभी आज़माएं (पर्चा फोटो या बोलकर)" : "Try AI Now"}</span>
              <ArrowRight className="size-4" />
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
