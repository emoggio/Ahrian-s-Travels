import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';

export interface ToastMsg {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

export function Toast({ toast, onDone, bottom }: { toast: ToastMsg | null; onDone: () => void; bottom: number }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDone, toast.action ? 6000 : 2600);
    return () => clearTimeout(t);
  }, [toast, onDone]);
  return (
    <div className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4" style={{ bottom }} aria-live="polite">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
            className="pointer-events-auto flex min-h-11 max-w-sm items-center gap-3 rounded-md bg-ink py-1.5 pl-4 pr-1.5 text-sm text-paper shadow-float"
          >
            <span className="py-1">{toast.text}</span>
            {toast.action && (
              <button
                className="h-8 rounded-sm px-3 font-medium text-paper underline-offset-2 hover:bg-paper/10"
                onClick={() => {
                  toast.action!.run();
                  onDone();
                }}
              >
                {toast.action.label}
              </button>
            )}
            {!toast.action && <span className="w-2.5" />}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
