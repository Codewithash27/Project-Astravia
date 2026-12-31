import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Plus, Search, Send, Trash2 } from "lucide-react";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Person } from "@/components/dashboard/person";
import { Card } from "@/components/dashboard/student-cards";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { TablePager } from "@/components/ui/table-pager";
import { useAuth } from "@/hooks/use-auth";
import { useClientPagination } from "@/hooks/use-client-pagination";
import { useEscape } from "@/hooks/use-escape";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { wantsNew } from "@/lib/wants-new";
import { cn } from "@/lib/utils";
import { when } from "@/lib/when";

type Audience = "all" | "batch" | "course";
type Announcement = {
  id: number;
  title: string;
  body: string;
  audience: Audience;
  target: string;
  by: string;
  photo: string | null;
  sent: number;
  read: number;
  createdAt: string;
};
type Student = { id: number; name: string; photo: string | null };
type Reader = Student & { readAt: string | null };

const KEY = "/api/admin/announcements";
const TABS: [Audience | "any", string][] = [["any", "All"], ["all", "Everyone"], ["batch", "Batches"], ["course", "Courses"]];
const SEND_TO: [Audience, string][] = [["all", "Everyone"], ["batch", "A batch"], ["course", "A course"]];
const EMPTY = { title: "", body: "", audience: "all" as Audience, targetId: "" };
/** Up to this many people are listed by name, more are shown as faces. */
const NAMED = 4;
/** Faces on show before "+13" opens the rest. */
const FACES = 5;

const refresh = () => queryClient.invalidateQueries({ queryKey: [KEY], exact: true });

function Sender({ name, photo, big }: { name: string; photo?: string | null; big?: boolean }) {
  const hue = Array.from(name).reduce((sum, c) => sum + c.charCodeAt(0), 0) % 4;
  return <span className={cn("fd-by", `c${hue}`, big && "big")}><Person name={name} photo={photo} /></span>;
}

/** Everyone who got it, the ones who opened it first. */
function Readers({ item }: { item: Announcement }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [everyone, setEveryone] = useState(false);
  const { data, isError } = useQuery<Reader[]>({ queryKey: [`${KEY}/${item.id}/readers`], staleTime: 0 });
  if (isError) return <p className="fd-line">Could not load who has read it.</p>;
  if (!data) return null;
  const people = [...data.filter((p) => p.readAt), ...data.filter((p) => !p.readAt)];
  if (people.length <= NAMED) {
    return (
      <ul className="fd-names">
        {people.map((p) => (
          <li key={p.id}>
            <span className={cn("fd-p", `c${p.id % 4}`, p.readAt && "yes")}><Person name={p.name} photo={p.photo} /></span>
            <b title={p.name}>{p.name}</b>
            <span>{p.readAt ? when(p.readAt) : "Not yet"}</span>
          </li>
        ))}
      </ul>
    );
  }
  const who = people.find((p) => p.id === picked);
  const left = people.filter((p) => !p.readAt).length;
  return (
    <>
      <div className="fd-wall">
        {(everyone || people.length <= FACES + 1 ? people : people.slice(0, FACES)).map((p) => (
          <button
            key={p.id}
            type="button"
            className={cn("fd-p", `c${p.id % 4}`, p.readAt && "yes")}
            aria-pressed={p.id === picked}
            aria-label={`${p.name}, ${p.readAt ? "read" : "not read yet"}`}
            title={p.name}
            onClick={() => setPicked(p.id === picked ? null : p.id)}
          >
            <Person name={p.name} photo={p.photo} />
            {p.readAt ? <i><Check strokeWidth={4} aria-hidden /></i> : null}
          </button>
        ))}
        {everyone || people.length <= FACES + 1 ? null : (
          <button type="button" className="fd-p" aria-label={`Show all ${people.length} students`} title="Show all" onClick={() => setEveryone(true)}>+{people.length - FACES}</button>
        )}
      </div>
      <p className="fd-line" aria-live="polite">
        {who ? (
          <><b>{who.name}</b> {who.readAt ? `read it: ${when(who.readAt)}` : "has not read it yet"}</>
        ) : left ? (
          `${left} ${left === 1 ? "student has" : "students have"} not read it yet`
        ) : (
          "Everyone has read it"
        )}
      </p>
    </>
  );
}

/** The open announcement: the whole message, and who has read it. */
function Open({ item: a, moved, onDeleted }: { item: Announcement; moved: boolean; onDeleted: () => void }) {
  const [asking, setAsking] = useState(false);
  const remove = useMutation({
    mutationFn: () => apiRequest("DELETE", `${KEY}/${a.id}`),
    onSuccess: async () => {
      await refresh();
      onDeleted();
    },
  });
  const keep = useCallback(() => setAsking(false), []);
  useEscape(asking, keep);
  const by = a.by || "Deleted user";

  return (
    <article className={cn("fd-top", moved && "in")} aria-label={a.title}>
      <div className="fd-msg">
        <header>
          <Sender name={by} photo={a.photo} big />
          <p><b>{by}</b>{when(a.createdAt)}</p>
          <span className="fd-to">{a.target}</span>
        </header>
        <h2>{a.title}</h2>
        <div className="fd-body">{a.body}</div>
      </div>
      <div className="fd-read">
        <p className="fd-n"><b>{a.read}</b> of {a.sent} read it</p>
        <Readers item={a} />
        {asking ? (
          <div className="fd-ask" role="alertdialog" aria-label="Delete announcement">
            <p>
              <b>Delete this announcement?</b>
              {remove.error ? remove.error.message : "It also goes from every student's notifications."}
            </p>
            <button type="button" className="fd-keep" autoFocus onClick={keep}>Keep it</button>
            <button type="button" className="fd-del" disabled={remove.isPending} onClick={() => remove.mutate()}>{remove.isPending ? "Deleting" : "Delete"}</button>
          </div>
        ) : (
          <button type="button" className="fd-bin" aria-label="Delete announcement" title="Delete announcement" onClick={() => setAsking(true)}>
            <Trash2 aria-hidden />
          </button>
        )}
      </div>
    </article>
  );
}

/** A new announcement, written on the same card, next to the students who will get it. */
function Compose({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [form, setForm] = useState(EMPTY);
  const title = useRef<HTMLInputElement>(null);
  const { data: batches = [] } = useQuery<{ id: number; name: string }[]>({ queryKey: ["/api/batches"] });
  const { data: courses = [] } = useQuery<{ id: number; title: string }[]>({ queryKey: ["/api/courses"] });
  const chosen = form.audience === "all" || !!form.targetId;
  const { data: people } = useQuery<Student[]>({
    queryKey: [`${KEY}/audience?audience=${form.audience}${form.audience === "all" ? "" : `&targetId=${form.targetId}`}`],
    enabled: chosen,
    staleTime: 0,
  });
  useEffect(() => title.current?.focus(), []);
  useEscape(!form.title && !form.body, onClose);

  const send = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", KEY, { ...form, targetId: form.audience === "all" ? null : Number(form.targetId) || null });
      return (await res.json()) as { sent: number };
    },
    onSuccess: async ({ sent }) => {
      await refresh();
      toast({ title: "Announcement sent", description: `${sent} ${sent === 1 ? "student" : "students"} will see it in Notifications.` });
      onSent();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!send.isPending) send.mutate();
  };
  const targets = form.audience === "batch" ? batches.map((b) => ({ id: b.id, name: b.name })) : courses.map((c) => ({ id: c.id, name: c.title }));
  const me = `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim();

  return (
    <form className="fd-top fd-write" aria-label="New announcement" onSubmit={submit}>
      <div className="fd-msg">
        <header>
          <Sender name={me} photo={user?.profilePhoto} big />
          <div className="fd-seg" role="group" aria-label="Send to">
            {SEND_TO.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={form.audience === id} onClick={() => setForm((f) => ({ ...f, audience: id, targetId: "" }))}>{label}</button>
            ))}
          </div>
          {form.audience === "all" ? null : (
            <select required aria-label={form.audience === "batch" ? "Batch" : "Course"} value={form.targetId} onChange={(e) => setForm((f) => ({ ...f, targetId: e.target.value }))}>
              <option value="">Choose one</option>
              {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}
        </header>
        <input ref={title} aria-label="Title" placeholder="Title" required minLength={3} maxLength={120} autoComplete="off" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
        <textarea aria-label="Message" placeholder="Write your message" required minLength={3} maxLength={2000} value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} />
      </div>
      <div className="fd-read">
        <p className="fd-n" aria-live="polite">{!chosen ? "Choose who gets it" : people ? <><b>{people.length}</b> will get it</> : "Counting students"}</p>
        <div className="fd-wall">
          {chosen ? people?.map((p) => <span key={p.id} className={cn("fd-p yes", `c${p.id % 4}`)} title={p.name}><Person name={p.name} photo={p.photo} /></span>) : null}
        </div>
        {send.error ? <p className="fd-err" role="alert">{send.error.message}</p> : null}
        <div className="fd-go">
          <button type="button" className="fd-keep" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={send.isPending}>{send.isPending ? "Sending" : <>Send <Send aria-hidden /></>}</button>
        </div>
      </div>
    </form>
  );
}

function MessageCard({ item: a, onOpen }: { item: Announcement; onOpen: () => void }) {
  const by = a.by || "Deleted user";
  return (
    <button type="button" className="fd-card" onClick={onOpen}>
      <span className="fd-h">
        <Sender name={by} photo={a.photo} />
        <strong>{a.title}</strong>
      </span>
      <span className="fd-f">
        <span>{by}, {when(a.createdAt).split(",")[0].replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase())}</span>
        <span>{a.read} of {a.sent} read</span>
      </span>
    </button>
  );
}

export default function AdminAnnouncements() {
  const { data: list, isError, refetch } = useQuery<Announcement[]>({ queryKey: [KEY], staleTime: 0 });
  const [writing, setWriting] = useState(wantsNew);
  const [tab, setTab] = useState<Audience | "any">("any");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const all = list ?? [];
  const term = search.trim().toLowerCase();
  const found = all.filter((a) => (tab === "any" || a.audience === tab) && (!term || `${a.title} ${a.body} ${a.target} ${a.by}`.toLowerCase().includes(term)));
  const open = found.find((a) => a.id === openId) ?? found[0];
  const { page, setPage, pageCount, pageSize, total, pageItems } = useClientPagination(found.filter((a) => a !== open), 6);

  /** Back to the newest one of what is on show. */
  const reset = () => {
    setOpenId(null);
    setPage(1);
  };
  const close = useCallback(() => setWriting(false), []);
  const show = (id: number) => {
    setOpenId(id);
    setWriting(false);
    top.current?.scrollIntoView({ block: "nearest" });
  };

  return (
    <DashboardLayout>
      <div className="hm barred fd-page" ref={top}>
        <header className="hm-top co-top tp-bar">
          <MobileMenuButton />
          <h1>Announcements</h1>
          {all.length ? (
            <>
              <div className="tp-tabs" role="group" aria-label="Who it was sent to">
                {TABS.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={id === tab} onClick={() => { setTab(id); setWriting(false); reset(); }}>
                    {label}<span>{id === "any" ? all.length : all.filter((a) => a.audience === id).length}</span>
                  </button>
                ))}
              </div>
              <label className="tp-find">
                <Search aria-hidden />
                <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); reset(); }} placeholder="Search" aria-label="Search announcements" />
              </label>
            </>
          ) : null}
          <button type="button" className="ha-add" aria-label="New announcement" title="New announcement" onClick={() => setWriting(true)}>
            <Plus strokeWidth={2.4} aria-hidden />
          </button>
        </header>
        {isError && !list ? (
          <Card className="hm-note">
            <h2>The announcements did not load</h2>
            <p>Check your connection and try again.</p>
            <button type="button" className="hm-btn" onClick={() => refetch()}>Try again</button>
          </Card>
        ) : (
          <div className="fd" aria-busy={!list}>
            {writing ? (
              <Compose onClose={close} onSent={() => { setWriting(false); setTab("any"); setSearch(""); reset(); }} />
            ) : open ? (
              <Open key={open.id} item={open} moved={openId !== null} onDeleted={reset} />
            ) : list ? (
              <div className="tp-none">
                <p>{term ? "No announcement matches this search." : all.length ? "No announcements here." : "Nothing sent yet."}</p>
                {all.length ? null : <button type="button" className="hm-btn" onClick={() => setWriting(true)}>Write the first one</button>}
              </div>
            ) : (
              <div className="fd-wait hm-wait" />
            )}
            {pageItems.length ? (
              <div className="fd-more">
                {pageItems.map((a) => <MessageCard key={a.id} item={a} onOpen={() => show(a.id)} />)}
              </div>
            ) : null}
            <TablePager page={page} pageCount={pageCount} pageSize={pageSize} total={total} noun="other announcements" onPage={setPage} />
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
