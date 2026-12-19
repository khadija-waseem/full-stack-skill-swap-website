import React from 'react';
import { Link } from 'react-router-dom';

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  linkTo?: string;
  linkText?: string;
  tone?: 'brand' | 'success' | 'danger' | 'neutral';
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  sublabel,
  linkTo,
  linkText,
  tone = 'neutral',
}) => {
  const valueClass =
    tone === 'brand'
      ? 'text-primary'
      : tone === 'success'
      ? 'text-success'
      : tone === 'danger'
      ? 'text-danger'
      : 'text-dark';

  return (
    <article className="ss-card h-100 d-flex flex-column justify-content-between">
      <div>
        <div className="small text-muted">{label}</div>
        <div className={`fs-2 fw-bold ss-mono ${valueClass}`}>{value}</div>
      </div>
      {linkTo && linkText ? (
        <Link to={linkTo} className="small text-decoration-none mt-1 fw-medium">
          {linkText}
        </Link>
      ) : sublabel ? (
        <div className="small text-muted mt-1">{sublabel}</div>
      ) : null}
    </article>
  );
};
