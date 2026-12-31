import { ASSISTANT } from "@shared/brand";
import { useState, type CSSProperties, type KeyboardEvent } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { ArrowRight, Check, Minus, ShoppingCart } from "lucide-react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { useCart } from "@/hooks/use-cart";
import { useShop, type CourseOffer, type Shop, type ShopCourse } from "@/hooks/use-shop";
import eliteArt from "@/assets/plans/elite.webp";
import flowArt from "@/assets/plans/flow.webp";
import sparkArt from "@/assets/plans/spark.webp";
import { getCourseThumbnailSrc } from "@/lib/course-thumbnail";
import { cn } from "@/lib/utils";
import { featureInfo, planLabel, plans, type PlanId } from "@shared/plans";

/*
 * The student shop: Courses, and Features (the plans that work on every course the student has).
 * Both go into one cart and are paid together on /checkout/cart. Data: GET /api/student/shop.
 */

const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const plain = (html: string | null) => (html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const access = (days: number | null) => (days ? `${days} days` : "Lifetime");

function CourseFace({ course }: { course: ShopCourse }) {
  const photo = getCourseThumbnailSrc(course.thumbnail);
  return (
    <div className="shp-face">
      {photo ? <img src={photo} alt="" /> : null}
      <div className="shp-face-copy">
        <h2>{course.title}</h2>
        <p>
          {[course.difficulty, count(course.moduleCount, "module"), count(course.lessonCount, "lesson")].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
}

/** A bundle lists the courses inside it. */
function BundleFace({ title, courses }: { title: string; courses: ShopCourse[] }) {
  const shown = courses.slice(0, 5);
  return (
    <div className="shp-face shp-bundle">
      <div className="shp-face-copy">
        <h2>{title}</h2>
        <p>
          {count(courses.length, "course")} · {count(courses.reduce((n, c) => n + c.lessonCount, 0), "lesson")}
          {courses.length > shown.length ? ` · ${courses.length - shown.length} more not listed` : ""}
        </p>
      </div>
      <ol>
        {shown.map((c) => (
          <li key={c.id}>{c.title}</li>
        ))}
      </ol>
    </div>
  );
}

function CartButton({ slug, name, insteadOf }: { slug: string; name: string; insteadOf?: string[] }) {
  const cart = useCart();
  return cart.has(slug) ? (
    <Link href="/checkout/cart" className="dsh-btn ghost" aria-label={`${name} is in your cart. Go to cart`}>
      Go to cart <ArrowRight size={16} aria-hidden />
    </Link>
  ) : (
    <button type="button" className="dsh-btn lime" aria-label={`Add ${name} to cart`} onClick={() => cart.add(slug, insteadOf)}>
      Add to cart
    </button>
  );
}

function CourseSection({ offer, all }: { offer: CourseOffer; all: CourseOffer[] }) {
  const cart = useCart();
  const { courses, ownedCount } = offer;
  const bundle = courses.length > 1;
  const inside = (small: CourseOffer, big: CourseOffer) =>
    small !== big && small.courses.length < big.courses.length && small.courses.every((c) => big.courses.some((x) => x.id === c.id));
  const covering = all.find((o) => cart.has(o.slug) && inside(offer, o));
  const singles = courses.map((c) => all.find((o) => o.courses.length === 1 && o.courses[0].id === c.id && o.accessDays === offer.accessDays)?.price);
  const saves = bundle && singles.every((p) => p !== undefined) ? singles.reduce<number>((sum, p) => sum + p!, 0) - offer.price : 0;

  return (
    <article className={cn("shp-course", bundle && "wide")}>
      {bundle ? <BundleFace title={offer.name} courses={courses} /> : <CourseFace course={courses[0]} />}
      <div className="shp-buy">
        <p className="shp-about">
          {ownedCount > 0
            ? ownedCount === courses.length
              ? "You already have this. Buying it again adds more time; your progress stays."
              : `You already have ${ownedCount} of these ${courses.length} courses. Full price; your progress stays.`
            : saves > 0
              ? `${inr(saves)} less than buying these courses one by one.`
              : plain(courses[0].description)}
        </p>
        {offer.accessFeatures === null || offer.accessFeatures.length ? <p className="shp-with">Comes with {planLabel(offer.accessFeatures)}</p> : null}
        <div className="shp-pay">
          <div>
            <strong>{inr(offer.price)}</strong>
            {offer.originalPrice && offer.originalPrice > offer.price ? <s>{inr(offer.originalPrice)}</s> : null}
            <small>{access(offer.accessDays)}</small>
          </div>
          {covering ? (
            <span className="shp-covered">In {covering.name}</span>
          ) : (
            <CartButton slug={offer.slug} name={offer.name} insteadOf={all.filter((o) => inside(o, offer)).map((o) => o.slug)} />
          )}
        </div>
      </div>
    </article>
  );
}

function Courses({ shop }: { shop: Shop }) {
  const open = shop.courses.filter((o) => !o.blocked);
  const done = shop.courses.filter((o) => o.blocked);
  if (!open.length) {
    return (
      <div className="lib-state res-state">
        <h2>{done.length ? "You have every course" : "No courses on sale right now"}</h2>
        <p className="lib-state-sub">New courses show up here when your institute puts them on sale.</p>
        <Link href="/student/my-courses" className="dsh-btn lime">
          Go to my courses
        </Link>
      </div>
    );
  }
  return (
    <>
      <div className="shp-grid">
        {open.map((o) => (
          <CourseSection key={o.slug} offer={o} all={open} />
        ))}
      </div>
      {done.length ? (
        <p className="shp-done">
          <Check size={16} aria-hidden />
          <span>Already yours: {done.map((o) => o.name).join(", ")}</span>
        </p>
      ) : null}
    </>
  );
}

/** Who each plan suits. What it includes is in the table below it. */
const SUITS: Record<PlanId, string> = {
  basic: "To learn at your own pace",
  plus: "To test yourself and earn a certificate",
  premium: "To finish by a date you choose",
};

/** Where the things in a plan are, for someone who already has it. */
const OPEN = { exams: "/student/upcoming-exams", certificate: "/student/certificates", practice: "/student/practice", studyplan: "/student/study-plan", ai: "/student/ai-assistant" } as const;

/** One green ribbon runs through all three: a lesson, the certificate, the finish date. */
const ART: Record<PlanId, string> = { basic: sparkArt, plus: flowArt, premium: eliteArt };

const infoOf = (id: PlanId) => plans.find((p) => p.id === id)!;
const rank = (id: PlanId | null) => plans.findIndex((p) => p.id === id);

function Features({ shop }: { shop: Shop }) {
  const cart = useCart();
  // Spark comes with every course; a plan that isn't sold is only shown to someone who has it.
  const shown = shop.plans.filter((p) => p.id === "basic" || p.offer || p.id === shop.current);
  const sold = shown.filter((p) => p.offer && !p.offer.blocked);
  const [picked, setPicked] = useState<PlanId>((sold.find((p) => cart.has(p.offer!.slug)) ?? sold[0])?.id ?? shop.current ?? "basic");
  const plan = shown.find((p) => p.id === picked) ?? shown[0];
  const offer = plan.offer;
  const hasCourseInCart = shop.courses.some((o) => cart.has(o.slug));
  const needsCourse = !shop.current && !hasCourseInCart;
  const included = rank(plan.id) <= rank(shop.current);
  const has = (p: (typeof shown)[number]) => rank(p.id) <= rank(shop.current);
  const lasts = (p: (typeof shown)[number]) =>
    p.id === shop.current && shop.currentUntil ? `To ${day(shop.currentUntil)}` : has(p) || !p.offer ? "With the course" : access(p.offer.accessDays);
  const price = (p: (typeof shown)[number]) => p.offer?.upgrade?.price ?? p.offer?.price ?? 0;

  const move = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = shown[(shown.indexOf(plan) + step + shown.length) % shown.length];
    setPicked(next.id);
    document.getElementById(`plan-${next.id}`)?.focus();
  };

  const note =
    plan.id === shop.current
      ? `This is your plan${shop.currentUntil ? ` until ${day(shop.currentUntil)}` : ""}.`
      : included || (offer?.blocked ?? false)
        ? "You already have everything in this plan."
        : !offer
          ? "Comes with every course. Nothing more to buy."
          : offer.upgrade
            ? `The ${inr(offer.upgrade.credit)} you paid is taken off${offer.upgrade.until ? `, and it still ends on ${day(offer.upgrade.until)}` : ""}.`
            : needsCourse
              ? `A plan works on your courses, so add a course first.${shop.comboPercent ? ` Together, the plan is ${shop.comboPercent}% off.` : ""}`
              : shop.comboPercent
                ? hasCourseInCart
                  ? `${shop.comboPercent}% off in your cart, because you're buying a course too.`
                  : `Works on every course you have. ${shop.comboPercent}% off if you buy it together with a course.`
                : "Works on every course you have.";

  const rows: { label: string; cell: (p: (typeof shown)[number]) => React.ReactNode; say: (p: (typeof shown)[number]) => string }[] = [
    { label: "Videos and notes", cell: () => <Check size={17} strokeWidth={2.6} />, say: () => "videos and notes" },
    ...(["exams", "certificate", "practice", "studyplan"] as const).map((f) => {
      const gives = (p: (typeof shown)[number]) => (infoOf(p.id).features as readonly string[]).includes(f);
      const label = featureInfo[f].label;
      return {
        label,
        cell: (p: (typeof shown)[number]) => (gives(p) ? <Check size={17} strokeWidth={2.6} /> : <Minus size={15} className="off" />),
        say: (p: (typeof shown)[number]) => (gives(p) ? label.toLowerCase() : `no ${label.toLowerCase()}`),
      };
    }),
    { label: `${ASSISTANT} questions a day`, cell: (p) => <b>{p.questions}</b>, say: (p) => `${p.questions} ${ASSISTANT} questions a day` },
    { label: "Lasts", cell: lasts, say: lasts },
  ];

  return (
    <section className="shp-plans">
      <div className="shp-table" style={{ "--plans": shown.length } as CSSProperties}>
        <div className="shp-labels" aria-hidden>
          <span />
          <span className="shp-top" />
          {rows.map((r) => (
            <span key={r.label}>{r.label}</span>
          ))}
        </div>
        <div className="shp-cols" role="radiogroup" aria-label="Plans" onKeyDown={move}>
          {shown.map((p) => {
            const label = infoOf(p.id).label;
            const yours = p.id === shop.current;
            const was = p.offer?.upgrade ? p.offer.price : p.offer?.originalPrice;
            return (
              <button
                key={p.id}
                id={`plan-${p.id}`}
                type="button"
                role="radio"
                aria-checked={p === plan}
                tabIndex={p === plan ? 0 : -1}
                aria-label={`${label}, ${yours ? "your plan" : has(p) ? "included in your plan" : p.offer ? inr(price(p)) : "comes with a course"}. ${rows.map((r) => r.say(p)).join(", ")}.`}
                className={cn(p === plan && "on")}
                onClick={() => setPicked(p.id)}
              >
                <span className="shp-art">
                  <img src={ART[p.id]} alt="" width={840} height={538} />
                </span>
                <span className="shp-top">
                  <b>{label}</b>
                  <small>{SUITS[p.id]}</small>
                  <i>
                    {yours ? <em>Yours</em> : has(p) ? <em>Included</em> : p.offer ? <strong>{inr(price(p))}</strong> : <em>With a course</em>}
                    {!has(p) && was && was > price(p) ? <s>{inr(was)}</s> : null}
                  </i>
                </span>
                {rows.map((r) => (
                  <span key={r.label}>{r.cell(p)}</span>
                ))}
              </button>
            );
          })}
        </div>
      </div>
      <div className="shp-foot">
        <p aria-live="polite">{note}</p>
        {included ? (
          <nav className="shp-open" aria-label={`Open what is in ${infoOf(plan.id).label}`}>
            {plan.id === "basic" ? (
              <Link href="/student/my-courses">My courses</Link>
            ) : (
              infoOf(plan.id).features.map((f) => (
                <Link key={f} href={OPEN[f]}>
                  {f === "ai" ? `Ask ${ASSISTANT}` : featureInfo[f].label}
                </Link>
              ))
            )}
          </nav>
        ) : !offer || offer.blocked ? null : needsCourse ? (
          <Link href="/student/shop" className="dsh-btn lime">
            See courses <ArrowRight size={16} aria-hidden />
          </Link>
        ) : (
          <CartButton slug={offer.slug} name={offer.name} insteadOf={shop.plans.flatMap((p) => (p.offer ? [p.offer.slug] : []))} />
        )}
      </div>
    </section>
  );
}

const TABS = [
  ["courses", "Courses", "/student/shop"],
  ["features", "Features", "/student/shop?tab=features"],
] as const;

export default function StudentShop() {
  const { data: shop, isLoading, isError, refetch } = useShop();
  const cart = useCart();
  const [, navigate] = useLocation();
  const tab = new URLSearchParams(useSearch()).get("tab") === "features" ? "features" : "courses";
  const inCart = cart.slugs.length;

  return (
    <DashboardLayout>
      <div className="dsh res shp">
        <header className="res-head page-band">
          <div>
            <div className="shp-title">
              <MobileMenuButton />
              <h1 className="res-title">Shop</h1>
            </div>
            <p className="shp-lead">Buy a course. Add features only if you want them; they work on all your courses.</p>
          </div>
          <div className="shp-cart">
            <HeaderIconButton
              label={inCart ? `Cart, ${count(inCart, "item")}` : "Cart, empty"}
              icon={<ShoppingCart strokeWidth={2.2} aria-hidden />}
              tone={inCart ? "lime" : "ghost"}
              onClick={() => navigate("/checkout/cart")}
            />
            {inCart ? <span aria-hidden>{inCart}</span> : null}
          </div>
          <nav className="crt-tabs shp-tabs" aria-label="Shop">
            {TABS.map(([id, label, href]) => (
              <Link key={id} href={href} className={cn(tab === id && "on")} aria-current={tab === id ? "page" : undefined}>
                {label}
              </Link>
            ))}
          </nav>
        </header>

        {isLoading ? (
          <DashSkeleton tall />
        ) : isError || !shop ? (
          <div className="lib-state res-state">
            <h2>Couldn't load the shop</h2>
            <button type="button" className="dsh-btn lime" onClick={() => refetch()}>
              Try again
            </button>
          </div>
        ) : tab === "features" ? (
          <Features shop={shop} />
        ) : (
          <Courses shop={shop} />
        )}
      </div>
    </DashboardLayout>
  );
}
