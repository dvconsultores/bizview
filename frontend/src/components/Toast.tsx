import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

type Tone = "success" | "warning";

/** Feature 069: a toast may carry one action (the previous state («Deshacer»)). */
export interface ToastAction {
  label: string;
  onClick: () => void;
}

export type ShowToast = (message: string, tone?: Tone, action?: ToastAction) => void;

const ToastContext = createContext<ShowToast>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const [tone, setTone] = useState<Tone>("success");
  const [action, setAction] = useState<ToastAction | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback<ShowToast>((m, t = "success", nextAction) => {
    setMessage(m);
    setTone(t);
    setAction(nextAction ?? null);
    window.clearTimeout(timer.current);
    // An undo needs a moment longer to be read and pressed than a plain confirmation.
    timer.current = window.setTimeout(() => {
      setMessage(null);
      setAction(null);
    }, nextAction ? 6_000 : 3_500);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 lg:bottom-6">
        {message ? (
          <div className="pointer-events-auto flex items-center rounded-xl bg-toast px-4 py-3 text-sm font-medium text-white shadow-raised">
            {/* The toast is dark in both themes, so its icons use fixed light tints. */}
            {tone === "warning"
              ? <AlertTriangle className="mr-2 h-5 w-5 shrink-0 text-amber-300" aria-hidden />
              : <CheckCircle2 className="mr-2 h-5 w-5 shrink-0 text-emerald-400" aria-hidden />}
            {message}
            {action ? (
              <button
                type="button"
                onClick={() => {
                  action.onClick();
                  setMessage(null);
                  setAction(null);
                  window.clearTimeout(timer.current);
                }}
                className="ml-3 min-h-tap shrink-0 rounded-lg px-2 text-sm font-semibold text-amber-300 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-on-primary"
              >
                {action.label}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
