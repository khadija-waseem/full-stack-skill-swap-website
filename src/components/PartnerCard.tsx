import React from 'react';
import { Link } from 'react-router-dom';
import type { SkillMatch } from '../types/skillswap';
import { AvatarBadge } from './AvatarBadge';
import { StarRatingDisplay } from './StarRatingDisplay';
import { StatusIndicator } from './StatusIndicator';

interface PartnerCardProps {
  partner: SkillMatch;
  myRating?: number | null;
  onRequestSession: (partner: SkillMatch) => void;
  onRate: (partner: SkillMatch) => void;
  onReport: (partner: SkillMatch) => void;
  onBlock: (partner: SkillMatch) => void;
}

export const PartnerCard: React.FC<PartnerCardProps> = ({
  partner,
  myRating = null,
  onRequestSession,
  onRate,
  onReport,
  onBlock,
}) => {
  const hasRatings = partner.reviewCount > 0;

  return (
    <article className="ss-card h-100 d-flex flex-column">
      <div className="d-flex justify-content-between align-items-start gap-2 mb-3">
        <div className="d-flex gap-3 align-items-center min-w-0 flex-grow-1">
          <AvatarBadge name={partner.name} tone={partner.mutual ? 'teal' : 'brand'} />
          <div className="min-w-0">
            <h3 className="h6 fw-bold mb-0 d-flex align-items-center gap-1 min-w-0">
              <span className="text-truncate">{partner.name}</span>
              {partner.emailVerified && (
                <i className="bi bi-patch-check-fill text-primary small flex-shrink-0" title="Email verified" aria-label="Verified" />
              )}
            </h3>
            <div className="d-flex flex-wrap align-items-center gap-2 small">
              {hasRatings ? (
                <span className="d-inline-flex align-items-center gap-1">
                  <StarRatingDisplay rating={partner.rating} />
                  <span className="text-dark fw-semibold ss-mono">{partner.rating}</span>
                  <span className="text-muted">({partner.reviewCount})</span>
                </span>
              ) : (
                <span className="text-muted">No ratings yet</span>
              )}
              {partner.privacy.showOnlineStatus && <StatusIndicator status={partner.availabilityStatus} />}
            </div>
            {myRating !== null && myRating >= 1 && (
              <div className="small text-muted">
                Your rating: <span className="fw-semibold text-dark ss-mono">{myRating}/5</span>
              </div>
            )}
          </div>
        </div>
        <div className="text-end flex-shrink-0">
          <div className={`ss-mono fw-bold ${partner.mutual ? 'text-success' : 'text-primary'}`}>
            {partner.score}%
          </div>
          <div className="small text-muted">{partner.mutual ? 'Mutual' : partner.score > 0 ? 'Match' : 'Member'}</div>
        </div>
      </div>

      {partner.privacy.showBio && partner.bio && (
        <p className="small text-secondary mb-2 text-break">{partner.bio}</p>
      )}

      <div className="small mb-1 text-break">
        <strong>Teaches:</strong>{' '}
        {partner.teach.length
          ? partner.teach.map((s) => `${s.name} (${s.level})`).join(', ')
          : 'Not added yet'}
      </div>
      <div className="small mb-3 text-break">
        <strong>Wants:</strong>{' '}
        {partner.learn.length ? partner.learn.map((s) => s.name).join(', ') : 'Open to skills'}
      </div>

      <div className="ss-meter mb-3" aria-hidden="true">
        <div
          className={`ss-meter-fill ${partner.mutual ? 'teal' : ''}`}
          style={{ width: `${partner.score}%` }}
        />
      </div>

      <div className="mt-auto d-flex flex-column gap-2">
        <button
          type="button"
          className="btn-ss-primary btn-sm w-100"
          onClick={() => onRequestSession(partner)}
        >
          Request Session
        </button>
        <div className="ss-partner-icon-bar">
          <Link
            to={`/messages?with=${partner.id}`}
            className="btn-ss-icon"
            aria-label={`Message ${partner.name}`}
            title="Open chat"
          >
            <i className="bi bi-chat-dots" aria-hidden="true" />
          </Link>
          <button
            type="button"
            className="btn-ss-icon"
            onClick={() => onRate(partner)}
            aria-label={`Rate ${partner.name}`}
            title="Rate your experience"
          >
            <i className="bi bi-star" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn-ss-icon danger"
            onClick={() => onReport(partner)}
            aria-label={`Report ${partner.name}`}
            title="Report user"
          >
            <i className="bi bi-flag" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn-ss-icon danger"
            onClick={() => onBlock(partner)}
            aria-label={`Block ${partner.name}`}
            title="Block user"
          >
            <i className="bi bi-slash-circle" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
};
