import { useEffect, useRef, type ReactNode } from 'react';

/** Generic right-side drawer shell, reused for municipality stats, cluster
 * details, and persistence details — one slide-over instead of three. */
export function DetailDrawer({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      if (document.activeElement === document.body && previous instanceof HTMLElement && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <aside aria-label={title} onKeyDown={(event) => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
    }} className="ui-panel absolute right-3 bottom-3 left-3 z-[1000] max-h-[48%] overflow-y-auto overscroll-contain sm:top-3 sm:right-14 sm:bottom-auto sm:left-auto sm:max-h-[calc(100%-1.5rem)] sm:w-80">
      <div className="sticky top-0 flex items-start justify-between gap-2 border-b border-divider bg-paper px-4 py-3">
        <div>
          <h2 className="font-bold text-slate-900">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        <button
          ref={closeButton}
          type="button"
          onClick={onClose}
          className="ui-button min-h-8 w-8 p-0 text-lg leading-none"
          aria-label="Close map details"
        >
          ×
        </button>
      </div>
      <div className="space-y-4 p-4 text-sm">{children}</div>
    </aside>
  );
}
