import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import type { Allowance } from "@/components/ai/questions-left";
import { apiRequest, queryClient } from "@/lib/queryClient";

/*
 * One conversation with the study copilot, shared by the chat bubble and the full page, so it carries on
 * when the student moves between them. The browser only talks to this LMS server (/api/course-assistant/*),
 * which checks which courses the user may use and forwards the question to AshGPT.
 */

export interface Source {
  n: number;
  source: string;
  course?: string | null;
  location?: string | null;
  excerpt?: string;
}

export interface Message {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  sources?: Source[];
  found?: boolean;
  failed?: boolean;
}

interface AskResponse {
  answer: string;
  found: boolean;
  cited?: number[];
  sources?: Source[];
}

export interface AssistantCourse {
  id: number;
  title: string;
}

/** Only the passages the answer actually cites ([1], [2]...), or all of them if it cites none. */
function citedSources(data: AskResponse): Source[] {
  const all = data.sources ?? [];
  const cited = new Set(data.cited ?? []);
  const picked = cited.size ? all.filter((s) => cited.has(s.n)) : all;
  return picked.length ? picked : all;
}

function useCopilotState() {
  const { user } = useAuth();
  const userId = user?.id;
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [courseId, setCourseId] = useState<number | null>(null);
  // Goes up when the conversation is thrown away, so a late answer can't land in the next one.
  const talk = useRef(0);

  const clear = useCallback(() => {
    talk.current += 1;
    setMessages([]);
    setBusy(false);
  }, []);

  useEffect(() => {
    clear();
    setCourseId(null);
  }, [userId, clear]);

  const ask = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || busy) return;
      const mine = talk.current;
      const history = messages.filter((m) => !m.failed).map(({ role, content }) => ({ role, content }));
      const add = (m: Omit<Message, "timestamp">) => {
        if (talk.current === mine) setMessages((prev) => [...prev, { ...m, timestamp: new Date() }]);
      };
      add({ role: "user", content: question });
      setBusy(true);
      try {
        const res = await apiRequest("POST", "/api/course-assistant/ask", { question, courseId: courseId ?? undefined, history, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
        const data = (await res.json()) as AskResponse;
        add({ role: "assistant", content: data.answer, found: data.found, sources: citedSources(data) });
        apiRequest("POST", "/api/ai/log", courseId ? { courseId } : {}).catch(() => {});
      } catch (error) {
        const reason = error instanceof Error ? error.message.replace(/^\d{3}:\s*/, "") : "";
        add({ role: "assistant", content: reason || "The assistant could not answer right now.", failed: true });
      } finally {
        if (talk.current === mine) setBusy(false);
        queryClient.invalidateQueries({ queryKey: ["/api/course-assistant/courses"] }); // questions left today
      }
    },
    [busy, courseId, messages],
  );

  return useMemo(() => ({ messages, busy, ask, clear, courseId, setCourseId }), [messages, busy, ask, clear, courseId]);
}

const CopilotContext = createContext<ReturnType<typeof useCopilotState> | null>(null);

export function CopilotProvider({ children }: { children: ReactNode }) {
  return <CopilotContext.Provider value={useCopilotState()}>{children}</CopilotContext.Provider>;
}

/** The conversation, plus what the student may ask about. `watching` = the chat is on screen, so check it's online. */
export function useCopilot(watching = true) {
  const chat = useContext(CopilotContext);
  if (!chat) throw new Error("useCopilot needs CopilotProvider");
  const { data: status } = useQuery<{ online: boolean }>({
    queryKey: ["/api/course-assistant/status"],
    refetchInterval: 30_000,
    enabled: watching,
  });
  const { data } = useQuery<{ canManage: boolean; courses: AssistantCourse[]; allowance: Allowance | null }>({
    queryKey: ["/api/course-assistant/courses"],
    enabled: watching,
  });
  const courses = data?.courses ?? [];
  return {
    ...chat,
    courses,
    loaded: !!data,
    /** Questions left today on the student's plan; null for staff. */
    allowance: data?.allowance ?? null,
    online: status?.online !== false,
  };
}
