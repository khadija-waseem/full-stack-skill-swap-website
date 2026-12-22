import React from 'react';
import { Link } from 'react-router-dom';
import { AvatarBadge } from '../components/AvatarBadge';
import { StatCard } from '../components/StatCard';
import { StatusIndicator } from '../components/StatusIndicator';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

export const DashboardPage: React.FC = () => {
  const { currentUser, sessions, matches, goals, notifications } = useSkillSwap();
  useDocumentTitle('Dashboard');

  if (!currentUser) return null;

  const upcoming = sessions.filter((s) => s.status === 'accepted' || s.status === 'pending');
  const completedCount = sessions.filter((s) => s.status === 'completed').length;

  return (
    <div className="py-2">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h1 className="h2 fw-bold mb-1">Hello, {currentUser.name}</h1>
          <div className="small text-muted d-flex flex-wrap gap-2 align-items-center">
            <StatusIndicator status={currentUser.availabilityStatus} />
            <span aria-hidden="true">·</span>
            <span>
              {currentUser.emailVerified ? 'Verified Account' : 'Email verification pending'}
            </span>
          </div>
        </div>
        <div className="d-flex flex-wrap gap-2">
          {!currentUser.emailVerified && (
            <Link to="/profile" className="btn btn-outline-warning btn-sm fw-semibold">
              Verify Email
            </Link>
          )}
          <Link to="/calendar" className="btn-ss-outline btn-sm">
            Calendar
          </Link>
          <Link to="/matches" className="btn-ss-primary btn-sm">
            Find Partners
          </Link>
        </div>
      </div>

      <section className="ss-grid-4 mb-4" aria-label="Workspace metrics">
        <StatCard
          label="Virtual Credits"
          value={currentUser.credits}
          linkTo="/credits"
          linkText="Credit ledger"
          tone="brand"
        />
        <StatCard
          label="Upcoming Sessions"
          value={upcoming.length}
          linkTo="/sessions"
          linkText="Manage schedule"
        />
        <StatCard
          label="Completed Lessons"
          value={completedCount}
          linkTo="/progress"
          linkText="Progress & goals"
          tone="success"
        />
        <StatCard
          label="Partner Rating"
          value={currentUser.reviewCount > 0 ? `${currentUser.rating}/5` : '—'}
          sublabel={
            currentUser.reviewCount > 0
              ? `From ${currentUser.reviewCount} ${currentUser.reviewCount === 1 ? 'review' : 'reviews'}`
              : 'No ratings yet'
          }
        />
      </section>

      <div className="row g-4">
        <div className="col-lg-7">
          <section className="ss-card mb-4" aria-labelledby="upcoming-heading">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h2 id="upcoming-heading" className="h5 fw-bold mb-0">
                Upcoming &amp; Pending Sessions
              </h2>
              <Link to="/sessions" className="small">
                View all
              </Link>
            </div>
            {upcoming.length ? (
              upcoming.slice(0, 4).map((s) => (
                <div key={s.id} className="d-flex align-items-center gap-3 py-2 border-top">
                  <AvatarBadge name={s.partner.name} />
                  <div className="flex-grow-1">
                    <strong>{s.skill}</strong>
                    <div className="small text-muted">
                      {s.role === 'teach' ? 'Teaching' : 'Learning from'} {s.partner.name}{' '}
                      <span aria-hidden="true">·</span>{' '}
                      <span className="ss-mono">
                        {s.date} {s.time}
                      </span>
                    </div>
                  </div>
                  <span className="small fw-semibold text-capitalize">{s.status}</span>
                </div>
              ))
            ) : (
              <p className="text-muted small mb-0">No upcoming sessions scheduled.</p>
            )}
          </section>

          <section className="ss-card" aria-labelledby="goals-heading">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h2 id="goals-heading" className="h5 fw-bold mb-0">
                Active Learning Goals
              </h2>
              <Link to="/progress" className="small">
                Manage
              </Link>
            </div>
            {goals.length ? (
              goals.slice(0, 3).map((g) => {
                const pct = Math.min(100, Math.round((g.completedSessions / g.targetSessions) * 100));
                return (
                  <div key={g.id} className="py-2 border-top">
                    <div className="d-flex justify-content-between small mb-1">
                      <strong>{g.skill}</strong>
                      <span className="ss-mono">
                        {g.completedSessions}/{g.targetSessions} ({pct}%)
                      </span>
                    </div>
                    <div className="ss-meter">
                      <div className="ss-meter-fill teal" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-muted small mb-0">No active goals yet.</p>
            )}
          </section>
        </div>

        <div className="col-lg-5">
          <section className="ss-card mb-4" aria-labelledby="matches-heading">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h2 id="matches-heading" className="h5 fw-bold mb-0">
                Recommended Partners
              </h2>
              <Link to="/matches" className="small">
                Explore
              </Link>
            </div>
            {matches.length ? (
              matches.slice(0, 3).map((m) => (
                <div key={m.id} className="d-flex align-items-center gap-3 py-2 border-top">
                  <AvatarBadge name={m.name} tone={m.mutual ? 'teal' : 'brand'} />
                  <div className="flex-grow-1">
                    <strong>{m.name}</strong>
                    <div className="small text-muted">Teaches {m.theyTeach}</div>
                  </div>
                  <span className="ss-mono fw-bold text-success small">{m.score}%</span>
                </div>
              ))
            ) : (
              <p className="small text-muted mb-0">Add skills to view partner matches.</p>
            )}
          </section>

          <section className="ss-card" aria-labelledby="alerts-heading">
            <h2 id="alerts-heading" className="h5 fw-bold mb-2">
              Recent Alerts
            </h2>
            {notifications.length ? (
              notifications.slice(0, 3).map((n) => (
                <div key={n.id} className="py-2 border-top small">
                  <strong>{n.title}</strong>
                  <div className="text-muted">{n.message}</div>
                </div>
              ))
            ) : (
              <p className="small text-muted mb-0">No alerts.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
