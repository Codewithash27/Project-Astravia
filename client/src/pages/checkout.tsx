import { BRAND } from "@shared/brand";
import { useEffect, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "wouter";
import { BrandMark, BrandWordmark, BrandGlyph } from "@/components/brand/BrandMark";
import { useAuth } from "@/hooks/use-auth";
import { useCart } from "@/hooks/use-cart";
import type { Upgrade } from "@/hooks/use-shop";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ArrowRight, CalendarDays, Check, CheckCircle2, Clock, Loader2, Lock, MessageCircle, PlayCircle, ShieldCheck, ShoppingCart, Sparkles, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { featureInfo, openFeatures, planFor, type CourseFeature, type SavedFeatures } from "@shared/plans";


type PublicPackage = {
  slug: string;
  name: string;
  kind: "course" | "plan";
  description: string | null;
  price: number;
  originalPrice: number | null;
  currency: string;
  accessDays: number | null;
  videoHours: number | null;
  courseDurationDays: number | null;
  features: string[];
  /** What comes with the lessons; null = everything. */
  accessFeatures: SavedFeatures;
  courses: string[];
  onSale: boolean;
  /** No payment gateway set up: "Pay" confirms a fake payment (no real money). */
  demoPayments?: boolean;
};

/** Courses of the package this student can already open (GET /api/checkout/owned/:slug). */
type Ownership = {
  owned: { id: number; title: string; accessExpiresAt: string | null }[];
  total: number;
  blocked: boolean;
  /** Extras this package would add to courses they already have. */
  adds: CourseFeature[];
  /** A plan, but no course to use it on. */
  needsCourse: boolean;
  /** Moving up a plan: what was already paid is taken off and the end date stays. */
  upgrade: Upgrade | null;
};

function useOwnership(slug: string) {
  const { user } = useAuth();
  return useQuery<Ownership>({
    queryKey: [`/api/checkout/owned/${slug}`, user?.id],
    queryFn: async () => (await apiRequest("GET", `/api/checkout/owned/${slug}`)).json(),
    enabled: user?.role === "student",
    staleTime: 0,
  });
}

/** POST /api/checkout/quote: the cart at today's prices. */
type CartQuote = {
  items: {
    slug: string;
    name: string;
    kind: "course" | "plan";
    courses: string[];
    accessFeatures: SavedFeatures;
    accessDays: number | null;
    listPrice: number;
    price: number;
    upgrade: Upgrade | null;
    /** Why it can't be bought, or null. */
    problem: string | null;
  }[];
  total: number;
  comboPercent: number;
  demoPayments: boolean;
};

type CreatedOrder = {
  orderId: number;
  demo?: boolean;
  razorpayOrderId: string;
  keyId: string;
  amount: number;
  currency: string;
  packageName: string;
  prefill: { name: string; email: string; contact: string };
};

type OrderDetails = {
  id: number;
  status: "created" | "paid" | "failed" | "refunded";
  items: { id: number; name: string; kind: "course" | "plan"; amount: number; accessExpiresAt: string | null }[];
  amount: number;
  paymentId: string | null;
  paidAt: string | null;
  courses: { id: number; title: string }[];
  whatsappLink: string | null;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open(): void; on(event: string, cb: (resp: any) => void): void };
  }
}

const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const accessLabel = (days: number | null) => (days ? `${days} days access` : "Lifetime access");

function loadRazorpayScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't load the payment window. Check your internet connection."));
    document.body.appendChild(s);
  });
}

const STEPS = ["Account", "Payment", "Start learning"];

function Steps({ step }: { step: number }) {
  return (
    <ol className="cko-steps" aria-label="Checkout steps">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const state = n < step ? "done" : n === step ? "now" : "next";
        return (
          <li key={label} className={state} aria-current={state === "now" ? "step" : undefined}>
            <span className="cko-step-dot">{state === "done" ? <Check size={13} strokeWidth={3} aria-hidden /> : n}</span>
            <span className="cko-step-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Shell({ children, step }: { children: React.ReactNode; step?: number }) {
  return (
    <div className="dsh cko">
      <div className="kvl-bg" aria-hidden>
        <span className="a1" />
        <span className="a2" />
        <span className="a3" />
      </div>
      <header className="cko-top">
        <span className="cko-brand">
          <BrandMark className="cko-mark" />
          <BrandWordmark />
        </span>
        {step ? <Steps step={step} /> : null}
        <span className="cko-secure">
          <ShieldCheck size={15} aria-hidden /> Secure checkout
        </span>
      </header>
      <main className="cko-main">{children}</main>
    </div>
  );
}

/** Gentle 3D tilt that follows the pointer (skipped for reduced motion via CSS). */
function tilt(event: MouseEvent<HTMLElement>) {
  const el = event.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--rx", `${((event.clientY - r.top) / r.height - 0.5) * -5}deg`);
  el.style.setProperty("--ry", `${((event.clientX - r.left) / r.width - 0.5) * 6}deg`);
  el.style.setProperty("--mx", `${((event.clientX - r.left) / r.width) * 100}%`);
  el.style.setProperty("--my", `${((event.clientY - r.top) / r.height) * 100}%`);
}
function untilt(event: MouseEvent<HTMLElement>) {
  event.currentTarget.style.setProperty("--rx", "0deg");
  event.currentTarget.style.setProperty("--ry", "0deg");
}

function PackageSummary({ pkg }: { pkg: PublicPackage }) {
  const { data: own } = useOwnership(pkg.slug);
  const until = own?.upgrade?.until;
  const off = pkg.originalPrice ? Math.round((1 - pkg.price / pkg.originalPrice) * 100) : 0;
  const facts = [
    { icon: <Clock size={16} aria-hidden />, label: "Access", value: until ? `Until ${day(until)}` : pkg.accessDays ? `${pkg.accessDays} days` : "Lifetime" },
    pkg.videoHours ? { icon: <PlayCircle size={16} aria-hidden />, label: "Videos", value: `${pkg.videoHours} hours` } : null,
    pkg.courseDurationDays
      ? { icon: <CalendarDays size={16} aria-hidden />, label: "Programme", value: `${pkg.courseDurationDays} days` }
      : null,
  ].filter(Boolean) as { icon: React.ReactNode; label: string; value: string }[];

  const extras = openFeatures(pkg.accessFeatures);
  return (
    <section className="dsh-card cko-pkg cko-ticket" onMouseMove={tilt} onMouseLeave={untilt}>
      <span className="cko-orb" aria-hidden>
        <BrandGlyph />
      </span>
      <span className="cko-shine-layer" aria-hidden />
      <span className="k">{pkg.kind === "plan" ? "Plan" : pkg.courses.length > 1 ? "Bundle" : "Course"}</span>
      <h1 className="cko-title">{pkg.name}</h1>
      {pkg.description ? <p className="cko-desc">{pkg.description}</p> : null}
      <div className="cko-price">
        <strong className="cko-price-num">{inr(pkg.price)}</strong>
        {pkg.originalPrice ? (
          <>
            <s>{inr(pkg.originalPrice)}</s>
            <span className="res-chip lime">{off}% off</span>
          </>
        ) : null}
      </div>
      <div className="cko-facts">
        {facts.map((f) => (
          <div key={f.label}>
            <span className="cko-fact-ic">{f.icon}</span>
            <div>
              <small>{f.label}</small>
              <b>{f.value}</b>
            </div>
          </div>
        ))}
      </div>
      {pkg.kind === "plan" ? (
        <p className="cko-desc">Works on every course you have, and any you add while it runs.</p>
      ) : (
      <div className="cko-block">
        <span className="k">{pkg.courses.length > 1 ? `${pkg.courses.length} courses included` : "Course included"}</span>
        <ul className="cko-list">
          {pkg.courses.map((c) => (
            <li key={c}>
              <CheckCircle2 size={16} aria-hidden /> {c}
            </li>
          ))}
        </ul>
      </div>
      )}
      {extras.length > 0 ? (
        <div className="cko-block">
          <span className="k">{pkg.kind === "plan" ? "What it adds" : "With the lessons you get"}</span>
          <ul className="cko-list">
            {extras.map((f) => (
              <li key={f}>
                <CheckCircle2 size={16} aria-hidden /> {featureInfo[f].label}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {pkg.features.length > 0 ? (
        <div className="cko-tags">
          {pkg.features.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </div>
      ) : null}
      <p className="cko-note">{own?.upgrade ? "An upgrade starts right away and keeps your current end date." : `${accessLabel(pkg.accessDays)} starts the day you pay.`}</p>
    </section>
  );
}

function AuthBox({ courseCount }: { courseCount: number }) {
  const [tab, setTab] = useState("signup");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", mobileNumber: "", password: "" });
  const [login, setLogin] = useState({ username: "", password: "" });

  const done = async (res: Response) => {
    queryClient.setQueryData(["/api/user"], await res.json());
  };

  const submit = async (e: React.FormEvent, kind: "signup" | "login") => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (kind === "signup") await done(await apiRequest("POST", "/api/checkout/register", form));
      else await done(await apiRequest("POST", "/api/login", { username: login.username.trim().toLowerCase(), password: login.password }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setError(kind === "login" && /unauthorized/i.test(msg) ? "Wrong email or password." : msg);
    } finally {
      setBusy(false);
    }
  };

  const field = (key: keyof typeof form, label: string, type = "text", auto?: string) => (
    <label className="cko-field">
      <span>{label}</span>
      <input type={type} autoComplete={auto} required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );

  return (
    <section className="dsh-card cko-box cko-glass">
      <h2>
        Sign in to continue
      </h2>
      <p className="cko-sub">{courseCount > 1 ? "Your courses are" : courseCount ? "Your course is" : "Your plan is"} added to this account after payment.</p>
      <div className="cko-tabs" role="tablist">
        {[
          ["signup", "New here? Sign up"],
          ["login", "I have an account"],
        ].map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={tab === v}
            className={cn(tab === v && "on")}
            onClick={() => {
              setTab(v);
              setError(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "signup" ? (
        <form className="cko-form" onSubmit={(e) => submit(e, "signup")}>
          <div className="cko-two">
            {field("firstName", "First name", "text", "given-name")}
            {field("lastName", "Last name", "text", "family-name")}
          </div>
          {field("email", "Email", "email", "email")}
          {field("mobileNumber", "WhatsApp number", "tel", "tel")}
          {field("password", "Create password (min 8 characters)", "password", "new-password")}
          {error ? <p className="cko-error">{error}</p> : null}
          <button type="submit" className="dsh-btn lime cko-cta cko-pay" disabled={busy}>
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null} Create account & continue
          </button>
        </form>
      ) : (
        <form className="cko-form" onSubmit={(e) => submit(e, "login")}>
          <label className="cko-field">
            <span>Email or username</span>
            <input autoComplete="username" required value={login.username} onChange={(e) => setLogin({ ...login, username: e.target.value })} />
          </label>
          <label className="cko-field">
            <span>Password</span>
            <input type="password" autoComplete="current-password" required value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} />
          </label>
          {error ? <p className="cko-error">{error}</p> : null}
          <button type="submit" className="dsh-btn lime cko-cta cko-pay" disabled={busy}>
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null} Log in & continue
          </button>
        </form>
      )}
    </section>
  );
}

/** Pays for one package or a whole cart: makes the order on the server, then opens Razorpay (or fakes it in demo mode). */
function usePay(slugs: string[], demoPayments: boolean | undefined, onPaid?: () => void) {
  const [, navigate] = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = (orderId: number) => {
    onPaid?.();
    navigate(`/checkout/success/${orderId}`);
  };
  const pay = async () => {
    setError(null);
    setBusy(true);
    try {
      if (demoPayments) {
        const demo: CreatedOrder = await (await apiRequest("POST", "/api/checkout/orders", { slugs })).json();
        await new Promise((r) => setTimeout(r, 1600)); // let the "processing" animation play
        await apiRequest("POST", `/api/checkout/orders/${demo.orderId}/demo-pay`, {});
        done(demo.orderId);
        return;
      }
      await loadRazorpayScript();
      const order: CreatedOrder = await (await apiRequest("POST", "/api/checkout/orders", { slugs })).json();
      const rzp = new window.Razorpay!({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.razorpayOrderId,
        name: BRAND,
        description: order.packageName,
        prefill: order.prefill,
        theme: { color: "#7C6CFF" },
        handler: async (resp: Record<string, string>) => {
          setBusy(true);
          try {
            await apiRequest("POST", "/api/checkout/orders/verify", resp);
            done(order.orderId);
          } catch (err) {
            setError(err instanceof Error ? err.message : "We couldn't confirm your payment. Please contact us.");
            setBusy(false);
          }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      rzp.on("payment.failed", (resp) => {
        const reason: string = resp?.error?.description || "Payment failed";
        setError(`${reason}. You can try again.`);
        apiRequest("POST", "/api/checkout/orders/failed", {
          razorpay_order_id: order.razorpayOrderId,
          razorpay_payment_id: resp?.error?.metadata?.payment_id,
          reason,
        }).catch(() => {});
      });
      rzp.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  };
  return { pay, busy, error };
}

const DemoNote = ({ children }: { children: React.ReactNode }) => (
  <p className="cko-demo">
    <Sparkles size={14} aria-hidden />
    <span>
      <b>Demo mode</b> · no real money is charged. {children}
    </span>
  </p>
);

const TrustNote = () => (
  <p className="cko-trust">
    <ShieldCheck size={14} aria-hidden /> UPI · Cards · Net banking · Wallets, secured by Razorpay
  </p>
);

const Processing = ({ what }: { what: string }) =>
  createPortal(
    <div className="cko-processing" role="status" aria-live="polite">
      <div className="cko-proc-card">
        <span className="cko-proc-orb" aria-hidden>
          <BrandGlyph />
        </span>
        <b>Processing payment</b>
        <small>Unlocking {what}…</small>
        <span className="cko-proc-bar" aria-hidden>
          <i />
        </span>
      </div>
    </div>,
    document.body,
  );

function PayBox({ pkg }: { pkg: PublicPackage }) {
  const { user, logoutMutation } = useAuth();
  const [, navigate] = useLocation();
  const { data: own, isLoading: checkingOwned, isError: ownFailed, refetch } = useOwnership(pkg.slug);
  const { pay, busy, error } = usePay([pkg.slug], pkg.demoPayments);
  const total = own?.upgrade?.price ?? pkg.price;

  if (!user) return null;

  if (user.role !== "student") {
    return (
      <section className="dsh-card cko-box">
        <h2>
          Student account needed
        </h2>
        <p className="cko-sub">
          You're signed in as an <b>{user.role}</b>. Packages can only be bought with a student account.
        </p>
        <button type="button" className="tex-btn ghost" onClick={() => logoutMutation.mutate()}>
          Log out
        </button>
      </section>
    );
  }

  return (
    <section className="dsh-card cko-box cko-glass">
      <h2>
        Complete your payment
      </h2>
      <div className="cko-who">
        <span className="crt-avatar">
          {`${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}`.toUpperCase() || "U"}
        </span>
        <div>
          <b>
            {user.firstName} {user.lastName}
          </b>
          <small>{user.email}</small>
        </div>
        <button type="button" onClick={() => logoutMutation.mutate()}>
          Not you?
        </button>
      </div>
      {own?.upgrade ? (
        <dl className="cko-sum">
          <div>
            <dt>{pkg.name}</dt>
            <dd>{inr(pkg.price)}</dd>
          </div>
          <div className="off">
            <dt>Already paid</dt>
            <dd>−{inr(own.upgrade.credit)}</dd>
          </div>
        </dl>
      ) : null}
      <div className="cko-total">
        <span>Total payable</span>
        <b>{checkingOwned ? "…" : inr(total)}</b>
      </div>
      {pkg.kind === "plan" && own?.blocked ? (
        <p className="cko-sub">You already have everything in this plan.</p>
      ) : null}
      {own && own.owned.length > 0 ? (
        <div className="cko-owned" role="note">
          <CheckCircle2 size={16} aria-hidden />
          <div>
            <b>{own.blocked ? "You already have everything in this package" : own.owned.length === own.total ? (own.total > 1 ? "You already have these courses" : "You already have this course") : `You already have ${own.owned.length} of ${own.total}`}</b>
            <ul>
              {own.owned.map((c) => (
                <li key={c.id}>
                  {c.title}
                  {c.accessExpiresAt
                    ? ` · until ${day(c.accessExpiresAt)}`
                    : ""}
                </li>
              ))}
            </ul>
            {own.adds.length > 0 ? (
              <small>This package adds: {own.adds.map((f) => featureInfo[f].label).join(", ")}.</small>
            ) : null}
            {own.blocked ? null : own.upgrade ? <small>You pay only the difference. Your progress{own.upgrade.until ? " and end date stay" : " stays"} the same.</small> : <small>The price stays the same. Your progress is kept.</small>}
          </div>
        </div>
      ) : null}
      {error ? <p className="cko-error">{error}</p> : null}
      {ownFailed ? (
        <p className="cko-error">
          We couldn't check what you already have. <button type="button" className="plan-link" onClick={() => refetch()}>Try again</button>
        </p>
      ) : null}
      {own?.needsCourse && !busy ? (
        <>
          <p className="cko-sub">A plan works on your courses, so pick a course first. You can pay for both together.</p>
          <button type="button" className="dsh-btn lime cko-cta tall" onClick={() => navigate("/student/shop")}>
            See courses <ArrowRight size={16} aria-hidden />
          </button>
        </>
      ) : own?.blocked && !busy ? (
        <button type="button" className="dsh-btn lime cko-cta tall" onClick={() => navigate("/student/my-courses")}>
          Go to my courses <ArrowRight size={16} aria-hidden />
        </button>
      ) : (
      <button type="button" className="dsh-btn lime cko-cta tall cko-pay" onClick={pay} disabled={busy || checkingOwned || ownFailed || !pkg.onSale}>
        {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : <Lock size={16} aria-hidden />}
        {busy && pkg.demoPayments ? "Processing..." : pkg.onSale ? (checkingOwned ? "Checking your price..." : `Pay ${inr(total)}`) : "Not available right now"}
      </button>
      )}
      {busy && pkg.demoPayments ? <Processing what={pkg.name} /> : null}
      {pkg.demoPayments ? <DemoNote>Paying unlocks it instantly.</DemoNote> : <TrustNote />}
    </section>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return <section className="dsh-card cko-box cko-msg">{children}</section>;
}

const CONFETTI_COLORS = ["#d4ff3f", "#7c6cff", "#43d9e8", "#ffb547", "#ff8fa6"];

/** One-time burst of CSS confetti; hidden for reduced motion. */
function Confetti() {
  return (
    <div className="cko-confetti" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <i
          key={i}
          style={
            {
              left: `${(i * 37) % 100}%`,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i % 7) * 0.12}s`,
              "--drift": `${((i * 53) % 120) - 60}px`,
              "--spin": `${(i % 2 ? 1 : -1) * (360 + i * 25)}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Everything in the shop's cart, paid in one go. */
export function CartPage() {
  const { user, isLoading } = useAuth();
  const cart = useCart();
  const { slugs } = cart;
  const { data: quote, isError, isFetching, isPlaceholderData, refetch } = useQuery<CartQuote>({
    queryKey: ["/api/checkout/quote", user?.id, slugs],
    queryFn: async () => (await apiRequest("POST", "/api/checkout/quote", { slugs })).json(),
    enabled: user?.role === "student" && slugs.length > 0,
    placeholderData: (previous) => previous,
    staleTime: 0,
  });
  const { pay, busy, error } = usePay(slugs, quote?.demoPayments, cart.clear);

  useEffect(() => {
    document.title = "Cart";
  }, []);

  if (isLoading) {
    return (
      <Shell>
        <Loader2 size={30} className="cko-spin animate-spin" aria-label="Loading" />
      </Shell>
    );
  }
  if (user?.role !== "student") {
    return (
      <Shell>
        <Message>
          <Lock size={28} className="cko-bad" aria-hidden />
          <h2>{user ? "Student account needed" : "Sign in to see your cart"}</h2>
          <Link href={user ? "/" : "/auth"} className="dsh-btn lime">
            {user ? "Go back" : "Sign in"}
          </Link>
        </Message>
      </Shell>
    );
  }
  if (!slugs.length) {
    return (
      <Shell>
        <Message>
          <ShoppingCart size={28} aria-hidden />
          <h2>Your cart is empty</h2>
          <Link href="/student/shop" className="dsh-btn lime">
            Go to the shop
          </Link>
        </Message>
      </Shell>
    );
  }

  // While a new price is loading, the old list stays but only for what is still in the cart.
  const items = (quote?.items ?? []).filter((i) => slugs.includes(i.slug));
  const stuck = items.some((i) => i.problem);
  const ready = !!quote && !isPlaceholderData && !isError;
  return (
    <Shell step={2}>
      <div className="cko-grid">
        <section className="dsh-card cko-box cko-cart">
          <h1>Your cart</h1>
          {quote ? (
            <ul>
              {items.map((i) => (
                <li key={i.slug} className={cn(i.problem && "stuck")}>
                  <div>
                    <b>{i.name}</b>
                    <small>
                      {[
                        i.kind === "plan" ? openFeatures(i.accessFeatures).map((f) => featureInfo[f].label).join(", ") : i.courses.length > 1 ? i.courses.join(", ") : null,
                        i.upgrade?.until ? `Until ${day(i.upgrade.until)}` : i.problem && !i.listPrice ? null : accessLabel(i.accessDays),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    {i.problem ? (
                      <em>{i.problem}</em>
                    ) : i.upgrade ? (
                      <small>The {inr(i.upgrade.credit)} you paid before is taken off.</small>
                    ) : i.price < i.listPrice ? (
                      <small className="less">{quote.comboPercent}% off with your course</small>
                    ) : null}
                  </div>
                  {i.problem ? null : (
                    <span>
                      <strong>{inr(i.price)}</strong>
                      {i.price < i.listPrice ? <s>{inr(i.listPrice)}</s> : null}
                    </span>
                  )}
                  <button type="button" onClick={() => cart.remove(i.slug)} disabled={busy} aria-label={`Remove ${i.name}`} title="Remove">
                    <X size={17} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : isError ? null : (
            <Loader2 size={24} className="cko-spin animate-spin" aria-label="Loading" />
          )}
          <Link href="/student/shop" className="plan-link">
            Add more
          </Link>
        </section>
        <section className="dsh-card cko-box cko-glass">
          <h2>Complete your payment</h2>
          <div className="cko-total">
            <span>Total payable</span>
            <b>{ready ? inr(quote.total) : "…"}</b>
          </div>
          {stuck ? <p className="cko-error">Remove what can't be bought to continue.</p> : null}
          {error ? <p className="cko-error">{error}</p> : null}
          {isError ? (
            <p className="cko-error">
              We couldn't load your cart. <button type="button" className="plan-link" onClick={() => refetch()}>Try again</button>
            </p>
          ) : null}
          <button type="button" className="dsh-btn lime cko-cta tall cko-pay" onClick={pay} disabled={busy || stuck || !ready || isFetching}>
            {busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : <Lock size={16} aria-hidden />}
            {busy ? "Processing..." : ready ? `Pay ${inr(quote.total)}` : "Checking your price..."}
          </button>
          {busy && quote?.demoPayments ? <Processing what={items.map((i) => i.name).join(" and ")} /> : null}
          {quote?.demoPayments ? <DemoNote>Paying unlocks everything instantly.</DemoNote> : quote ? <TrustNote /> : null}
        </section>
      </div>
    </Shell>
  );
}

export function CheckoutPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, isLoading } = useAuth();
  const { data: pkg, isLoading: loadingPkg, error } = useQuery<PublicPackage>({ queryKey: [`/api/checkout/packages/${slug}`] });

  useEffect(() => {
    document.title = pkg ? `Checkout · ${pkg.name}` : "Checkout";
  }, [pkg]);

  if (loadingPkg || isLoading) {
    return (
      <Shell>
        <Loader2 size={30} className="cko-spin animate-spin" aria-label="Loading" />
      </Shell>
    );
  }
  if (error || !pkg) {
    return (
      <Shell>
        <Message>
          <XCircle size={30} className="cko-bad" aria-hidden />
          <h2>Package not found</h2>
          <p className="cko-sub">{error instanceof Error ? error.message.replace(/^\d{3}:\s*/, "") : "Check the link and try again."}</p>
        </Message>
      </Shell>
    );
  }

  return (
    <Shell step={user ? 2 : 1}>
      <div className="cko-grid">
        <PackageSummary pkg={pkg} />
        <div>{user ? <PayBox pkg={pkg} /> : <AuthBox courseCount={pkg.courses.length} />}</div>
      </div>
    </Shell>
  );
}

export function CheckoutSuccessPage() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { user, isLoading } = useAuth();
  const { data: order, isLoading: loadingOrder, error } = useQuery<OrderDetails>({
    queryKey: [`/api/checkout/orders/${id}`],
    enabled: !!user,
  });

  // The order changed what this student can open: anything cached before it is out of date.
  const justPaid = order?.status === "paid";
  useEffect(() => {
    if (justPaid) queryClient.invalidateQueries({ predicate: (q) => !String(q.queryKey[0]).startsWith("/api/checkout/orders") });
  }, [justPaid]);

  if (isLoading || (user && loadingOrder)) {
    return (
      <Shell>
        <Loader2 size={30} className="cko-spin animate-spin" aria-label="Loading" />
      </Shell>
    );
  }
  if (!user || error || !order) {
    return (
      <Shell>
        <Message>
          <Lock size={28} className="cko-bad" aria-hidden />
          <h2>Sign in to see this order</h2>
          <button type="button" className="dsh-btn lime" onClick={() => navigate("/auth")}>
            Sign in
          </button>
        </Message>
      </Shell>
    );
  }

  const paid = order.status === "paid";
  return (
    <Shell step={paid ? 4 : 2}>
      {paid ? <Confetti /> : null}
      <section className={cn("dsh-card cko-box cko-done cko-glass", paid ? "ok" : "bad")}>
        {paid ? (
          <svg className="cko-tick" viewBox="0 0 64 64" aria-hidden>
            <circle className="ring" cx="32" cy="32" r="29" />
            <path className="mark" d="M19 33.5l8.5 8.5L45.5 23" />
          </svg>
        ) : (
          <span className="cko-done-ic">
            <XCircle size={30} aria-hidden />
          </span>
        )}
        <h1 className="cko-title">{paid ? <>Payment successful</> : <>Payment not completed</>}</h1>
        <p className="cko-sub">
          {paid ? `${listed(order.items.map((i) => i.name))} ${order.items.length > 1 ? "are" : "is"} yours.` : "No course was unlocked. You can try again from the package page."}
        </p>
        {paid ? (
          <>
            <dl className="vfy-facts cko-receipt cko-stub">
              <div>
                <dt>Amount paid</dt>
                <dd>{inr(order.amount)}</dd>
              </div>
              {order.items.map((i) => (
                <div key={i.id}>
                  <dt>{i.name}</dt>
                  <dd>{i.accessExpiresAt ? `Until ${day(i.accessExpiresAt)}` : "Lifetime access"}</dd>
                </div>
              ))}
              <div>
                <dt>Payment ID</dt>
                <dd className="mono">{order.paymentId}</dd>
              </div>
              {order.courses.length > 1 ? (
                <div>
                  <dt>Courses unlocked</dt>
                  <dd>{order.courses.map((c) => c.title).join(", ")}</dd>
                </div>
              ) : null}
            </dl>
            <div className="cko-actions">
              <button type="button" className="dsh-btn lime cko-pay" onClick={() => navigate("/student/my-courses")}>
                Start learning <ArrowRight size={16} aria-hidden />
              </button>
              {order.whatsappLink && order.courses.length > 0 ? (
                <a className="tex-btn ghost" href={order.whatsappLink} target="_blank" rel="noopener noreferrer">
                  <MessageCircle size={16} aria-hidden /> Join the WhatsApp group
                </a>
              ) : order.courses.length === 0 ? null : (
                <p className="cko-sub">Our team will add you to the WhatsApp group shortly.</p>
              )}
            </div>
          </>
        ) : null}
      </section>
    </Shell>
  );
}
