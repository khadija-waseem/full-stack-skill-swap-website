import React, { useEffect, useRef, useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { ModalDialog } from '../components/ModalDialog';
import { PartnerCard } from '../components/PartnerCard';
import { SegmentedFilter } from '../components/SegmentedFilter';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDebouncedValue, useDocumentTitle } from '../hooks/useSkillSwapHooks';
import type { SkillMatch } from '../types/skillswap';

type MatchFilter = 'all' | 'mutual' | 'credit' | 'online';

export const MatchesPage: React.FC = () => {
  const { currentUser, matches, requestSession, openRatingPrompt, reportUser, blockUser, addToast } = useSkillSwap();
  useDocumentTitle('Smart Skill Matches');

  const [filter, setFilter] = useState<MatchFilter>('all');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 180);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Modal state for session request & reporting
  const [requestTarget, setRequestTarget] = useState<SkillMatch | null>(null);
  const [reqDate, setReqDate] = useState('');
  const [reqTime, setReqTime] = useState('18:30');
  const [reqNotes, setReqNotes] = useState('');
  const [reqError, setReqError] = useState('');

  const [reportTarget, setReportTarget] = useState<SkillMatch | null>(null);
  const [reportReason, setReportReason] = useState('Inappropriate Behavior');
  const [reportDetails, setReportDetails] = useState('');

  useEffect(() => {
    const onSlash = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onSlash);
    return () => window.removeEventListener('keydown', onSlash);
  }, []);

  const q = debouncedQuery.toLowerCase().trim();
  const filtered = matches.filter((m) => {
    if (filter === 'mutual' && !m.mutual) return false;
    if (filter === 'credit' && m.mutual) return false;
    if (filter === 'online' && (!m.privacy.showOnlineStatus || m.availabilityStatus !== 'online')) {
      return false;
    }
    if (q) {
      const hay = [m.name, ...m.teach.map((s) => s.name), ...m.learn.map((s) => s.name)]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleOpenRequest = (partner: SkillMatch) => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    setReqDate(tomorrow.toISOString().slice(0, 10));
    setReqTime('18:30');
    setReqNotes('');
    setReqError('');
    setRequestTarget(partner);
  };

  const handleConfirmRequest = async () => {
    if (!requestTarget) return;
    try {
      await requestSession({
        partnerId: requestTarget.id,
        skill: requestTarget.theyTeach || requestTarget.teach[0]?.name || 'Skill Session',
        date: reqDate,
        time: reqTime,
        notes: reqNotes,
        exchangeMode: requestTarget.mutual ? 'mutual' : 'credit',
      });
      setRequestTarget(null);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Unable to send request.');
    }
  };

  const handleConfirmReport = () => {
    if (!reportTarget) return;
    void reportUser(reportTarget.id, reportReason, reportDetails);
    setReportTarget(null);
    setReportDetails('');
  };

  return (
    <div className="py-2">
      <div className="d-flex flex-wrap justify-content-between align-items-end gap-3 mb-4">
        <div>
          <h1 className="h2 fw-bold mb-1">Smart Skill Matches &amp; Community</h1>
          <p className="text-muted mb-0">
            Real registered members only. Mutual swaps are ranked first, and online status reflects
            live presence on SkillSwap.
          </p>
        </div>

        <SegmentedFilter<MatchFilter>
          ariaLabel="Filter skill matches"
          value={filter}
          onChange={setFilter}
          options={[
            { key: 'all', label: 'All' },
            { key: 'mutual', label: 'Mutual' },
            { key: 'credit', label: 'Credit' },
            { key: 'online', label: 'Online' },
          ]}
        />
      </div>

      <div className="mb-4">
        <label htmlFor="matchSearchInput" className="visually-hidden">
          Filter partners by skill or name
        </label>
        <input
          ref={searchInputRef}
          id="matchSearchInput"
          type="search"
          className="form-control"
          style={{ maxWidth: '380px' }}
          placeholder="Filter by skill or member name (press / to focus)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {filtered.length ? (
        <div className="ss-grid-3">
          {filtered.map((partner) => {
            const myLatestReview = currentUser
              ? [...partner.reviews]
                  .filter((r) => r.from === currentUser.id)
                  .sort((a, b) => b.id - a.id)[0]
              : undefined;
            return (
              <PartnerCard
                key={partner.id}
                partner={partner}
                myRating={myLatestReview ? myLatestReview.stars : null}
                onRequestSession={handleOpenRequest}
              onRate={(p) =>
                openRatingPrompt({
                  targetUserId: p.id,
                  targetName: p.name,
                  sessionId: null,
                  contextLabel: `your experience with ${p.name}`,
                })
              }
              onReport={(p) => {
                setReportTarget(p);
                setReportReason('Inappropriate Behavior');
                setReportDetails('');
              }}
              onBlock={(p) => {
                void blockUser(p.id);
                addToast(`${p.name} has been blocked.`);
              }}
            />
            );
          })}
        </div>
      ) : (
        <EmptyState
          title={
            matches.length === 0
              ? 'No other members have joined yet'
              : 'No members matched your filter'
          }
          description={
            matches.length === 0
              ? 'Share your live website link so real people can create accounts and appear here automatically.'
              : 'Try clearing your search or switching filters to view all registered members.'
          }
          actionLabel="Manage My Skills"
          actionTo="/skills"
        />
      )}

      <ModalDialog
        isOpen={Boolean(requestTarget)}
        title={requestTarget ? `Request Session with ${requestTarget.name}` : ''}
        onClose={() => setRequestTarget(null)}
        onConfirm={() => void handleConfirmRequest()}
        confirmLabel="Send Request"
      >
        {requestTarget && (
          <div className="d-grid gap-3">
            <div className="small text-muted">
              Skill: <strong>{requestTarget.theyTeach || 'Skill Session'}</strong>{' '}
              <span aria-hidden="true">·</span>{' '}
              <span>{requestTarget.mutual ? 'Mutual Swap' : '1 Credit'}</span>
            </div>
            {reqError && (
              <div className="alert alert-danger small mb-0" role="alert">
                {reqError}
              </div>
            )}
            <div>
              <label htmlFor="reqDate" className="form-label small fw-semibold">
                Session Date
              </label>
              <input
                id="reqDate"
                type="date"
                className="form-control"
                value={reqDate}
                onChange={(e) => setReqDate(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="reqTime" className="form-label small fw-semibold">
                Start Time
              </label>
              <input
                id="reqTime"
                type="time"
                className="form-control"
                value={reqTime}
                onChange={(e) => setReqTime(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="reqNotes" className="form-label small fw-semibold">
                Agenda Notes (Optional)
              </label>
              <textarea
                id="reqNotes"
                className="form-control"
                rows={2}
                value={reqNotes}
                onChange={(e) => setReqNotes(e.target.value)}
                placeholder="Topics you want to cover..."
              />
            </div>
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        isOpen={Boolean(reportTarget)}
        title={reportTarget ? `Report ${reportTarget.name}` : ''}
        onClose={() => setReportTarget(null)}
        onConfirm={handleConfirmReport}
        confirmLabel="Submit Report"
      >
        <div className="d-grid gap-3">
          <div>
            <label htmlFor="rpReason" className="form-label small fw-semibold">
              Reason
            </label>
            <select
              id="rpReason"
              className="form-select"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
            >
              <option>Inappropriate Behavior</option>
              <option>Missed Scheduled Session</option>
              <option>Sharing Prohibited Contact Info</option>
            </select>
          </div>
          <div>
            <label htmlFor="rpDetails" className="form-label small fw-semibold">
              Details
            </label>
            <textarea
              id="rpDetails"
              className="form-control"
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Describe what happened..."
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
