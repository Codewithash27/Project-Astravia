import { ASSISTANT } from "@shared/brand";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation } from "wouter";
import { ArrowRight, ArrowUp, Eraser, Maximize2, WifiOff, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useCopilot } from "@/hooks/use-copilot";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { CopilotBot } from "./copilot-bot";
import { CopilotRobot } from "./copilot-robot-view";
import { CopilotThread } from "./copilot-thread";
import { QuestionsLeft } from "./questions-left";

const MET_KEY = "astra.met";

/** No help during a quiz or an exam, and the full page has its own chat. */
const HIDDEN = /^\/student\/(dashboard$|ai-assistant|quiz\/|take-exam\/)/;

/** The robot at the bottom of every student page. Opens a small chat that shares its conversation with the full page. */
export function CopilotBubble() {
  const { user } = useAuth();
  const [location] = useLocation();
  const show = user?.role === "student" && !user.mustChangePassword && location.startsWith("/student/") && !HIDDEN.test(location);
  return show ? <Bubble key={user.id} location={location} /> : null;
}

function Bubble({ location }: { location: string }) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  // The chat stays a moment after closing, so it can slide away.
  const [leaving, setLeaving] = useState(false);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      setLeaving(false);
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    setLeaving(true);
    const timer = setTimeout(() => setLeaving(false), 240);
    return () => clearTimeout(timer);
  }, [open]);
  const [text, setText] = useState("");
  const [hello, setHello] = useState(false);
  const { messages, busy, ask, clear, courseId, setCourseId, courses, loaded, allowance, online } = useCopilot(open);
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const seen = useRef(messages.length);

  const pageCourse = Number(/^\/student\/my-courses\/(\d+)/.exec(location)?.[1]) || null;
  const topic = courses.find((c) => c.id === courseId)?.title;
  const canAsk = loaded && courses.length > 0;
  const ready = online;

  // Room at the end of each page, so the robot never sits on the last row.
  useEffect(() => {
    document.body.classList.add("has-cpb");
    return () => document.body.classList.remove("has-cpb");
  }, []);

  // Says what it is once, the first time this browser meets it.
  useEffect(() => {
    try {
      if (localStorage.getItem(MET_KEY)) return;
      localStorage.setItem(MET_KEY, "1");
    } catch {
      return;
    }
    setHello(true);
    const timer = setTimeout(() => setHello(false), 9000);
    return () => clearTimeout(timer);
  }, []);

  // Ask about the course on screen, unless a conversation is already going.
  const pageCourseOpen = courses.some((c) => c.id === pageCourse);
  useEffect(() => {
    if (open && pageCourseOpen && messages.length === 0) setCourseId(pageCourse);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pageCourse, pageCourseOpen]);

  // On a phone the chat covers the page, so a link out of it should show where it led.
  useEffect(() => {
    if (isMobile) setOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);

  useEffect(() => {
    if (!open) return;
    seen.current = messages.length;
    const el = scroller.current;
    el?.scrollTo({ top: messages.length ? el.scrollHeight : 0 });
  }, [open, messages, busy]);
  const waiting = !open && messages.length > seen.current && messages[messages.length - 1]?.role === "assistant";

  useEffect(() => {
    if (!open) return;
    // No keyboard popping up on touch screens until the student taps the box.
    if (canAsk && !window.matchMedia("(pointer: coarse)").matches) input.current?.focus();
    else panel.current?.focus();
  }, [open, canAsk]);

  const close = () => {
    setOpen(false);
    launcher.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) {
      e.stopPropagation();
      close();
    }
  };
  const send = (question: string) => {
    if (!question.trim() || busy || !ready) return;
    setText("");
    if (input.current) input.current.style.height = "";
    ask(question);
  };

  const about = topic ? `"${topic}"` : "my courses";
  const starters = [
    { label: "Explain the main idea simply", prompt: `Explain the main idea of ${about} in simple words, with one example.` },
    { label: "Quiz me with 3 questions", prompt: `Ask me 3 quick questions on ${about}, with the answers at the end.` },
    { label: "Is an exam open for me?", prompt: "Which exams are open for me?" },
    { label: "How far have I got?", prompt: "How far have I got?" },
  ];
  const label = waiting ? "Your answer is ready" : hello ? "Stuck? Ask me about your course" : null;

  return (
    <div className={cn("cpb", open && "open", loaded && !canAsk && "short")} onKeyDown={onKeyDown}>
      <button
        ref={launcher}
        type="button"
        className="cpb-robot"
        onClick={() => {
          setHello(false);
          if (open) close();
          else setOpen(true);
        }}
        // The robot floats over the page, so the wheel would stop here; pass it on.
        onWheel={(e) => document.querySelector("main")?.scrollBy({ top: e.deltaY * (e.deltaMode === 1 ? 16 : 1) })}
        aria-expanded={open}
        tabIndex={open ? -1 : undefined}
        aria-label={open ? `Close ${ASSISTANT}` : `Ask ${ASSISTANT}`}
      >
        <CopilotRobot form="head" mood={busy ? "thinking" : "idle"} />
      </button>
      {!open ? (
        <span className={cn("cpb-label", label && "on")} role={waiting ? "status" : undefined}>
          {label ?? `Ask ${ASSISTANT}`}
        </span>
      ) : null}

      {open || leaving ? (
        <div ref={panel} className={cn("cpb-panel", !open && "leaving")} aria-hidden={!open} role="dialog" aria-label={ASSISTANT} tabIndex={-1}>
          <header className="cpb-head">
            <CopilotBot size={48} thinking={busy} />
            <div>
              <strong>{ASSISTANT}</strong>
              {courses.length ? (
                <select value={courseId ?? 0} onChange={(e) => setCourseId(Number(e.target.value) || null)} aria-label="Which course to ask about">
                  <option value="0">All my courses</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            {messages.length ? (
              <button type="button" className="aia-icon-btn" onClick={clear} disabled={busy} title="New conversation" aria-label="New conversation">
                <Eraser size={16} aria-hidden />
              </button>
            ) : null}
            <Link href="/student/ai-assistant" className="aia-icon-btn" title="Open full page" aria-label="Open full page">
              <Maximize2 size={15} aria-hidden />
            </Link>
            <button type="button" className="aia-icon-btn" onClick={close} title="Close" aria-label="Close">
              <X size={18} aria-hidden />
            </button>
          </header>

          <div ref={scroller} className="cpb-scroll">
            {loaded && !canAsk ? (
              <div className="cpb-empty">
                <h2>No courses yet</h2>
                <p>Once you're in a course, you can ask about it here.</p>
              </div>
            ) : canAsk && !messages.length ? (
              <div className="cpb-empty">
                <h2>What are you stuck on?</h2>
                <p>Ask about your course materials, or about your own exams, marks and progress.</p>
                <ul className="cpb-starters">
                  {starters.map((s) => (
                    <li key={s.label}>
                      <button type="button" onClick={() => send(s.prompt)} disabled={!ready}>
                        {s.label}
                        <ArrowRight size={15} aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="aia-thread" aria-live="polite">
                <CopilotThread messages={messages} busy={busy} />
              </div>
            )}
          </div>

          {canAsk ? (
            <div className="cpb-dock">
              {!ready ? (
                <p className="cpb-off">
                  <WifiOff size={13} aria-hidden /> Offline right now. Please try again in a little while.
                </p>
              ) : null}
              {allowance ? <QuestionsLeft {...allowance} onMore={() => setOpen(false)} /> : null}
              <div className="cpb-ask">
                <textarea
                  ref={input}
                  rows={1}
                  value={text}
                  maxLength={2000}
                  placeholder="Ask a question"
                  aria-label="Your question"
                  onChange={(e) => {
                    setText(e.target.value);
                    e.target.style.height = "";
                    if (e.target.value) e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      send(text);
                    }
                  }}
                />
                <button type="button" className="aia-send" onClick={() => send(text)} disabled={busy || !ready || !text.trim()} aria-label="Send">
                  <ArrowUp size={18} strokeWidth={2.5} aria-hidden />
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
