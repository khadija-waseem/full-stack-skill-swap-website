import React, { useState } from 'react';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';
import type { SkillLevel } from '../types/skillswap';

const CATEGORIES = ['Programming', 'Design', 'Languages', 'Business', 'Media', 'Academics'];
const LEVELS: SkillLevel[] = ['Beginner', 'Intermediate', 'Advanced'];

interface SkillColumnProps {
  type: 'teach' | 'learn';
  title: string;
  icon: string;
}

const SkillColumn: React.FC<SkillColumnProps> = ({ type, title, icon }) => {
  const { currentUser, addSkill, removeSkill } = useSkillSwap();
  const [name, setName] = useState('');
  const [level, setLevel] = useState<SkillLevel>('Intermediate');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [error, setError] = useState('');

  if (!currentUser) return null;

  const list = currentUser[type];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('Skill name must be at least 2 characters.');
      return;
    }
    try {
      await addSkill({ type, name, level, category });
      setName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add skill.');
    }
  };

  return (
    <section className="ss-card h-100" aria-labelledby={`skill-heading-${type}`}>
      <h2 id={`skill-heading-${type}`} className="h5 fw-bold mb-3">
        <i className={`bi ${icon} me-2 text-primary`} aria-hidden="true" />
        {title}
      </h2>

      <form onSubmit={handleSubmit} noValidate className="row g-2 mb-3">
        <div className="col-sm-5">
          <label htmlFor={`skill-name-${type}`} className="visually-hidden">
            Skill name
          </label>
          <input
            id={`skill-name-${type}`}
            type="text"
            className={`form-control ${error ? 'is-invalid' : ''}`}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            placeholder="e.g. Python"
            aria-invalid={Boolean(error)}
          />
        </div>
        <div className="col-sm-3">
          <label htmlFor={`skill-level-${type}`} className="visually-hidden">
            Proficiency level
          </label>
          <select
            id={`skill-level-${type}`}
            className="form-select"
            value={level}
            onChange={(e) => setLevel(e.target.value as SkillLevel)}
          >
            {LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>
        </div>
        <div className="col-sm-4 d-flex gap-2">
          <label htmlFor={`skill-cat-${type}`} className="visually-hidden">
            Category
          </label>
          <select
            id={`skill-cat-${type}`}
            className="form-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <button type="submit" className="btn-ss-primary">
            Add
          </button>
        </div>
        {error && (
          <div className="col-12">
            <div className="text-danger small" role="alert">
              {error}
            </div>
          </div>
        )}
      </form>

      {list.length ? (
        list.map((skill) => (
          <div key={skill.name} className="d-flex justify-content-between align-items-center py-2 border-top">
            <div>
              <strong>{skill.name}</strong>
              <div className="small text-muted">
                {skill.level} <span aria-hidden="true">·</span> {skill.category || 'General'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-danger"
              onClick={() => removeSkill(type, skill.name)}
              aria-label={`Remove ${skill.name}`}
            >
              <i className="bi bi-trash" aria-hidden="true" />
            </button>
          </div>
        ))
      ) : (
        <p className="small text-muted mb-0">No skills added yet.</p>
      )}
    </section>
  );
};

export const SkillsPage: React.FC = () => {
  useDocumentTitle('Skill Management');

  return (
    <div className="py-2">
      <h1 className="h2 fw-bold mb-1">Skill Management</h1>
      <p className="text-muted mb-4">Add skills you can teach and skills you want to learn.</p>
      <div className="ss-grid-2">
        <SkillColumn type="teach" title="Skills I Can Teach" icon="bi-mortarboard" />
        <SkillColumn type="learn" title="Skills I Want to Learn" icon="bi-lightbulb" />
      </div>
    </div>
  );
};
