import { Link, useRouterState } from "@tanstack/react-router";
import { ShoppingBag, ArrowRight, ChevronUp, Minus, Plus, Trash2, X, Sparkles } from "lucide-react";
import { useCart } from "@/lib/cart";
import { useLanguage } from "@/lib/i18n";
import { inr } from "@/lib/format";
import { DEFAULT_PRODUCT_PLACEHOLDER } from "@/lib/product-images";
import { useEffect, useState } from "react";

export function FloatingCartBar() {
  const { items, count: cartCount, subtotal, savings, setQty, remove } = useCart();
  const { lang, getProductName, getVariantLabel } = useLanguage();
  const currentPath = useRouterState({ select: (s) => s.location.pathname });
  const [pulse, setPulse] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Trigger subtle tactile pulse when cart changes
  useEffect(() => {
    if (cartCount > 0) {
      setPulse(true);
      const timer = setTimeout(() => setPulse(false), 320);
      return () => clearTimeout(timer);
    }
    setPreviewOpen(false);
    return undefined;
  }, [cartCount, subtotal]);

  // Close inline preview when navigating or pressing Escape
  useEffect(() => {
    setPreviewOpen(false);
  }, [currentPath]);

  useEffect(() => {
    if (!previewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewOpen]);

  // Hide on admin routes, or inside product/cart/checkout funnels that already render dedicated CTA bars
  if (
    cartCount <= 0 ||
    currentPath.startsWith("/admin") ||
    currentPath.startsWith("/product/") ||
    currentPath === "/cart" ||
    currentPath === "/checkout"
  ) {
    return null;
  }

  const isHindi = lang === "hi";

  return (
    <>
      {previewOpen && (
        <button
          type="button"
          aria-label={isHindi ? "प्रिव्यू बंद करें" : "Close cart preview"}
          onClick={() => setPreviewOpen(false)}
          className="fixed inset-0 z-40 bg-black/15 backdrop-blur-[1px] cursor-default"
        />
      )}

      <div
        aria-label="Floating Cart Bar"
        className="fixed z-45 pointer-events-none bottom-[calc(3.85rem+env(safe-area-inset-bottom)+8px)] inset-x-0 px-3 flex flex-col items-center lg:inset-x-auto lg:right-7 lg:bottom-6 lg:px-0 lg:items-end select-none"
      >
        {/* Expandable Compact Quick-Preview Card (Shows selected items inline) */}
        {previewOpen && (
          <div
            data-lenis-prevent
            role="dialog"
            aria-label={isHindi ? "थैले का सारांश" : "Selected Cart Items"}
            className="pointer-events-auto mb-2 w-[min(calc(100vw-1.5rem),350px)] rounded-2xl bg-white/98 backdrop-blur-xl border border-[#D4E4DA] shadow-[0_14px_36px_-6px_rgba(12,56,42,0.28)] overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-200"
          >
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#F4F9F6] border-b border-[#E3ECE6]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-extrabold text-[#0B4635]">
                  {isHindi ? `चुने गए सामान (${cartCount})` : `Selected Items (${cartCount})`}
                </span>
                {savings > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold text-[#145A45]">
                    <Sparkles className="size-2.5" />
                    {isHindi ? `बचत ${inr(savings)}` : `Save ${inr(savings)}`}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label={isHindi ? "बंद करें" : "Close"}
                className="grid size-6 place-items-center rounded-full text-[#4A5568] hover:bg-white hover:text-[#16201A] transition-colors cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            </div>

            <div className="max-h-[240px] overflow-y-auto divide-y divide-[#F0F4F1] px-3 py-1">
              {items.map((item) => {
                const title = getProductName(item);
                const variantLabel = getVariantLabel(item);
                return (
                  <div key={item.variantId} className="flex items-center gap-2.5 py-2">
                    <Link
                      to="/product/$slug"
                      params={{ slug: item.slug }}
                      onClick={() => setPreviewOpen(false)}
                      className="size-10 rounded-lg bg-[#F9FBF9] border border-[#E6ECE7] p-0.5 shrink-0 flex items-center justify-center overflow-hidden"
                    >
                      <img
                        src={item.imageUrl || DEFAULT_PRODUCT_PLACEHOLDER}
                        alt={title}
                        className="size-full object-contain"
                        onError={(e) => {
                          if (e.currentTarget.src !== DEFAULT_PRODUCT_PLACEHOLDER) {
                            e.currentTarget.src = DEFAULT_PRODUCT_PLACEHOLDER;
                          }
                        }}
                      />
                    </Link>

                    <div className="flex-1 min-w-0 text-left">
                      <Link
                        to="/product/$slug"
                        params={{ slug: item.slug }}
                        onClick={() => setPreviewOpen(false)}
                        className="text-xs font-bold text-[#16201A] hover:text-[#145A45] truncate block leading-snug"
                      >
                        {title}
                      </Link>
                      <p className="text-[10.5px] text-[#526058] truncate">
                        {variantLabel} · <strong className="text-[#145A45]">{inr(item.price * item.qty)}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <div className="flex h-6.5 items-center rounded-lg border border-[#145A45]/25 bg-[#EFF6F1] px-0.5">
                        <button
                          type="button"
                          onClick={() => setQty(item.variantId, item.qty - 1)}
                          aria-label="Decrease"
                          className="grid size-5 place-items-center rounded text-[#145A45] hover:bg-white cursor-pointer"
                        >
                          <Minus className="size-2.5 stroke-[2.5]" />
                        </button>
                        <span className="w-5 text-center text-[11px] font-extrabold text-[#145A45]">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          disabled={item.qty >= item.stock}
                          onClick={() => setQty(item.variantId, item.qty + 1)}
                          aria-label="Increase"
                          className="grid size-5 place-items-center rounded text-[#145A45] hover:bg-white disabled:opacity-35 cursor-pointer"
                        >
                          <Plus className="size-2.5 stroke-[2.5]" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => remove(item.variantId)}
                        aria-label={isHindi ? "हटाएं" : "Remove"}
                        className="grid size-6 place-items-center rounded-lg text-[#9CA3AF] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#FAFBF9] border-t border-[#E8EFEA]">
              <Link
                to="/cart"
                onClick={() => setPreviewOpen(false)}
                className="flex-1 text-center rounded-xl border border-[#CFE1D6] bg-white hover:bg-[#EFF6F1] py-1.5 text-[11.5px] font-bold text-[#145A45] transition-colors"
              >
                {isHindi ? "पूरा थैला" : "Full Cart"}
              </Link>
              <Link
                to="/checkout"
                onClick={() => setPreviewOpen(false)}
                className="flex-1 text-center rounded-xl bg-[#145A45] hover:bg-[#0D4031] py-1.5 text-[11.5px] font-bold text-white shadow-xs transition-colors"
              >
                {isHindi ? "ऑर्डर करें →" : "Checkout →"}
              </Link>
            </div>
          </div>
        )}

        {/* Compact Sleek Floating Pill */}
        <div
          className={`pointer-events-auto inline-flex items-center gap-2 sm:gap-2.5 pl-1.5 pr-1.5 py-1.5 rounded-full bg-[#0C3E2F]/95 backdrop-blur-md text-white border border-emerald-400/25 shadow-[0_8px_22px_-4px_rgba(9,42,32,0.38),inset_0_1px_0_rgba(255,255,255,0.16)] transition-transform duration-200 ${
            pulse ? "scale-[1.03] ring-2 ring-emerald-400/40" : ""
          }`}
        >
          {/* Tap Left Summary to Inspect / Edit Items Inline */}
          <button
            type="button"
            onClick={() => setPreviewOpen((prev) => !prev)}
            aria-expanded={previewOpen}
            aria-label={isHindi ? "चुने गए सामान देखें" : "Preview selected items"}
            className="flex items-center gap-2 pl-0.5 pr-1.5 py-0.5 rounded-full hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
          >
            <div className="grid size-7.5 place-items-center rounded-full bg-white/12 border border-white/15 shrink-0">
              <ShoppingBag className="size-3.5 text-amber-300" strokeWidth={2.2} />
            </div>

            <div className="flex items-center gap-1.5 text-left whitespace-nowrap">
              <span className="font-sans text-xs sm:text-[13px] font-extrabold text-white tracking-tight">
                {inr(subtotal)}
              </span>
              <span className="text-[11px] font-medium text-emerald-100/85">
                • {cartCount} {isHindi ? "सामान" : cartCount === 1 ? "item" : "items"}
              </span>
              <ChevronUp
                className={`size-3.5 text-emerald-200/90 transition-transform duration-200 ${
                  previewOpen ? "rotate-180" : ""
                }`}
              />
            </div>
          </button>

          {/* Compact White View Cart CTA Pill */}
          <Link
            to="/cart"
            preload="intent"
            onClick={() => setPreviewOpen(false)}
            className="inline-flex items-center gap-1 rounded-full bg-white hover:bg-[#F3F8F5] text-[#0A3326] px-3 py-1.5 text-[11.5px] sm:text-xs font-extrabold shadow-xs active:scale-95 transition-all shrink-0"
          >
            <span>{isHindi ? "थैला देखें" : "View Cart"}</span>
            <ArrowRight className="size-3 text-[#145A45]" strokeWidth={2.5} />
          </Link>
        </div>
      </div>
    </>
  );
}
