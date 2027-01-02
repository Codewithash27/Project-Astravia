import { ASSISTANT } from "@shared/brand";
import { useState, useRef, useEffect } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowRight, ArrowUp, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useCopilot } from "@/hooks/use-copilot";
import { useStarters } from "@/hooks/use-starters";
import { getFirstName } from "@/lib/greeting";
import { cn } from "@/lib/utils";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { CopilotRobot } from "./copilot-robot-view";
import { CopilotThread } from "./copilot-thread";
import { QuestionsLeft } from "./questions-left";

/*
 * Study copilot = the AshGPT RAG service. The browser only talks to this LMS
 * server (/api/course-assistant/*), which checks which courses the user may
 * use and forwards the question to AshGPT. Answers come from the course
 * materials admins upload, with the sources they were taken from.
 */

export function AIChatInterface() {
  const { user } = useAuth();
  const { toast } = useToast();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const [inputValue, setInputValue] = useState("");
  const [showScrollButton, setShowScrollButton] = useState(false);

  const { messages, busy, ask, clear, courseId, setCourseId, courses, loaded, allowance, online } = useCopilot();

  const isFresh = messages.length === 0 && !busy;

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
  }, [isFresh]);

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

  const topic = courses.find((c) => c.id === courseId)?.title;
  const firstName = getFirstName(user?.firstName || user?.username || "there");
  const starters = useStarters(courseId);
  const noCourse = loaded && !courses.length;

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
    <div className={cn("ast", !isFresh && "talk")}>
      <CopilotRobot form="stage" mood={busy ? "thinking" : inputValue ? "open" : "idle"} className="ast-bot" />

      <div className="ast-in">
        <header className="ast-top">
          <MobileMenuButton />
          <p className={cn(!online && "off")} role="status">
            <i aria-hidden />
            {!online ? `${ASSISTANT} is offline. Please try again in a little while.` : busy ? `${ASSISTANT} is reading` : `${ASSISTANT} is online`}
          </p>
          {messages.length ? (
            <button type="button" className="ast-new" onClick={handleClearChat} disabled={busy}>
              New question
            </button>
          ) : null}
        </header>

        {isFresh ? (
          <div className="ast-hello">
            <h1>{noCourse ? "No course yet" : `Stuck on something, ${firstName}?`}</h1>
            <p>{noCourse ? "Once you’re in a course, you can ask about it here." : "Ask me. I answer from your own course and show where it came from."}</p>
            {starters.length ? (
              <ul>
                {starters.map((s) => {
                  const row = (
                    <>
                      <span>
                        {s.title}
                        <small>{s.hint}</small>
                      </span>
                      <ArrowRight size={19} aria-hidden />
                    </>
                  );
                  return (
                    <li key={s.title}>
                      {"href" in s ? (
                        <Link href={s.href}>{row}</Link>
                      ) : (
                        <button type="button" onClick={() => handleSendMessage(s.prompt)} disabled={!online}>
                          {row}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        ) : (
          <div ref={messagesContainerRef} className="ast-thread" aria-live="polite">
            <CopilotThread messages={messages} busy={busy} />
            <div ref={messagesEndRef} />
          </div>
        )}

        {showScrollButton ? (
          <button type="button" className="ast-down" onClick={scrollToBottom} aria-label="Back to latest">
            <ArrowDown size={16} aria-hidden />
          </button>
        ) : null}

        {noCourse ? null : (
          <div className="ast-ask">
            <textarea
              ref={textareaRef}
              rows={1}
              placeholder={topic ? `Ask about ${topic}` : "Ask about your courses"}
              aria-label="Your question"
              value={inputValue}
              onChange={(e) => {
                setInputValue(e.target.value);
                autoGrow();
              }}
              maxLength={2000}
              disabled={busy}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
            />
            <div>
              <select value={courseId ?? 0} onChange={(e) => setCourseId(Number(e.target.value) || null)} aria-label="Which course to ask about">
                <option value="0">All my courses</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                  </option>
                ))}
              </select>
              {allowance ? <QuestionsLeft {...allowance} /> : null}
              <button type="button" className="aia-send" onClick={() => handleSendMessage()} disabled={busy || !inputValue.trim()} aria-label="Send">
                {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <ArrowUp size={19} strokeWidth={2.5} aria-hidden />}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
