import { Check, ChevronDown, Lock } from "lucide-react";
import { LessonRow } from "./LessonRow";

export type PanelLesson = {
  id: number;
  title: string;
  contentType: string;
  completed: boolean;
  locked?: boolean;
};

type ModuleRowProps = {
  moduleId: number;
  index: number;
  title: string;
  open: boolean;
  current: boolean;
  complete: boolean;
  locked?: boolean;
  lessons: PanelLesson[];
  activeLessonId: number | null;
  onToggle: () => void;
  onSelectLesson: (lessonId: number) => void;
};

export function ModuleRow({
  moduleId,
  index,
  title,
  open,
  current,
  complete,
  locked,
  lessons,
  activeLessonId,
  onToggle,
  onSelectLesson,
}: ModuleRowProps) {
  if (locked) {
    return (
      <article className="scp-mod locked" data-module={moduleId} id={`scp-mod-${moduleId}`}>
        <div className="scp-mod-btn">
          <span className="scp-num">{index}</span>
          <span className="scp-mod-title">{title}</span>
          <Lock className="scp-lock" strokeWidth={2} aria-hidden />
          <span className="sr-only">Locked</span>
        </div>
      </article>
    );
  }
  return (
    <article className={current ? "scp-mod on" : "scp-mod"} data-module={moduleId} id={`scp-mod-${moduleId}`}>
      <button
        type="button"
        className="scp-mod-btn"
        aria-expanded={open}
        aria-current={current ? "true" : undefined}
        onClick={onToggle}
      >
        <span className="scp-num">{index}</span>
        <span className="scp-mod-title">{title}</span>
        {complete ? <Check className="scp-check" strokeWidth={2.4} aria-hidden /> : null}
        <ChevronDown className="scp-turn" strokeWidth={2} aria-hidden />
      </button>
      {/* Always there, so it can slide open and shut */}
      <div className={open ? "scp-fold open" : "scp-fold"}>
        <div>
          <div className="scp-lessons">
            {lessons.length === 0 ? (
              <p className="scp-empty">No lessons yet</p>
            ) : (
              lessons.map((lesson) => (
                <LessonRow
                  key={lesson.id}
                  title={lesson.title}
                  contentType={lesson.contentType || "text"}
                  current={lesson.id === activeLessonId}
                  complete={lesson.completed}
                  locked={lesson.locked}
                  onSelect={() => onSelectLesson(lesson.id)}
                />
              ))
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
