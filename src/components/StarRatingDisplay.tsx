import React from 'react';

interface StarRatingDisplayProps {
  rating: number;
  size?: 'sm' | 'md';
  showValue?: boolean;
  className?: string;
}

/**
 * Renders 5 crisp stars accurately reflecting an exact integer rating (e.g. 3/5)
 * or a decimal average (using a half-star instead of rounding 3.5 up to 4 full stars).
 */
export const StarRatingDisplay: React.FC<StarRatingDisplayProps> = ({
  rating,
  size = 'sm',
  showValue = false,
  className = '',
}) => {
  const safe = Number.isFinite(rating) ? Math.min(5, Math.max(0, rating)) : 0;
  const label = `${Number.isInteger(safe) ? safe : safe.toFixed(1)} out of 5 stars`;
  const iconClass = size === 'md' ? 'fs-6' : '';

  return (
    <span
      className={`d-inline-flex align-items-center gap-1 ${className}`.trim()}
      aria-label={label}
      title={label}
    >
      <span className="d-inline-flex align-items-center" style={{ gap: '1px' }} aria-hidden="true">
        {[1, 2, 3, 4, 5].map((index) => {
          let icon = 'bi-star text-secondary opacity-50';
          if (safe >= index - 0.25) {
            icon = 'bi-star-fill text-warning';
          } else if (safe >= index - 0.75) {
            icon = 'bi-star-half text-warning';
          }
          return <i key={index} className={`bi ${icon} ${iconClass}`.trim()} />;
        })}
      </span>
      {showValue && (
        <span className="text-dark fw-semibold ss-mono small">
          {Number.isInteger(safe) ? safe : safe.toFixed(1)}/5
        </span>
      )}
    </span>
  );
};
