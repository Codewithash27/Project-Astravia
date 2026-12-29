import { useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { Desk, useWide } from "@/components/dashboard/desk";
import { Person } from "@/components/dashboard/person";
import { LoadFailed, PageHead, PageNote } from "@/components/dashboard/page-parts";
import { Thread } from "@/components/discussions/thread";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { PanelDialog } from "@/components/ui/panel-dialog";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { when } from "@/lib/when";

type Forum = {
  courses: { id: number; title: string }[];
  threads: {
    id: number;
    courseId: number;
    title: string;
    excerpt: string;
    answered: boolean;
    waiting: boolean;
    replies: number;
    lastActivityAt: string;
    author: { id: number | null; name: string; photo: string | null; teacher: boolean };
  }[];
};

function AskDialog({ courses, courseId, onClose }: { courses: Forum["courses"]; courseId: number | null; onClose: () => void }) {
  const [, go] = useLocation();
  const [form, setForm] = useState({ courseId: String(courseId ?? (courses.length === 1 ? courses[0].id : "")), title: "", body: "" });
  const ask = useMutation({
    mutationFn: async () => (await (await apiRequest("POST", "/api/forum", { ...form, courseId: Number(form.courseId) })).json()) as { id: number },
    onSuccess: ({ id }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/forum"], exact: true });
      onClose();
      go(`/discussions/${id}`);
    },
  });
  return (
    <PanelDialog
      open
      onClose={onClose}
      title="Ask a question"
      description="Everyone in the course can read and answer it."
      action="Post question"
      onAction={() => ask.mutate()}
      busy={ask.isPending}
      error={ask.error?.message}
    >
      <label className="pkg-field wide">
        <span>Course</span>
        <select required value={form.courseId} onChange={(e) => setForm((f) => ({ ...f, courseId: e.target.value }))}>
          <option value="">Choose one</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </label>
      <label className="pkg-field wide">
        <span>Question</span>
        <input required minLength={2} maxLength={150} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
      </label>
      <label className="pkg-field wide">
        <span>Details</span>
        <textarea
          required
          minLength={2}
          maxLength={5000}
          rows={6}
          placeholder="What did you try, and where did you get stuck?"
          value={form.body}
          onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
        />
      </label>
    </PanelDialog>
  );
}

export default function Discussions() {
  const { id } = useParams<{ id?: string }>();
  const [, go] = useLocation();
  const { user } = useAuth();
  const staff = user?.role !== "student";
  const { data, isError, refetch } = useQuery<Forum>({ queryKey: ["/api/forum"], staleTime: 0, refetchOnWindowFocus: true });
  const [courseId, setCourseId] = useState<number | null>(null);
  const [only, setOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [asking, setAsking] = useState(false);

  // Teachers look for questions nobody from the team has answered; students look for their own.
  const special = (t: Forum["threads"][number]) => (staff ? t.waiting : t.author.id === user?.id);
  const all = data?.threads ?? [];
  const words = search.trim().toLowerCase();
  const threads = all.filter(
    (t) => (courseId === null || t.courseId === courseId) && (!only || special(t)) && `${t.title} ${t.excerpt}`.toLowerCase().includes(words),
  );
  // The open question is in the address, so links and Back work.
  const size = useWide();
  const openId = Number(id) || (size.wide ? threads[0]?.id : undefined);
  const courseTitle = (cid: number) => data?.courses.find((c) => c.id === cid)?.title;

  return (
    <DashboardLayout>
      <div className="dsh res">
        <PageHead crumb={staff ? "Admin" : "Student"} title="Discussions">
          {data?.courses.length ? (
            <HeaderIconButton label="Ask a question" icon={<Plus strokeWidth={2.4} aria-hidden />} onClick={() => setAsking(true)} />
          ) : null}
        </PageHead>
        {isError && !data ? (
          <LoadFailed what="discussions" retry={() => refetch()} />
        ) : !data ? (
          <DashSkeleton />
        ) : data.courses.length === 0 ? (
          <PageNote title="No course yet" text="Discussions belong to courses. They open once you have one." />
        ) : data.threads.length === 0 ? (
          <PageNote title="No questions yet" text="Stuck on a lesson? Ask here, and classmates or a teacher can answer.">
            <button type="button" className="tex-btn lime" onClick={() => setAsking(true)}>
              Ask the first question
            </button>
          </PageNote>
        ) : (
          <Desk
            size={size}
            back="All questions"
            open={!!openId}
            onBack={() => go("/discussions")}
            tools={
              <>
                <label className="desk-search">
                  <Search size={17} aria-hidden />
                  <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search questions..." aria-label="Search questions" />
                </label>
                <select
                  aria-label="Show"
                  value={only ? "only" : courseId ?? ""}
                  onChange={(e) => {
                    setOnly(e.target.value === "only");
                    setCourseId(Number(e.target.value) || null);
                  }}
                >
                  <option value="">All questions ({all.length})</option>
                  <option value="only">
                    {staff ? "Waiting for a teacher" : "My questions"} ({all.filter(special).length})
                  </option>
                  {(data.courses.length > 1 ? data.courses : []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({all.filter((t) => t.courseId === c.id).length})
                    </option>
                  ))}
                </select>
              </>
            }
            list={
              threads.length === 0 ? (
                <p className="desk-none">
                  {words ? `No question matches "${search.trim()}".` : only && !staff ? "You have not asked anything yet." : only ? "Every question has a reply from a teacher." : "No questions in this course yet."}
                </p>
              ) : (
                <ul>
                  {threads.map((t) => (
                    <li key={t.id}>
                      <Link href={`/discussions/${t.id}`} className="desk-row" aria-current={t.id === openId || undefined}>
                        <Person {...t.author} />
                        <span className="desk-copy">
                          <span className="desk-top">
                            <span>{t.author.name}</span>
                            <time dateTime={t.lastActivityAt}>{when(t.lastActivityAt)}</time>
                          </span>
                          <strong>{t.title}</strong>
                          <span className="desk-line">
                            <em className={cn(t.answered ? "ok" : t.replies === 0 && "wait")}>
                              {t.answered ? "Answered" : t.replies === 0 ? "No reply yet" : t.replies === 1 ? "1 reply" : `${t.replies} replies`}
                            </em>
                            {data.courses.length > 1 ? ` in ${courseTitle(t.courseId)}` : null}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )
            }
            detail={openId ? <Thread key={openId} id={openId} /> : <p className="desk-none">Pick a question to read it here.</p>}
          />
        )}
        {asking && data ? <AskDialog courses={data.courses} courseId={courseId} onClose={() => setAsking(false)} /> : null}
      </div>
    </DashboardLayout>
  );
}
