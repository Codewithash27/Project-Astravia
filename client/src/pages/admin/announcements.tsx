import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BookOpen, Eye, Megaphone, Plus, Search, Trash2, Users, X } from "lucide-react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { FactLine } from "@/components/dashboard/fact-line";
import { Person } from "@/components/dashboard/person";
import { LoadFailed, PageHead, PageNote } from "@/components/dashboard/page-parts";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { PanelDialog } from "@/components/ui/panel-dialog";
import { TablePager } from "@/components/ui/table-pager";
import { useClientPagination } from "@/hooks/use-client-pagination";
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

const KEY = "/api/admin/announcements";
const AUDIENCES: { id: Audience; label: string }[] = [
  { id: "all", label: "Everyone" },
  { id: "batch", label: "A batch" },
  { id: "course", label: "A course" },
];
const TABS: { id: Audience | "any"; label: string }[] = [
  { id: "any", label: "All" },
  { id: "all", label: "Everyone" },
  { id: "batch", label: "Batches" },
  { id: "course", label: "Courses" },
];
const ICON = { all: Megaphone, batch: Users, course: BookOpen };
const KIND = { all: "Everyone", batch: "Batch", course: "Course" };
const share = (read: number, sent: number) => (sent ? Math.round((read / sent) * 100) : 0);
const EMPTY = { title: "", body: "", audience: "all" as Audience, targetId: "" };

function Compose({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState(EMPTY);
  const { data: batches = [] } = useQuery<{ id: number; name: string }[]>({ queryKey: ["/api/batches"] });
  const { data: courses = [] } = useQuery<{ id: number; title: string }[]>({ queryKey: ["/api/courses"] });

  const send = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", KEY, { ...form, targetId: form.audience === "all" ? null : Number(form.targetId) || null });
      return (await res.json()) as { sent: number };
    },
    onSuccess: async ({ sent }) => {
      await queryClient.invalidateQueries({ queryKey: [KEY], exact: true });
      toast({ title: "Announcement sent", description: `${sent} ${sent === 1 ? "student" : "students"} will see it in Notifications.` });
      onClose();
    },
  });

  const targets = form.audience === "batch" ? batches.map((b) => ({ id: b.id, name: b.name })) : courses.map((c) => ({ id: c.id, name: c.title }));

  return (
    <PanelDialog
      open
      onClose={onClose}
      title="New announcement"
      description="Students see it in Notifications the next time they open the app."
      action="Send"
      onAction={() => send.mutate()}
      busy={send.isPending}
      error={send.error?.message}
    >
      <div className="pkg-field wide" role="group" aria-labelledby="ann-to">
        <span id="ann-to">Send to</span>
        <div className="seg-pick">
          {AUDIENCES.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={form.audience === a.id}
              className={cn(form.audience === a.id && "on")}
              onClick={() => setForm((f) => ({ ...f, audience: a.id, targetId: "" }))}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
      {form.audience !== "all" ? (
        <label className="pkg-field wide">
          <span>{KIND[form.audience]}</span>
          <select required value={form.targetId} onChange={(e) => setForm((f) => ({ ...f, targetId: e.target.value }))}>
            <option value="">Choose one</option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="pkg-field wide">
        <span>Title</span>
        <input required minLength={3} maxLength={120} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
      </label>
      <label className="pkg-field wide">
        <span>Message</span>
        <textarea required minLength={3} maxLength={2000} rows={6} value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} />
      </label>
    </PanelDialog>
  );
}

type Reader = { id: number; name: string; photo: string | null; readAt: string | null };

/** The full message, and who has opened it. */
function Details({ item: a, onClose }: { item: Announcement; onClose: () => void }) {
  const { data: people, isError } = useQuery<Reader[]>({ queryKey: [`${KEY}/${a.id}/readers`], staleTime: 0 });
  const groups = [
    { name: "Not read yet", people: people?.filter((p) => !p.readAt) ?? [] },
    { name: "Read", people: people?.filter((p) => p.readAt) ?? [] },
  ];
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="ann-view max-h-[92vh] max-w-xl gap-0 overflow-y-auto rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)] [&>button.absolute]:hidden">
        <header>
          <div>
            <DialogTitle className="font-[Fraunces,Georgia,serif] text-[28px] font-medium leading-tight tracking-[-0.03em]">{a.title}</DialogTitle>
            <DialogDescription className="mt-2 text-sm text-ui-dim">
              {a.by || "Deleted user"} to {a.audience === "all" ? "all students" : a.target}, {when(a.createdAt)}
            </DialogDescription>
          </div>
          <DialogClose className="crt-icon" aria-label="Close">
            <X size={17} aria-hidden />
          </DialogClose>
        </header>
        <p className="ann-body">{a.body}</p>
        {isError ? <p className="ann-body">Could not load who has read it.</p> : null}
        {groups.map((g) =>
          g.people.length ? (
            <section key={g.name}>
              <h3>
                {g.name} <span>{g.people.length}</span>
              </h3>
              <ul>
                {g.people.map((p) => (
                  <li key={p.id}>
                    <Person name={p.name} photo={p.photo} />
                    <span>{p.name}</span>
                    {p.readAt ? <time dateTime={p.readAt}>{when(p.readAt)}</time> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function AdminAnnouncements() {
  const { data: list, isError, refetch } = useQuery<Announcement[]>({ queryKey: [KEY], staleTime: 0 });
  const [writing, setWriting] = useState(wantsNew);
  const [viewing, setViewing] = useState<Announcement | null>(null);
  const [removing, setRemoving] = useState<Announcement | null>(null);
  const [tab, setTab] = useState<Audience | "any">("any");
  const [search, setSearch] = useState("");

  const remove = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `${KEY}/${id}`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [KEY], exact: true });
      setRemoving(null);
    },
  });

  const all = list ?? [];
  const term = search.trim().toLowerCase();
  const found = all.filter((a) => (tab === "any" || a.audience === tab) && (!term || `${a.title} ${a.body} ${a.target} ${a.by}`.toLowerCase().includes(term)));
  const { page, setPage, pageCount, pageSize, total, pageItems } = useClientPagination(found);
  const sent = all.reduce((sum, a) => sum + a.sent, 0);
  const read = all.reduce((sum, a) => sum + a.read, 0);

  return (
    <DashboardLayout>
      <div className="dsh res">
        <PageHead title="Announcements">
          <div className="uex-tools">
            <HeaderIconButton label="New announcement" icon={<Plus strokeWidth={2.4} aria-hidden />} onClick={() => setWriting(true)} />
          </div>
          {all.length ? (
            <FactLine
              items={[
                [all.length, "sent"],
                [`${share(read, sent)}%`, "read"],
              ]}
            />
          ) : null}
        </PageHead>
        {isError && !list ? (
          <LoadFailed what="announcements" retry={() => refetch()} />
        ) : (
          <section className="dsh-card dt-card">
            <div className="cmt-card-head">
              <div className="crt-tabs" role="group" aria-label="Filter by who it was sent to">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={tab === t.id}
                    className={cn(tab === t.id && "on")}
                    onClick={() => {
                      setTab(t.id);
                      setPage(1);
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <label className="res-search crt-search">
                <Search strokeWidth={2} aria-hidden />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search announcements..."
                  aria-label="Search announcements"
                />
              </label>
            </div>
            {!list ? (
              <div className="res-list">
                <DashSkeleton />
              </div>
            ) : found.length === 0 ? (
              all.length ? (
                <PageNote title="Nothing found" text="No announcement matches your search or filter." />
              ) : (
                <PageNote title="Nothing sent yet" text="Tell everyone, one batch or one course about a holiday or a class change.">
                  <button type="button" className="dsh-btn lime" onClick={() => setWriting(true)}>
                    <Plus size={16} strokeWidth={2.4} aria-hidden />
                    New announcement
                  </button>
                </PageNote>
              )
            ) : (
              <table className="dt">
                <thead className="sr-only">
                  <tr>
                    <th scope="col">Announcement</th>
                    <th scope="col" className="mid">Sent to</th>
                    <th scope="col" className="lo">Sent</th>
                    <th scope="col" className="mid">Read by</th>
                    <th scope="col" className="act">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((a) => {
                    const Icon = ICON[a.audience];
                    return (
                      <tr key={a.id}>
                        <td>
                          <button type="button" className="bat-name" onClick={() => setViewing(a)}>
                            <span className="bat-avatar">
                              <Icon size={18} aria-hidden />
                            </span>
                            <span>
                              <strong>{a.title}</strong>
                              <small className="dt-line">{a.body}</small>
                              <small className="dt-phone">
                                {a.target}, {a.read} of {a.sent} read
                              </small>
                            </span>
                          </button>
                        </td>
                        <td className="mid">
                          <b>{a.target}</b>
                          {a.audience === "all" ? null : <small>{KIND[a.audience]}</small>}
                        </td>
                        <td className="lo">
                          <b className="nw">{when(a.createdAt)}</b>
                          <small>{a.by || "Deleted user"}</small>
                        </td>
                        <td className="mid">
                          <div className="prog">
                            <b>
                              {a.read} of {a.sent} read
                            </b>
                            <div className="rpt-track">
                              <i style={{ width: `${share(a.read, a.sent)}%` }} />
                            </div>
                          </div>
                        </td>
                        <td className="act">
                          <span>
                            <ActionTooltip label="View details" className="course-tip">
                              <button type="button" className="crt-icon" aria-label={`View ${a.title}`} onClick={() => setViewing(a)}>
                                <Eye size={16} aria-hidden />
                              </button>
                            </ActionTooltip>
                            <ActionTooltip label="Delete" className="course-tip">
                              <button type="button" className="crt-icon danger" aria-label={`Delete ${a.title}`} onClick={() => setRemoving(a)}>
                                <Trash2 size={16} aria-hidden />
                              </button>
                            </ActionTooltip>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {list ? (
              <TablePager page={page} pageCount={pageCount} pageSize={pageSize} total={total} noun={total === 1 ? "announcement" : "announcements"} onPage={setPage} />
            ) : null}
          </section>
        )}
        {writing ? <Compose onClose={() => setWriting(false)} /> : null}
        {viewing ? <Details item={viewing} onClose={() => setViewing(null)} /> : null}
        <PanelDialog
          open={!!removing}
          onClose={() => {
            remove.reset();
            setRemoving(null);
          }}
          title="Delete announcement?"
          description={`"${removing?.title ?? ""}" will also disappear from every student's notifications.`}
          action="Delete"
          danger
          onAction={() => removing && remove.mutate(removing.id)}
          busy={remove.isPending}
          error={remove.error?.message}
        />
      </div>
    </DashboardLayout>
  );
}
