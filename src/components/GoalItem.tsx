import React from 'react';
import type { LearningGoal } from '../types/skillswap';

interface GoalItemProps {
  goal: LearningGoal;
  onStep: (id: number, nextCompleted: number) => void;
  onDelete: (id: number) => void;
}

export const GoalItem: React.FC<GoalItemProps> = ({ goal, onStep, onDelete }) => {
  const pct = Math.min(100, Math.round((goal.completedSessions / goal.targetSessions) * 100));

  return (
    <div className="p-3 border rounded-3 mb-2">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <div>
          <strong>{goal.skill}</strong>{' '}
          <span className="small text-muted">
            ({goal.targetLevel}) <span aria-hidden="true">·</span> Due {goal.deadline}
          </span>
        </div>
        <div className="d-flex gap-1 align-items-center">
          <button
            type="button"
            className="btn btn-sm btn-light border"
            onClick={() => onStep(goal.id, goal.completedSessions - 1)}
            aria-label={`Decrease completed sessions for ${goal.skill}`}
          >
            -
          </button>
          <span className="ss-mono small px-2">
            {goal.completedSessions}/{goal.targetSessions}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-light border"
            onClick={() => onStep(goal.id, goal.completedSessions + 1)}
            aria-label={`Increase completed sessions for ${goal.skill}`}
          >
            +
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-danger"
            onClick={() => onDelete(goal.id)}
            aria-label={`Delete goal ${goal.skill}`}
          >
            <i className="bi bi-trash" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="ss-meter" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="ss-meter-fill teal" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};
