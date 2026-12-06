import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Layers,
  Users,
  Tag,
  HelpCircle,
  Settings,
  Store,
  Lock,
  LogOut,
  Boxes,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  Volume2,
  VolumeX,
  Star,
  Eye,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { isOrderSoundEnabled, setOrderSoundEnabled, playNewOrderChime } from "@/lib/sound";
import {
  productsQuery,
  categoriesQuery,
  settingsQuery,
  couponsQuery,
  adminOrdersQuery,
  type Order,
} from "@/lib/queries";


import { AdminOverview } from "@/components/admin/AdminOverview";
import { AdminOrders } from "@/components/admin/AdminOrders";
import { AdminProducts } from "@/components/admin/AdminProducts";
import { AdminInventory } from "@/components/admin/AdminInventory";
import { AdminCategories } from "@/components/admin/AdminCategories";
import { AdminCustomers } from "@/components/admin/AdminCustomers";
import { AdminCoupons } from "@/components/admin/AdminCoupons";
import { AdminReviews } from "@/components/admin/AdminReviews";
import { AdminHelpRequests } from "@/components/admin/AdminHelpRequests";
import { AdminSettings } from "@/components/admin/AdminSettings";
import { mergeOrderWithOverrides, fetchAllAdminOrders, clearLocalOrderPiiCache } from "@/lib/orders";
import type { CategoryHeading } from "@/lib/category-headings";



type AdminSearchParams = {
  order?: string | undefined;
  tab?: string | undefined;
};

export const Route = createFileRoute("/admin")({
  validateSearch: (search: Record<string, unknown>): AdminSearchParams => ({
    order: typeof search["order"] === "string" ? (search["order"] as string) : undefined,
    tab: typeof search["tab"] === "string" ? (search["tab"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Arun Gopal Traders | Admin" },
      {
        name: "description",
        content: "Owner dashboard for products, inventory, orders, customers, and store settings.",
      },
      {
        name: "robots",
        content: "noindex, nofollow, noarchive, nosnippet",
      },
      {
        name: "googlebot",
        content: "noindex, nofollow",
      },
    ],
  }),
  component: AdminPage,
});

const TABS = [
  { id: "overview", label: "Overview & Analytics", icon: LayoutDashboard },
  { id: "orders", label: "Order Management", icon: ShoppingBag },
  { id: "products", label: "Product Catalogue", icon: Package },
  { id: "inventory", label: "Stock & Inventory", icon: Boxes },
  { id: "categories", label: "Categories", icon: Layers },
  { id: "customers", label: "Customers Directory", icon: Users },
  { id: "coupons", label: "Offers & Coupons", icon: Tag },
  { id: "reviews", label: "Customer Reviews", icon: Star },
  { id: "help", label: "Customer Inquiries", icon: HelpCircle },
  { id: "settings", label: "Store Settings", icon: Settings },
] as const;

function AdminPage() {
  const { user, isAdmin, profile, refreshProfile } = useAuth();
  const { lang, setLang } = useLanguage();
  const search = Route.useSearch();
  const [activeTab, setActiveTab] = useState<string>(
    search.tab || (search.order ? "orders" : "overview"),
  );
  const [adminIdentifier, setAdminIdentifier] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Counter Web Bell Sound Alert
  const [soundEnabled, setSoundEnabled] = useState(isOrderSoundEnabled);

  useEffect(() => {
    const handleSoundChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ enabled: boolean }>;
      if (typeof customEvent.detail?.enabled === "boolean") {
        setSoundEnabled(customEvent.detail.enabled);
      }
    };
    window.addEventListener("agt:order-sound-changed", handleSoundChange);
    return () => window.removeEventListener("agt:order-sound-changed", handleSoundChange);
  }, []);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setOrderSoundEnabled(next);
    if (next) {
      playNewOrderChime();
      toast.success("ऑर्डर साउंड घंटी सक्रिय कर दी गई है! (Sound Alert Enabled)");
    } else {
      toast.info("ऑर्डर साउंड घंटी म्यूट कर दी गई है। (Sound Alert Muted)");
    }
  };

  const isAuthorizedAdmin = isAdmin;

  // Queries - only execute when authenticated as admin
  const { data: products = [], refetch: refetchProducts } = useQuery({
    ...productsQuery({ activeOnly: false }),
    enabled: isAuthorizedAdmin,
  });
  const { data: categories = [], refetch: refetchCategories } = useQuery({
    ...categoriesQuery,
    enabled: isAuthorizedAdmin,
  });
  const { data: settings, refetch: refetchSettings } = useQuery({
    ...settingsQuery,
    enabled: isAuthorizedAdmin,
  });
  const { data: coupons = [], refetch: refetchCoupons } = useQuery({
    ...couponsQuery,
    enabled: isAuthorizedAdmin,
  });

  // Load orders with instant TanStack Query cache & realtime synchronization
  const {
    data: orders = [],
    isLoading: ordersLoading,
    refetch: refetchOrders,
  } = useQuery({
    ...adminOrdersQuery,
    enabled: isAuthorizedAdmin,
  });

  useEffect(() => {
    if (search.tab) {
      setActiveTab(search.tab);
    }
    if (search.order) {
      setActiveTab("orders");
      const target = search.order.trim().toLowerCase();
      const matched = orders.find(
        (o) => o.order_no.toLowerCase() === target || o.id.toLowerCase() === target,
      );
      if (matched) {
        setSelectedOrder(matched);
      }
    }
  }, [search.order, search.tab, orders]);


  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    const cleanInput = adminIdentifier.trim();
    const pass = adminPassword.trim();

    if (!cleanInput) {
      toast.error("कृपया अपना एडमिन ईमेल या मोबाइल नंबर दर्ज करें");
      return;
    }

    if (!pass) {
      toast.error("कृपया एडमिन पासवर्ड दर्ज करें");
      return;
    }

    setIsAuthenticating(true);
    try {
      let authSuccess = false;

      // 1. Try standard email login
      const isEmail = cleanInput.includes("@");

      if (isEmail) {
        const emailRes = await supabase.auth.signInWithPassword({
          email: cleanInput,
          password: pass,
        });

        if (!emailRes.error && emailRes.data.session) {
          authSuccess = true;
        }
      } else {
        // 2. If entered as phone number, try phone auth
        const cleanDigits = cleanInput.replace(/\D/g, "").slice(-10);
        if (cleanDigits.length === 10) {
          const phoneRes = await supabase.auth.signInWithPassword({
            phone: `+91${cleanDigits}`,
            password: pass,
          });
          if (!phoneRes.error && phoneRes.data.session) {
            authSuccess = true;
          }
        }
      }

      if (!authSuccess) {
        toast.error("अमान्य विवरण! कृपया सही एडमिन ईमेल/फोन और पासवर्ड दर्ज करें।");
        return;
      }

      const isAuthorized = await refreshProfile();
      setAdminIdentifier("");
      setAdminPassword("");
      if (isAuthorized) {
        toast.success("Welcome back to Arun Gopal Traders Admin!");
      } else {
        toast.error("इस खाते को स्टोर एडमिन अनुमति प्राप्त नहीं है।");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "लॉगिन विफल रहा");
    } finally {
      setIsAuthenticating(false);
    }
  }

  async function handleLock() {
    setMobileDrawerOpen(false);
    await supabase.auth.signOut();
    clearLocalOrderPiiCache();
    await refreshProfile();
    toast.info("Admin portal locked successfully");
  }

  function refreshAllData() {
    void refetchProducts();
    void refetchCategories();
    void refetchSettings();
    void refetchCoupons();
    void refetchOrders();
    toast.success("Catalogue and orders refreshed!");
  }


  // If not authenticated as admin -> show clean Admin Security Gate
  if (!isAdmin) {
    return (
      <div className="container-page min-h-screen flex items-center justify-center py-12 px-4">
        <div className="w-full max-w-md rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-sm sm:p-8">
          <div className="flex justify-end mb-2">
            <button
              type="button"
              onClick={() => setLang(lang === "hi" ? "en" : "hi")}
              className="inline-flex items-center gap-1 rounded-full border border-[#E5E0D5] bg-[#FAF8F2] px-3 py-1 text-[11px] font-bold text-[#145A45] hover:bg-[#E8F1EC] cursor-pointer"
            >
              {lang === "hi" ? "English" : "हिंदी"}
            </button>
          </div>

          <div className="text-center">
            <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-[#FAF8F2] text-[#0F4A38] border border-[#E5E0D5] shadow-2xs">
              <Lock className="size-7 text-[#145A45]" />
            </div>
            <h1 className="mt-4 font-sans text-2xl font-bold text-[#16201A]">
              {lang === "hi" ? "स्टोर प्रबंधन पोर्टल" : "Store Management Portal"}
            </h1>
            <p className="mt-1 text-xs text-[#3D4C44]">
              {lang === "hi"
                ? "अरुण गोपाल ट्रेडर्स के मालिक व एडमिन के लिए सुरक्षित लॉगिन।"
                : "Restricted owner authentication for Arun Gopal Traders."}
            </p>
          </div>

          <form onSubmit={handleUnlock} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="admin-identifier" className="text-xs font-bold text-[#16201A]">
                  {lang === "hi" ? "एडमिन ईमेल या मोबाइल" : "Admin Email / Phone"}
                </label>
                <span className="text-[10px] text-[#3D4C44] bg-[#FAF8F2] px-2 py-0.5 rounded-full font-medium border border-[#E5E0D5]">
                  {lang === "hi" ? "अधिकृत प्रवेश" : "Authorized Access"}
                </span>
              </div>
              <Input
                id="admin-identifier"
                name="username"
                autoComplete="username"
                type="text"
                required
                autoFocus
                placeholder={
                  lang === "hi"
                    ? "अपना एडमिन ईमेल या 10 अंकों का मोबाइल दर्ज करें"
                    : "Enter admin email or 10-digit phone"
                }
                value={adminIdentifier}
                onChange={(e) => setAdminIdentifier(e.target.value)}
                className="h-11 rounded-lg border-[#E5E0D5] bg-white text-sm font-medium focus-visible:border-[#145A45]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-password" className="text-xs font-bold text-[#16201A]">
                {lang === "hi" ? "एडमिन पासवर्ड" : "Admin Password"}
              </label>
              <div className="relative">
                <Input
                  id="admin-password"
                  name="password"
                  autoComplete="current-password"
                  type={showAdminPassword ? "text" : "password"}
                  required
                  placeholder={
                    lang === "hi" ? "अपना एडमिन पासवर्ड दर्ज करें" : "Enter admin password"
                  }
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="h-11 rounded-lg border-[#E5E0D5] bg-white pr-10 focus-visible:border-[#145A45]"
                />
                <button
                  type="button"
                  aria-label={
                    showAdminPassword
                      ? lang === "hi"
                        ? "पासवर्ड छिपाएं"
                        : "Hide password"
                      : lang === "hi"
                        ? "पासवर्ड दिखाएं"
                        : "Show password"
                  }
                  onClick={() => setShowAdminPassword(!showAdminPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B746F] hover:text-[#16201A] cursor-pointer"
                >
                  {showAdminPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={isAuthenticating}
              className="h-11 w-full rounded-lg font-bold shadow-xs bg-[#145A45] text-white hover:bg-[#0A3628] active:scale-95 transition-all text-sm disabled:opacity-50 cursor-pointer"
            >
              {isAuthenticating
                ? lang === "hi"
                  ? "सत्यापन हो रहा है..."
                  : "Authenticating..."
                : lang === "hi"
                  ? "एडमिन डैशबोर्ड में लॉगिन करें"
                  : "Login to Admin Dashboard"}{" "}
              <ShieldCheck className="ml-2 size-4" />
            </Button>

            <p className="text-[11px] text-center text-[#5A665F]">
              {lang === "hi"
                ? "पासवर्ड भूलने पर मोबाइल नंबर वाले ग्राहक लॉगिन पोर्टल से या स्टोर डेटाबेस एडमिन द्वारा रीसेट करें।"
                : "Forgot password? Recover via your registered phone or ask the store owner admin."}
            </p>
          </form>

          <div className="mt-5 text-center">
            <Link
              to="/"
              className="inline-flex items-center min-h-[44px] px-3 text-xs font-semibold text-[#145A45] hover:underline"
            >
              {lang === "hi" ? "← ग्राहक स्टोर पर वापस जाएं" : "← Return to Customer Store"}
            </Link>
          </div>
        </div>
      </div>
    );
  }


  const pendingOrdersCount = orders.filter((o) =>
    ["placed", "confirmed", "preparing", "ready", "out_for_delivery"].includes(o.status),
  ).length;

  return (
    <div className="min-h-screen bg-[#FAF8F2] overflow-x-hidden">
      {/* Top Admin Header Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5E0D5] bg-white/95 backdrop-blur-md shadow-2xs">
        <div className="container-page flex h-16 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open Admin Navigation"
              className="flex size-10 items-center justify-center rounded-lg border border-[#E5E0D5] bg-[#FAF8F2] text-[#16201A] lg:hidden active:scale-95 transition-all"
            >
              <LayoutDashboard className="size-5 text-[#145A45]" />
            </button>

            <span className="hidden sm:grid size-9 place-items-center rounded-lg bg-[#145A45] font-sans text-base font-bold text-white shadow-2xs">
              🌾
            </span>
            <div>
              <h2 className="font-sans font-bold text-sm sm:text-base leading-tight text-[#16201A]">
                Arun Gopal Traders Admin
              </h2>
              <span className="text-[11px] text-[#3D4C44] hidden sm:inline">
                Store Control &amp; Inventory Center
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSound}
              title={soundEnabled ? "Order Sound Alert: Active (Click to mute)" : "Order Sound Alert: Muted (Click to enable)"}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 sm:px-3 text-xs font-semibold active:scale-95 transition-all shadow-2xs cursor-pointer ${soundEnabled
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-[#E5E0D5] bg-white text-[#3D4C44] hover:bg-[#FAF8F2]"
                }`}
            >
              {soundEnabled ? (
                <Volume2 className="size-3.5 text-emerald-600" />
              ) : (
                <VolumeX className="size-3.5 text-[#A8B2AC]" />
              )}
              <span className="hidden sm:inline">{soundEnabled ? "Sound: ON" : "Sound: Muted"}</span>
            </button>

            <button
              type="button"
              onClick={refreshAllData}
              title="Refresh Data"
              className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#E5E0D5] bg-white px-3 text-xs font-semibold text-[#16201A] hover:bg-[#FAF8F2] active:scale-95 transition-all shadow-2xs cursor-pointer"
            >
              <RefreshCw className="size-3.5 text-[#145A45]" />
              <span className="hidden sm:inline">Refresh Data</span>
            </button>

            <Link
              to="/"
              className="hidden md:flex h-9 items-center justify-center rounded-lg border border-[#E5E0D5] bg-white px-3 text-xs font-semibold text-[#145A45] hover:bg-[#FAF8F2] active:scale-95 transition-all shadow-2xs gap-1"
            >
              <Store className="size-3.5" /> <span>View Store</span> <ExternalLink className="size-3" />
            </Link>

            <button
              type="button"
              onClick={handleLock}
              title="Lock Admin Portal"
              className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 text-xs font-bold text-red-700 hover:bg-red-100 active:scale-95 transition-all shadow-2xs"
            >
              <LogOut className="size-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-in Drawer Navigation */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative flex w-80 max-w-[85vw] flex-col bg-white border-r border-[#E5E0D5] p-5 shadow-2xl z-10">
            <div className="flex items-center justify-between border-b border-[#E5E0D5] pb-4">
              <div className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-lg bg-[#145A45] text-white font-bold text-sm">
                  🌾
                </span>
                <div>
                  <h3 className="font-bold text-sm text-[#0F4A38]">Admin Portal</h3>
                  <p className="text-[10px] text-[#3D4C44]">Arun Gopal Traders</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="flex size-9 items-center justify-center rounded-lg border border-[#E5E0D5] text-[#3D4C44]"
              >
                ✕
              </button>
            </div>

            <nav className="mt-4 flex-1 space-y-1 overflow-y-auto">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;

                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (tab.id !== "orders") setSelectedOrder(null);
                      setMobileDrawerOpen(false);
                    }}
                    className={`flex w-full min-h-[40px] items-center justify-between rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${isActive
                        ? "bg-[#145A45] text-white shadow-xs font-bold"
                        : "text-[#3D4C44] hover:bg-[#FAF8F2] hover:text-[#16201A]"
                      }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="size-4" />
                      {tab.label}
                    </span>

                    {tab.id === "orders" && pendingOrdersCount > 0 ? (
                      <span
                        className={`grid size-5 place-items-center rounded-md text-[10px] font-bold ${isActive
                            ? "bg-[#E3B341] text-[#16201A]"
                            : "bg-[#E3B341]/30 text-[#16201A]"
                          }`}
                      >
                        {pendingOrdersCount}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-[#E5E0D5] pt-4 space-y-2">
              <Link
                to="/"
                onClick={() => setMobileDrawerOpen(false)}
                className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#E5E0D5] bg-[#FAF8F2] px-3 text-xs font-bold text-[#0F4A38]"
              >
                <Store className="size-4" /> View Customer Store
              </Link>
              <button
                type="button"
                onClick={handleLock}
                className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 text-xs font-bold text-red-700"
              >
                <LogOut className="size-4" /> Lock Admin Portal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Admin Workspace Grid */}
      <div className="container-page py-6">
        {/* Mobile Horizontal Tabs Switcher */}
        <div className="mb-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 lg:hidden">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id !== "orders") setSelectedOrder(null);
                }}
                className={`shrink-0 flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-bold transition-all shadow-2xs ${isActive
                    ? "bg-[#145A45] text-white"
                    : "border border-[#E5E0D5] bg-white text-[#3D4C44] hover:text-[#16201A]"
                  }`}
              >
                <Icon className="size-3.5" />
                <span>{tab.label.split(" ")[0]}</span>
                {tab.id === "orders" && pendingOrdersCount > 0 ? (
                  <span className="rounded-md bg-[#E3B341] px-1.5 py-0.2 text-[9px] font-black text-[#16201A]">
                    {pendingOrdersCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
          {/* Desktop Sidebar Navigation */}
          <aside className="hidden lg:block rounded-2xl border border-[#E5E0D5] bg-white p-3 shadow-xs lg:sticky lg:top-24 h-fit">
            <nav className="space-y-1">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;

                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (tab.id !== "orders") setSelectedOrder(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-xs font-semibold transition-all ${isActive
                        ? "bg-[#145A45] text-white shadow-xs font-bold"
                        : "text-[#3D4C44] hover:bg-[#FAF8F2] hover:text-[#16201A]"
                      }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="size-4" />
                      {tab.label}
                    </span>

                    {tab.id === "orders" && pendingOrdersCount > 0 ? (
                      <span
                        className={`grid size-5 place-items-center rounded-md text-[10px] font-bold ${isActive
                            ? "bg-[#E3B341] text-[#16201A]"
                            : "bg-[#E3B341]/30 text-[#16201A]"
                          }`}
                      >
                        {pendingOrdersCount}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="mt-6 border-t border-[#E5E0D5] pt-4 px-2 text-[11px] text-[#3D4C44]">
              📍 Maharajganj, Uttar Pradesh
              <br />
              📞 +91 6388354988
            </div>
          </aside>

          {/* Active Module View */}
          <main className="min-w-0">
            {activeTab === "overview" && (
              <AdminOverview
                orders={orders}
                products={products}
                onSelectOrder={(order) => {
                  setSelectedOrder(order);
                  setActiveTab("orders");
                }}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            )}

            {activeTab === "orders" && (
              <AdminOrders
                orders={orders}
                onRefresh={refetchOrders}
                selectedOrder={selectedOrder}
                setSelectedOrder={setSelectedOrder}
              />
            )}


            {activeTab === "products" && (
              <AdminProducts
                products={products}
                categories={categories}
                onRefresh={refetchProducts}
              />
            )}

            {activeTab === "inventory" && (
              <AdminInventory products={products} onRefresh={refetchProducts} />
            )}

            {activeTab === "categories" && (
              <AdminCategories
                categories={categories}
                categoryHeadings={settings?.category_headings as CategoryHeading[] | undefined}
                onRefresh={() => {
                  refetchCategories();
                  refetchSettings();
                }}
                onNavigateToSettings={() => setActiveTab("settings")}
              />
            )}

            {activeTab === "customers" && (
              <AdminCustomers
                orders={orders}
                onSelectOrder={(order) => {
                  setSelectedOrder(order);
                  setActiveTab("orders");
                }}
              />
            )}

            {activeTab === "coupons" && (
              <AdminCoupons coupons={coupons} onRefresh={refetchCoupons} />
            )}

            {activeTab === "reviews" && (
              <AdminReviews products={products} />
            )}

            {activeTab === "help" && <AdminHelpRequests />}

            {activeTab === "settings" && (
              <AdminSettings settings={settings} onRefresh={refetchSettings} />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
