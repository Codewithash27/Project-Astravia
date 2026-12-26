import { ASSISTANT } from "@shared/brand";
import { useState, useRef, useEffect } from "react";
import {
  Loader2, ArrowUp, ArrowDown, Eraser, Sparkles, Lightbulb, ListChecks, FileText,
  BookOpen, Library, ShieldCheck, WifiOff,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useCopilot } from "@/hooks/use-copilot";
import { cn } from "@/lib/utils";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { CopilotBot as Orb } from "./copilot-bot";
import { CopilotRobot } from "./copilot-robot-view";
import { CopilotThread } from "./copilot-thread";
import { QuestionsLeft } from "./questions-left";

/*
 * Study copilot = the AshGPT RAG service. The browser only talks to this LMS
 * server (/api/course-assistant/*), which checks which courses the user may
 * use and forwards the question to AshGPT. Answers come from the course
 * materials admins upload, with the sources they were taken from.
 */

const TIPS = [
  "Answers come only from your course materials, so ask about what you're studying.",
  "Pick one course to keep answers focused on it.",
  "Follow up: \"explain simpler\", \"give an example\", \"quiz me on this\".",
];

export function AIChatInterface() {
  const { user } = useAuth();
  const { toast } = useToast();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const [inputValue, setInputValue] = useState("");
  const [showScrollButton, setShowScrollButton] = useState(false);

  const { messages, busy, ask, clear, courseId, setCourseId, courses, allowance, online } = useCopilot();

  useEffect(() => {
    if (messagesEndRef.current && messages.length > 0) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
    setShowScrollButton(false);
  }, [messages, busy]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = container;
      setShowScrollButton(scrollHeight - scrollTop - clientHeight > 100);
    };
    container.addEventListener("scroll", handleScroll);
    return () => container.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    setShowScrollButton(false);
  };

  const handleClearChat = () => {
    clear();
    setInputValue("");
    toast({ title: "New conversation", description: "Your chat history has been cleared." });
  };

  const handleSendMessage = (override?: string) => {
    const question = (override ?? inputValue).trim();
    if (!question || busy) return;
    setInputValue("");
    ask(question);
  };

  const isFresh = messages.length === 0 && !busy;
  const activeCourse = courses.find((c) => c.id === courseId);
  const topic = activeCourse?.title;
  const scopeLabel = topic || (courses.length ? "All my courses" : "No courses yet");
  const firstName = user?.firstName || "there";
  const about = topic ? `"${topic}"` : "my courses";

  const suggestions = [
    { icon: Lightbulb, title: "Explain simply", prompt: `Explain the main idea of ${about} in simple words, with one example.` },
    { icon: FileText, title: "Summarise", prompt: `Summarise the key points of ${about} as short bullet points.` },
    { icon: ListChecks, title: "Quiz me", prompt: `Ask me 3 quick questions on ${about}, with the answers at the end.` },
    { icon: BookOpen, title: "Key terms", prompt: `List the important terms in ${about} and what each one means.` },
  ];

  const autoGrow = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (!el.value) return; // empty: let CSS decide, the placeholder must not stretch it
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  };

  useEffect(() => {
    if (!inputValue) autoGrow();
  }, [inputValue]);

  return (
    <div className="aia">
      <aside className="aia-rail">
        <div className="aia-brand">
          <Orb size={46} thinking={busy} />
          <div>
            <strong>
              {ASSISTANT}
            </strong>
            <small className={cn(!online && "off")}>
              <span className="aia-dot" /> {!online ? "Offline" : busy ? "Thinking…" : "Online"}
            </small>
          </div>
        </div>

        <section className="aia-sec">
          <span className="k">Ask about</span>
          <div className="aia-ctx">
            <button type="button" className={cn(courseId === null && "on")} onClick={() => setCourseId(null)}>
              <Sparkles size={14} aria-hidden />
              All my courses
            </button>
            {courses.map((course) => (
              <button
                key={course.id}
                type="button"
                className={cn(courseId === course.id && "on")}
                onClick={() => setCourseId(course.id)}
                title={course.title}
              >
                <BookOpen size={14} aria-hidden />
                <span>{course.title}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="aia-sec">
          <span className="k">How it works</span>
          <div className="aia-how">
            <p>
              <Library size={15} aria-hidden />
              <span>
                <b>From your materials</b>
                <small>Reads the notes and files of your courses</small>
              </span>
            </p>
            <p>
              <ShieldCheck size={15} aria-hidden />
              <span>
                <b>Shows its sources</b>
                <small>Tap a source to see the exact passage</small>
              </span>
            </p>
          </div>
        </section>

        <section className="aia-sec aia-tips">
          <span className="k">Tips</span>
          <ul>
            {TIPS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>

        <button type="button" className="aia-clear" onClick={handleClearChat} disabled={messages.length === 0 || busy}>
          <Eraser size={15} aria-hidden />
          New conversation
        </button>
      </aside>

      <section className="aia-stage">
        <header className="aia-top">
          <MobileMenuButton />
          <Orb size={26} thinking={busy} className="aia-top-orb" />
          <div className="aia-top-title">
            <strong>
              {ASSISTANT}
            </strong>
            <span className="aia-pill">
              {topic ? <BookOpen size={12} aria-hidden /> : <Sparkles size={12} aria-hidden />}
              {scopeLabel}
            </span>
          </div>
          <select
            className="aia-ctx-select"
            value={courseId ?? 0}
            onChange={(e) => setCourseId(Number(e.target.value) || null)}
            aria-label="Which course to ask about"
          >
            <option value="0">All my courses</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="aia-icon-btn aia-top-clear"
            onClick={handleClearChat}
            disabled={messages.length === 0 || busy}
            title="New conversation"
            aria-label="New conversation"
          >
            <Eraser size={16} aria-hidden />
          </button>
        </header>

        <div ref={messagesContainerRef} className="aia-scroll">
          {isFresh ? (
            <div className="aia-hero">
              <div className="aia-intro">
                <CopilotRobot form="full" size={136} mood={inputValue ? "open" : "idle"} />
                <div>
                  <p className="aia-hello">Hey {firstName},</p>
                  <h1>What shall we learn today?</h1>
                  <p className="aia-sub">
                    {topic
                      ? `I'll answer from the "${topic}" materials. Ask anything, or start with one of these.`
                      : "I answer from your course materials and show my sources. Start with one of these."}
                  </p>
                </div>
              </div>
              <div className="aia-cards">
                {suggestions.map((sug, i) => {
                  const Icon = sug.icon;
                  return (
                    <button
                      key={sug.title}
                      type="button"
                      className="aia-card"
                      style={{ animationDelay: `${120 + i * 70}ms` }}
                      onClick={() => handleSendMessage(sug.prompt)}
                      disabled={!online}
                    >
                      <span className="aia-card-ic">
                        <Icon size={17} aria-hidden />
                      </span>
                      <b>{sug.title}</b>
                      <small>{sug.prompt}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="aia-thread">
              <CopilotThread messages={messages} busy={busy} />
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {showScrollButton ? (
          <button type="button" className="aia-down" onClick={scrollToBottom} aria-label="Back to latest">
            <ArrowDown size={16} aria-hidden />
          </button>
        ) : null}

        <div className="aia-dock">
          {!online ? (
            <div className="aia-badge off">
              <WifiOff size={13} aria-hidden />
              The copilot is offline right now. Please try again in a little while.
            </div>
          ) : null}
          <div className={cn("aia-composer", busy && "busy")}>
            <textarea
              ref={textareaRef}
              rows={1}
              placeholder={topic ? `Ask about ${topic}…` : "Ask about your courses…"}
              value={inputValue}
              onChange={(e) => {
                setInputValue(e.target.value);
                autoGrow();
              }}
              maxLength={2000}
              disabled={busy}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
            />
            <button
              type="button"
              className="aia-send"
              onClick={() => handleSendMessage()}
              disabled={busy || !inputValue.trim()}
              aria-label="Send message"
            >
              {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <ArrowUp size={19} strokeWidth={2.5} aria-hidden />}
            </button>
          </div>
          {allowance ? <QuestionsLeft {...allowance} /> : null}
          <p className="aia-foot">
            <kbd>Enter</kbd> to send · <kbd>Shift</kbd>+<kbd>Enter</kbd> new line · Answers come from your course materials —
            check the sources.
          </p>
        </div>
      </section>
    </div>
  );
}
