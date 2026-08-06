import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';

export type ShowcaseToastVariant = 'success' | 'error' | 'warning';

export type ShowcaseToastItem = {
  id: number;
  variant: ShowcaseToastVariant;
  title: string;
  message?: string;
};

type ShowcaseToastInput = {
  variant?: ShowcaseToastVariant;
  title: string;
  message?: string;
};

type ShowcaseToastContextValue = {
  toast: (input: ShowcaseToastInput) => void;
};

const ShowcaseToastContext = createContext<ShowcaseToastContextValue | null>(null);

const TOAST_DURATION_MS = 4000;

export function ShowcaseToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ShowcaseToastItem[]>([]);

  const toast = useCallback((input: ShowcaseToastInput) => {
    const id = Date.now();
    const item: ShowcaseToastItem = {
      id,
      variant: input.variant ?? 'success',
      title: input.title,
      message: input.message,
    };

    setItems((current) => [...current, item]);
    window.setTimeout(() => {
      setItems((current) => current.filter((entry) => entry.id !== id));
    }, TOAST_DURATION_MS);
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ShowcaseToastContext.Provider value={value}>
      {children}
      <div className="ref-toast-host" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.div
              key={item.id}
              className={`ref-toast ref-toast-${item.variant}`}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            >
              <strong>{item.title}</strong>
              {item.message ? <span>{item.message}</span> : null}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ShowcaseToastContext.Provider>
  );
}

export function useShowcaseToast() {
  const context = useContext(ShowcaseToastContext);
  if (!context) {
    throw new Error('useShowcaseToast must be used within ShowcaseToastProvider');
  }
  return context;
}
