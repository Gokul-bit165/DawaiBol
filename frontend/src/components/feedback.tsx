// Toasts and confirmation dialogs.
import { CheckCircle2, X } from "lucide-react";
import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from "react";
import { useI18n } from "../i18n";
import { Button } from "./ui";

const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);
  const next = useRef(0);
  const dismiss = (id: number) => setToasts((list) => list.filter((item) => item.id !== id));
  const show = useCallback((message: string) => {
    const id = next.current++;
    setToasts((list) => [...list.slice(-2), { id, message }]);
    setTimeout(() => dismiss(id), 5000);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-4 bottom-24 z-50 flex flex-col items-center gap-2 lg:right-6 lg:bottom-6 lg:left-auto lg:items-end">
        {toasts.map((toast) => (
          <div key={toast.id} className="pointer-events-auto flex animate-enter items-center gap-3 rounded-md bg-ink py-2 pr-2 pl-4 text-white shadow-overlay">
            <CheckCircle2 size={18} aria-hidden />
            <span>{toast.message}</span>
            <button type="button" aria-label={t("close")} className="rounded-sm p-1.5 hover:bg-white/15" onClick={() => dismiss(toast.id)}>
              <X size={16} aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Native modal dialog: focus is trapped and Escape cancels. */
export function ConfirmDialog({ open, title, body, confirmLabel, danger = false, onConfirm, onClose }: {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm(): void;
  onClose(): void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="confirm-title"
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg bg-surface p-6 text-ink shadow-overlay open:animate-enter">
      <h2 id="confirm-title" className="text-xl font-bold">{title}</h2>
      {body && <div className="mt-2 text-ink-2">{body}</div>}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>{t("cancel")}</Button>
        <Button variant={danger ? "danger" : "primary"} onClick={() => {
          onClose();
          onConfirm();
        }}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
