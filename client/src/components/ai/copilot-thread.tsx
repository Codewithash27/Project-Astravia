import { ASSISTANT } from "@shared/brand";
import { useState } from "react";
import { Link } from "wouter";
import { ChevronDown, Copy, Library, Quote } from "lucide-react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";
import { useToast } from "@/hooks/use-toast";
import type { Message, Source } from "@/hooks/use-copilot";
import { cn } from "@/lib/utils";
import { CopilotBot as Orb } from "./copilot-bot";

// Markdown renderers: dark code blocks with a copy button.
const mdComponents = {
  // Links to our own pages stay in the app, so the conversation isn't lost.
  a: ({ href = "", children }: any) =>
    href.startsWith("/") ? (
      <Link href={href}>{children}</Link>
    ) : (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ),
  code: ({ inline, className, children, ...props }: any) => {
    const match = /language-(\w+)/.exec(className || "");
    return !inline && match ? (
      <div className="aia-code">
        <div className="aia-code-bar">
          <span>{match[1]}</span>
          <button type="button" onClick={() => navigator.clipboard.writeText(String(children).replace(/\n$/, ""))}>
            <Copy size={12} aria-hidden /> Copy
          </button>
        </div>
        <pre>
          <code className={className} {...props}>
            {children}
          </code>
        </pre>
      </div>
    ) : (
      <code className="aia-inline" {...props}>
        {children}
      </code>
    );
  },
};

function Sources({ sources }: { sources: Source[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const active = sources.find((s) => s.n === open);
  return (
    <div className="aia-src">
      <span className="aia-src-k">
        <Library size={12} aria-hidden /> Sources
      </span>
      <div className="aia-src-list">
        {sources.map((s) => (
          <button
            key={s.n}
            type="button"
            className={cn("aia-src-chip", open === s.n && "on")}
            onClick={() => setOpen(open === s.n ? null : s.n)}
            aria-expanded={open === s.n}
            title={[s.source, s.location].filter(Boolean).join(" · ")}
          >
            <b>{s.n}</b>
            <span>{s.source}</span>
            {s.location && s.location !== s.source ? <small>{s.location.replace(s.source, "").replace(/^[\s·,:-]+/, "")}</small> : null}
            <ChevronDown size={12} aria-hidden />
          </button>
        ))}
      </div>
      {active?.excerpt ? (
        <blockquote className="aia-src-x">
          <Quote size={13} aria-hidden />
          <p>{active.excerpt}…</p>
          {active.course ? <cite>{active.course}</cite> : null}
        </blockquote>
      ) : null}
    </div>
  );
}

const time = (d: Date) => new Date(d).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/** The messages, with their sources, and a placeholder while an answer is on its way. */
export function CopilotThread({ messages, busy }: { messages: Message[]; busy: boolean }) {
  const { toast } = useToast();
  const handleCopy = (message: Message) => {
    navigator.clipboard
      .writeText(message.content)
      .then(() => toast({ title: "Copied to clipboard", description: "The answer has been copied." }))
      .catch(() => toast({ title: "Copy failed", description: "Could not copy to clipboard.", variant: "destructive" }));
  };

  return (
    <>
      {messages.map((message, index) => {
        const bot = message.role === "assistant";
        return (
          <div key={index} className={cn("aia-msg", bot ? "bot" : "me", message.failed && "failed")}>
            {bot ? <Orb size={30} className="aia-msg-orb" /> : null}
            <div className="aia-bubble">
              <div className="aia-meta">
                <span>{bot ? ASSISTANT : "You"}</span>
                <span>·</span>
                <span>{time(message.timestamp)}</span>
                {bot && !message.failed ? (
                  <button
                    type="button"
                    className="aia-copy"
                    onClick={() => handleCopy(message)}
                    title="Copy answer"
                    aria-label="Copy answer"
                  >
                    <Copy size={13} aria-hidden />
                  </button>
                ) : null}
              </div>
              <div className="aia-md">
                <ReactMarkdown rehypePlugins={[rehypeHighlight]} components={mdComponents}>
                  {message.content}
                </ReactMarkdown>
              </div>
              {bot && message.sources?.length ? <Sources sources={message.sources} /> : null}
              {bot && message.found === false && !message.failed ? (
                <p className="aia-note">
                  Not in the course materials yet. Try other words, pick a different course, or ask your trainer
                  to upload notes on it.
                </p>
              ) : null}
            </div>
          </div>
        );
      })}

      {busy ? (
        <div className="aia-msg bot">
          <Orb size={30} thinking className="aia-msg-orb" />
          <div className="aia-bubble aia-typing">
            <div className="aia-meta">
              <span className="aia-shimmer-text">Reading your course materials</span>
            </div>
            <span className="aia-line" style={{ width: "92%" }} />
            <span className="aia-line" style={{ width: "78%", animationDelay: "120ms" }} />
            <span className="aia-line" style={{ width: "54%", animationDelay: "240ms" }} />
          </div>
        </div>
      ) : null}
    </>
  );
}
