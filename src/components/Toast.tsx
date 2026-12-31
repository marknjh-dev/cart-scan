import { X } from 'lucide-react';
import { useAppState } from '../state/useAppState';

export function Toast() {
  const { toast, dismissToast } = useAppState();
  if (!toast) return null;

  return (
    <div className="toast-container" role="status" aria-live="polite">
      <div className="toast">
        <span>{toast.message}</span>
        <div className="toast-actions">
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              className="toast-action-btn"
              onClick={() => {
                toast.onAction?.();
                dismissToast();
              }}
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={dismissToast}
            style={{ color: 'inherit', opacity: 0.7 }}
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
