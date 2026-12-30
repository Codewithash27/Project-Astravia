import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, RotateCcw, Search } from "lucide-react";
import { CourseCover } from "@/components/courses/course-cover";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Person } from "@/components/dashboard/person";
import { Card } from "@/components/dashboard/student-cards";
import { ExamAllowRetakeDialog } from "@/components/exams/exam-allow-retake-dialog";
import { PaperView, handedIn, isMcq, percentOf, studentOf, type ExamPaper } from "@/components/exams/paper";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { TablePager } from "@/components/ui/table-pager";
import { useClientPagination } from "@/hooks/use-client-pagination";
import { useEscape } from "@/hooks/use-escape";
import { cn } from "@/lib/utils";
import { getAttemptGradingMeta, type GradingTone } from "@shared/grading";

const TABS: [GradingTone | "all", string][] = [
  ["all", "All"],
  ["needs", "To grade"],
  ["graded", "Graded"],
  ["progress", "In progress"],
];
const ORDER: GradingTone[] = ["needs", "progress", "graded"];
const toneOf = (p: ExamPaper) => getAttemptGradingMeta({ ...p, examType: p.exam.examType }).tone;
const doneAt = (p: ExamPaper) => (p.completedAt ? +new Date(p.completedAt) : 0);

const Face = ({ paper: p }: { paper: ExamPaper }) => <span className={`ha-face c${p.userId % 4}`}><Person name={studentOf(p)} photo={p.user.photo} /></span>;

/** One box for each question of an MCQ, filled when it was right; a written paper has its marks as one bar. */
function Answers({ paper: p }: { paper: ExamPaper }) {
  const percent = percentOf(p);
  if (p.right && p.completedAt) {
    return (
      <span className="gd-ans" role="img" aria-label={`${p.score} of ${p.maxScore} right`} title={`${p.score} of ${p.maxScore} right`}>
        {p.right.map((right, i) => <i key={i} className={cn(!right && "no")} />)}
      </span>
    );
  }
  if (percent !== null) return <span className="gd-ans w" aria-hidden><i style={{ width: `${percent}%` }} /></span>;
  return <>{Object.values(p.answers ?? {}).filter((a) => String(a).trim()).length} of {p.questions} answered</>;
}

function PaperTable({ papers, onOpen, onRetake }: { papers: ExamPaper[]; onOpen: (p: ExamPaper) => void; onRetake: (p: ExamPaper) => void }) {
  const { page, setPage, pageCount, pageSize, total, pageItems } = useClientPagination(papers);
  const scroll = useRef<HTMLDivElement>(null);
  return (
    <>
      <div className="tp-scroll" ref={scroll}>
        <table className="tp-table">
          <thead>
            <tr>
              <th scope="col">Student</th>
              <th scope="col">Exam</th>
              <th scope="col">Answers</th>
              <th scope="col" className="gd-dt">Handed in</th>
              <th scope="col">Score</th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((p) => {
              const tone = toneOf(p);
              return (
                <tr key={p.id} className={cn(!p.completedAt && "still")} onClick={p.completedAt ? () => onOpen(p) : undefined}>
                  <td>
                    <button type="button" className="tp-cell" disabled={!p.completedAt}>
                      <Face paper={p} />
                      <span><b>{studentOf(p)}</b></span>
                    </button>
                  </td>
                  <td className="tp-course">
                    <span className="tp-cell">
                      <CourseCover course={p.course} />
                      <span title={p.exam.title}><b>{p.exam.title}</b><small>{isMcq(p) ? "MCQ" : "Written"}</small></span>
                    </span>
                  </td>
                  <td><Answers paper={p} /></td>
                  <td className="gd-dt">{p.completedAt ? handedIn(p) : "Not yet"}</td>
                  <td className="gd-sc">
                    {tone === "needs" ? (
                      <span className="hm-btn mini" aria-hidden><Pencil />Grade</span>
                    ) : tone === "progress" ? (
                      <>
                        <span>In progress</span>
                        <button type="button" className="tp-mail" aria-label={`Allow a retake for ${studentOf(p)}`} title="Allow a retake" onClick={() => onRetake(p)}><RotateCcw aria-hidden /></button>
                      </>
                    ) : (
                      <>{percentOf(p)}%<small>{p.score}/{p.maxScore}</small></>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <TablePager
        page={page}
        pageCount={pageCount}
        pageSize={pageSize}
        total={total}
        noun={total === 1 ? "paper" : "papers"}
        onPage={(to) => {
          setPage(to);
          scroll.current?.scrollTo(0, 0);
        }}
        always
      />
    </>
  );
}

/** The papers again, narrow, so the next one is one click away while a paper is open. */
function PaperList({ papers, open, onOpen }: { papers: ExamPaper[]; open: ExamPaper; onOpen: (p: ExamPaper) => void }) {
  const list = useRef<HTMLDivElement>(null);
  // The braces matter: Chrome now returns a promise from scrollIntoView, and an effect may only return its clean-up.
  useEffect(() => {
    list.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  }, [open.id]);
  return (
    <div className="hm-card gd-list" ref={list}>
      {TABS.filter(([id]) => id === "needs" || id === "graded").map(([id, label]) => {
        const group = papers.filter((p) => toneOf(p) === id);
        return group.length ? (
          <section key={id} aria-label={label}>
            <h3>{label}</h3>
            {group.map((p) => {
              const percent = percentOf(p);
              return (
                <button key={p.id} type="button" className={cn("gd-row", p === open && "on")} aria-pressed={p === open} onClick={() => onOpen(p)}>
                  <Face paper={p} />
                  <span><b>{studentOf(p)}</b><small>{p.exam.title}</small></span>
                  <em>{percent === null ? null : `${percent}%`}</em>
                </button>
              );
            })}
          </section>
        ) : null;
      })}
    </div>
  );
}

export default function GradingPage() {
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<GradingTone | "all">("all");
  const [exam, setExam] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [retake, setRetake] = useState<ExamPaper | null>(null);
  const { data: all, isError, refetch } = useQuery<ExamPaper[]>({ queryKey: ["/api/admin/exam-attempts"], staleTime: 0 });

  const close = useCallback(() => setOpenId(null), []);
  useEscape(openId !== null && !retake, close);

  const term = search.trim().toLowerCase();
  const titles = Array.from(new Set(all?.map((p) => p.exam.title))).sort();
  const papers = (all ?? [])
    .filter((p) => (tab === "all" || toneOf(p) === tab) && (!exam || p.exam.title === exam) && (!term || `${studentOf(p)} ${p.exam.title}`.toLowerCase().includes(term)))
    .sort((a, b) => ORDER.indexOf(toneOf(a)) - ORDER.indexOf(toneOf(b)) || doneAt(b) - doneAt(a));
  const open = papers.find((p) => p.id === openId);
  const toggle = (p: ExamPaper) => setOpenId(p.id === open?.id ? null : p.id);

  return (
    <DashboardLayout>
      <div className="hm">
        <header className="hm-top co-top">
          <MobileMenuButton />
          <h1>Grading</h1>
          {all?.length ? (
            <>
              <div className="tp-tabs" role="group" aria-label="Which papers">
                {TABS.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={id === tab} onClick={() => setTab(id)}>
                    {label}<span>{id === "all" ? all.length : all.filter((p) => toneOf(p) === id).length}</span>
                  </button>
                ))}
              </div>
              {titles.length > 1 ? (
                <select className="gd-pick" aria-label="Exam" value={exam} onChange={(e) => setExam(e.target.value)}>
                  <option value="">All exams</option>
                  {titles.map((title) => <option key={title}>{title}</option>)}
                </select>
              ) : null}
              <label className="tp-find">
                <Search aria-hidden />
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" aria-label="Search student or exam" />
              </label>
            </>
          ) : null}
        </header>

        {isError && !all ? (
          <Card className="hm-note">
            <h2>The papers did not load</h2>
            <p>Check your connection and try again.</p>
            <button type="button" className="hm-btn" onClick={() => refetch()}>Try again</button>
          </Card>
        ) : open ? (
          <div className="gd gd-two">
            <PaperList papers={papers} open={open} onOpen={toggle} />
            <PaperView key={open.id} paper={open} onClose={close} onRetake={() => setRetake(open)} />
          </div>
        ) : (
          <div className="tp-grid ex alone gd" aria-busy={!all}>
            <Card className={cn("tp-card", !all && "hm-wait")}>
              {!all ? null : papers.length ? (
                <PaperTable key={`${tab}|${exam}|${term}`} papers={papers} onOpen={toggle} onRetake={setRetake} />
              ) : (
                <div className="tp-none">
                  <p>
                    {term || exam ? "No paper matches this." : tab === "needs" ? "All graded. Nothing is waiting for you." : all.length ? "No papers here." : "No papers yet. They show up here as soon as a student starts an exam."}
                  </p>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>

      <ExamAllowRetakeDialog
        exam={retake ? { id: retake.examId, title: retake.exam.title } : null}
        open={!!retake}
        initialUserId={retake?.userId}
        onOpenChange={(next) => !next && setRetake(null)}
      />
    </DashboardLayout>
  );
}
