import { ASSISTANT } from "@shared/brand";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen, CloudUpload, FileSpreadsheet, FileText, FileType2, Library, Loader2, Search, ShieldCheck,
  Sparkles, Trash2, TriangleAlert, WifiOff,
} from "lucide-react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { FactLine } from "@/components/dashboard/fact-line";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { CopilotBot } from "@/components/ai/copilot-bot";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

/*
 * Course materials = the files AshGPT reads to answer students in the AI Assistant.
 * Upload / list / delete go through /api/course-assistant/* (admins only on the
 * server); the LMS server forwards them to the AshGPT service with its key.
 */

type AssistantCourse = { id: number; title: string };
type CourseDoc = { source: string; file_type: string; chunks: number };

const ACCEPT = [".pdf", ".docx", ".xlsx", ".xls", ".csv"];
const MAX_BYTES = 25 * 1024 * 1024;

function docsKey(courseId: number) {
  return ["/api/course-assistant/courses", courseId, "documents"] as const;
}

async function fetchDocs(courseId: number): Promise<CourseDoc[]> {
  const res = await apiRequest("GET", `/api/course-assistant/courses/${courseId}/documents`);
  const body = await res.json();
  return body.documents ?? [];
}

function FileIcon({ type }: { type: string }) {
  const t = type.toLowerCase();
  if (t.includes("xls") || t.includes("csv")) return <FileSpreadsheet size={18} aria-hidden />;
  if (t.includes("pdf")) return <FileType2 size={18} aria-hidden />;
  return <FileText size={18} aria-hidden />;
}

function fileTone(type: string) {
  const t = type.toLowerCase();
  if (t.includes("pdf")) return "rose";
  if (t.includes("xls") || t.includes("csv")) return "lime";
  return "cyan";
}

function fileProblem(file: File): string | null {
  const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!ACCEPT.includes(ext)) return "Only PDF, Word (.docx), Excel (.xlsx/.xls) or CSV files can be added.";
  if (file.size > MAX_BYTES) return "That file is larger than 25 MB.";
  if (file.size === 0) return "That file is empty.";
  return null;
}

export default function AdminCourseMaterials() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<CourseDoc | null>(null);

  const { data: status } = useQuery<{ online: boolean }>({
    queryKey: ["/api/course-assistant/status"],
    refetchInterval: 30_000,
  });
  const online = status?.online !== false;

  const { data: courseData, isLoading: coursesLoading } = useQuery<{ courses: AssistantCourse[] }>({
    queryKey: ["/api/course-assistant/courses"],
  });
  const courses = courseData?.courses ?? [];
  const activeId = selectedId ?? courses[0]?.id ?? null;
  const activeCourse = courses.find((c) => c.id === activeId);

  const docQueries = useQueries({
    queries: courses.map((c) => ({
      queryKey: docsKey(c.id),
      queryFn: () => fetchDocs(c.id),
      enabled: online,
      retry: false,
    })),
  });
  const docsByCourse = useMemo(() => {
    const map = new Map<number, CourseDoc[] | undefined>();
    courses.forEach((c, i) => map.set(c.id, docQueries[i]?.data));
    return map;
  }, [courses, docQueries]);
  const activeIndex = courses.findIndex((c) => c.id === activeId);
  const activeQuery = activeIndex >= 0 ? docQueries[activeIndex] : undefined;
  const activeDocs = activeQuery?.data ?? [];

  const totals = useMemo(() => {
    let files = 0;
    let chunks = 0;
    let empty = 0;
    docsByCourse.forEach((docs) => {
      if (!docs) return;
      files += docs.length;
      chunks += docs.reduce((n, d) => n + d.chunks, 0);
      if (!docs.length) empty += 1;
    });
    return { files, chunks, empty };
  }, [docsByCourse]);

  const visibleCourses = courses.filter((c) => c.title.toLowerCase().includes(search.trim().toLowerCase()));

  const uploadFile = async (file: File) => {
    if (!activeCourse || uploading) return;
    const problem = fileProblem(file);
    if (problem) {
      toast({ title: "Can't add this file", description: problem, variant: "destructive" });
      return;
    }
    setUploading(file.name);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/course-assistant/courses/${activeCourse.id}/documents`, {
        method: "POST",
        body: form,
        credentials: "include",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "The upload failed.");
      toast({
        title: body.already_indexed ? "Already added" : "Material added",
        description: body.already_indexed
          ? `${body.source} was already in ${activeCourse.title}.`
          : `${body.source} is ready: ${ASSISTANT} can now answer from it.`,
      });
      await queryClient.invalidateQueries({ queryKey: docsKey(activeCourse.id) });
    } catch (error: any) {
      toast({ title: "Upload failed", description: error?.message || "Please try again.", variant: "destructive" });
    } finally {
      setUploading(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const deleteMutation = useMutation({
    mutationFn: async (doc: CourseDoc) => {
      const q = new URLSearchParams({ source: doc.source });
      await apiRequest("DELETE", `/api/course-assistant/courses/${activeId}/documents?${q}`);
      return doc;
    },
    onSuccess: (doc) => {
      toast({ title: "Material removed", description: `${doc.source} was removed from ${activeCourse?.title}.` });
      queryClient.invalidateQueries({ queryKey: docsKey(activeId as number) });
      setToDelete(null);
    },
    onError: (error: Error) => {
      toast({
        title: "Could not remove it",
        description: error.message.replace(/^\d{3}:\s*/, ""),
        variant: "destructive",
      });
    },
  });

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadFile(file);
  };

  const canUpload = online && !!activeCourse && !uploading;

  return (
    <DashboardLayout>
      <div className="dsh res cmt">
        <header className="res-head page-band">
          <div>
            <div className="res-crumb">
              <MobileMenuButton />
              <span className="k">Academics / Course materials</span>
            </div>
            <h1 className="res-title">
              Course materials
            </h1>
          </div>
          <div className="cmt-status">
            <CopilotBot size={40} thinking={!!uploading} />
            <div>
              <b>{ASSISTANT}</b>
              <span className={cn("cmt-live", !online && "off")}>
                <i aria-hidden /> {online ? "Online" : "Offline"}
              </span>
            </div>
          </div>
          <FactLine
            items={[
              online ? [totals.files, totals.files === 1 ? "file" : "files"] : null,
              [courses.length, courses.length === 1 ? "course" : "courses"],
              online ? [totals.empty, "without any material"] : null,
            ]}
          />
        </header>

        {!online ? (
          <div className="cmt-alert">
            <WifiOff size={18} aria-hidden />
            <p>
              <b>{ASSISTANT} is offline.</b> Students can't ask it questions and you can't add files until it is back.
              Refresh this page to check again.
            </p>
          </div>
        ) : null}

        <div className="cmt-grid">
          <aside className="dsh-card cmt-courses">
            <div className="cmt-card-head">
              <h2>
                Pick a course
              </h2>
            </div>
            <label className="res-search cmt-search">
              <Search strokeWidth={2} aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search courses..."
                aria-label="Search courses"
              />
            </label>
            {coursesLoading ? (
              <div className="cmt-skel" />
            ) : visibleCourses.length ? (
              <ul className="cmt-course-list">
                {visibleCourses.map((c) => {
                  const docs = docsByCourse.get(c.id);
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        className={cn(c.id === activeId && "on")}
                        onClick={() => {
                          setSelectedId(c.id);
                          // One-column layout: the files panel is below the list, so bring it into view.
                          if (window.matchMedia("(max-width: 980px)").matches) {
                            requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
                          }
                        }}
                        aria-pressed={c.id === activeId}
                      >
                        <span className="cmt-course-ic">
                          <BookOpen size={16} aria-hidden />
                        </span>
                        <span className="cmt-course-name">{c.title}</span>
                        {docs ? (
                          <span className={cn("res-chip", docs.length ? "lime" : "amber")}>
                            {docs.length ? `${docs.length} file${docs.length === 1 ? "" : "s"}` : "Empty"}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="cmt-muted">{courses.length ? "No course matches your search." : "Create a course first."}</p>
            )}
          </aside>

          <section ref={panelRef} className="dsh-card cmt-panel">
            {activeCourse ? (
              <>
                <div className="cmt-card-head">
                  <div>
                    <span className="k">Materials for</span>
                    <h2>{activeCourse.title}</h2>
                  </div>
                  <button
                    type="button"
                    className="dsh-btn lime"
                    onClick={() => fileInput.current?.click()}
                    disabled={!canUpload}
                  >
                    <CloudUpload size={16} strokeWidth={2.4} aria-hidden />
                    Add file
                  </button>
                </div>

                <input
                  ref={fileInput}
                  type="file"
                  accept={ACCEPT.join(",")}
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = ""; // so picking the same file again still fires onChange
                    if (file) uploadFile(file);
                  }}
                />

                <button
                  type="button"
                  className={cn("cmt-drop", dragging && "drag", uploading && "busy")}
                  onClick={() => fileInput.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (canUpload) setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={canUpload ? onDrop : (e) => e.preventDefault()}
                  disabled={!canUpload}
                >
                  {uploading ? (
                    <>
                      <Loader2 size={26} className="animate-spin" aria-hidden />
                      <b>Reading “{uploading}”…</b>
                      <small>{ASSISTANT} is learning this file. Big PDFs can take a minute — keep this page open.</small>
                    </>
                  ) : (
                    <>
                      <span className="cmt-drop-ic">
                        <CloudUpload size={24} aria-hidden />
                      </span>
                      <b>Drop a file here, or click to choose</b>
                      <small>PDF, Word (.docx), Excel or CSV · up to 25 MB · text files only (scans can't be read)</small>
                    </>
                  )}
                </button>

                <div className="cmt-list-head">
                  <span className="k">Files in this course</span>
                  <span className="cmt-muted">{activeDocs.length} total</span>
                </div>

                {activeQuery?.isLoading ? (
                  <div className="cmt-skel" />
                ) : activeQuery?.isError ? (
                  <p className="cmt-muted">Could not load the files. {online ? "Try refreshing the page." : ""}</p>
                ) : activeDocs.length ? (
                  <ul className="rpt-list cmt-files">
                    {activeDocs.map((doc) => (
                      <li key={doc.source}>
                        <span className={cn("cmt-file-ic", fileTone(doc.file_type))}>
                          <FileIcon type={doc.file_type} />
                        </span>
                        <div className="cmt-file-copy">
                          <b title={doc.source}>{doc.source}</b>
                          <small>
                            {doc.file_type.replace(/^\./, "").toUpperCase()} · {doc.chunks} passage
                            {doc.chunks === 1 ? "" : "s"}
                          </small>
                        </div>
                        <span className="res-chip lime cmt-ready">
                          <ShieldCheck size={12} aria-hidden /> Ready
                        </span>
                        <button
                          type="button"
                          className="cmt-del"
                          onClick={() => setToDelete(doc)}
                          aria-label={`Remove ${doc.source}`}
                          title="Remove file"
                          disabled={!online}
                        >
                          <Trash2 size={16} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="cmt-empty">
                    <Library size={22} aria-hidden />
                    <b>No materials yet</b>
                    <p>
                      Add notes, slides or handouts. Students asking the AI Assistant about this course will get answers
                      from them, with sources.
                    </p>
                  </div>
                )}

                <p className="cmt-tip">
                  <Sparkles size={14} aria-hidden />
                  Students only see answers from courses they're enrolled in.
                </p>
              </>
            ) : (
              <div className="cmt-empty">
                <BookOpen size={22} aria-hidden />
                <b>No course selected</b>
                <p>Create a course first, then add its materials here.</p>
              </div>
            )}
          </section>
        </div>

        <Dialog open={!!toDelete} onOpenChange={(open) => !open && !deleteMutation.isPending && setToDelete(null)}>
          <DialogContent className="max-w-md gap-0 overflow-hidden rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)] [&>button.absolute]:hidden">
            <div className="px-6 pb-2 pt-6">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-ui-rose/15 text-ui-rose">
                <Trash2 className="h-6 w-6" aria-hidden />
              </div>
              <DialogHeader className="space-y-2 text-center">
                <DialogTitle className="text-center font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.03em]">
                  Remove material
                </DialogTitle>
                <DialogDescription className="break-words text-center text-sm text-ui-dim">
                  {toDelete && `Remove ${toDelete.source} from ${activeCourse?.title}?`}
                </DialogDescription>
              </DialogHeader>
              <div className="mt-4 flex gap-2 rounded-2xl border border-ui-amber/30 bg-ui-amber/10 p-3 text-sm text-ui-amber">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>{ASSISTANT} will stop answering from this file straight away. You can upload it again later.</p>
              </div>
            </div>
            <DialogFooter className="gap-2 px-6 pb-6 pt-4 sm:gap-2">
              <button
                type="button"
                className="tex-btn ghost flex-1"
                onClick={() => setToDelete(null)}
                disabled={deleteMutation.isPending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tex-btn rose flex-1"
                onClick={() => toDelete && deleteMutation.mutate(toDelete)}
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? "Removing..." : "Remove file"}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
