import React, { useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { ModalDialog } from '../components/ModalDialog';
import { SegmentedFilter } from '../components/SegmentedFilter';
import { SessionCard } from '../components/SessionCard';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';
import type { EnrichedSession } from '../types/skillswap';

type SessFilter = 'all' | 'pending' | 'accepted' | 'completed' | 'cancelled';

export const SessionsPage: React.FC = () => {
  const { sessions, updateSessionStatus, rescheduleSession, cancelSession, addReview } =
    useSkillSwap();
  useDocumentTitle('Session Management');

  const [filter, setFilter] = useState<SessFilter>('all');

  const [reschedTarget, setReschedTarget] = useState<EnrichedSession | null>(null);
  const [rsDate, setRsDate] = useState('');
  const [rsTime, setRsTime] = useState('');
  const [rsNote, setRsNote] = useState('');

  const [cancelTarget, setCancelTarget] = useState<EnrichedSession | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [reviewTarget, setReviewTarget] = useState<EnrichedSession | null>(null);
  const [stars, setStars] = useState(5);
  const [reviewText, setReviewText] = useState('');

  const filtered = [...sessions].reverse().filter((s) => {
    if (filter === 'all') return true;
    if (filter === 'cancelled') return s.status === 'cancelled' || s.status === 'rejected';
    return s.status === filter;
  });

  return (
    <div className="py-2">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h1 className="h2 fw-bold mb-1">Session Management</h1>
          <p className="text-muted mb-0">
            Accept, reschedule, cancel, complete, and review your skill sessions.
          </p>
        </div>

        <SegmentedFilter<SessFilter>
          ariaLabel="Filter sessions by status"
          value={filter}
          onChange={setFilter}
          options={[
            { key: 'all', label: 'All' },
            { key: 'pending', label: 'Pending' },
            { key: 'accepted', label: 'Confirmed' },
            { key: 'completed', label: 'Completed' },
            { key: 'cancelled', label: 'Cancelled' },
          ]}
        />
      </div>

      {filtered.length ? (
        filtered.map((s) => (
          <SessionCard
            key={s.id}
            session={s}
            onUpdateStatus={updateSessionStatus}
            onReschedule={(sess) => {
              setReschedTarget(sess);
              setRsDate(sess.date);
              setRsTime(sess.time);
              setRsNote(sess.notes || '');
            }}
            onCancel={(sess) => {
              setCancelTarget(sess);
              setCancelReason('');
            }}
            onReview={(sess) => {
              setReviewTarget(sess);
              setStars(5);
              setReviewText('');
            }}
          />
        ))
      ) : (
        <EmptyState
          title="No sessions found"
          description="Explore matched partners to schedule your next learning session."
          actionLabel="Find a Partner"
          actionTo="/matches"
        />
      )}

      <ModalDialog
        isOpen={Boolean(reschedTarget)}
        title="Reschedule Session"
        onClose={() => setReschedTarget(null)}
        onConfirm={() => {
          if (reschedTarget) {
            rescheduleSession(reschedTarget.id, rsDate, rsTime, rsNote);
            setReschedTarget(null);
          }
        }}
        confirmLabel="Confirm Reschedule"
      >
        <div className="d-grid gap-3">
          <div>
            <label htmlFor="rsDate" className="form-label small fw-semibold">
              New Date
            </label>
            <input
              id="rsDate"
              type="date"
              className="form-control"
              value={rsDate}
              onChange={(e) => setRsDate(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="rsTime" className="form-label small fw-semibold">
              New Time
            </label>
            <input
              id="rsTime"
              type="time"
              className="form-control"
              value={rsTime}
              onChange={(e) => setRsTime(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="rsNote" className="form-label small fw-semibold">
              Updated Agenda Note
            </label>
            <textarea
              id="rsNote"
              className="form-control"
              rows={2}
              value={rsNote}
              onChange={(e) => setRsNote(e.target.value)}
            />
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        isOpen={Boolean(cancelTarget)}
        title="Cancel Session"
        onClose={() => setCancelTarget(null)}
        onConfirm={() => {
          if (cancelTarget) {
            cancelSession(cancelTarget.id, cancelReason);
            setCancelTarget(null);
          }
        }}
        confirmLabel="Cancel Session"
      >
        <div>
          <label htmlFor="cancelReason" className="form-label small fw-semibold">
            Reason for cancellation
          </label>
          <textarea
            id="cancelReason"
            className="form-control"
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Let your partner know why..."
          />
        </div>
      </ModalDialog>

      <ModalDialog
        isOpen={Boolean(reviewTarget)}
        title={reviewTarget ? `Rate ${reviewTarget.partner.name}` : 'Rate Partner'}
        onClose={() => setReviewTarget(null)}
        onConfirm={() => {
          if (reviewTarget) {
            addReview(reviewTarget.id, stars, reviewText);
            setReviewTarget(null);
          }
        }}
        confirmLabel="Submit Review"
      >
        <div className="d-grid gap-3">
          <div>
            <label htmlFor="rtStars" className="form-label small fw-semibold">
              Rating
            </label>
            <select
              id="rtStars"
              className="form-select"
              value={stars}
              onChange={(e) => setStars(Number(e.target.value))}
            >
              <option value={5}>5 Stars — Excellent</option>
              <option value={4}>4 Stars — Good</option>
              <option value={3}>3 Stars — Okay</option>
              <option value={2}>2 Stars — Poor</option>
              <option value={1}>1 Star — Unsatisfactory</option>
            </select>
          </div>
          <div>
            <label htmlFor="rtText" className="form-label small fw-semibold">
              Feedback
            </label>
            <textarea
              id="rtText"
              className="form-control"
              rows={3}
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              placeholder="Share constructive feedback..."
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
