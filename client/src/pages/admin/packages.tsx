import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { Card } from "@/components/dashboard/student-cards";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { PackageDialog } from "@/components/packages/package-dialog";
import { PlanDialog } from "@/components/packages/plan-dialog";
import {
  inr, monthName, monthOf, paidOn, saleItems, type AdminPackage, type Course, type Item, type Payment, type PlanRow, type PlanSettings,
} from "@/components/packages/sales";
import { PAID, PaymentSide, PaymentTable, Pick, SaleSide, SaleTable, StatusPick, type StatusFilter } from "@/components/packages/sales-tables";
import { useEscape } from "@/hooks/use-escape";
import { useOpenFirst } from "@/hooks/use-open-first";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { openFeatures } from "@shared/plans";

type Tab = "sale" | "payments";

/** What is for sale (courses and plans in one list) and who paid. */
export default function AdminPackagesPage() {
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(window.location.search).get("tab") === "orders" ? "payments" : "sale"));
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [openId, setOpenId] = useState<number | null>(null);
  const [form, setForm] = useState<{ open: boolean; pkg: AdminPackage | null }>({ open: false, pkg: null });
  const [plan, setPlan] = useState<PlanRow | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const courseQ = useQuery<Course[]>({ queryKey: ["/api/courses"] });
  const packageQ = useQuery<AdminPackage[]>({ queryKey: ["/api/admin/packages"] });
  const planQ = useQuery<PlanSettings>({ queryKey: ["/api/admin/plans"] });
  const paymentQ = useQuery<Payment[]>({ queryKey: ["/api/admin/orders"] });
  const all = [courseQ, packageQ, planQ, paymentQ];
  const courses = courseQ.data;
  const payments = paymentQ.data;
  const settings = planQ.data;

  const items = useMemo(
    () => (packageQ.data && settings && payments && courses ? saleItems(packageQ.data, settings, payments, courses) : undefined),
    [packageQ.data, settings, payments, courses],
  );
  const ready = !!items && !!payments && !!settings;
  const failed = !ready && all.some((q) => q.isError);

  const term = search.trim().toLowerCase();
  const has = (...words: (string | null)[]) => !term || words.join(" ").toLowerCase().includes(term);
  const sales = (items ?? []).filter((i) => has(i.name, i.kind, i.pkg?.slug ?? "", ...(i.courses ?? []).map((c) => c.title)));
  const inMonth = (payments ?? []).filter((o) => month === "all" || monthOf(o) === month);
  const paid = inMonth
    .filter((o) => (status === "all" || o.status === status) && has(o.firstName, o.lastName, o.email, o.mobileNumber, o.packageName, o.razorpayPaymentId))
    .sort((a, b) => +new Date(paidOn(b)) - +new Date(paidOn(a)));
  const months = Array.from(new Set((payments ?? []).map(monthOf))).sort().reverse();
  const collected = inMonth.reduce((sum, o) => sum + (o.status === "paid" ? o.amount : 0), 0);

  const rows = tab === "sale" ? sales : paid;
  const item = tab === "sale" ? sales.find((i) => i.id === openId) : undefined;
  const payment = tab === "payments" ? paid.find((o) => o.id === openId) : undefined;
  const open = item ?? payment;
  const pick = (row: { id: number }) => setOpenId(row.id === openId ? null : row.id);
  const close = useCallback(() => setOpenId(null), []);
  useEscape(openId !== null, close);
  const home = useOpenFirst(ready ? rows : undefined, tab, setOpenId);

  const show = (to: Tab, find = "") => {
    setTab(to);
    setSearch(find);
    setMonth("all");
    setStatus("all");
  };

  const savePlan = async (id: PlanRow["id"], patch: Partial<PlanRow>, comboPercent: number) => {
    const plans = settings!.plans.map((p) => {
      const { questions, isActive, price, originalPrice, accessDays } = p.id === id ? { ...p, ...patch } : p;
      return { id: p.id, questions, isActive, price, originalPrice, accessDays };
    });
    const next = (await (await apiRequest("PUT", "/api/admin/plans", { comboPercent, plans })).json()) as PlanSettings;
    queryClient.setQueryData(["/api/admin/plans"], next);
    return next;
  };

  const edit = (i: Item) => (i.plan ? setPlan(i.plan) : setForm({ open: true, pkg: i.pkg }));
  const setOnSale = async (i: Item, on: boolean) => {
    // A plan without a price can't be sold: ask for the price first.
    if (i.plan && on && i.price === null) return setPlan(i.plan);
    setSaving(true);
    try {
      if (i.plan) await savePlan(i.plan.id, { isActive: on }, settings!.comboPercent);
      else {
        const { id, name, slug, description, price, originalPrice, accessDays, videoHours, courseDurationDays, features, accessFeatures, courseIds, publishStart, publishEnd, sortOrder } = i.pkg;
        await apiRequest("PUT", `/api/admin/packages/${id}`, {
          name, slug, description, price, originalPrice, accessDays, videoHours, courseDurationDays, features, courseIds, publishStart, publishEnd, sortOrder,
          accessFeatures: openFeatures(accessFeatures), isActive: on,
        });
        await queryClient.invalidateQueries({ queryKey: ["/api/admin/packages"] });
      }
      toast({ title: on ? `${i.name} is on` : `${i.name} is off`, description: on ? "Students can buy it." : "Nobody new can buy it. Those who bought it keep it." });
    } catch (err) {
      toast({ title: "Could not save", description: err instanceof Error ? err.message.replace(/^\d{3}:\s*/, "") : undefined, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const bar = (
    <header className="hm-top co-top tp-bar">
      <MobileMenuButton />
      <h1>Packages & sales</h1>
      {ready ? (
        <>
          <div className="tp-tabs" role="group" aria-label="What to show">
            <button type="button" aria-pressed={tab === "sale"} onClick={() => show("sale")}>For sale<span>{items.length}</span></button>
            <button type="button" aria-pressed={tab === "payments"} onClick={() => show("payments")}>Payments<span>{payments.length}</span></button>
          </div>
          {tab === "payments" && payments.length ? (
            <div className="pk-filters">
              <Pick label="Month" value={month} onChange={setMonth} options={[["all", "All time"], ...months.map((m): [string, string] => [m, monthName(m)])]}>
                <b>{inr(collected)}</b> {month === "all" ? "in total" : `in ${monthName(month)}`}
              </Pick>
              <StatusPick className="small" value={status} onChange={setStatus} />
            </div>
          ) : null}
          <label className="tp-find">
            <Search aria-hidden />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" aria-label={tab === "sale" ? "Search courses and plans" : "Search by student, email, mobile or payment ID"} />
          </label>
        </>
      ) : null}
      {tab === "sale" ? (
        <button type="button" className="ha-add" aria-label="New package" title="New package" onClick={() => setForm({ open: true, pkg: null })}><Plus strokeWidth={2.4} aria-hidden /></button>
      ) : null}
    </header>
  );

  const nothing = tab === "sale" ? "Nothing matches this search." : !payments?.length ? "Nobody has paid yet." : status !== "all" && !term ? `No payment here is marked "${PAID[status][0]}".` : "No payment matches.";

  return (
    <DashboardLayout>
      <div className="hm barred" ref={home}>
        {failed ? (
          <>
            {bar}
            <Card className="hm-note">
              <h2>The sales did not load</h2>
              <p>Check your connection and try again.</p>
              <button type="button" className="hm-btn" onClick={() => all.forEach((q) => q.isError && q.refetch())}>Try again</button>
            </Card>
          </>
        ) : (
          <div className={cn("tp-grid ex pk", tab, !open && "alone")} aria-busy={!ready}>
            <Card className={cn("tp-card", !ready && "hm-wait")}>
              {bar}
              {!ready ? null : !rows.length ? (
                <div className="tp-none">
                  <p>{nothing}</p>
                  {term || (tab === "payments" && payments.length) ? <button type="button" className="hm-btn" onClick={() => show(tab)}>Show all</button> : null}
                </div>
              ) : tab === "sale" ? (
                <SaleTable key={`sale|${term}`} rows={sales} open={item} onPick={pick} />
              ) : (
                <PaymentTable key={`${month}|${status}|${term}`} rows={paid} open={payment} onPick={pick} status={status} onStatus={setStatus} />
              )}
            </Card>
            {item ? (
              <SaleSide
                key={item.id}
                item={item}
                comboPercent={settings!.comboPercent}
                saving={saving}
                onClose={close}
                onSale={(on) => setOnSale(item, on)}
                onEdit={() => edit(item)}
                onPayments={() => show("payments", item.name)}
              />
            ) : payment ? (
              <PaymentSide key={payment.id} payment={payment} others={payments!.filter((o) => o.buyerId === payment.buyerId && o !== payment)} onClose={close} />
            ) : null}
          </div>
        )}
      </div>

      <PackageDialog open={form.open} onOpenChange={(v) => setForm((f) => ({ ...f, open: v }))} editing={form.pkg} courses={courses ?? []} />
      {plan ? <PlanDialog key={plan.id} plan={plan} comboPercent={settings!.comboPercent} onSave={(patch, combo) => savePlan(plan.id, patch, combo)} onClose={() => setPlan(null)} /> : null}
    </DashboardLayout>
  );
}
