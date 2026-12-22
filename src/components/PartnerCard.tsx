import React from 'react';
import { Link } from 'react-router-dom';
import type { SkillMatch } from '../types/skillswap';
import { AvatarBadge } from './AvatarBadge';
import { StatusIndicator } from './StatusIndicator';

interface PartnerCardProps {
  partner: SkillMatch;
  onRequestSession: (partner: SkillMatch) => void;
  onRate: (partner: SkillMatch) => void;
  onReport: (partner: SkillMatch) => void;
  onBlock: (partner: SkillMatch) => void;
}

export const PartnerCard: React.FC<PartnerCardProps> = ({
  partner,
  onRequestSession,
  onRate,
  onReport,
  onBlock,
}) => {
  const hasRatings = partner.reviewCount > 0;
  const starText = hasRatings
    ? '★'.repeat(Math.round(partner.rating)) + '☆'.repeat(5 - Math.round(partner.rating))
    : '';

  return (
    <article className="ss-card h-100 d-flex flex-column">
      <div className="d-flex justify-content-between align-items-start gap-2 mb-3">
        <div className="d-flex gap-3 align-items-center">
          <AvatarBadge name={partner.name} tone={partner.mutual ? 'teal' : 'brand'} />
          <div>
            <h3 className="h6 fw-bold mb-0 d-flex align-items-center gap-1">
              <span>{partner.name}</span>
              {partner.emailVerified && (
                <i className="bi bi-patch-check-fill text-primary small" title="Email verified" aria-label="Verified" />
              )}
            </h3>
            <div className="d-flex flex-wrap align-items-center gap-2 small">
              {hasRatings ? (
                <span className="text-warning" aria-label={`Rated ${partner.rating} out of 5 from ${partner.reviewCount} reviews`}>
                  {starText}{' '}
                  <span className="text-dark fw-semibold ss-mono">{partner.rating}</span>{' '}
                  <span className="text-muted">({partner.reviewCount})</span>
                </span>
              ) : (
                <span className="text-muted">No ratings yet</span>
              )}
              {partner.privacy.showOnlineStatus && <StatusIndicator status={partner.availabilityStatus} />}
            </div>
          </div>
        </div>
        <div className="text-end">
          <div className={`ss-mono fw-bold ${partner.mutual ? 'text-success' : 'text-primary'}`}>
            {partner.score}%
          </div>
          <div className="small text-muted">{partner.mutual ? 'Mutual' : partner.score > 0 ? 'Match' : 'Member'}</div>
        </div>
      </div>

      {partner.privacy.showBio && partner.bio && (
        <p className="small text-secondary mb-2">{partner.bio}</p>
      )}

      <div className="small mb-1">
        <strong>Teaches:</strong>{' '}
        {partner.teach.length
          ? partner.teach.map((s) => `${s.name} (${s.level})`).join(', ')
          : 'Not added yet'}
      </div>
      <div className="small mb-3">
        <strong>Wants:</strong>{' '}
        {partner.learn.length ? partner.learn.map((s) => s.name).join(', ') : 'Open to skills'}
      </div>

      <div className="ss-meter mb-3" aria-hidden="true">
        <div
          className={`ss-meter-fill ${partner.mutual ? 'teal' : ''}`}
          style={{ width: `${partner.score}%` }}
        />
      </div>

      <div className="mt-auto d-flex gap-2">
        <button
          type="button"
          className="btn-ss-primary btn-sm flex-grow-1"
          onClick={() => onRequestSession(partner)}
        >
          Request Session
        </button>
        <button
          type="button"
          className="btn-ss-outline btn-sm"
          onClick={() => onRate(partner)}
          aria-label={`Rate ${partner.name}`}
          title="Rate your experience"
        >
          <i className="bi bi-star" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn-ss-outline btn-sm"
          onClick={() => onReport(partner)}
          aria-label={`Report ${partner.name}`}
          title="Report user"
        >
          <i className="bi bi-flag" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn-ss-outline btn-sm"
          onClick={() => onBlock(partner)}
          aria-label={`Block ${partner.name}`}
          title="Block user"
        >
          <i className="bi bi-slash-circle" aria-hidden="true" />
        </button>
        <Link
          to={`/messages?with=${partner.id}`}
          className="btn-ss-outline btn-sm"
          aria-label={`Message ${partner.name}`}
          title="Open chat"
        >
          <i className="bi bi-chat-dots" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
};
