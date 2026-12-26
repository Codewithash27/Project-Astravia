import { CircleAlert, CircleCheck } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        const danger = props.variant === "destructive"
        return (
          <Toast key={id} {...props}>
            <span className="tst-icon" aria-hidden>
              {danger ? <CircleAlert size={18} strokeWidth={2.2} /> : <CircleCheck size={18} strokeWidth={2.2} />}
            </span>
            <div className="tst-body">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
