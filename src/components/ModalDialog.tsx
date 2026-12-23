import React, { useEffect, useRef } from 'react';
import { useEscapeKey } from '../hooks/useSkillSwapHooks';

interface ModalDialogProps {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  onConfirm?: () => void;
  confirmLabel?: string;
  confirmDisabled?: boolean;
  hideFooter?: boolean;
  children: React.ReactNode;
}

export const ModalDialog: React.FC<ModalDialogProps> = ({
  isOpen,
  title,
  onClose,
  onConfirm,
  confirmLabel = 'Confirm',
  confirmDisabled = false,
  hideFooter = false,
  children,
}) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEscapeKey(onClose, isOpen);

  useEffect(() => {
    if (isOpen) {
      closeBtnRef.current?.focus();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="ss-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ssModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ss-modal-dialog p-0">
        <div className="d-flex justify-content-between align-items-center px-4 py-3 border-bottom">
          <h2 id="ssModalTitle" className="h5 fw-bold mb-0">
            {title}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn-close"
            onClick={onClose}
            aria-label="Close modal"
          />
        </div>
        <div className="p-4">{children}</div>
        {!hideFooter && (
          <div className="d-flex justify-content-end gap-2 px-4 py-3 border-top bg-light rounded-bottom">
            <button type="button" className="btn-ss-outline" onClick={onClose} disabled={confirmDisabled}>
              Cancel
            </button>
            {onConfirm && (
              <button
                type="button"
                className="btn-ss-primary"
                onClick={onConfirm}
                disabled={confirmDisabled}
              >
                {confirmLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
