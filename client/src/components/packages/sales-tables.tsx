import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ChevronDown, Copy, ExternalLink, Mail, X } from "lucide-react";
import { CourseCover, courseTone } from "@/components/courses/course-cover";
import { Person } from "@/components/dashboard/person";
import { PlanEmblem } from "@/components/plans/plan-emblem";
import { TablePager } from "@/components/ui/table-pager";
import { useRowsThatFit } from "@/hooks/use-rows-that-fit";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { ASSISTANT } from "@shared/brand";
import { featureInfo, plans, type PlanId } from "@shared/plans";
import { daysText, fullDay, inr, paidOn, shortDay, type Item, type Payment, type SaleState } from "./sales";

const SALE: Record<SaleState, [string, string]> = {
  on: ["On sale", "live"],
  always: ["Always on", "live"],
  soon: ["Scheduled", "scheduled"],
  over: ["Ended", "closed"],
  off: ["Off", "closed"],
};
export const PAID: Record<Payment["status"], [string, string]> = {
  paid: ["Paid", "live"],
  failed: ["Failed", "pk-bad"],
  created: ["Not finished", "closed"],
  refunded: ["Refunded", "scheduled"],
};
const METHOD: Record<string, [string, string]> = { upi: ["UPI", "UPI"], card: ["Card", "card"], netbanking: ["Net banking", "net banking"], wallet: ["Wallet", "wallet"], emi: ["EMI", "EMI"] };
const PLAN_TONE: Record<PlanId, string> = { basic: "k3", plus: "k1", premium: "k2" };

const Chip = ({ of: [text, tone] }: { of: [string, string] }) => <span className={cn("ex-chip", tone)}>{text}</span>;
const nameOf = (o: Payment) => `${o.firstName} ${o.lastName}`.trim();
const Face = ({ of: o }: { of: Payment }) => <span className={`ha-face c${o.buyerId % 4}`}><Person name={nameOf(o)} photo={o.photo} /></span>;

/** The rows that fit, with the page line below. The two tables share it, so they look the same. */
function Rows<T extends { id: number }>({ rows, open, onPick, head, noun, children }: {
  rows: T[]; open: T | undefined; onPick: (row: T) => void; head: ReactNode; noun: string; children: (row: T) => ReactNode;
}) {
  const [at, setAt] = useState(1);
  const { scroll, rows: size, style } = useRowsThatFit();
  const last = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(at, last);
  const go = (to: number) => {
    setAt(to);
    scroll.current?.scrollTo(0, 0);
  };
  return (
    <>
      <div className="tp-scroll" ref={scroll} style={style}>
        <table className="tp-table">
          <thead><tr>{head}</tr></thead>
          <tbody>
            {rows.slice((page - 1) * size, page * size).map((row) => (
              <tr key={row.id} className={cn(row === open && "on")} onClick={() => onPick(row)}>{children(row)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <TablePager page={page} pageCount={last} pageSize={size} total={rows.length} noun={noun} onPage={go} always />
    </>
  );
}

function Buyers({ of: { buyers, sold } }: { of: Item }) {
  const people = buyers.filter((o, i) => buyers.findIndex((x) => x.buyerId === o.buyerId) === i);
  const shown = people.slice(0, people.length > 4 ? 3 : 4);
  return (
    <span className="ex-who">
      <span className="ex-faces" aria-hidden>
        {shown.map((o) => <span key={o.id} title={nameOf(o)}><Face of={o} /></span>)}
        {people.length > shown.length ? <i>+{people.length - shown.length}</i> : null}
      </span>
      <span>{sold}</span>
    </span>
  );
}

function Cover({ of: i }: { of: Item }) {
  if (i.plan) return <span className="pk-m"><PlanEmblem plan={i.plan.id} size={38} /></span>;
  return <CourseCover course={i.courses[0] ?? { id: i.id, thumbnail: null }} />;
}

export function SaleTable({ rows, open, onPick }: { rows: Item[]; open: Item | undefined; onPick: (i: Item) => void }) {
  return (
    <Rows rows={rows} open={open} onPick={onPick} noun="for sale" head={
      <>
        <th scope="col">Course or plan</th>
        <th scope="col" className="pk-pr">Price</th>
        <th scope="col" className="ex-by">Bought by</th>
        <th scope="col" className="pk-sum">Earned</th>
        <th scope="col">Status</th>
      </>
    }>
      {(i) => (
        <>
          <td className="tp-course">
            <button type="button" className="tp-cell" aria-pressed={i === open}>
              <Cover of={i} />
              <span title={i.name}><b>{i.name}</b><small>{i.kind}</small></span>
            </button>
          </td>
          <td className="pk-pr">
            {i.state === "always" ? <span className="pk-with">Included with courses</span> : i.price === null ? "Not set" : (
              <>{inr(i.price)}<small>{i.originalPrice ? <s>{inr(i.originalPrice)}</s> : i.accessDays ? `for ${daysText(i.accessDays)}` : "Lifetime"}</small></>
            )}
          </td>
          <td className="ex-by">{i.sold ? <Buyers of={i} /> : i.state === "always" ? null : <span className="ex-no">Nobody yet</span>}</td>
          <td className="pk-sum">{i.earned ? inr(i.earned) : null}</td>
          <td className="ex-state"><Chip of={SALE[i.state]} /></td>
        </>
      )}
    </Rows>
  );
}

export type StatusFilter = Payment["status"] | "all";
/** A plain list to pick from that looks like the text it stands for. */
export function Pick({ label, value, onChange, options, className, children }: {
  label: string; value: string; onChange: (value: string) => void; options: [string, string][]; className?: string; children: ReactNode;
}) {
  return (
    <span className={cn("pk-pick", className)}>
      <span aria-hidden>{children}<ChevronDown /></span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
    </span>
  );
}
export const StatusPick = ({ value, onChange, className }: { value: StatusFilter; onChange: (s: StatusFilter) => void; className?: string }) => (
  <Pick label="Status" className={className} value={value} onChange={(s) => onChange(s as StatusFilter)}
    options={[["all", "All"], ...Object.entries(PAID).map(([id, [text]]): [string, string] => [id, text])]}>
    {value === "all" ? "Status" : PAID[value][0]}
  </Pick>
);

export function PaymentTable({ rows, open, onPick, status, onStatus }: {
  rows: Payment[]; open: Payment | undefined; onPick: (o: Payment) => void; status: StatusFilter; onStatus: (s: StatusFilter) => void;
}) {
  return (
    <Rows rows={rows} open={open} onPick={onPick} noun={rows.length === 1 ? "payment" : "payments"} head={
      <>
        <th scope="col">Student</th>
        <th scope="col" className="ex-by">Bought</th>
        <th scope="col" className="pk-sum">Amount</th>
        <th scope="col" className="pk-pr">Date</th>
        <th scope="col"><StatusPick value={status} onChange={onStatus} /></th>
      </>
    }>
      {(o) => (
        <>
          <td className="tp-course">
            <button type="button" className="tp-cell" aria-pressed={o === open}><Face of={o} /><span title={nameOf(o)}><b>{nameOf(o)}</b></span></button>
          </td>
          <td className="ex-by">{o.packageName}</td>
          <td className="pk-sum">{inr(o.amount)}</td>
          <td className="pk-pr">{shortDay(paidOn(o))}{o.paymentMethod ? <small>{METHOD[o.paymentMethod]?.[0] ?? o.paymentMethod}</small> : null}</td>
          <td className="ex-state"><Chip of={PAID[o.status]} /></td>
        </>
      )}
    </Rows>
  );
}

const CloseButton = ({ onClose }: { onClose: () => void }) => <button type="button" className="bt-x" aria-label="Close" title="Close" onClick={onClose}><X aria-hidden /></button>;
const Fact = ({ name, children, className }: { name: string; children: ReactNode; className?: string }) => <div><dt>{name}</dt><dd className={className}>{children}</dd></div>;

const NAMES = 20;
const BASIC_ADDS = ["Videos and notes", "Lesson quiz", "Discussions"];

/** The package or plan that is picked: who bought it, what it gives, and what can be done with it. */
export function SaleSide({ item: i, comboPercent, saving, onClose, onSale, onEdit, onPayments }: {
  item: Item; comboPercent: number; saving: boolean; onClose: () => void; onSale: (on: boolean) => void; onEdit: () => void; onPayments: () => void;
}) {
  const { toast } = useToast();
  const basic = i.state === "always";
  const active = i.plan ? i.plan.isActive : i.pkg.isActive;
  const link = i.pkg ? `${window.location.origin}/checkout/${i.pkg.slug}` : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link!);
      toast({ title: "Payment link copied", description: "Share it on WhatsApp, Instagram or your website." });
    } catch {
      toast({ title: "Couldn't copy", description: link!, variant: "destructive" });
    }
  };
  const adds = i.plan ? (basic ? BASIC_ADDS : plans.find((p) => p.id === i.plan.id)!.features.filter((f) => f !== "ai").map((f) => featureInfo[f].label)) : [];
  return (
    <section className="hm-card bt-side tp-side ex-box pk-box" aria-label={i.name}>
      <div className={cn("bt-hd", i.plan ? PLAN_TONE[i.plan.id] : `k${courseTone(i.courses[0] ?? { id: i.id, thumbnail: null })}`, i.price === null && "none")}>
        <h2>{i.name}</h2>
        <b>{basic ? "Basic plan" : i.price === null ? "No price yet" : inr(i.price)}</b>
        <p>
          {basic ? "included with every course" : i.price === null ? null : i.originalPrice ? <><s>{inr(i.originalPrice)}</s> {Math.round((1 - i.price / i.originalPrice) * 100)}% off</> : i.accessDays ? `for ${daysText(i.accessDays)}` : null}
        </p>
        <CloseButton onClose={onClose} />
      </div>
      <div className="bt-in" tabIndex={0} role="group" aria-label="Buyers and details">
        {i.plan ? (
          <>
            <h3>{basic ? "What it has" : "What it adds"}</h3>
            <ul className="ex-left pk-has">{adds.map((a) => <li key={a}><span>{a}</span></li>)}</ul>
          </>
        ) : null}
        {i.sold ? (
          <>
            <h3>Bought by<span>{i.sold}</span></h3>
            <ul className="pk-by">
              {i.buyers.slice(0, NAMES).map((o) => (
                <li key={o.id}><Face of={o} /><div><p><span>{nameOf(o)}</span><b className="no">{shortDay(paidOn(o))}</b></p></div></li>
              ))}
            </ul>
            {i.sold > NAMES ? <button type="button" className="pk-all" onClick={onPayments}>See all {i.sold} payments</button> : null}
          </>
        ) : basic ? null : <p className="ex-empty">Nobody has bought it yet.</p>}
        <dl>
          {i.plan ? <Fact name={`${ASSISTANT} questions`}>{i.plan.questions} a day</Fact> : null}
          {i.pkg && (i.courses.length > 1 || (i.courses[0] && i.courses[0].title !== i.name)) ? <Fact name={i.courses.length > 1 ? "Courses" : "Course"}>{i.courses.map((c) => c.title).join(", ")}</Fact> : null}
          {i.pkg?.videoHours ? <Fact name="Videos">{i.pkg.videoHours} hours</Fact> : null}
          {i.pkg || (!basic && i.originalPrice) ? <Fact name="Access">{daysText(i.accessDays)}</Fact> : null}
          {i.pkg?.publishStart && i.state === "soon" ? <Fact name="Sale starts">{fullDay(i.pkg.publishStart)}</Fact> : null}
          {i.pkg?.publishEnd ? <Fact name={i.state === "over" ? "Sale ended" : "Sale ends"}>{fullDay(i.pkg.publishEnd)}</Fact> : null}
          {i.plan && !basic && comboPercent ? <Fact name="With a course">{comboPercent}% off</Fact> : null}
        </dl>
      </div>
      {basic ? null : (
        <div className="ex-show">
          <span id="pk-on">On sale</span>
          <button type="button" role="switch" aria-checked={active} aria-labelledby="pk-on" disabled={saving} onClick={() => onSale(!active)} />
        </div>
      )}
      <div className="bt-end">
        <button type="button" className="hm-btn" onClick={onEdit}>{i.plan ? "Edit plan" : "Edit package"}</button>
        {link ? (
          <>
            <button type="button" className="tp-mail" aria-label="Copy the payment link" title="Copy the payment link" onClick={copy}><Copy aria-hidden /></button>
            <a className="tp-mail" href={link} target="_blank" rel="noopener noreferrer" aria-label="Open the payment page" title="Open the payment page"><ExternalLink aria-hidden /></a>
          </>
        ) : null}
      </div>
    </section>
  );
}

/** The payment that is picked, and what else this student paid for. */
export function PaymentSide({ payment: o, others, onClose }: { payment: Payment; others: Payment[]; onClose: () => void }) {
  const done = o.status === "paid" || o.status === "refunded";
  const how = o.paymentMethod ? ` by ${METHOD[o.paymentMethod]?.[1] ?? o.paymentMethod}` : "";
  return (
    <section className="hm-card bt-side tp-side ex-box pk-box" aria-label={`${nameOf(o)}, ${o.packageName}`}>
      <div className={cn("bt-hd", { paid: "k0", failed: "k2", created: "k3", refunded: "k3" }[o.status])}>
        <h2>{nameOf(o)}</h2>
        <b>{inr(o.amount)}</b>
        <p>{{ paid: `paid${how}`, failed: "not paid", created: "not finished", refunded: "refunded" }[o.status]}</p>
        <CloseButton onClose={onClose} />
      </div>
      <div className="bt-in" tabIndex={0} role="group" aria-label="Payment details">
        {o.status === "failed" && o.failureReason ? <p className="pk-why">{o.failureReason}</p> : null}
        <dl className="first">
          <Fact name={done ? "Bought" : "Wanted"}>{o.packageName}</Fact>
          <Fact name={done ? "Paid" : "Tried"}>{fullDay(paidOn(o))}</Fact>
          {o.status === "paid" ? <Fact name="Access until">{o.accessExpiresAt ? fullDay(o.accessExpiresAt) : "Lifetime"}</Fact> : null}
          {o.mobileNumber ? <Fact name="Mobile">{o.mobileNumber}</Fact> : null}
          {o.razorpayPaymentId ? <Fact name="Payment ID" className="pk-id">{o.razorpayPaymentId}</Fact> : null}
        </dl>
        {others.length ? (
          <>
            <h3>Other payments<span>{others.length}</span></h3>
            <ul className="pk-by">
              {others.map((x) => (
                <li key={x.id}><div><p><span>{x.packageName}</span><b>{x.status === "paid" ? inr(x.amount) : PAID[x.status][0]} <em>{shortDay(paidOn(x))}</em></b></p></div></li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
      <div className="bt-end">
        <Link href={`/admin/students/${o.buyerId}`} className="hm-btn">Open student</Link>
        <a className="tp-mail" href={`mailto:${o.email}`} aria-label={`Email ${nameOf(o)}`} title={o.email}><Mail aria-hidden /></a>
      </div>
    </section>
  );
}
