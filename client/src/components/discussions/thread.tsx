import { useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Trash2 } from "lucide-react";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { Person } from "@/components/dashboard/person";
import { PageNote } from "@/components/dashboard/page-parts";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { PanelDialog } from "@/components/ui/panel-dialog";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { when } from "@/lib/when";

type Author = { id: number | null; name: string; photo: string | null; teacher: boolean };
type ThreadData = {
  id: number;
  courseId: number;
  title: string;
  body: string;
  answerId: number | null;
  createdAt: string;
  courseTitle: string;
  author: Author;
  replies: { id: number; body: string; createdAt: string; author: Author }[];
};

function By({ author, at }: { author: Author; at: string }) {
  return (
    <p className="frm-by">
      <b>{author.name}</b>
      {author.teacher ? <span>Teacher</span> : null}
      <time dateTime={at}>{when(at)}</time>
    </p>
  );
}

/** One question with its replies. Give it a key per question, so each starts with an empty reply box. */
export function Thread({ id }: { id: number }) {
  const [, go] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const url = `/api/forum/${id}`;
  const { data: t, error, refetch } = useQuery<ThreadData>({ queryKey: [url], staleTime: 0, refetchInterval: 30_000 });
  const [reply, setReply] = useState("");
  /** The question itself, or a reply id. */
  const [removing, setRemoving] = useState<"question" | number | null>(null);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/forum/waiting"] });
    queryClient.invalidateQueries({ queryKey: ["/api/forum"], exact: true });
    return refetch();
  };
  const send = useMutation({
    mutationFn: () => apiRequest("POST", `${url}/replies`, { body: reply }),
    onSuccess: async () => {
      setReply("");
      await refresh();
    },
  });
  const mark = useMutation({
    mutationFn: (replyId: number | null) => apiRequest("POST", `${url}/answer`, { replyId }),
    onSuccess: refresh,
    onError: (e) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: (what: "question" | number) => apiRequest("DELETE", what === "question" ? url : `${url}/replies/${what}`),
    onSuccess: async (_res, what) => {
      setRemoving(null);
      if (what === "question") {
        queryClient.invalidateQueries({ queryKey: ["/api/forum/waiting"] });
        // The list first, so it cannot open the deleted question again
        await queryClient.invalidateQueries({ queryKey: ["/api/forum"], exact: true });
        go("/discussions");
      } else await refresh();
    },
  });

  const staff = user?.role !== "student";
  const mine = (a: Author) => staff || a.id === user?.id;
  const canMark = !!t && mine(t.author);

  if (error && !t) return <PageNote title="Could not open this question" text={error.message} />;
  if (!t) return <DashSkeleton />;
  return (
    <article className="frm">
      <header className="frm-top">
        <span>{t.courseTitle}</span>
        {mine(t.author) ? (
          <ActionTooltip label="Delete question">
            <button type="button" className="icon-btn" aria-label="Delete question" onClick={() => setRemoving("question")}>
              <Trash2 size={17} />
            </button>
          </ActionTooltip>
        ) : null}
      </header>
      <div className="frm-flow">
        <h2 className="desk-title">{t.title}</h2>
        <div className="frm-msg">
          <Person {...t.author} />
          <div>
            <By author={t.author} at={t.createdAt} />
            <p className="desk-text">{t.body}</p>
          </div>
        </div>
        <h3 className="frm-sub">{t.replies.length === 0 ? "No replies yet" : t.replies.length === 1 ? "1 reply" : `${t.replies.length} replies`}</h3>
        {t.replies.map((r) => {
          const answer = r.id === t.answerId;
          return (
            <div key={r.id} className={cn("frm-msg", answer && "answer")}>
              <Person {...r.author} />
              <div>
                <By author={r.author} at={r.createdAt} />
                <p className="desk-text">{r.body}</p>
                {canMark ? (
                  <button
                    type="button"
                    className={cn("frm-mark", answer && "on")}
                    aria-pressed={answer}
                    disabled={mark.isPending}
                    onClick={() => mark.mutate(answer ? null : r.id)}
                  >
                    <Check size={15} aria-hidden /> {answer ? "This is the answer" : "Mark as answer"}
                  </button>
                ) : answer ? (
                  <span className="frm-mark on">
                    <Check size={15} aria-hidden /> This is the answer
                  </span>
                ) : null}
              </div>
              {mine(r.author) ? (
                <ActionTooltip label="Delete reply">
                  <button type="button" className="icon-btn" aria-label={`Delete reply by ${r.author.name}`} onClick={() => setRemoving(r.id)}>
                    <Trash2 size={16} />
                  </button>
                </ActionTooltip>
              ) : null}
            </div>
          );
        })}
      </div>
      <form
        className="frm-write"
        onSubmit={(e) => {
          e.preventDefault();
          send.mutate();
        }}
      >
        <textarea aria-label="Your reply" placeholder={t.replies.length ? "Write a reply..." : "Be the first to reply..."} required minLength={2} maxLength={5000} rows={2} value={reply} onChange={(e) => setReply(e.target.value)} />
        <button type="submit" className="tex-btn lime" disabled={send.isPending || reply.trim().length < 2}>
          {send.isPending ? "Posting..." : "Reply"}
        </button>
        {send.error ? (
          <p className="frm-error" role="alert">
            {send.error.message}
          </p>
        ) : null}
      </form>
      <PanelDialog
        open={removing !== null}
        onClose={() => {
          remove.reset();
          setRemoving(null);
        }}
        title={removing === "question" ? "Delete question?" : "Delete reply?"}
        description={removing === "question" ? "All its replies are deleted too. This cannot be undone." : "This cannot be undone."}
        action="Delete"
        danger
        onAction={() => removing !== null && remove.mutate(removing)}
        busy={remove.isPending}
        error={remove.error?.message}
      />
    </article>
  );
}
