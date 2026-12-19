import React from 'react';
import { Link } from 'react-router-dom';

interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
}) => (
  <div className="ss-card text-center py-5">
    <h3 className="h5 fw-bold mb-2">{title}</h3>
    {description && <p className="text-muted small mb-3">{description}</p>}
    {actionLabel && actionTo && (
      <Link to={actionTo} className="btn-ss-primary">
        {actionLabel}
      </Link>
    )}
    {actionLabel && onAction && !actionTo && (
      <button type="button" className="btn-ss-primary" onClick={onAction}>
        {actionLabel}
      </button>
    )}
  </div>
);
