import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const ToastContext = createContext(null);

// const toast = useToast();
// toast('Task deleted', { action: { label: 'Undo', onClick: restore } });
// toast.error('Something went wrong');
// eslint-disable-next-line react/only-export-components
export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (message, { tone = 'default', action, duration = action ? 6000 : 3500 } = {}) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone, action }]);
      setTimeout(() => dismiss(id), duration);
      return id;
    },
    [dismiss]
  );

  const api = useMemo(
    () =>
      Object.assign((message, options) => show(message, options), {
        error: (message) => show(message, { tone: 'error', duration: 6000 }),
        success: (message) => show(message, { tone: 'success' }),
      }),
    [show]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* aria-live makes screen readers announce new messages */}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`}>
            <span>{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  t.action.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
