import React, { useState } from 'react';
import { GoalItem } from '../components/GoalItem';
import { ModalDialog } from '../components/ModalDialog';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';
import type { SkillLevel } from '../types/skillswap';

export const ProgressPage: React.FC = () => {
  const { currentUser, sessions, goals, addGoal, updateGoal, deleteGoal } = useSkillSwap();
  useDocumentTitle('Learning Progress & Badges');

  const [modalOpen, setModalOpen] = useState(false);
  const [skill, setSkill] = useState('');
  const [targetLevel, setTargetLevel] = useState<SkillLevel>('Intermediate');
  const [targetSessions, setTargetSessions] = useState(4);
  const [deadline, setDeadline] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [error, setError] = useState('');

  if (!currentUser) return null;

  const done = sessions.filter((s) => s.status === 'completed');
  const taughtCount = done.filter((s) => s.role === 'teach').length;

  const badges = [
    { label: 'First Lesson Completed', earned: done.length >= 1, icon: 'bi-check2-circle' },
    { label: 'Consistent Swapper (3+ lessons)', earned: done.length >= 3, icon: 'bi-fire' },
    { label: 'Dedicated Mentor (2+ taught)', earned: taughtCount >= 2, icon: 'bi-mortarboard' },
    {
      label: 'Top Rated Partner (4.5+)',
      earned: currentUser.reviewCount > 0 && currentUser.rating >= 4.5,
      icon: 'bi-star-fill',
    },
    { label: 'Verified Member', earned: currentUser.emailVerified, icon: 'bi-patch-check-fill' },
  ];

  const handleCreateGoal = () => {
    if (skill.trim().length < 2) {
      setError('Please enter a skill name.');
      return;
    }
    addGoal({ skill, targetLevel, targetSessions, deadline, notes: '' });
    setModalOpen(false);
    setSkill('');
    setError('');
  };

  return (
    <div className="py-2">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h1 className="h2 fw-bold mb-1">Learning Progress &amp; Badges</h1>
          <p className="text-muted mb-0">
            Track learning goals, completed lessons, and earned milestones.
          </p>
        </div>
        <button type="button" className="btn-ss-primary" onClick={() => setModalOpen(true)}>
          New Learning Goal
        </button>
      </div>

      <div className="row g-4">
        <div className="col-lg-7">
          <section className="ss-card mb-4" aria-labelledby="prog-goals-heading">
            <h2 id="prog-goals-heading" className="h5 fw-bold mb-3">
              Learning Goals
            </h2>
            {goals.length ? (
              goals.map((g) => (
                <GoalItem key={g.id} goal={g} onStep={updateGoal} onDelete={deleteGoal} />
              ))
            ) : (
              <p className="small text-muted mb-0">No learning goals added yet.</p>
            )}
          </section>

          <section className="ss-card" aria-labelledby="prog-done-heading">
            <h2 id="prog-done-heading" className="h5 fw-bold mb-3">
              Completed Lessons ({done.length})
            </h2>
            {done.length ? (
              done.map((s) => (
                <div key={s.id} className="d-flex justify-content-between py-2 border-top small">
                  <span>
                    <strong>{s.skill}</strong> <span aria-hidden="true">·</span> {s.partner.name}
                  </span>
                  <span className="ss-mono text-muted">{s.date}</span>
                </div>
              ))
            ) : (
              <p className="small text-muted mb-0">No completed lessons yet.</p>
            )}
          </section>
        </div>

        <div className="col-lg-5">
          <section className="ss-card" aria-labelledby="prog-badges-heading">
            <h2 id="prog-badges-heading" className="h5 fw-bold mb-3">
              Achievement Badges
            </h2>
            {badges.map((b) => (
              <div
                key={b.label}
                className={`p-3 border rounded-3 d-flex justify-content-between align-items-center mb-2 ${
                  b.earned ? '' : 'bg-light opacity-75'
                }`}
              >
                <div>
                  <i className={`bi ${b.icon} me-2 text-warning`} aria-hidden="true" />
                  <strong className="small">{b.label}</strong>
                </div>
                <span className={`small fw-semibold ${b.earned ? 'text-success' : 'text-muted'}`}>
                  {b.earned ? 'Earned' : 'Locked'}
                </span>
              </div>
            ))}
          </section>
        </div>
      </div>

      <ModalDialog
        isOpen={modalOpen}
        title="New Learning Goal"
        onClose={() => setModalOpen(false)}
        onConfirm={handleCreateGoal}
        confirmLabel="Create Goal"
      >
        <div className="d-grid gap-3">
          {error && (
            <div className="alert alert-danger small mb-0" role="alert">
              {error}
            </div>
          )}
          <div>
            <label htmlFor="goalSkill" className="form-label small fw-semibold">
              Skill Name
            </label>
            <input
              id="goalSkill"
              type="text"
              className="form-control"
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              placeholder="e.g. UI/UX Design"
            />
          </div>
          <div>
            <label htmlFor="goalLvl" className="form-label small fw-semibold">
              Target Proficiency
            </label>
            <select
              id="goalLvl"
              className="form-select"
              value={targetLevel}
              onChange={(e) => setTargetLevel(e.target.value as SkillLevel)}
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
          <div>
            <label htmlFor="goalSess" className="form-label small fw-semibold">
              Target Sessions
            </label>
            <input
              id="goalSess"
              type="number"
              className="form-control"
              min={1}
              max={50}
              value={targetSessions}
              onChange={(e) => setTargetSessions(Number(e.target.value))}
            />
          </div>
          <div>
            <label htmlFor="goalDue" className="form-label small fw-semibold">
              Target Date
            </label>
            <input
              id="goalDue"
              type="date"
              className="form-control"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
