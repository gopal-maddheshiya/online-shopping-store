import { Link } from "@tanstack/react-router";
import { Plus, Minus, Check, ChevronDown } from "lucide-react";
import { useCartActions, useCartItemQty } from "@/lib/cart";
import { useLanguage } from "@/lib/i18n";
import { getProductImage, DEFAULT_PRODUCT_PLACEHOLDER } from "@/lib/product-images";
import { isImageLoaded, markImageLoaded } from "@/lib/image-cache";
import { type Product } from "@/lib/queries";
import { discountPercent, inr } from "@/lib/format";
import { useState, useMemo, useCallback, memo } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";

function ProductCardInner({ product }: { product: Product }) {
  const { add, setQty } = useCartActions();
  const { t, lang, getProductName, getVariantLabel } = useLanguage();

  const variants = useMemo(() => {
    return (product.product_variants ?? [])
      .filter((v) => v.is_active)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [product.product_variants]);

  const [selectedVariantId, setSelectedVariantId] = useState<string>(variants[0]?.id ?? "");
  const imgSrc = useMemo(() => getProductImage(product), [product]);
  const [imgLoaded, setImgLoaded] = useState(() => isImageLoaded(imgSrc));

  const activeVariant = useMemo(() => {
    return variants.find((v) => v.id === selectedVariantId) ?? variants[0];
  }, [variants, selectedVariantId]);

  // Fine-grained subscription: only re-renders when THIS variant's quantity changes!
  const inCartQty = useCartItemQty(activeVariant?.id);
  const stock = activeVariant?.stock ?? 0;
  const off = useMemo(() => {
    return activeVariant
      ? discountPercent(Number(activeVariant.mrp), Number(activeVariant.price))
      : 0;
  }, [activeVariant]);

  const localizedProductName = getProductName(product);

  const handleAddToCart = useCallback(() => {
    if (!activeVariant || activeVariant.stock <= 0) return;
    add({
      variantId: activeVariant.id,
      productId: product.id,
      slug: product.slug,
      name: localizedProductName,
      name_en: product.name_en || product.name,
      name_hi: product.name_hi || null,
      variantLabel: getVariantLabel(activeVariant) || "1 pack",
      variantLabel_en: activeVariant.label_en || activeVariant.label,
      variantLabel_hi: activeVariant.label_hi || null,
      price: Number(activeVariant.price),
      mrp: Number(activeVariant.mrp),
      imageUrl: imgSrc,
      stock: activeVariant.stock,
    });
  }, [activeVariant, add, product, localizedProductName, getVariantLabel, imgSrc]);

  const handleDecreaseQty = useCallback(() => {
    if (!activeVariant) return;
    setQty(activeVariant.id, inCartQty - 1);
  }, [activeVariant, inCartQty, setQty]);

  const handleIncreaseQty = useCallback(() => {
    if (!activeVariant || inCartQty >= stock) return;
    setQty(activeVariant.id, inCartQty + 1);
  }, [activeVariant, inCartQty, stock, setQty]);

  return (
    <div
      className="group relative isolate flex flex-col justify-between w-full h-full bg-white rounded-xl sm:rounded-2xl border border-[#E5EAE6] hover:border-[#145A45]/40 shadow-[0_2px_8px_rgba(0,0,0,0.03),0_1px_2px_rgba(0,0,0,0.02)] hover:shadow-[0_8px_20px_rgba(20,90,69,0.08)] hover:-translate-y-0.5 transition-all duration-200 overflow-hidden"
      style={{ boxSizing: "border-box", width: "100%", maxWidth: "100%", minWidth: 0 }}
    >
      {/* 1. Framed Product Image Canvas (Consistent studio padding + isolated stacking context keeps badge inside card) */}
      <div className="relative isolate w-full aspect-square bg-white border-b border-[#F1F5F2] overflow-hidden">
        {/* Top-Left: Luxury Royal Emerald Discount Tag (z-20 always above product image) */}
        {off > 0 && (
          <div className="absolute top-2 left-2 z-20 pointer-events-none select-none">
            <span className="inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-[#0C382A] via-[#145A45] to-[#0A3326] text-white px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-black tracking-tight shadow-[0_2px_6px_rgba(12,56,42,0.32),inset_0_1px_0_rgba(255,255,255,0.2)] border border-emerald-400/35 backdrop-blur-xs leading-none">
              <span className="font-sans font-black text-white">{off}%</span>
              <span className="text-[9px] sm:text-[9.5px] font-extrabold text-amber-300 tracking-tight">
                {lang === "hi" ? "छूट" : "OFF"}
              </span>
            </span>
          </div>
        )}

        <Link
          to="/product/$slug"
          params={{ slug: product.slug }}
          className="relative size-full p-2 sm:p-2.5 flex items-center justify-center overflow-hidden"
        >
          {!imgLoaded && (
            <div className="absolute inset-0 img-loading-shimmer pointer-events-none" />
          )}
          <img
            ref={(el) => {
              if (el && el.complete) {
                if (el.naturalWidth > 0 && !imgLoaded) {
                  markImageLoaded(imgSrc);
                  setImgLoaded(true);
                } else if (el.naturalWidth === 0 && el.src !== DEFAULT_PRODUCT_PLACEHOLDER) {
                  el.src = DEFAULT_PRODUCT_PLACEHOLDER;
                  setImgLoaded(true);
                }
              }
            }}
            src={imgSrc}
            alt={localizedProductName}
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            width={200}
            height={200}
            onLoad={(e) => {
              if (e.currentTarget.naturalWidth === 0 && e.currentTarget.src !== DEFAULT_PRODUCT_PLACEHOLDER) {
                e.currentTarget.src = DEFAULT_PRODUCT_PLACEHOLDER;
              }
              markImageLoaded(imgSrc);
              setImgLoaded(true);
            }}
            onError={(e) => {
              markImageLoaded(imgSrc);
              setImgLoaded(true);
              if (e.currentTarget.src !== DEFAULT_PRODUCT_PLACEHOLDER) {
                e.currentTarget.src = DEFAULT_PRODUCT_PLACEHOLDER;
              }
            }}
            className="relative z-10 size-full object-contain mx-auto transition-transform duration-200 ease-out group-hover:scale-105 select-none opacity-100"
          />

          {/* Out of Stock Overlay */}
          {stock <= 0 && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/85 backdrop-blur-[1px] z-30">
              <span className="rounded-md bg-stone-100 border border-stone-200 px-2 py-0.5 text-[10.5px] font-medium text-stone-600 shadow-2xs">
                {t.outOfStock}
              </span>
            </div>
          )}
        </Link>
      </div>

      {/* 2. Product Details Section (Clean comfortable padding & uniform rhythm) */}
      <div className="flex flex-1 flex-col justify-between min-w-0 w-full p-2.5 sm:p-3 pt-2">
        {/* Product Name Title: compact 2-line uniform slot */}
        <Link
          to="/product/$slug"
          params={{ slug: product.slug }}
          className="line-clamp-2 text-[13.5px] sm:text-[14.5px] font-bold text-[#16201A] group-hover:text-[#145A45] transition-colors leading-[1.38] break-words min-h-[2.76em]"
          title={localizedProductName}
        >
          {localizedProductName}
        </Link>

        {/* Variant / Pack Size Selector: consistent 28px slot prevents vertical jump between 1-pack & multi-pack cards */}
        <div className="mt-1.5 w-full h-[28px] flex items-center">
          {variants.length > 1 ? (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="group/pill w-full flex items-center justify-between rounded-lg bg-[#F3F7F4] hover:bg-[#E8F2EC] border border-[#CFE1D6] text-[#145A45] text-xs sm:text-[13px] font-semibold px-2 py-1 transition-all cursor-pointer select-none outline-none focus-visible:ring-1 focus-visible:ring-[#145A45] active:scale-98"
                  onClick={(e) => e.stopPropagation()}
                  aria-label="Select pack size"
                >
                  <span className="truncate">
                    {activeVariant ? getVariantLabel(activeVariant) : t.singlePackLabel}
                  </span>
                  <ChevronDown className="size-3 text-[#145A45] shrink-0 opacity-70 group-hover/pill:opacity-100 transition-transform duration-200 group-data-[state=open]/pill:rotate-180" />
                </button>
              </DropdownMenuTrigger>

              <DropdownMenuContent
                align="start"
                sideOffset={4}
                collisionPadding={8}
                onCloseAutoFocus={(e) => e.preventDefault()}
                className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[var(--radix-dropdown-menu-trigger-width)] p-1 rounded-xl bg-white/98 backdrop-blur-md border border-[#D5E2D9] shadow-lg z-50 data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 variant-dropdown-animated"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="space-y-0.5 max-h-[180px] overflow-y-auto">
                  {variants.map((v) => {
                    const isSelected = v.id === activeVariant?.id;
                    const isOutOfStock = v.stock <= 0;

                    return (
                      <DropdownMenuItem
                        key={v.id}
                        disabled={isOutOfStock}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isOutOfStock) {
                            setSelectedVariantId(v.id);
                          }
                        }}
                        className={`flex items-center justify-between px-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors outline-none ${isSelected
                          ? "bg-[#EBF5EF] text-[#145A45] font-bold"
                          : isOutOfStock
                            ? "text-stone-400 opacity-50 cursor-not-allowed"
                            : "text-[#1F2923] hover:bg-[#F4F7F5] font-medium"
                          }`}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          {isSelected ? (
                            <Check className="size-3 text-[#145A45] stroke-[3] shrink-0" />
                          ) : (
                            <span className="size-3 shrink-0" />
                          )}
                          <span className="truncate">{getVariantLabel(v)}</span>
                        </div>
                        <span className="font-bold price-flipkart text-[#145A45] shrink-0 ml-2">
                          {inr(Number(v.price))}
                        </span>
                      </DropdownMenuItem>
                    );
                  })}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <div className="text-xs sm:text-[13px] text-[#526058] font-medium truncate py-0.5">
              {activeVariant?.label ? getVariantLabel(activeVariant) : t.singlePackLabel}
            </div>
          )}
        </div>

        {/* 4. Bottom Price & Action Section: Dedicated Price Row + Full-Width Action Button */}
        <div className="mt-auto pt-2 flex flex-col gap-1.5 w-full">
          {/* Price Stack: 17px-18.5px Bold */}
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="text-[17px] sm:text-[18.5px] font-black text-[#145A45] tracking-tight font-sans price-flipkart">
              {inr(activeVariant?.price ?? 0)}
            </span>
            {off > 0 && activeVariant?.mrp ? (
              <span className="text-xs sm:text-[13px] text-[#7A8880] line-through font-normal price-flipkart">
                {inr(activeVariant.mrp)}
              </span>
            ) : null}
          </div>

          {/* Action Button: Full Width, Generous 34px Touch Target */}
          <div className="w-full">
            {stock <= 0 ? (
              <div className="h-8.5 w-full rounded-xl border border-stone-200 bg-stone-50 text-stone-400 text-xs font-semibold flex items-center justify-center select-none">
                {t.outOfStock || "Out of Stock"}
              </div>
            ) : inCartQty > 0 ? (
              <div className="flex h-8.5 w-full items-center justify-between rounded-xl bg-[#145A45] text-white px-2 shadow-2xs">
                <button
                  type="button"
                  onClick={handleDecreaseQty}
                  className="flex size-7 items-center justify-center rounded-lg text-white hover:bg-white/20 active:scale-90 transition-all cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  <Minus className="size-3.5 stroke-[2.5]" />
                </button>
                <span className="text-sm font-bold text-white px-2 text-center select-none price-flipkart">
                  {inCartQty}
                </span>
                <button
                  type="button"
                  disabled={inCartQty >= stock}
                  onClick={handleIncreaseQty}
                  className="flex size-7 items-center justify-center rounded-lg text-white hover:bg-white/20 active:scale-90 transition-all disabled:opacity-40 cursor-pointer"
                  aria-label="Increase quantity"
                >
                  <Plus className="size-3.5 stroke-[2.5]" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleAddToCart}
                className="h-8.5 w-full rounded-xl border border-[#145A45] bg-[#F2F8F4] hover:bg-[#145A45] text-[#145A45] hover:text-white font-bold text-xs sm:text-sm tracking-wide uppercase transition-all shadow-2xs active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Plus className="size-3.5 stroke-[2.5]" />
                <span>{t.add || "ADD"}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export const ProductCard = memo(ProductCardInner);

export function ProductCardSkeleton() {
  return (
    <div
      className="flex flex-col justify-between w-full h-full bg-white rounded-xl sm:rounded-2xl border border-[#E5EAE6] shadow-[0_2px_8px_rgba(0,0,0,0.03)] overflow-hidden"
      style={{ boxSizing: "border-box", width: "100%", maxWidth: "100%", minWidth: 0 }}
    >
      {/* Flush Product Image Skeleton */}
      <div className="relative w-full aspect-square overflow-hidden bg-[#FAFBF9] rounded-b-md sm:rounded-b-lg flex items-center justify-center">
        <Skeleton className="size-full rounded-none" />
        {/* Discount Tag skeleton */}
        <div className="absolute top-2 left-2 z-10 w-11 h-4 rounded-md overflow-hidden bg-blue-100/50 shadow-2xs">
          <Skeleton className="size-full" />
        </div>
      </div>

      {/* Product Information Skeleton */}
      <div className="flex flex-col flex-1 justify-between p-2.5 sm:p-3 pt-2 space-y-1">
        <div className="space-y-1">
          <Skeleton className="w-full h-4 rounded-md" />
          <Skeleton className="w-3/4 h-3.5 rounded-md" />
          <Skeleton className="w-16 h-4.5 rounded-md mt-1" />
        </div>

        {/* Price & Add Button Footer Skeleton */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center gap-1.5">
            <Skeleton className="w-16 sm:w-20 h-5 rounded-md" />
            <Skeleton className="w-12 h-3.5 rounded-md" />
          </div>
          <Skeleton className="w-full h-8.5 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
