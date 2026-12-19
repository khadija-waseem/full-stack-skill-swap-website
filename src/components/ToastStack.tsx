import React from 'react';
import type { ToastItem } from '../types/skillswap';

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  if (!toasts.length) return null;

  return (
    <div
      className="position-fixed bottom-0 end-0 p-3 d-flex flex-column gap-2"
      style={{ zIndex: 1100 }}
      aria-live="polite"
    >
      {toasts.map((t) => {
        const bgClass =
          t.tone === 'success'
            ? 'text-bg-success'
            : t.tone === 'danger'
            ? 'text-bg-danger'
            : t.tone === 'info'
            ? 'text-bg-primary'
            : 'text-bg-dark';

        return (
          <div key={t.id} className={`toast show align-items-center ${bgClass} border-0 shadow`} role="status">
            <div className="d-flex align-items-center">
              <div className="toast-body small">{t.message}</div>
              <button
                type="button"
                className="btn-close btn-close-white me-2 m-auto"
                onClick={() => onDismiss(t.id)}
                aria-label="Dismiss notification"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
