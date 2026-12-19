import React from 'react';
import { Link } from 'react-router-dom';
import type { EnrichedSession, SessionStatus } from '../types/skillswap';
import { AvatarBadge } from './AvatarBadge';

interface SessionCardProps {
  session: EnrichedSession;
  onUpdateStatus: (id: number, status: SessionStatus) => void;
  onReschedule: (session: EnrichedSession) => void;
  onCancel: (session: EnrichedSession) => void;
  onReview: (session: EnrichedSession) => void;
}

export const SessionCard: React.FC<SessionCardProps> = ({
  session,
  onUpdateStatus,
  onReschedule,
  onCancel,
  onReview,
}) => {
  return (
    <article className="ss-card mb-3">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
        <div className="d-flex gap-3 align-items-start">
          <AvatarBadge name={session.partner.name} />
          <div>
            <div>
              <strong>{session.skill}</strong>
              <span className="text-muted mx-2" aria-hidden="true">·</span>
              <span className="small fw-semibold text-capitalize">{session.status}</span>
            </div>
            <div className="small text-secondary">
              {session.role === 'teach' ? 'You teach' : 'You learn from'}{' '}
              <strong>{session.partner.name}</strong>
              <span className="mx-1" aria-hidden="true">·</span>
              <span className="ss-mono">
                {session.date} {session.time} ({session.durationMins || 60}m)
              </span>
            </div>
            {session.notes && <div className="small text-muted mt-1">Notes: {session.notes}</div>}
            {session.cancelReason && (
              <div className="small text-danger mt-1">Reason: {session.cancelReason}</div>
            )}
          </div>
        </div>

        <div className="d-flex flex-wrap gap-2">
          {session.canAct && (
            <>
              <button
                type="button"
                className="btn btn-sm btn-success"
                onClick={() => onUpdateStatus(session.id, 'accepted')}
              >
                Accept
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-danger"
                onClick={() => onUpdateStatus(session.id, 'rejected')}
              >
                Decline
              </button>
            </>
          )}

          {session.status === 'accepted' && (
            <>
              <button
                type="button"
                className="btn-ss-primary btn-sm"
                onClick={() => onUpdateStatus(session.id, 'completed')}
              >
                Mark Completed
              </button>
              <button
                type="button"
                className="btn-ss-outline btn-sm"
                onClick={() => onReschedule(session)}
              >
                Reschedule
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-danger"
                onClick={() => onCancel(session)}
              >
                Cancel
              </button>
              <Link
                to={`/messages?with=${session.partner.id}`}
                className="btn btn-sm btn-light border"
                aria-label={`Chat with ${session.partner.name}`}
              >
                <i className="bi bi-chat-dots" aria-hidden="true" />
              </Link>
            </>
          )}

          {session.status === 'completed' && !session.reviewed && (
            <button
              type="button"
              className="btn btn-sm btn-warning fw-semibold"
              onClick={() => onReview(session)}
            >
              Leave Review
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
