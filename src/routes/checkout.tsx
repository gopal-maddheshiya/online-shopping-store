import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useRef } from "react";
import {
  Truck,
  Store,
  CreditCard,
  Banknote,
  QrCode,
  Tag,
  ShieldCheck,
  PhoneCall,
  CheckCircle2,
  ArrowLeft,
  ShoppingBag,
  Info,
  MapPin,
  Plus,
  Pencil,
  ChevronDown,
  ChevronUp,
  Smartphone,
  Copy,
  ExternalLink,
  Lock,
  RefreshCw,
  AlertCircle,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { useAuth } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { NOINDEX_ROBOTS_META } from "@/lib/seo";
import {
  settingsQuery,
  productsQuery,
  couponsQuery,
  userAddressesQuery,
  type Coupon,
  type CustomerAddress,
} from "@/lib/queries";
import { supabase } from "@/integrations/supabase/client";
import { inr, telHref } from "@/lib/format";
import { registerPlacedOrder, saveTrackOrderPrefill } from "@/lib/orders";
import { broadcastNewOrder } from "@/lib/realtime-sync";
import { sendTelegramOrderNotification } from "@/lib/notifications";
import {
  loadRazorpayScript,
  getPublicRazorpayKey,
  generateUpiUri,
  generateQrCodeUrl,
  recordPaymentAttemptOnServer,
  verifyPaymentWithServer,
  claimUpiPaymentOnServer,
  recordPaymentFailureOnServer,
  type PaymentMethod,
  type RazorpayOptions,
} from "@/lib/payment-gateway";



export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      ...NOINDEX_ROBOTS_META,
      { title: "चेकआउट और ऑर्डर कन्फर्म करें | Checkout | Arun Gopal Traders" },
      {
        name: "description",
        content: "Complete your grocery order with home delivery in Maharajganj or store pickup.",
      },
    ],
  }),
  component: CheckoutPage,
});

function CheckoutPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { items, subtotal, clear, syncWithCatalog, hydrated } = useCart();
  const { user, profile } = useAuth();
  const { lang, t, getProductName, getVariantLabel } = useLanguage();
  const { data: settings } = useQuery(settingsQuery);
  const { data: allProducts } = useQuery(productsQuery());
  const { data: coupons } = useQuery(couponsQuery);
  const { data: savedAddresses = [] } = useQuery(userAddressesQuery(user?.id));

  // Form State
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [orderType, setOrderType] = useState<"delivery" | "pickup">(() =>
    settings?.delivery_enabled ? "delivery" : "pickup",
  );
  const [house, setHouse] = useState("");
  const [area, setArea] = useState("");
  const [landmark, setLandmark] = useState("");
  const [city, setCity] = useState("Maharajganj");
  const [pincode, setPincode] = useState("273303");
  const [instructions, setInstructions] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<string>(() =>
    settings?.online_payment_enabled !== false
      ? "upi"
      : settings?.delivery_enabled
        ? "cod"
        : "pay_at_store",
  );

  // Address selection state
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [isCustomAddress, setIsCustomAddress] = useState(false);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [saveNewAddressToProfile, setSaveNewAddressToProfile] = useState(true);

  // Coupon State
  const [couponCode, setCouponCode] = useState("");
  const [couponError, setCouponError] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponDiscount, setCouponDiscount] = useState(0);

  // Loading & Payment States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [dynamicQrModalOpen, setDynamicQrModalOpen] = useState(false);
  const [upiModalOpen, setUpiModalOpen] = useState(false);
  const [activeOrderForPayment, setActiveOrderForPayment] = useState<{
    id: string;
    orderNo: string;
    amount: number;
    cleanPhone: string;
    gatewayOrderId?: string;
  } | null>(null);
  const [activeUpiUri, setActiveUpiUri] = useState<string>("");
  const [upiCopied, setUpiCopied] = useState(false);
  const [upiUtrRef, setUpiUtrRef] = useState("");
  const [isVerifyingQrPayment, setIsVerifyingQrPayment] = useState(false);

  const isMobileDevice =
    typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  // Keep cart prices & stock in sync with live catalog even when visiting /checkout directly
  useEffect(() => {
    if (hydrated && allProducts && allProducts.length > 0) {
      syncWithCatalog(allProducts);
    }
  }, [hydrated, allProducts, syncWithCatalog]);

  // Prefill customer details if user is authenticated or has stored info
  useEffect(() => {
    if (profile) {
      if (profile.full_name) setName((prev) => prev || profile.full_name || "");
      if (profile.phone) setPhone((prev) => prev || profile.phone?.replace(/\D/g, "").slice(-10) || "");
      if (profile.email) setEmail((prev) => prev || profile.email || "");
    } else {
      const storedPhone = localStorage.getItem("agt.last_phone");
      const storedName = localStorage.getItem("agt.last_name");
      if (storedPhone) setPhone((prev) => prev || storedPhone);
      if (storedName) setName((prev) => prev || storedName);
    }
  }, [profile]);

  // Synchronize saved addresses from profile
  useEffect(() => {
    if (savedAddresses && savedAddresses.length > 0) {
      const currentSelected = savedAddresses.find((a) => a.id === selectedAddressId);
      if (!isCustomAddress && (!selectedAddressId || !currentSelected)) {
        const defaultAddr = savedAddresses.find((a) => a.is_default) || savedAddresses[0];
        if (defaultAddr) {
          setSelectedAddressId(defaultAddr.id);
          setHouse(defaultAddr.house || "");
          setArea(defaultAddr.area || "");
          setLandmark(defaultAddr.landmark || "");
          setCity(defaultAddr.city || "Maharajganj");
          setPincode(defaultAddr.pincode || "273303");
          if (defaultAddr.name) setName(defaultAddr.name);
          if (defaultAddr.phone) setPhone(defaultAddr.phone.replace(/\D/g, "").slice(-10));
        }
      }
    } else if (!user) {
      const storedAddress = localStorage.getItem("agt.last_address");
      if (storedAddress && !house && !area) {
        try {
          const addr = JSON.parse(storedAddress);
          if (addr.house) setHouse(addr.house);
          if (addr.area) setArea(addr.area);
          if (addr.landmark) setLandmark(addr.landmark);
          if (addr.pincode) setPincode(addr.pincode);
        } catch {
          // Ignore JSON parse failure for last address
        }
      }
    }
  }, [savedAddresses, user, isCustomAddress, selectedAddressId]);


  // Delivery configuration & Calculations
  const isDeliveryEnabled = Boolean(settings?.delivery_enabled);

  useEffect(() => {
    if (!isDeliveryEnabled && orderType !== "pickup") {
      setOrderType("pickup");
    }
  }, [isDeliveryEnabled, orderType]);

  const freeDeliveryThreshold = Number(settings?.free_delivery_threshold ?? 499);
  const standardDeliveryFee = Number(settings?.delivery_fee ?? 30);
  const minOrderValue = Number(settings?.min_order_value ?? 99);

  const deliveryFee =
    !isDeliveryEnabled || orderType === "pickup" || subtotal >= freeDeliveryThreshold
      ? 0
      : standardDeliveryFee;

  // Calculate discount when subtotal or coupon changes
  useEffect(() => {
    if (!appliedCoupon) {
      setCouponDiscount(0);
      return;
    }
    if (subtotal < appliedCoupon.min_order) {
      const msg =
        lang === "hi"
          ? `इस कूपन के लिए न्यूनतम ऑर्डर ${inr(appliedCoupon.min_order)} होना चाहिए`
          : `Coupon requires minimum order of ${inr(appliedCoupon.min_order)}`;
      setCouponError(msg);
      toast.error(msg);
      setAppliedCoupon(null);
      setCouponDiscount(0);
      return;
    }
    let disc = 0;
    if (appliedCoupon.discount_type === "percent") {
      disc = (subtotal * appliedCoupon.value) / 100;
      if (appliedCoupon.max_discount) disc = Math.min(disc, appliedCoupon.max_discount);
    } else {
      disc = appliedCoupon.value;
    }
    setCouponDiscount(Math.min(disc, subtotal));
  }, [appliedCoupon, subtotal]);

  const grandTotal = Math.max(0, subtotal - couponDiscount + deliveryFee);

  // Dynamic Payment Methods allowed by Admin settings
  const onlinePaymentsEnabled = settings?.online_payment_enabled !== false;
  const enabledMethods: string[] =
    settings?.enabled_payment_methods && Array.isArray(settings.enabled_payment_methods)
      ? settings.enabled_payment_methods
      : ["upi", "card", "qr", "cod", "pay_at_store"];

  const isUpiAllowed = onlinePaymentsEnabled && enabledMethods.includes("upi");
  const isCardAllowed = onlinePaymentsEnabled && enabledMethods.includes("card");
  const isQrAllowed = onlinePaymentsEnabled && enabledMethods.includes("qr");
  const isCodAllowed = isDeliveryEnabled && orderType === "delivery" && enabledMethods.includes("cod");
  const isPayAtStoreAllowed =
    orderType === "pickup" &&
    (enabledMethods.includes("pay_at_store") || enabledMethods.includes("cod"));

  useEffect(() => {
    const validMethods: string[] = [];
    if (isUpiAllowed) validMethods.push("upi");
    if (isCardAllowed) validMethods.push("card");
    if (isQrAllowed) validMethods.push("qr");
    if (isCodAllowed) validMethods.push("cod");
    if (isPayAtStoreAllowed) validMethods.push("pay_at_store");

    if (validMethods.length > 0 && !validMethods.includes(paymentMethod)) {
      setPaymentMethod(validMethods[0] || "cod");
    }
  }, [isUpiAllowed, isCardAllowed, isQrAllowed, isCodAllowed, isPayAtStoreAllowed, paymentMethod]);

  function handleApplyCoupon(e: React.FormEvent) {
    e.preventDefault();
    setCouponError(null);
    const code = couponCode.trim().toUpperCase();
    if (!code) {
      const msg = lang === "hi" ? "कृपया कूपन कोड दर्ज करें" : "Please enter a coupon code";
      setCouponError(msg);
      return;
    }

    const found = (coupons ?? []).find((c) => c.code.toUpperCase() === code && c.is_active);
    if (!found) {
      const msg =
        lang === "hi"
          ? "अमान्य या समाप्त कूपन कोड दर्ज किया गया है"
          : "Invalid or expired coupon code";
      setCouponError(msg);
      toast.error(msg);
      return;
    }

    const nowMs = Date.now();
    if (found.starts_at && nowMs < new Date(found.starts_at).getTime()) {
      const msg = lang === "hi" ? "यह कूपन अभी शुरू नहीं हुआ है" : "This coupon is not active yet";
      setCouponError(msg);
      toast.error(msg);
      return;
    }
    if (found.ends_at && nowMs > new Date(found.ends_at).getTime()) {
      const msg = lang === "hi" ? "यह कूपन कोड समाप्त हो चुका है" : "This coupon code has expired";
      setCouponError(msg);
      toast.error(msg);
      return;
    }
    if (found.usage_limit !== null && found.usage_limit !== undefined && found.used_count >= found.usage_limit) {
      const msg = lang === "hi" ? "इस कूपन की उपयोग सीमा पूरी हो चुकी है" : "Coupon usage limit reached";
      setCouponError(msg);
      toast.error(msg);
      return;
    }

    if (subtotal < found.min_order) {
      const msg =
        lang === "hi"
          ? `इस कूपन के लिए न्यूनतम ऑर्डर ${inr(found.min_order)} होना आवश्यक है`
          : `Minimum order value of ${inr(found.min_order)} required for this coupon`;
      setCouponError(msg);
      toast.error(msg);
      return;
    }

    setCouponError(null);
    setAppliedCoupon(found);
    toast.success(
      lang === "hi" ? `कूपन ${found.code} सफलतापूर्वक लागू हो गया!` : `Coupon ${found.code} applied successfully!`
    );
  }

  function focusFieldById(id: string) {
    if (typeof document === "undefined") return;
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => el.focus({ preventScroll: true }), 180);
    }
  }

  function reportCheckoutError(msg: string) {
    setOrderError(msg);
    toast.error(msg, { duration: 7000 });
  }

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();

    if (isSubmitting || isProcessingPayment) return;
    setOrderError(null);

    if (!name.trim()) {
      focusFieldById("cust-name");
      reportCheckoutError(lang === "hi" ? "कृपया अपना पूरा नाम दर्ज करें" : "Please provide your full name");
      return;
    }
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    if (cleanPhone.length !== 10) {
      focusFieldById("cust-phone");
      reportCheckoutError(
        lang === "hi" ? "कृपया 10 अंकों का मान्य भारतीय मोबाइल नंबर दर्ज करें" : "Please enter a valid 10-digit Indian mobile number",
      );
      return;
    }
    if (orderType === "delivery" && (!house.trim() || !area.trim())) {
      focusFieldById(!house.trim() ? "addr-house" : "addr-area");
      reportCheckoutError(
        lang === "hi" ? "कृपया अपना डिलीवरी पता दर्ज करें" : "Please provide your delivery address (house/shop no and area)",
      );
      return;
    }
    if (orderType === "delivery" && minOrderValue > 0 && subtotal < minOrderValue) {
      reportCheckoutError(
        lang === "hi" ? `होम डिलीवरी के लिए न्यूनतम ऑर्डर ${inr(minOrderValue)} होना चाहिए` : `Minimum order amount for home delivery is ${inr(minOrderValue)}`,
      );
      return;
    }

    // Pre-order stock validation: Ensure no items are out of stock
    const outOfStockItems = items.filter((it) => it.stock !== undefined && it.stock <= 0);
    if (outOfStockItems.length > 0) {
      const names = outOfStockItems.map((it) => it.name_hi || it.name).join(", ");
      reportCheckoutError(
        lang === "hi"
          ? `माफ़ करें, ये उत्पाद आउट ऑफ स्टॉक हैं: ${names}`
          : `Sorry, these items are currently out of stock: ${names}`,
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const orderPayload = {
        user_id: user?.id ?? null,
        customer_name: name.trim(),
        customer_phone: cleanPhone,
        customer_email: email.trim() || null,
        order_type: orderType,
        address:
          orderType === "delivery"
            ? {
              house: house.trim(),
              area: area.trim(),
              landmark: landmark.trim(),
              city: city.trim(),
              pincode: pincode.trim(),
              instructions: instructions.trim(),
            }
            : { note: "Store Pickup at Ramnagar, Adda Bazar Road, Maharajganj" },
        subtotal,
        discount: couponDiscount,
        delivery_fee: deliveryFee,
        total: grandTotal,
        coupon_code: appliedCoupon?.code ?? null,
        payment_method: paymentMethod,
        payment_status: paymentMethod === "cod" || paymentMethod === "pay_at_store" ? "pending" : "pending",
        status: "placed",
        notes: instructions.trim() || null,
      };

      const itemsPayload = items.map((it) => ({
        product_id: it.productId,
        variant_id: it.variantId,
        name: it.name,
        name_en: it.name_en || it.name,
        name_hi: it.name_hi || null,
        variant_label: it.variantLabel,
        variant_label_en: it.variantLabel_en || it.variantLabel,
        variant_label_hi: it.variantLabel_hi || null,
        price: it.price,
        mrp: it.mrp,
        qty: it.qty,
        image_url: it.imageUrl,
      }));

      // 1. Authoritative server-side order creation via place_order RPC (locks stock, validates prices & coupon)
      const callPlaceOrderRpc = supabase.rpc.bind(supabase) as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: { message?: string } | null }>;
      const { data: rpcRes, error: rpcErr } = await callPlaceOrderRpc(
        "place_order",
        {
          _order_payload: orderPayload,
          _items_payload: itemsPayload,
        },
      );

      if (rpcErr || !rpcRes || typeof rpcRes !== "object" || !(rpcRes as { success?: boolean }).success) {
        throw new Error(rpcErr?.message || "Could not place order safely. Please try again.");
      }

      const rpcPayload = rpcRes as {
        order_no?: string;
        order_id?: string;
        total?: number;
      };
      const orderNo = rpcPayload.order_no || `AGT-${Date.now().toString().slice(-6)}`;
      const orderId = rpcPayload.order_id || "";
      const authoritativeTotal = typeof rpcPayload.total === "number" ? rpcPayload.total : grandTotal;

      // Register order locally and broadcast in realtime
      registerPlacedOrder({ order_no: orderNo, phone: cleanPhone, id: orderId });
      broadcastNewOrder({
        orderId: orderId || orderNo,
        orderNo,
        total: authoritativeTotal,
        customerName: name.trim(),
        createdAt: new Date().toISOString(),
      });

      const dispatchOrderTelegram = (action: "order_alert" | "upi_claimed" = "order_alert", utrRef?: string) => {
        void sendTelegramOrderNotification(
          {
            action,
            orderNo,
            customerName: name.trim(),
            customerPhone: cleanPhone,
            orderType,
            address: orderType === "delivery" ? orderPayload.address : null,
            items: items.map((it) => ({
              name: it.name_hi || it.name,
              qty: it.qty,
              price: it.price,
              variant_label: it.variantLabel_hi || it.variantLabel,
            })),
            total: authoritativeTotal,
            paymentMethod,
            createdAt: new Date().toISOString(),
            customerNote: instructions.trim() || null,
            utrRef,
          },
          settings
        );
      };

      // Dispatch instant Telegram immediately ONLY for Cash / Counter Pay orders
      if (paymentMethod === "cod" || paymentMethod === "pay_at_store") {
        dispatchOrderTelegram("order_alert");
      }

      // Save customer info locally for instant future checkout & sync MobileNav
      localStorage.setItem("agt.last_phone", cleanPhone);
      localStorage.setItem("agt.last_name", name.trim());
      window.dispatchEvent(new Event("agt:phone-updated"));
      if (orderType === "delivery") {
        localStorage.setItem(
          "agt.last_address",
          JSON.stringify({
            house: house.trim(),
            area: area.trim(),
            landmark: landmark.trim(),
            pincode: pincode.trim(),
          }),
        );

        // Save newly entered address to profile if option is checked
        if (user?.id && (isCustomAddress || !selectedAddressId) && saveNewAddressToProfile) {
          try {
            await supabase.from("addresses").insert({
              user_id: user.id,
              name: name.trim(),
              phone: cleanPhone,
              house: house.trim(),
              area: area.trim(),
              landmark: landmark.trim() || null,
              city: city.trim() || "Maharajganj",
              pincode: pincode.trim() || "273303",
              is_default: savedAddresses.length === 0,
            });
            void queryClient.invalidateQueries({ queryKey: ["user-addresses", user.id] });
          } catch (saveErr) {
            console.warn("Could not save new address to profile:", saveErr);
          }
        }
      }

      // Sync customer phone or name to profile for both delivery & store-pickup orders
      try {
        const profileUpdates: { phone?: string; full_name?: string } = {};
        if (!profile?.phone && cleanPhone) {
          profileUpdates.phone = `+91${cleanPhone}`;
        }
        if (!profile?.full_name && name.trim()) {
          profileUpdates.full_name = name.trim();
        }
        if (user?.id && Object.keys(profileUpdates).length > 0) {
          await supabase.from("profiles").update(profileUpdates).eq("id", user.id);
        }
      } catch (syncErr) {
        console.warn("Could not sync phone/name to profile:", syncErr);
      }

      // ==========================================
      // PAYMENT PROCESSING FLOW
      // ==========================================
      if (paymentMethod === "cod" || paymentMethod === "pay_at_store") {
        clear();
        toast.success(
          lang === "hi"
            ? `ऑर्डर सफलतापूर्वक दर्ज हो गया! (ऑर्डर नं. ${orderNo})`
            : `Order Placed Successfully! (Order No. ${orderNo})`,
        );
        saveTrackOrderPrefill(orderNo, cleanPhone);
        void navigate({
          to: "/track",
          search: { orderNo } as never,
        });
        return;
      }

      const upiVpa = (settings?.upi_vpa || "6388354988@okbizaxis").trim();
      const payeeName = (settings?.upi_merchant_name || "Arun Gopal Traders").trim();
      const qrNote = (settings?.qr_custom_note || `Order ${orderNo}`).trim();
      const upiUri = generateUpiUri({
        vpa: upiVpa,
        payeeName,
        amount: authoritativeTotal,
        orderNo,
        note: qrNote,
      });

      // Flow 1: Dynamic QR Code Flow (ONLY when customer selects Dynamic QR)
      if (paymentMethod === "qr") {
        const manualQrGatewayId = `order_qr_${orderNo}_${Date.now().toString(36)}`;
        setIsSubmitting(false);
        setUpiUtrRef("");
        setActiveOrderForPayment({
          id: orderId,
          orderNo,
          amount: authoritativeTotal,
          cleanPhone,
          gatewayOrderId: manualQrGatewayId,
        });
        setActiveUpiUri(upiUri);
        setDynamicQrModalOpen(true);

        void recordPaymentAttemptOnServer({
          orderId,
          orderNo,
          method: "qr",
          gateway: "manual",
          gatewayOrderId: manualQrGatewayId,
          amount: authoritativeTotal,
          metadata: { vpa: upiVpa, uri: upiUri },
        });
        return;
      }

      // Flow 2: Direct UPI App Intent Launch on Mobile (keeps order pending verification until UTR/claim)
      if (paymentMethod === "upi" && isMobileDevice) {
        const manualUpiGatewayId = `order_upi_${orderNo}_${Date.now().toString(36)}`;
        setIsSubmitting(false);
        setIsProcessingPayment(false);
        setUpiUtrRef("");
        setActiveOrderForPayment({
          id: orderId,
          orderNo,
          amount: authoritativeTotal,
          cleanPhone,
          gatewayOrderId: manualUpiGatewayId,
        });
        setActiveUpiUri(upiUri);
        setUpiModalOpen(true);

        void recordPaymentAttemptOnServer({
          orderId,
          orderNo,
          method: "upi",
          gateway: "manual",
          gatewayOrderId: manualUpiGatewayId,
          amount: authoritativeTotal,
          metadata: { vpa: upiVpa, uri: upiUri, mode: "direct_mobile_intent" },
        });

        // Launch native UPI intent; user stays on modal to confirm payment / enter UTR after returning
        window.location.href = upiUri;
        return;
      }

      // Flow 3: Online Gateway Flow (Razorpay Card/UPI SDK or UPI fallback modal)
      setIsProcessingPayment(true);

      let gatewayOrderId = `order_agt_${orderNo}_${Date.now().toString(36)}`;
      let keyId = (settings?.razorpay_key_id || "").trim() || getPublicRazorpayKey();
      let isGatewayReady = false;

      try {
        const createRes = await fetch("/api/payment/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId,
            orderNo,
            phone: cleanPhone,
            amount: authoritativeTotal,
            currency: "INR",
            customerName: name.trim(),
            customerPhone: cleanPhone,
            customerEmail: email.trim() || undefined,
          }),
        });

        if (createRes.ok) {
          const createData = (await createRes.json()) as {
            success?: boolean;
            gatewayOrderId?: string;
            keyId?: string;
          };
          if (createData.success && createData.gatewayOrderId) {
            gatewayOrderId = createData.gatewayOrderId;
            if (createData.keyId) keyId = createData.keyId;
            isGatewayReady = true;
          }
        }
      } catch (orderErr) {
        console.warn("Server order creation warning:", orderErr);
      }

      void recordPaymentAttemptOnServer({
        orderId,
        orderNo,
        method: paymentMethod as PaymentMethod,
        gateway: isGatewayReady ? "razorpay" : "manual",
        gatewayOrderId,
        amount: authoritativeTotal,
      });

      const scriptLoaded = isGatewayReady ? await loadRazorpayScript() : false;

      if (scriptLoaded && window.Razorpay && keyId && isGatewayReady) {
        const rzpOptions: RazorpayOptions = {
          key: keyId,
          amount: Math.round(authoritativeTotal * 100),
          currency: "INR",
          name: "Arun Gopal Traders",
          description: `Order ${orderNo} • ₹${authoritativeTotal}`,
          order_id: gatewayOrderId,
          prefill: {
            name: name.trim(),
            contact: cleanPhone,
            ...(email.trim() ? { email: email.trim() } : {}),
          },
          theme: {
            color: "#145A45",
          },
          config: {
            display: {
              blocks: {
                upi: {
                  name: "Pay via UPI",
                  instruments: [
                    {
                      method: "upi",
                      flows: ["intent", "collect"],
                    },
                  ],
                },
                card: {
                  name: "Pay via Cards",
                  instruments: [
                    {
                      method: "card",
                    },
                  ],
                },
              },
              sequence: paymentMethod === "upi" ? ["block.upi"] : ["block.card"],
              preferences: {
                show_default_blocks: false,
              },
            },
          },
          handler: async (resp: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
            setIsProcessingPayment(true);
            toast.info(t.verifyingPaymentWithServer);

            const verifyRes = await verifyPaymentWithServer({
              orderId,
              orderNo,
              gatewayOrderId: resp.razorpay_order_id || gatewayOrderId,
              gatewayPaymentId: resp.razorpay_payment_id,
              signature: resp.razorpay_signature || "",
              amount: authoritativeTotal,
              paymentMethod: paymentMethod as PaymentMethod,
            });

            setIsProcessingPayment(false);

            if (verifyRes.success) {
              dispatchOrderTelegram("order_alert");
              clear();
              toast.success(t.paymentSuccess);
              saveTrackOrderPrefill(orderNo, cleanPhone);
              void navigate({
                to: "/track",
                search: { orderNo } as never,
              });
            } else {
              toast.error(verifyRes.error || t.paymentFailedMessage);
            }
          },
          modal: {
            ondismiss: () => {
              setIsSubmitting(false);
              setIsProcessingPayment(false);
              void recordPaymentFailureOnServer({
                orderId,
                gatewayOrderId,
                errorCode: "MODAL_DISMISSED",
                errorDescription: "Payment modal closed by user",
              });
              toast.warning(t.paymentCancelledMessage);
            },
          },
        };

        const rzp = new window.Razorpay(rzpOptions);
        rzp.open();
      } else {
        // Fallback when Gateway SDK is not configured
        setIsProcessingPayment(false);
        setIsSubmitting(false);
        setUpiUtrRef("");
        setActiveOrderForPayment({
          id: orderId,
          orderNo,
          amount: authoritativeTotal,
          cleanPhone,
          gatewayOrderId,
        });
        setActiveUpiUri(upiUri);

        if (paymentMethod === "upi") {
          // Open UPI Direct Intent Modal (NO QR CODE)
          setUpiModalOpen(true);
        } else if (paymentMethod === "qr") {
          // Open Dynamic QR Modal (ONLY FOR QR)
          setDynamicQrModalOpen(true);
        } else {
          toast.error(
            lang === "hi"
              ? "कार्ड गेटवे वर्तमान में सक्रिय नहीं है। कृपया UPI या दुकान पर भुगतान चुनें।"
              : "Card gateway is currently offline. Please choose UPI or Pay at Store."
          );
        }
      }
    } catch (err: unknown) {
      console.error("Order placement failed:", err);
      const rawMsg = err instanceof Error ? err.message : "Could not place order";
      const storePhoneDisplay = settings?.phone ?? "+91 6388354988";
      const displayMsg =
        lang === "hi"
          ? `ऑर्डर दर्ज करने में समस्या: ${rawMsg}। मदद के लिए ${storePhoneDisplay} पर कॉल करें।`
          : `Order failed: ${rawMsg}. You can also call us at ${storePhoneDisplay} to place it.`;
      reportCheckoutError(displayMsg);
    } finally {
      setIsSubmitting(false);
      setIsProcessingPayment(false);
    }
  }

  async function handleConfirmUpiOrQrPayment(method: "upi" | "qr") {
    if (!activeOrderForPayment) return;
    setIsVerifyingQrPayment(true);

    try {
      const claimRes = await claimUpiPaymentOnServer({
        orderId: activeOrderForPayment.id,
        phone: activeOrderForPayment.cleanPhone,
        method,
        utrRef: upiUtrRef,
      });

      if (claimRes.success) {
        void sendTelegramOrderNotification(
          {
            action: "upi_claimed",
            orderNo: activeOrderForPayment.orderNo,
            customerName: name.trim() || "Customer",
            customerPhone: activeOrderForPayment.cleanPhone,
            orderType,
            address: orderType === "delivery" ? { house, area, landmark, city, pincode } : null,
            items: items.map((it) => ({
              name: it.name_hi || it.name,
              qty: it.qty,
              price: it.price,
              variant_label: it.variantLabel_hi || it.variantLabel,
            })),
            total: activeOrderForPayment.amount,
            paymentMethod: method,
            utrRef: upiUtrRef.trim() || undefined,
          },
          settings,
        );
        setDynamicQrModalOpen(false);
        setUpiModalOpen(false);
        setUpiUtrRef("");
        clear();
        toast.success(
          lang === "hi"
            ? "भुगतान विवरण दर्ज हो गया! दुकानदार पुष्टि के बाद आपका ऑर्डर कन्फर्म होगा।"
            : "Payment claim recorded! Store admin will verify and confirm shortly.",
        );
        saveTrackOrderPrefill(activeOrderForPayment.orderNo, activeOrderForPayment.cleanPhone);
        void navigate({
          to: "/track",
          search: {
            orderNo: activeOrderForPayment.orderNo,
          } as never,
        });
      } else {
        toast.error(claimRes.error || t.paymentFailedMessage);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not record payment confirmation");
    } finally {
      setIsVerifyingQrPayment(false);
    }
  }

  if (!hydrated) {
    return (
      <div className="container-page py-8 pb-24 lg:pb-12 space-y-6">
        <div className="h-10 w-60 rounded-xl bg-[#E8E4DA]/70 animate-pulse" />
        <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-6">
            <div className="h-52 rounded-2xl bg-[#E8E4DA]/60 animate-pulse" />
            <div className="h-44 rounded-2xl bg-[#E8E4DA]/60 animate-pulse" />
          </div>
          <div className="h-72 rounded-2xl bg-[#E8E4DA]/60 animate-pulse" />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="container-page py-20 text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-[#FAF8F2] text-[#145A45]">
          <ShoppingBag className="size-8" />
        </div>
        <h1 className="mt-4 font-sans text-2xl font-bold text-[#1F2924]">
          {t.emptyCartTitle}
        </h1>
        <p className="mt-2 text-sm text-[#3D4C44]">
          {lang === "hi"
            ? "चेकआउट करने से पहले कृपया अपने थैले में किराना सामान जोड़ें।"
            : "Add items to your cart before proceeding to checkout."}
        </p>
        <Button asChild className="mt-6 rounded-full bg-[#145A45] text-white hover:bg-[#0E4333]">
          <Link to="/shop">{lang === "hi" ? "सामान चुनें" : "Browse Catalogue"}</Link>
        </Button>
      </div>
    );
  }

  const storePhoneDisplay = settings?.phone ?? "+91 6388354988";

  return (
    <div className="container-page py-6 sm:py-8 pb-24 lg:pb-12">
      {/* Top Header */}
      <div className="mb-6 flex items-center justify-between border-b border-[rgba(20,90,69,0.12)] pb-4">
        <div>
          <Link
            to="/cart"
            className="flex items-center gap-1.5 text-xs font-semibold text-[#145A45] hover:underline"
          >
            <ArrowLeft className="size-3.5" /> {lang === "hi" ? "थैले पर वापस जाएं" : "Back to Cart"}
          </Link>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-[#1F2924] sm:text-3xl mt-1">
            {t.checkoutPageTitle}
          </h1>
        </div>
        <a
          href={telHref(storePhoneDisplay)}
          className="flex items-center gap-1.5 rounded-full border border-[#145A45]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#145A45] hover:bg-[#FAF8F2] shadow-[0_1px_2px_rgba(0,0,0,0.03),inset_0_1px_0_rgba(255,255,255,1)] transition-all"
        >
          <PhoneCall className="size-3.5" /> {lang === "hi" ? "फोन पर ऑर्डर?" : "Order on Phone?"}
        </a>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        {/* Left Form Column */}
        <form id="checkout-order-form" noValidate onSubmit={handlePlaceOrder} className="space-y-8">
          {/* Guest One-Click Google Login Banner */}
          {!user && (
            <div className="rounded-2xl border border-[#145A45]/20 bg-[#FAF8F2] p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-[0_1px_3px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)]">
              <div className="flex items-center gap-3">
                <div className="size-9 rounded-xl bg-white border border-[rgba(20,90,69,0.12)] grid place-items-center shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.03),inset_0_1px_0_rgba(255,255,255,1)]">
                  <svg className="size-4.5 shrink-0" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                </div>
                <div>
                  <p className="text-xs font-bold text-[#16201A]">
                    {lang === "hi" ? "सहेजे गए पते और तेज़ चेकआउट के लिए" : "Have an account with saved addresses?"}
                  </p>
                  <p className="text-[11px] text-[#3D4C44]">
                    {lang === "hi"
                      ? "Google या मोबाइल से लॉगिन करें (गेस्ट ऑर्डर भी खुला है)"
                      : "Sign in with Google or mobile (or continue as guest)"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    const { error } = await supabase.auth.signInWithOAuth({
                      provider: "google",
                      options: {
                        redirectTo: `${window.location.origin}/checkout`,
                      },
                    });
                    if (error) {
                      toast.error(
                        lang === "hi"
                          ? "Google लॉगिन शुरू नहीं हो सका। कृपया पुनः प्रयास करें।"
                          : error.message || "Google sign-in failed",
                      );
                    }
                  }}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 h-9 px-3.5 rounded-xl border border-[rgba(20,90,69,0.12)] bg-white text-xs font-bold text-[#16201A] hover:bg-[#FAF8F2] shadow-[0_1px_2px_rgba(0,0,0,0.03),inset_0_1px_0_rgba(255,255,255,1)] cursor-pointer active:scale-98 transition-all"
                >
                  <span>{lang === "hi" ? "Google से लॉगिन" : "Sign in with Google"}</span>
                </button>
                <Link
                  to="/account"
                  className="flex-1 sm:flex-none flex items-center justify-center h-9 px-3 rounded-xl text-xs font-bold text-[#145A45] hover:bg-[#E6EFE8] transition-colors"
                >
                  {lang === "hi" ? "मोबाइल लॉगिन" : "Mobile Login"}
                </Link>
              </div>
            </div>
          )}

          {/* Section 1: Customer Contact Info */}
          <div className="rounded-2xl border border-[rgba(20,90,69,0.12)] bg-white p-5 shadow-[0_4px_16px_-4px_rgba(20,90,69,0.06),inset_0_1px_0_rgba(255,255,255,0.95)]">
            <h2 className="flex items-center gap-2 font-sans text-lg font-bold text-[#16201A]">
              <span className="grid size-6 place-items-center rounded-lg bg-[#0F4A38] text-xs font-bold text-white shadow-2xs">
                1
              </span>
              {t.customerContactDetails}
            </h2>
            <p className="mt-1 text-xs text-[#3D4C44]">
              {t.customerContactSubtitle}
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cust-name" className="text-xs font-semibold text-[#16201A]">
                  {t.fullName} <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="cust-name"
                  required
                  placeholder={lang === "hi" ? "उदा. रमेश कुमार" : "e.g. Ramesh Kumar"}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (orderError) setOrderError(null);
                  }}
                  className="rounded-lg border-[#E4DFD5] bg-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.02)]"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cust-phone" className="text-xs font-semibold text-[#16201A]">
                  {t.mobileNumber10} <span className="text-red-500">*</span>
                </Label>
                <div className="flex rounded-lg border border-[rgba(20,90,69,0.12)] focus-within:ring-1 focus-within:ring-[#145A45] shadow-[inset_0_1px_2px_rgba(0,0,0,0.02)]">
                  <span className="flex items-center bg-[#FAF8F2] px-3 text-xs font-bold text-[#3D4C44] rounded-l-lg border-r border-[#E4DFD5]">
                    +91
                  </span>
                  <Input
                    id="cust-phone"
                    required
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="9876543210"
                    value={phone}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      setPhone(digits.length > 10 ? digits.slice(-10) : digits);
                      if (orderError) setOrderError(null);
                    }}
                    className="border-0 rounded-l-none rounded-r-lg focus-visible:ring-0 shadow-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="cust-email" className="text-xs font-semibold text-[#16201A]">
                  {t.emailAddress}{" "}
                  <span className="text-[#3D4C44] font-normal">
                    {t.optionalInvoiceCopy}
                  </span>
                </Label>
                <Input
                  id="cust-email"
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="rounded-lg border-[#E4DFD5] bg-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.02)]"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Fulfillment & Delivery */}
          <div className="rounded-2xl border border-[rgba(20,90,69,0.12)] bg-white p-5 shadow-[0_4px_16px_-4px_rgba(20,90,69,0.06),inset_0_1px_0_rgba(255,255,255,0.95)]">
            <h2 className="flex items-center gap-2 font-sans text-lg font-bold text-[#16201A]">
              <span className="grid size-6 place-items-center rounded-lg bg-[#0F4A38] text-xs font-bold text-white shadow-2xs">
                2
              </span>
              {t.orderFulfillmentMethod}
            </h2>

            {!isDeliveryEnabled ? (
              <div className="mt-4 rounded-xl border border-amber-300/80 bg-amber-50/60 p-4 space-y-2.5">
                <div className="flex items-start gap-3.5">
                  <div className="grid size-11 place-items-center rounded-xl bg-[#145A45] text-white shrink-0 shadow-xs">
                    <Store className="size-5.5" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-sm text-[#16201A]">
                        {lang === "hi" ? "दुकान से पिकअप" : "Store Pickup Only"}
                      </h3>
                      <span className="rounded-full bg-[#145A45] text-white px-2 py-0.5 text-[10px] font-bold">
                        {lang === "hi" ? "डिलीवरी शुल्क: ₹0 (मुफ़्त)" : "Delivery Fee: ₹0 (FREE)"}
                      </span>
                    </div>
                    <p className="text-xs text-[#3D4C44] leading-relaxed">
                      {lang === "hi"
                        ? "वर्तमान में होम डिलीवरी सेवा बंद है। कृपया ऑर्डर ऑनलाइन बुक करके सीधे दुकान पर आकर प्राप्त करें।"
                        : "Home delivery service is currently paused. Please book your order online and collect it directly from the store."}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <RadioGroup
                value={orderType}
                onValueChange={(v) => setOrderType(v as "delivery" | "pickup")}
                className="mt-4 grid gap-3 sm:grid-cols-2"
              >
                <div
                  onClick={() => setOrderType("delivery")}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-all ${orderType === "delivery"
                    ? "border-[#145A45] bg-[#E6EFE8]/40 ring-1 ring-[#145A45]/30"
                    : "border-[#E5E0D5] hover:bg-[#FAF8F2]"
                    }`}
                >
                  <RadioGroupItem value="delivery" id="type-delivery" className="mt-1 text-[#145A45]" />
                  <div>
                    <Label
                      htmlFor="type-delivery"
                      className="flex items-center gap-1.5 font-bold cursor-pointer text-[#16201A]"
                    >
                      <Truck className="size-4 text-[#145A45]" /> {t.homeDelivery}
                    </Label>
                    <p className="mt-0.5 text-xs text-[#3D4C44]">
                      {t.homeDeliveryDesc}
                    </p>
                    <span className="mt-1.5 inline-block text-[11px] font-semibold text-[#0F4A38]">
                      {deliveryFee === 0 ? t.freeDeliveryTitle : `${t.deliveryFee}: ₹${standardDeliveryFee}`}
                    </span>
                  </div>
                </div>

                <div
                  onClick={() => setOrderType("pickup")}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-all ${orderType === "pickup"
                    ? "border-[#145A45] bg-[#E6EFE8]/40 ring-1 ring-[#145A45]/30"
                    : "border-[#E5E0D5] hover:bg-[#FAF8F2]"
                    }`}
                >
                  <RadioGroupItem value="pickup" id="type-pickup" className="mt-1 text-[#145A45]" />
                  <div>
                    <Label
                      htmlFor="type-pickup"
                      className="flex items-center gap-1.5 font-bold cursor-pointer text-[#16201A]"
                    >
                      <Store className="size-4 text-[#145A45]" /> {t.storePickupTitle}
                    </Label>
                    <p className="mt-0.5 text-xs text-[#3D4C44]">
                      {t.storePickupDesc}
                    </p>
                    <span className="mt-1.5 inline-block text-[11px] font-semibold text-[#15803D]">
                      {t.freeZeroWaiting}
                    </span>
                  </div>
                </div>
              </RadioGroup>
            )}

            {/* Address fields if Home Delivery */}
            {orderType === "delivery" ? (
              <div className="mt-5 space-y-4 border-t border-[#E5E0D5] pt-4">

                {/* 1. Saved Addresses Selection (Logged In Customer) */}
                {user && savedAddresses.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#145A45]">
                        <MapPin className="size-3.5" />
                        {lang === "hi" ? "सहेजे गए पते से चुनें" : "Select from Saved Addresses"}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomAddress(true);
                          setSelectedAddressId(null);
                          setShowAddressForm(true);
                          setHouse("");
                          setArea("");
                          setLandmark("");
                          setPincode("273303");
                        }}
                        className={`text-xs font-bold transition-all ${isCustomAddress
                          ? "text-[#145A45] underline"
                          : "text-[#D97706] hover:text-[#B45309] hover:underline"
                          }`}
                      >
                        + {lang === "hi" ? "नया पता दर्ज करें" : "Enter New Address"}
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {savedAddresses.map((addr) => {
                        const isSelected = selectedAddressId === addr.id && !isCustomAddress;
                        return (
                          <div
                            key={addr.id}
                            onClick={() => {
                              setSelectedAddressId(addr.id);
                              setIsCustomAddress(false);
                              setShowAddressForm(false);
                              setHouse(addr.house || "");
                              setArea(addr.area || "");
                              setLandmark(addr.landmark || "");
                              setCity(addr.city || "Maharajganj");
                              setPincode(addr.pincode || "273303");
                              if (addr.name) setName(addr.name);
                              if (addr.phone) setPhone(addr.phone.replace(/\D/g, "").slice(-10));
                            }}
                            className={`group relative cursor-pointer rounded-xl border p-3.5 transition-all ${isSelected
                              ? "border-[#145A45] bg-[#E6EFE8]/50 ring-2 ring-[#145A45] shadow-xs"
                              : "border-[#E5E0D5] bg-white hover:border-[#145A45]/40 hover:bg-[#FAF8F2]"
                              }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`grid size-5 place-items-center rounded-full ${isSelected
                                    ? "bg-[#145A45] text-white"
                                    : "bg-[#145A45]/10 text-[#145A45]"
                                    }`}
                                >
                                  <MapPin className="size-3" />
                                </span>
                                <span className="text-xs font-bold text-[#16201A]">
                                  {addr.name || (lang === "hi" ? "घर" : "Home")}
                                </span>
                                {addr.is_default && (
                                  <span className="rounded-full bg-[#145A45]/10 px-2 py-0.2 text-[10px] font-bold text-[#145A45]">
                                    {lang === "hi" ? "डिफ़ॉल्ट" : "Default"}
                                  </span>
                                )}
                              </div>
                              <div
                                className={`grid size-4 place-items-center rounded-full border transition-all ${isSelected
                                  ? "border-[#145A45] bg-[#145A45] text-white"
                                  : "border-[#D1C9BC] bg-white group-hover:border-[#145A45]"
                                  }`}
                              >
                                {isSelected && <CheckCircle2 className="size-3.5" />}
                              </div>
                            </div>

                            <p className="mt-2 text-xs font-medium text-[#2C3E35] leading-relaxed">
                              {[addr.house, addr.area, addr.landmark].filter(Boolean).join(", ")}
                            </p>
                            <p className="text-[11px] text-[#3D4C44]">
                              {addr.city || "Maharajganj"} - {addr.pincode || "273303"}
                            </p>

                            {addr.phone && (
                              <p className="mt-1 flex items-center gap-1 text-[11px] text-[#3D4C44]">
                                <PhoneCall className="size-2.5" /> +91 {addr.phone}
                              </p>
                            )}

                            {isSelected && (
                              <div className="mt-2.5 flex items-center justify-between border-t border-[#145A45]/20 pt-2 text-[11px] font-bold text-[#145A45]">
                                <span className="flex items-center gap-1">
                                  <CheckCircle2 className="size-3 text-emerald-600" />
                                  {lang === "hi" ? "इस पते पर डिलीवरी होगी" : "Delivering to this address"}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShowAddressForm((prev) => !prev);
                                  }}
                                  className="flex items-center gap-0.5 text-[11px] font-semibold text-[#145A45] hover:underline"
                                >
                                  {showAddressForm
                                    ? (lang === "hi" ? "छुपाएं" : "Hide")
                                    : (lang === "hi" ? "बदलें" : "Edit")}
                                  {showAddressForm ? (
                                    <ChevronUp className="size-3" />
                                  ) : (
                                    <ChevronDown className="size-3" />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* + Add New Address Tile */}
                      <div
                        onClick={() => {
                          setIsCustomAddress(true);
                          setSelectedAddressId(null);
                          setShowAddressForm(true);
                          setHouse("");
                          setArea("");
                          setLandmark("");
                          setPincode("273303");
                        }}
                        className={`flex min-h-[110px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-4 text-center transition-all ${isCustomAddress
                          ? "border-[#145A45] bg-[#E6EFE8]/40 ring-2 ring-[#145A45]"
                          : "border-[#D1C9BC] bg-[#FAF8F2]/60 hover:bg-[#FAF8F2] hover:border-[#145A45]"
                          }`}
                      >
                        <Plus
                          className={`size-5 ${isCustomAddress ? "text-[#145A45]" : "text-[#3D4C44]"
                            }`}
                        />
                        <span
                          className={`mt-1 text-xs font-bold ${isCustomAddress ? "text-[#145A45]" : "text-[#16201A]"
                            }`}
                        >
                          {lang === "hi" ? "+ नया पता जोड़ें" : "+ Add New Address"}
                        </span>
                        <span className="text-[10px] text-[#3D4C44]">
                          {lang === "hi" ? "अलग स्थान पर मंगाने हेतु" : "For delivery elsewhere"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. Address Input Fields (Expanded if no saved addresses, custom address selected, or edit toggled) */}
                {(!user || savedAddresses.length === 0 || isCustomAddress || showAddressForm) && (
                  <div className="space-y-4 rounded-xl border border-[#E5E0D5] bg-[#FAF8F2]/40 p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#3D4C44]">
                        {isCustomAddress
                          ? (lang === "hi" ? "नया डिलीवरी पता" : "New Delivery Address")
                          : (lang === "hi" ? "डिलीवरी पता विवरण" : "Delivery Address Details")}
                      </h3>
                      {user && savedAddresses.length > 0 && (
                        <span className="text-[11px] text-[#3D4C44]">
                          {isCustomAddress
                            ? (lang === "hi" ? "अलग पता दर्ज करें" : "Entering new address")
                            : (lang === "hi" ? "चुना गया पता संपादित करें" : "Editing selected address")}
                        </span>
                      )}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="addr-house" className="text-xs font-semibold text-[#16201A]">
                          {lang === "hi" ? "मकान / दुकान / फ्लैट नं." : "House / Flat / Shop No."} <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          id="addr-house"
                          required
                          placeholder={lang === "hi" ? "उदा. मकान नं. 42 या एसबीआई के पीछे" : "e.g. House No. 42 or Behind SBI"}
                          value={house}
                          onChange={(e) => setHouse(e.target.value)}
                          className="rounded-lg border-[#E5E0D5] bg-white"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="addr-area" className="text-xs font-semibold text-[#16201A]">
                          {lang === "hi" ? "मोहल्ला / गली / वार्ड" : "Area / Mohalla / Road"} <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          id="addr-area"
                          required
                          placeholder={lang === "hi" ? "उदा. अड्डा बाजार रोड, वार्ड नं. 5" : "e.g. Adda Bazar Road, Ward No. 5"}
                          value={area}
                          onChange={(e) => setArea(e.target.value)}
                          className="rounded-lg border-[#E5E0D5] bg-white"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="addr-landmark" className="text-xs font-semibold text-[#16201A]">
                          {lang === "hi" ? "नजदीकी लैंडमार्क / पहचान" : "Nearby Landmark"}{" "}
                          <span className="text-[#3D4C44] font-normal">
                            {lang === "hi" ? "(डिलीवरी में आसानी के लिए)" : "(Helpful for delivery boy)"}
                          </span>
                        </Label>
                        <Input
                          id="addr-landmark"
                          placeholder={lang === "hi" ? "उदा. दुर्गा मंदिर के पास / अड्डा चौक" : "e.g. Near Durga Mandir / Adda Chowk"}
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                          className="rounded-lg border-[#E5E0D5] bg-white"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="addr-city" className="text-xs font-semibold text-[#16201A]">
                            {lang === "hi" ? "शहर / कस्बा" : "City / Town"}
                          </Label>
                          <Input
                            id="addr-city"
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            className="rounded-lg bg-[#FAF8F2] border-[#E5E0D5]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="addr-pin" className="text-xs font-semibold text-[#16201A]">
                            PIN Code
                          </Label>
                          <Input
                            id="addr-pin"
                            maxLength={6}
                            value={pincode}
                            onChange={(e) => setPincode(e.target.value)}
                            className="rounded-lg border-[#E5E0D5] bg-white"
                          />
                        </div>
                      </div>

                      {user && (isCustomAddress || savedAddresses.length === 0) && (
                        <div className="flex items-center gap-2 pt-1 sm:col-span-2">
                          <input
                            type="checkbox"
                            id="save-addr-profile"
                            checked={saveNewAddressToProfile}
                            onChange={(e) => setSaveNewAddressToProfile(e.target.checked)}
                            className="size-4 rounded border-[#E5E0D5] text-[#145A45] focus:ring-[#145A45]"
                          />
                          <Label htmlFor="save-addr-profile" className="text-xs font-semibold cursor-pointer text-[#16201A]">
                            {lang === "hi" ? "इस पते को मेरे प्रोफाइल में सहेजें (भविष्य के ऑर्डर्स के लिए)" : "Save this address to my profile for future orders"}
                          </Label>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Special Instructions */}
                <div className="space-y-1.5">
                  <Label htmlFor="addr-notes" className="text-xs font-semibold text-[#16201A]">
                    {lang === "hi" ? "डिलीवरी के लिए विशेष निर्देश" : "Special Delivery Instructions"}{" "}
                    <span className="text-[#3D4C44] font-normal">(Optional)</span>
                  </Label>
                  <Textarea
                    id="addr-notes"
                    rows={2}
                    placeholder={lang === "hi" ? "उदा. शाम 5 बजे से पहले पहुंचाएं या आने पर कॉल करें" : "e.g. Please deliver before 5 PM, or call when near Adda Bazar"}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    className="rounded-lg border-[#E5E0D5] bg-white"
                  />
                </div>
              </div>

            ) : (
              <div className="mt-4 rounded-xl bg-[#FAF8F2] border border-[#E5E0D5] p-4 text-xs text-[#3D4C44]">
                📍 <strong>{lang === "hi" ? "पिकअप स्थान:" : "Pickup Location:"}</strong> {t.storeName}, {lang === "hi" ? t.storeAddressShort.replace(/\.+$/, "") : (settings?.address ?? "Ramnagar, Adda Bazar Road, Maharajganj, Uttar Pradesh")}.
                <br />
                {lang === "hi"
                  ? "आपका ऑर्डर 15–30 मिनट में पैक करके तैयार रखा जाएगा।"
                  : "Your items will be packed and kept ready for you within 15–30 minutes."}
              </div>
            )}
          </div>


          {/* Section 3: Payment Method */}
          <div className="rounded-2xl border border-[rgba(20,90,69,0.12)] bg-white p-5 shadow-[0_4px_16px_-4px_rgba(20,90,69,0.06),inset_0_1px_0_rgba(255,255,255,0.95)]">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-sans text-lg font-bold text-[#16201A]">
                <span className="grid size-6 place-items-center rounded-lg bg-[#0F4A38] text-xs font-bold text-white shadow-2xs">
                  3
                </span>
                {t.paymentMethodLabel}
              </h2>
              <span className="hidden sm:flex items-center gap-1 text-[11px] font-medium text-[#3D4C44]">
                <Lock className="size-3 text-[#15803D]" />
                {lang === "hi" ? "सुरक्षित चेकआउट" : "Secure Checkout"}
              </span>
            </div>

            <RadioGroup
              value={paymentMethod}
              onValueChange={setPaymentMethod}
              className="mt-4 grid gap-2.5 sm:grid-cols-2 [&>*:last-child:nth-child(odd)]:sm:col-span-2"
            >
              {/* Option 1: Direct UPI (GPay, PhonePe, Paytm, BHIM) */}
              {isUpiAllowed && (
                <div
                  onClick={() => setPaymentMethod("upi")}
                  className={`relative flex cursor-pointer flex-col rounded-xl border p-4 transition-all ${paymentMethod === "upi"
                    ? "border-[#145A45] bg-[#E6EFE8]/70 shadow-[0_2px_8px_rgba(20,90,69,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-[#145A45]"
                    : "border-[#E4DFD5] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)] hover:border-[#145A45]/40 hover:bg-[#FAF8F2]"
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <RadioGroupItem value="upi" id="pay-upi" className="text-[#145A45]" />
                    <span className="grid size-8 place-items-center rounded-lg bg-[#145A45]/10 border border-[#145A45]/15">
                      <Smartphone className="size-4 text-[#145A45]" />
                    </span>
                    <Label htmlFor="pay-upi" className="font-bold cursor-pointer text-sm text-[#16201A]">
                      {t.upiOptionTitle}
                    </Label>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#3D4C44] leading-relaxed pl-9">
                    {t.upiOptionSub}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1 pl-9">
                    <span className="rounded text-[10px] font-semibold text-[#3D4C44]">
                      {lang === "hi" ? "GPay • PhonePe • Paytm • BHIM" : "GPay • PhonePe • Paytm • BHIM"}
                    </span>
                  </div>
                </div>
              )}

              {/* Option 2: Credit / Debit Card */}
              {isCardAllowed && (
                <div
                  onClick={() => setPaymentMethod("card")}
                  className={`relative flex cursor-pointer flex-col rounded-xl border p-4 transition-all ${paymentMethod === "card"
                    ? "border-[#145A45] bg-[#E6EFE8]/70 shadow-[0_2px_8px_rgba(20,90,69,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-[#145A45]"
                    : "border-[#E4DFD5] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)] hover:border-[#145A45]/40 hover:bg-[#FAF8F2]"
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <RadioGroupItem value="card" id="pay-card" className="text-[#145A45]" />
                    <span className="grid size-8 place-items-center rounded-lg bg-[#145A45]/10 border border-[#145A45]/15">
                      <CreditCard className="size-4 text-[#145A45]" />
                    </span>
                    <Label htmlFor="pay-card" className="font-bold cursor-pointer text-sm text-[#16201A]">
                      {t.cardOptionTitle}
                    </Label>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#3D4C44] leading-relaxed pl-9">
                    {t.cardOptionSub}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1 pl-9">
                    <span className="rounded text-[10px] font-semibold text-[#3D4C44]">
                      {lang === "hi" ? "Visa • Mastercard • RuPay" : "Visa • Mastercard • RuPay"}
                    </span>
                  </div>
                </div>
              )}

              {/* Option 3: Dynamic UPI QR Code */}
              {isQrAllowed && (
                <div
                  onClick={() => setPaymentMethod("qr")}
                  className={`relative flex cursor-pointer flex-col rounded-xl border p-4 transition-all ${paymentMethod === "qr"
                    ? "border-[#145A45] bg-[#E6EFE8]/70 shadow-[0_2px_8px_rgba(20,90,69,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-[#145A45]"
                    : "border-[#E4DFD5] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)] hover:border-[#145A45]/40 hover:bg-[#FAF8F2]"
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <RadioGroupItem value="qr" id="pay-qr" className="text-[#145A45]" />
                    <span className="grid size-8 place-items-center rounded-lg bg-[#145A45]/10 border border-[#145A45]/15">
                      <QrCode className="size-4 text-[#145A45]" />
                    </span>
                    <Label htmlFor="pay-qr" className="font-bold cursor-pointer text-sm text-[#16201A]">
                      {t.qrOptionTitle}
                    </Label>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#3D4C44] leading-relaxed pl-9">
                    {t.qrOptionSub}
                  </p>
                  <p className="mt-1.5 text-[11px] font-semibold text-[#145A45] pl-9">
                    {t.qrExactAmountNotice.replace("{amount}", inr(grandTotal))}
                  </p>
                </div>
              )}

              {/* Option 4: Cash on Delivery (COD) */}
              {isCodAllowed && (
                <div
                  onClick={() => setPaymentMethod("cod")}
                  className={`relative flex cursor-pointer flex-col rounded-xl border p-4 transition-all ${paymentMethod === "cod"
                    ? "border-[#145A45] bg-[#E6EFE8]/70 shadow-[0_2px_8px_rgba(20,90,69,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-[#145A45]"
                    : "border-[#E4DFD5] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)] hover:border-[#145A45]/40 hover:bg-[#FAF8F2]"
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <RadioGroupItem value="cod" id="pay-cod" className="text-[#145A45]" />
                    <span className="grid size-8 place-items-center rounded-lg bg-[#15803D]/10 border border-[#15803D]/15">
                      <Banknote className="size-4 text-[#15803D]" />
                    </span>
                    <Label htmlFor="pay-cod" className="font-bold cursor-pointer text-sm text-[#16201A]">
                      {t.cashOnDeliveryTitle}
                    </Label>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#3D4C44] leading-relaxed pl-9">
                    {t.cashOnDeliveryDesc}
                  </p>
                </div>
              )}

              {/* Option 5: Pay at Store (Only for Store Pickup) */}
              {isPayAtStoreAllowed ? (
                <div
                  onClick={() => setPaymentMethod("pay_at_store")}
                  className={`relative flex cursor-pointer flex-col rounded-xl border p-4 transition-all ${paymentMethod === "pay_at_store"
                    ? "border-[#145A45] bg-[#E6EFE8]/70 shadow-[0_2px_8px_rgba(20,90,69,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-[#145A45]"
                    : "border-[#E4DFD5] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)] hover:border-[#145A45]/40 hover:bg-[#FAF8F2]"
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <RadioGroupItem value="pay_at_store" id="pay-store" className="text-[#145A45]" />
                    <span className="grid size-8 place-items-center rounded-lg bg-[#145A45]/10 border border-[#145A45]/15">
                      <Store className="size-4 text-[#145A45]" />
                    </span>
                    <Label htmlFor="pay-store" className="font-bold cursor-pointer text-sm text-[#16201A]">
                      {t.payAtStoreTitle}
                    </Label>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#3D4C44] leading-relaxed pl-9">
                    {t.payAtStoreDesc}
                  </p>
                </div>
              ) : null}
            </RadioGroup>
          </div>
          <button type="submit" className="sr-only" aria-hidden="true" tabIndex={-1} />
        </form>

        {/* Right Order Summary Column */}
        <aside className="space-y-6">
          <div className="rounded-2xl p-5 shadow-[0_4px_16px_-4px_rgba(20,90,69,0.06),inset_0_1px_0_rgba(255,255,255,0.95)] lg:sticky lg:top-24 bg-white border border-[rgba(20,90,69,0.12)]">
            <h2 className="font-sans text-lg font-bold text-[#16201A]">
              {lang === "hi" ? "ऑर्डर का विवरण" : "Order Summary"}
            </h2>
            <p className="text-xs text-[#3D4C44]">
              {hydrated ? items.length : "—"} {lang === "hi" ? "सामान आपके ऑर्डर में" : "items in your order"}
            </p>

            {/* Items mini list (roomy enough for typical 5-6 items without cramped scrollbar) */}
            <div className="mt-4 max-h-80 space-y-2.5 overflow-y-auto pr-1 border-b border-[rgba(20,90,69,0.12)] pb-4">
              {items.map((i) => (
                <div key={i.variantId} className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-[#16201A]">
                      {getProductName(i)}
                    </p>
                    <p className="text-[11px] text-[#3D4C44]">
                      {getVariantLabel(i)} × {i.qty}
                    </p>
                  </div>
                  <span className="font-bold text-[#16201A]">{inr(i.price * i.qty)}</span>
                </div>
              ))}
            </div>

            {/* Coupon Application */}
            <div className="mt-4 border-b border-[rgba(20,90,69,0.12)] pb-4">
              <form onSubmit={handleApplyCoupon} className="flex gap-2">
                <Input
                  id="checkout-coupon-code"
                  name="coupon_code"
                  aria-label={t.couponPlaceholder}
                  placeholder={t.couponPlaceholder}
                  value={couponCode}
                  onChange={(e) => {
                    setCouponCode(e.target.value.toUpperCase());
                    if (couponError) setCouponError(null);
                  }}
                  className="h-9 rounded-lg text-xs border-[#E4DFD5] bg-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.02)]"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  className="h-9 rounded-lg text-xs font-semibold bg-[#FAF8F2] border border-[rgba(20,90,69,0.12)] text-[#0F4A38] hover:bg-[#E6EFE8] shadow-[0_1px_2px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)] cursor-pointer shrink-0"
                >
                  {t.applyBtn}
                </Button>
              </form>
              {couponError ? (
                <p role="alert" className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-red-600">
                  <AlertCircle className="size-3.5 shrink-0" />
                  <span>{couponError}</span>
                </p>
              ) : null}
              {appliedCoupon ? (
                <div className="mt-2 flex items-center justify-between rounded-lg bg-[#E6EFE8] border border-[#145A45]/20 px-2.5 py-1.5 text-xs text-[#0F4A38] shadow-[0_1px_2px_rgba(20,90,69,0.06),inset_0_1px_0_rgba(255,255,255,0.8)]">
                  <span className="flex items-center gap-1 font-semibold">
                    <Tag className="size-3" /> {appliedCoupon.code} (-{inr(couponDiscount)})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponCode("");
                      setCouponError(null);
                    }}
                    className="text-[11px] font-bold underline hover:opacity-75 cursor-pointer"
                  >
                    {t.removeCouponBtn}
                  </button>
                </div>
              ) : null}
            </div>

            {/* Price Calculations */}
            <dl className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between text-[#3D4C44]">
                <dt>{t.itemSubtotal}</dt>
                <dd className="font-medium text-[#16201A]">{inr(subtotal)}</dd>
              </div>

              {couponDiscount > 0 ? (
                <div className="flex justify-between text-[#15803D]">
                  <dt>{lang === "hi" ? "कूपन छूट" : "Coupon Discount"}</dt>
                  <dd className="font-bold">-{inr(couponDiscount)}</dd>
                </div>
              ) : null}

              <div className="flex justify-between text-[#3D4C44]">
                <dt>{t.deliveryFee}</dt>
                <dd className="font-medium text-[#16201A]">
                  {deliveryFee === 0 ? (
                    <span className="text-[#15803D] font-bold">{lang === "hi" ? "मुफ़्त" : "FREE"}</span>
                  ) : (
                    inr(deliveryFee)
                  )}
                </dd>
              </div>

              {subtotal > 0 && subtotal < freeDeliveryThreshold && orderType === "delivery" ? (
                <div className="rounded-lg bg-[#FAF8F2] border border-[rgba(20,90,69,0.12)] p-2 text-[11px] text-[#3D4C44] shadow-[inset_0_1px_0_rgba(255,255,255,1)]">
                  {t.freeDeliveryMeter.replace("{amount}", inr(freeDeliveryThreshold - subtotal))}
                </div>
              ) : null}

              <div className="flex justify-between border-t border-[#E4DFD5] pt-3 text-base font-bold text-[#16201A]">
                <dt>{t.totalAmount}</dt>
                <dd className="text-[#0F4A38] font-sans text-lg font-bold">{inr(grandTotal)}</dd>
              </div>
            </dl>

            {orderError ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/90 p-3 text-xs font-semibold text-red-800 shadow-2xs"
              >
                <AlertCircle className="size-4 shrink-0 text-red-600 mt-0.5" />
                <span className="leading-relaxed">{orderError}</span>
              </div>
            ) : null}

            {/* Unified Pay Now Button inside Order Summary */}
            <Button
              type="button"
              onClick={handlePlaceOrder}
              disabled={isSubmitting || isProcessingPayment || items.length === 0}
              size="lg"
              className="mt-5 flex w-full rounded-xl py-6 font-bold shadow-[0_4px_14px_rgba(20,90,69,0.28),inset_0_1px_0_rgba(255,255,255,0.2)] bg-gradient-to-r from-[#145A45] via-[#104E3C] to-[#0A3628] hover:from-[#0F4A38] hover:to-[#07271D] text-white active:scale-[0.99] transition-all cursor-pointer"
            >
              {isSubmitting || isProcessingPayment ? (
                <span className="flex items-center gap-2">
                  <RefreshCw className="size-4 animate-spin" /> {t.paymentProcessing}
                </span>
              ) : paymentMethod === "upi" ? (
                `${t.payWithUpi} • ${inr(grandTotal)}`
              ) : paymentMethod === "card" ? (
                `${t.payWithCard} • ${inr(grandTotal)}`
              ) : paymentMethod === "qr" ? (
                `${t.payWithQr} • ${inr(grandTotal)}`
              ) : paymentMethod === "cod" ? (
                t.placeOrderCod.replace("{amount}", inr(grandTotal))
              ) : (
                `${t.placeOrderBtn} • ${inr(grandTotal)}`
              )}
            </Button>

            <div className="mt-3 text-center">
              <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#3D4C44]">
                <Lock className="size-3 text-[#15803D] shrink-0" />
                <span>{t.securityBadgeText}</span>
              </div>
            </div>

            <div className="mt-4 space-y-1.5 text-center text-[11px] text-[#3D4C44] border-t border-[#E4DFD5] pt-3">
              <p className="flex items-center justify-center gap-1">
                <ShieldCheck className="size-3.5 text-[#145A45]" />{" "}
                {lang === "hi"
                  ? `100% शुद्ध राशन • ${t.storeName}`
                  : `100% Genuine Groceries • ${t.storeName}`}
              </p>
              <p>
                {lang === "hi" ? "ऑर्डर में मदद चाहिए? कॉल करें " : "Need help ordering? Call "}
                <a
                  href={telHref(storePhoneDisplay)}
                  className="font-semibold text-[#145A45] hover:underline"
                >
                  {storePhoneDisplay}
                </a>
              </p>
            </div>
          </div>
        </aside>
      </div>

      {/* Sticky Mobile Bottom Checkout Action Bar (flush to bottom since MobileNav is hidden on /checkout) */}
      <div className="fixed bottom-0 inset-x-0 z-40 border-t border-[rgba(20,90,69,0.12)] bg-white/95 backdrop-blur-md p-2.5 sm:p-3 pb-[calc(0.625rem+env(safe-area-inset-bottom))] lg:hidden shadow-[0_-4px_16px_rgba(20,90,69,0.08)]">
        {orderError ? (
          <div
            role="alert"
            className="container-page mb-2 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-800"
          >
            <AlertCircle className="size-3.5 shrink-0 text-red-600 mt-0.5" />
            <span className="line-clamp-2">{orderError}</span>
          </div>
        ) : null}
        <div className="container-page flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] text-[#3D4C44] uppercase font-bold tracking-wider">{t.totalAmount}</p>
            <p className="text-base font-extrabold text-[#16201A]">
              {hydrated ? inr(grandTotal) : "—"}
            </p>
          </div>
          <Button
            type="button"
            onClick={handlePlaceOrder}
            disabled={!hydrated || isSubmitting || isProcessingPayment || items.length === 0}
            className="flex-1 max-w-[230px] h-10 rounded-xl bg-gradient-to-r from-[#145A45] via-[#104E3C] to-[#0A3628] text-xs font-bold text-white shadow-[0_2px_8px_rgba(20,90,69,0.25)] active:scale-95 transition-all cursor-pointer"
          >
            {!hydrated
              ? (lang === "hi" ? "लोड हो रहा है..." : "Loading...")
              : isSubmitting || isProcessingPayment
                ? t.paymentProcessing
                : paymentMethod === "upi"
                  ? `${t.payWithUpi} • ${inr(grandTotal)}`
                  : paymentMethod === "card"
                    ? `${t.payWithCard} • ${inr(grandTotal)}`
                    : paymentMethod === "qr"
                      ? `${t.payWithQr} • ${inr(grandTotal)}`
                      : paymentMethod === "cod"
                        ? t.placeOrderCod.replace("{amount}", inr(grandTotal))
                        : `${t.placeOrderBtn} • ${inr(grandTotal)}`}
          </Button>
        </div>
      </div>

      {/* Dynamic UPI Payment QR Dialog (Strictly for Dynamic QR method) */}
      <Dialog
        open={dynamicQrModalOpen}
        onOpenChange={(open) => {
          if (!open && !isVerifyingQrPayment) {
            setDynamicQrModalOpen(false);
            if (activeOrderForPayment) {
              void recordPaymentFailureOnServer({
                orderId: activeOrderForPayment.id,
                ...(activeOrderForPayment.gatewayOrderId
                  ? { gatewayOrderId: activeOrderForPayment.gatewayOrderId }
                  : {}),
                errorCode: "QR_MODAL_CLOSED",
                errorDescription: "Dynamic QR modal closed by user",
              });
            }
          }
        }}
      >
        <DialogContent className="max-w-md rounded-2xl bg-white p-5 sm:p-6">
          <DialogHeader className="text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#E6EFE8] text-[#145A45] shadow-2xs mb-2">
              <QrCode className="size-6" />
            </div>
            <DialogTitle className="text-lg sm:text-xl font-bold text-[#16201A]">
              {t.qrOptionTitle}
            </DialogTitle>
            <p className="text-xs text-[#3D4C44]">
              {t.dynamicQrNotice}
            </p>
          </DialogHeader>

          {activeOrderForPayment && (
            <div className="mt-4 flex flex-col items-center space-y-4">
              {/* Exact Amount Banner */}
              <div className="w-full rounded-xl bg-[#FAF8F2] border border-[#E5E0D5] p-3 text-center">
                <span className="text-xs font-semibold text-[#3D4C44]">{t.totalAmount}</span>
                <div className="font-sans text-2xl font-bold text-[#0F4A38]">
                  {inr(activeOrderForPayment.amount)}
                </div>
                <span className="text-[11px] font-medium text-[#3D4C44]">
                  {lang === "hi" ? `ऑर्डर नं. ${activeOrderForPayment.orderNo}` : `Order ID: ${activeOrderForPayment.orderNo}`}
                </span>
              </div>

              {/* Dynamic QR Code Canvas */}
              <div className="relative rounded-2xl bg-white p-3 border border-[#E5E0D5] shadow-md flex items-center justify-center">
                <img
                  src={generateQrCodeUrl(activeUpiUri, 220)}
                  alt="Dynamic UPI QR"
                  className="size-52 rounded-xl object-contain"
                />
              </div>

              {/* Mobile App Intent Link & Copy VPA */}
              <div className="w-full space-y-2">
                <a
                  href={activeUpiUri}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#145A45] px-4 text-xs font-bold text-white shadow-md hover:bg-[#0E4333] transition-all"
                >
                  <Smartphone className="size-4" /> {t.openUpiAppBtn}
                </a>

                <button
                  type="button"
                  onClick={() => {
                    const vpa = (settings?.upi_vpa || "6388354988@okbizaxis").trim();
                    void navigator.clipboard.writeText(vpa);
                    setUpiCopied(true);
                    toast.success(t.upiIdCopied);
                    setTimeout(() => setUpiCopied(false), 3000);
                  }}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[#E5E0D5] bg-[#FAF8F2] px-3 text-xs font-semibold text-[#16201A] hover:bg-[#E6EFE8] transition-all cursor-pointer"
                >
                  {upiCopied ? <Check className="size-3.5 text-[#15803D]" /> : <Copy className="size-3.5 text-[#3D4C44]" />}
                  <span>{upiCopied ? t.upiIdCopied : `${t.copyUpiIdBtn} (${settings?.upi_vpa || "6388354988@okbizaxis"})`}</span>
                </button>
              </div>

              {/* Confirmation Action */}
              <div className="w-full pt-2 border-t border-[#E5E0D5] space-y-2.5">
                <div className="space-y-1 text-left">
                  <Label htmlFor="qr-utr-ref" className="text-[11px] font-semibold text-[#3D4C44]">
                    {lang === "hi" ? "UTR / लेनदेन नंबर (वैकल्पिक)" : "UTR / UPI Ref No. (Optional)"}
                  </Label>
                  <Input
                    id="qr-utr-ref"
                    name="qr_utr_ref"
                    value={upiUtrRef}
                    onChange={(e) => setUpiUtrRef(e.target.value)}
                    placeholder={lang === "hi" ? "उदा. 432198765432" : "e.g. 12-digit UTR number"}
                    className="h-9 rounded-xl text-xs font-mono border-[#E5E0D5]"
                  />
                </div>
                <Button
                  type="button"
                  onClick={() => void handleConfirmUpiOrQrPayment("qr")}
                  disabled={isVerifyingQrPayment}
                  className="w-full h-11 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold text-xs shadow-md cursor-pointer"
                >
                  {isVerifyingQrPayment ? (
                    <span className="flex items-center gap-2">
                      <RefreshCw className="size-3.5 animate-spin" /> {t.verifyingPaymentWithServer}
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="size-4" /> {lang === "hi" ? "मैंने भुगतान कर दिया है (पुष्टि करें)" : "I Have Completed Payment (Verify)"}
                    </span>
                  )}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Direct UPI Payment Intent Dialog (Strictly for UPI method - Zero QR Code Displayed) */}
      <Dialog
        open={upiModalOpen}
        onOpenChange={(open) => {
          if (!open && !isVerifyingQrPayment) {
            setUpiModalOpen(false);
            if (activeOrderForPayment) {
              void recordPaymentFailureOnServer({
                orderId: activeOrderForPayment.id,
                ...(activeOrderForPayment.gatewayOrderId
                  ? { gatewayOrderId: activeOrderForPayment.gatewayOrderId }
                  : {}),
                errorCode: "UPI_MODAL_CLOSED",
                errorDescription: "UPI modal closed by user",
              });
            }
          }
        }}
      >
        <DialogContent className="max-w-md rounded-2xl bg-white p-5 sm:p-6">
          <DialogHeader className="text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#E6EFE8] text-[#145A45] shadow-2xs mb-2">
              <Smartphone className="size-6" />
            </div>
            <DialogTitle className="text-lg sm:text-xl font-bold text-[#16201A]">
              {t.upiOptionTitle}
            </DialogTitle>
            <p className="text-xs text-[#3D4C44]">
              {isMobileDevice
                ? lang === "hi"
                  ? "नीचे दिए गए UPI ऐप बटन पर टैप करके तुरंत सुरक्षित भुगतान करें"
                  : "Tap your preferred UPI app below to complete instant secure payment"
                : lang === "hi"
                  ? "नीचे दिए गए QR कोड को स्कैन करें या UPI ID कॉपी करके सुरक्षित भुगतान करें"
                  : "Scan the QR code below or copy our UPI ID to complete instant payment"}
            </p>
          </DialogHeader>

          {activeOrderForPayment && (
            <div className="mt-4 flex flex-col items-center space-y-4">
              {/* Exact Amount Banner */}
              <div className="w-full rounded-xl bg-[#FAF8F2] border border-[#E5E0D5] p-3 text-center">
                <span className="text-xs font-semibold text-[#3D4C44]">{t.totalAmount}</span>
                <div className="font-sans text-2xl font-bold text-[#0F4A38]">
                  {inr(activeOrderForPayment.amount)}
                </div>
                <span className="text-[11px] font-medium text-[#3D4C44]">
                  {lang === "hi" ? `ऑर्डर नं. ${activeOrderForPayment.orderNo}` : `Order ID: ${activeOrderForPayment.orderNo}`}
                </span>
              </div>

              {/* Desktop Scannable QR Code fallback when gateway SDK is offline + 1-Click Mobile App Launchers */}
              {!isMobileDevice && activeUpiUri && (
                <div className="flex flex-col items-center space-y-1.5 rounded-2xl border border-[#E5E0D5] bg-white p-3 shadow-sm">
                  <img
                    src={generateQrCodeUrl(activeUpiUri, 196)}
                    alt="Scan UPI QR Code"
                    className="size-44 rounded-xl object-contain"
                  />
                  <span className="text-[11px] font-semibold text-[#145A45]">
                    {lang === "hi"
                      ? "फ़ोन के किसी भी UPI ऐप से यह QR स्कैन करें"
                      : "Scan this QR with any UPI app on your phone"}
                  </span>
                </div>
              )}

              {/* Direct UPI Apps 1-Click Launchers */}
              <div className="w-full space-y-2.5">
                {isMobileDevice && (
                  <a
                    href={activeUpiUri}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#145A45] px-4 text-xs font-bold text-white shadow-md hover:bg-[#0E4333] transition-all"
                  >
                    <Smartphone className="size-4" /> {lang === "hi" ? "UPI ऐप खोलें (Google Pay / PhonePe / Paytm)" : "Open UPI App (GPay / PhonePe / Paytm)"}
                  </a>
                )}

                {isMobileDevice && (
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={`gpay://upi/pay?pa=${encodeURIComponent((settings?.upi_vpa || "6388354988@okbizaxis").trim())}&pn=${encodeURIComponent((settings?.upi_merchant_name || "Arun Gopal Traders").trim())}&am=${activeOrderForPayment.amount.toFixed(2)}&cu=INR&tr=${encodeURIComponent(activeOrderForPayment.orderNo)}&tn=${encodeURIComponent((settings?.qr_custom_note || "Arun Gopal Traders").trim())}`}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#E5E0D5] bg-white px-3 text-xs font-bold text-[#16201A] shadow-2xs hover:bg-[#FAF8F2] hover:border-[#145A45]"
                    >
                      <span>Google Pay</span>
                    </a>
                    <a
                      href={`phonepe://pay?pa=${encodeURIComponent((settings?.upi_vpa || "6388354988@okbizaxis").trim())}&pn=${encodeURIComponent((settings?.upi_merchant_name || "Arun Gopal Traders").trim())}&am=${activeOrderForPayment.amount.toFixed(2)}&cu=INR&tr=${encodeURIComponent(activeOrderForPayment.orderNo)}&tn=${encodeURIComponent((settings?.qr_custom_note || "Arun Gopal Traders").trim())}`}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#E5E0D5] bg-white px-3 text-xs font-bold text-[#16201A] shadow-2xs hover:bg-[#FAF8F2] hover:border-[#145A45]"
                    >
                      <span>PhonePe</span>
                    </a>
                    <a
                      href={`paytmmp://pay?pa=${encodeURIComponent((settings?.upi_vpa || "6388354988@okbizaxis").trim())}&pn=${encodeURIComponent((settings?.upi_merchant_name || "Arun Gopal Traders").trim())}&am=${activeOrderForPayment.amount.toFixed(2)}&cu=INR&tr=${encodeURIComponent(activeOrderForPayment.orderNo)}&tn=${encodeURIComponent((settings?.qr_custom_note || "Arun Gopal Traders").trim())}`}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#E5E0D5] bg-white px-3 text-xs font-bold text-[#16201A] shadow-2xs hover:bg-[#FAF8F2] hover:border-[#145A45]"
                    >
                      <span>Paytm</span>
                    </a>
                    <a
                      href={`bhim://pay?pa=${encodeURIComponent((settings?.upi_vpa || "6388354988@okbizaxis").trim())}&pn=${encodeURIComponent((settings?.upi_merchant_name || "Arun Gopal Traders").trim())}&am=${activeOrderForPayment.amount.toFixed(2)}&cu=INR&tr=${encodeURIComponent(activeOrderForPayment.orderNo)}&tn=${encodeURIComponent((settings?.qr_custom_note || "Arun Gopal Traders").trim())}`}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#E5E0D5] bg-white px-3 text-xs font-bold text-[#16201A] shadow-2xs hover:bg-[#FAF8F2] hover:border-[#145A45]"
                    >
                      <span>BHIM UPI</span>
                    </a>
                  </div>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    const vpa = (settings?.upi_vpa || "6388354988@okbizaxis").trim();
                    try {
                      await navigator.clipboard.writeText(vpa);
                      setUpiCopied(true);
                      toast.success(t.upiIdCopied);
                      setTimeout(() => setUpiCopied(false), 3000);
                    } catch {
                      toast.info(`UPI ID: ${vpa}`);
                    }
                  }}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[#E5E0D5] bg-[#FAF8F2] px-3 text-xs font-semibold text-[#16201A] hover:bg-[#E6EFE8] transition-all cursor-pointer"
                >
                  {upiCopied ? <Check className="size-3.5 text-[#15803D]" /> : <Copy className="size-3.5 text-[#3D4C44]" />}
                  <span>{upiCopied ? t.upiIdCopied : `${t.copyUpiIdBtn} (${settings?.upi_vpa || "6388354988@okbizaxis"})`}</span>
                </button>
              </div>

              {/* Confirmation Action */}
              <div className="w-full pt-2 border-t border-[#E5E0D5] space-y-2.5">
                <div className="space-y-1 text-left">
                  <Label htmlFor="upi-utr-ref" className="text-[11px] font-semibold text-[#3D4C44]">
                    {lang === "hi" ? "UTR / लेनदेन नंबर (वैकल्पिक)" : "UTR / UPI Ref No. (Optional)"}
                  </Label>
                  <Input
                    id="upi-utr-ref"
                    name="upi_utr_ref"
                    value={upiUtrRef}
                    onChange={(e) => setUpiUtrRef(e.target.value)}
                    placeholder={lang === "hi" ? "उदा. 432198765432" : "e.g. 12-digit UTR number"}
                    className="h-9 rounded-xl text-xs font-mono border-[#E5E0D5]"
                  />
                </div>
                <Button
                  type="button"
                  onClick={() => void handleConfirmUpiOrQrPayment("upi")}
                  disabled={isVerifyingQrPayment}
                  className="w-full h-11 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold text-xs shadow-md cursor-pointer"
                >
                  {isVerifyingQrPayment ? (
                    <span className="flex items-center gap-2">
                      <RefreshCw className="size-3.5 animate-spin" /> {t.verifyingPaymentWithServer}
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="size-4" /> {lang === "hi" ? "मैंने भुगतान कर दिया है (पुष्टि करें)" : "I Have Completed Payment (Verify)"}
                    </span>
                  )}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
