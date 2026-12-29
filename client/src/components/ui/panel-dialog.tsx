import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type PanelDialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  /** Text of the main button, and what it does. */
  action: string;
  onAction: () => void;
  busy: boolean;
  error?: string | null;
  danger?: boolean;
  /** Fields. Without them this is a plain "are you sure" question. */
  children?: ReactNode;
};

/** The dark dialog used for short forms and for confirming a delete. */
export function PanelDialog({ open, onClose, title, description, action, onAction, busy, error, danger, children }: PanelDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-lg gap-0 overflow-y-auto rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)] [&>button.absolute]:hidden">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAction();
          }}
        >
          <DialogHeader className="space-y-1 px-6 pb-2 pt-6 text-left">
            <DialogTitle className="font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.03em]">{title}</DialogTitle>
            <DialogDescription className="text-sm text-ui-dim">{description}</DialogDescription>
          </DialogHeader>
          {children || error ? (
            <div className="pkg-form">
              {children}
              {error ? (
                <div className="pkg-error" role="alert">
                  <TriangleAlert size={16} aria-hidden /> {error}
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="flex gap-2 px-6 pb-6 pt-4">
            <button type="button" className="tex-btn ghost flex-1" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className={`tex-btn flex-1 ${danger ? "rose" : "lime"}`} disabled={busy}>
              {busy ? "Please wait..." : action}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
