import { ReactNode, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { X } from 'lucide-react';

const EASE = [0.2, 0.8, 0.2, 1] as const;

export function useIsWide() {
  const q = '(min-width: 768px)';
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

interface Props {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Small line above the title. */
  eyebrow?: ReactNode;
  leading?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Modal sheets dim the map and trap attention; place details do not. */
  modal?: boolean;
  /** Desktop side: place details sit on the right, panels on the left. */
  side?: 'left' | 'right';
  label: string;
}

export function Sheet({ open, onClose, title, eyebrow, leading, children, footer, modal = true, side = 'right', label }: Props) {
  const wide = useIsWide();
  const drag = useDragControls();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.activeElement as HTMLElement | null;
    if (modal) panelRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      if (modal) prev?.focus?.({ preventScroll: true });
    };
  }, [open, onClose, modal]);

  const from = wide ? { x: side === 'right' ? 24 : -24, opacity: 0 } : { y: '100%' };
  const to = wide ? { x: 0, opacity: 1 } : { y: 0 };

  return (
    <AnimatePresence>
      {open && (
        <>
          {modal && (
            <motion.div
              key="backdrop"
              className="fixed inset-0 z-30 bg-black/25"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE }}
              onClick={onClose}
            />
          )}
          <motion.div
            key="panel"
            ref={panelRef}
            role="dialog"
            aria-modal={modal || undefined}
            aria-label={label}
            tabIndex={-1}
            className={
              wide
                ? `fixed bottom-3 top-3 z-40 flex w-[400px] flex-col overflow-hidden rounded-lg border hairline bg-surface shadow-float outline-none ${side === 'right' ? 'right-3' : 'left-3'}`
                : 'fixed inset-x-0 bottom-0 z-40 flex max-h-[88dvh] flex-col rounded-t-xl border-t hairline bg-surface shadow-sheet outline-none'
            }
            initial={from}
            animate={to}
            exit={from}
            transition={{ duration: 0.28, ease: EASE }}
            drag={wide ? false : 'y'}
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 600) onClose();
            }}
          >
            <div
              className="shrink-0 touch-none px-5 pb-3 pt-2 md:pt-5"
              onPointerDown={(e) => !wide && drag.start(e)}
            >
              {!wide && <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-ink/15" aria-hidden />}
              <div className="flex items-start gap-3">
                {leading}
                <div className="min-w-0 flex-1 pt-0.5">
                  {eyebrow && <div className="mb-0.5 truncate text-xs text-ink-2">{eyebrow}</div>}
                  <h2 className="truncate text-xl text-ink">{title}</h2>
                </div>
                <button className="icon-btn -mr-2 -mt-1" onClick={onClose} aria-label="Close">
                  <X size={18} strokeWidth={1.75} />
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
            {footer && <div className="shrink-0 border-t hairline px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>}
            {!footer && !wide && <div className="h-[env(safe-area-inset-bottom)] shrink-0" />}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
