import React, { useEffect, useState } from 'react';
import { useSkillSwap } from '../context/SkillSwapContext';
import { ModalDialog } from './ModalDialog';

const STAR_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

export const InteractionRatingModal: React.FC = () => {
  const { ratingPrompt, dismissRatingPrompt, addReview } = useSkillSwap();
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (ratingPrompt) {
      // Start at 0 so users always pick an honest rating rather than a pre-filled default
      setStars(0);
      setText('');
      setError('');
      setSaving(false);
    }
  }, [ratingPrompt]);

  if (!ratingPrompt) return null;

  const handleSubmit = async () => {
    if (saving) return;
    if (stars < 1 || stars > 5) {
      setError('Please select a star rating from 1 to 5 before submitting.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await addReview(ratingPrompt.sessionId, stars, text.trim(), ratingPrompt.targetUserId);
      dismissRatingPrompt();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your rating right now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      isOpen={Boolean(ratingPrompt)}
      title={`How was your experience with ${ratingPrompt.targetName}?`}
      onClose={dismissRatingPrompt}
      onConfirm={() => void handleSubmit()}
      confirmLabel={saving ? 'Saving…' : 'Submit Rating'}
    >
      <div className="d-grid gap-3">
        <p className="small text-secondary mb-0">
          Rate your interaction from <strong>{ratingPrompt.contextLabel}</strong>. Your feedback
          updates {ratingPrompt.targetName}&apos;s live average rating for everyone.
        </p>

        {error && (
          <div className="alert alert-danger small py-2 mb-0" role="alert">
            {error}
          </div>
        )}

        <div>
          <span className="form-label small fw-semibold d-block mb-2">
            Your Rating {stars > 0 ? `— ${STAR_LABELS[stars]} (${stars}/5)` : '(select 1–5 stars)'}
          </span>
          <div className="d-flex flex-wrap gap-2" role="group" aria-label="Select rating from 1 to 5 stars">
            {[1, 2, 3, 4, 5].map((value) => {
              const active = value <= stars;
              return (
                <button
                  key={value}
                  type="button"
                  className={`btn btn-sm ${active ? 'btn-warning text-dark fw-semibold' : 'btn-outline-secondary'}`}
                  onClick={() => {
                    setStars(value);
                    if (error) setError('');
                  }}
                  aria-pressed={value === stars}
                  aria-label={`${value} ${value === 1 ? 'star' : 'stars'} — ${STAR_LABELS[value]}`}
                >
                  {active ? '★' : '☆'} {value}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="interactionRateFeedback" className="form-label small fw-semibold">
            Feedback (Optional)
          </label>
          <textarea
            id="interactionRateFeedback"
            className="form-control"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`How did ${ratingPrompt.targetName} help you or communicate during the interaction?`}
          />
        </div>
      </div>
    </ModalDialog>
  );
};
