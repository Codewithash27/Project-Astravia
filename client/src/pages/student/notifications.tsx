import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCheck, ClipboardCheck, ClipboardList, MessagesSquare } from "lucide-react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { Desk, useWide } from "@/components/dashboard/desk";
import { Person } from "@/components/dashboard/person";
import { LoadFailed, PageHead, PageNote } from "@/components/dashboard/page-parts";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { UNREAD_KEY } from "@/hooks/use-unread";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { when } from "@/lib/when";

type Kind = "announcement" | "exam" | "result" | "reply";
type Note = {
  id: number;
  kind: Kind;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
  /** Only announcements have a sender. */
  from: { name: string; photo: string | null; to: string } | null;
};

const KEY = "/api/notifications";
const KINDS: Record<Kind, { filter: string; from: string; open: string }> = {
  announcement: { filter: "Announcements", from: "Announcement", open: "Open" },
  exam: { filter: "Exams", from: "Exams", open: "See my exams" },
  result: { filter: "Results", from: "Results", open: "See the result" },
  reply: { filter: "Replies", from: "Discussions", open: "Read the reply" },
};
const ICONS = { exam: ClipboardList, result: ClipboardCheck, reply: MessagesSquare };

function Sender({ note: n }: { note: Note }) {
  if (n.kind === "announcement") return <Person name={n.from?.name || "Announcement"} photo={n.from?.photo} teacher />;
  const Icon = ICONS[n.kind];
  return (
    <span className={cn("person", n.kind)} aria-hidden>
      <Icon size={18} />
    </span>
  );
}

function dayWord(date: Date) {
  const gap = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000);
  if (gap === 0) return "Today";
  if (gap === 1) return "Yesterday";
  return date.toLocaleDateString("en-IN", { weekday: gap < 7 ? "long" : undefined, day: "numeric", month: "short" });
}
function byDay(notes: Note[]) {
  const days: { key: string; name: string; notes: Note[] }[] = [];
  for (const n of notes) {
    const date = new Date(n.createdAt);
    const key = date.toDateString();
    const last = days[days.length - 1];
    if (last?.key === key) last.notes.push(n);
    else days.push({ key, name: dayWord(date), notes: [n] });
  }
  return days;
}

export default function StudentNotifications() {
  const { toast } = useToast();
  const { data: notes, isError, refetch } = useQuery<Note[]>({ queryKey: [KEY], staleTime: 0, refetchInterval: 60_000 });
  const [kind, setKind] = useState<Kind | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const size = useWide();

  const list = notes?.filter((n) => !kind || n.kind === kind) ?? [];
  const shown = list.find((n) => n.id === picked) ?? (size.wide ? list[0] : undefined);

  const read = useMutation({
    mutationFn: (what: { id: number } | { upTo: number }) => apiRequest("POST", `${KEY}/read`, what),
    onSuccess: (_res, what) => {
      const now = new Date().toISOString();
      queryClient.setQueryData<Note[]>([KEY], (old) =>
        old?.map((n) => (!n.readAt && ("id" in what ? n.id === what.id : n.id <= what.upTo) ? { ...n, readAt: now } : n)),
      );
      queryClient.invalidateQueries({ queryKey: [UNREAD_KEY] });
    },
  });

  // A message counts as read once it is open on screen. If saving fails it stays unread for the next visit.
  const unreadShown = shown && !shown.readAt ? shown.id : null;
  const { mutate } = read;
  useEffect(() => {
    if (unreadShown) mutate({ id: unreadShown });
  }, [unreadShown, mutate]);

  const present = (Object.keys(KINDS) as Kind[]).filter((k) => notes?.some((n) => n.kind === k));
  const unread = notes?.filter((n) => !n.readAt).length ?? 0;

  return (
    <DashboardLayout>
      <div className="dsh res">
        <PageHead crumb="Student" title="Notifications">
          {unread > 0 && notes ? (
            <HeaderIconButton
              label="Mark all as read"
              icon={<CheckCheck strokeWidth={2.2} aria-hidden />}
              onClick={() =>
                read.mutate({ upTo: Math.max(...notes.map((n) => n.id)) }, { onError: () => toast({ title: "Could not save", description: "Please try again.", variant: "destructive" }) })
              }
            />
          ) : null}
        </PageHead>
        {isError && !notes ? (
          <LoadFailed what="notifications" retry={() => refetch()} />
        ) : !notes ? (
          <DashSkeleton />
        ) : notes.length === 0 ? (
          <PageNote title="Nothing yet" text="Messages from your teachers, new exams, graded exams and replies to your questions show up here." />
        ) : (
          <Desk
            size={size}
            back="All notifications"
            open={!!shown}
            onBack={() => setPicked(null)}
            tools={
              present.length > 1 ? (
                <select aria-label="Show" value={kind ?? ""} onChange={(e) => setKind((e.target.value || null) as Kind | null)}>
                  <option value="">All notifications</option>
                  {present.map((k) => (
                    <option key={k} value={k}>
                      {KINDS[k].filter}
                    </option>
                  ))}
                </select>
              ) : null
            }
            list={byDay(list).map((d) => (
              <section key={d.key}>
                <h2 className="desk-day">{d.name}</h2>
                <ul>
                  {d.notes.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        className={cn("desk-row", !n.readAt && "new")}
                        aria-current={shown?.id === n.id || undefined}
                        onClick={() => setPicked(n.id)}
                      >
                        <Sender note={n} />
                        <span className="desk-copy">
                          <span className="desk-top">
                            <span>{n.from?.name || KINDS[n.kind].from}</span>
                            <time dateTime={n.createdAt}>{new Date(n.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</time>
                          </span>
                          <strong>
                            {n.readAt ? null : <span className="sr-only">New: </span>}
                            {n.title}
                          </strong>
                          <span className="desk-line">{n.body}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            detail={
              shown ? (
                <article key={shown.id} className="desk-page">
                  <header className="desk-from">
                    <Sender note={shown} />
                    <p>
                      <b>{shown.from?.name || KINDS[shown.kind].from}</b>
                      <span>{shown.from ? `To ${shown.from.to}` : "For you"}</span>
                    </p>
                    <time dateTime={shown.createdAt}>{when(shown.createdAt)}</time>
                  </header>
                  <h2 className="desk-title">{shown.title}</h2>
                  <p className="desk-text">{shown.body}</p>
                  {shown.link ? (
                    <Link href={shown.link} className="tex-btn lime">
                      {KINDS[shown.kind].open}
                    </Link>
                  ) : null}
                </article>
              ) : null
            }
          />
        )}
      </div>
    </DashboardLayout>
  );
}
