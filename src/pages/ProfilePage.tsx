import React, { useState } from 'react';
import { AvatarBadge } from '../components/AvatarBadge';
import { ModalDialog } from '../components/ModalDialog';
import { StarRatingDisplay } from '../components/StarRatingDisplay';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIME_SLOTS = ['Morning (09:00-12:00)', 'Afternoon (13:00-17:00)', 'Evening (18:00-21:00)'];

export const ProfilePage: React.FC = () => {
  const { currentUser, updateProfile, requestVerificationCode, verifyEmailCode } = useSkillSwap();
  useDocumentTitle('Profile & Verification');

  const [name, setName] = useState(currentUser?.name || '');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [days, setDays] = useState<string[]>(currentUser?.days || []);
  const [timeSlots, setTimeSlots] = useState<string[]>(currentUser?.timeSlots || []);
  const [nameErr, setNameErr] = useState('');

  const [verifyOpen, setVerifyOpen] = useState(false);
  const [codePreview, setCodePreview] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');

  if (!currentUser) return null;

  const toggleDay = (day: string) => {
    setDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const toggleSlot = (slot: string) => {
    setTimeSlots((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
    );
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setNameErr('Full name must be at least 2 characters.');
      return;
    }
    setNameErr('');
    updateProfile({ name, bio, days, timeSlots });
  };

  const openVerify = async () => {
    try {
      const code = await requestVerificationCode();
      setCodePreview(code);
      setCodeInput('');
      setCodeError('');
      setVerifyOpen(true);
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Unable to request code.');
    }
  };

  const handleVerify = async () => {
    try {
      await verifyEmailCode(codeInput);
      setVerifyOpen(false);
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  return (
    <div className="py-2">
      <h1 className="h2 fw-bold mb-4">Profile &amp; Email Verification</h1>

      <div className="row g-4">
        <div className="col-lg-5">
          <section className="ss-card mb-4" aria-labelledby="profile-card-heading">
            <div className="d-flex gap-3 align-items-center mb-3">
              <AvatarBadge name={currentUser.name} size="lg" />
              <div>
                <h2 id="profile-card-heading" className="h5 fw-bold mb-0">
                  {currentUser.name}{' '}
                  {currentUser.emailVerified && (
                    <i className="bi bi-patch-check-fill text-primary" aria-label="Verified" />
                  )}
                </h2>
                <div className="small text-muted">{currentUser.email}</div>
                {currentUser.reviewCount > 0 ? (
                  <div className="d-inline-flex align-items-center gap-1 mt-1">
                    <StarRatingDisplay rating={currentUser.rating} />
                    <small className="fw-semibold ss-mono">{currentUser.rating}</small>
                    <small className="text-muted">({currentUser.reviewCount})</small>
                  </div>
                ) : (
                  <small className="text-muted">No ratings yet</small>
                )}
              </div>
            </div>

            <form onSubmit={handleSaveProfile} noValidate className="d-grid gap-3">
              <div>
                <label htmlFor="profName" className="form-label small fw-semibold">
                  Full Name
                </label>
                <input
                  id="profName"
                  type="text"
                  className={`form-control ${nameErr ? 'is-invalid' : ''}`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
                {nameErr && <div className="invalid-feedback">{nameErr}</div>}
              </div>

              <div>
                <label htmlFor="profBio" className="form-label small fw-semibold">
                  Short Introduction
                </label>
                <textarea
                  id="profBio"
                  className="form-control"
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              </div>

              <fieldset>
                <legend className="form-label small fw-semibold">Available Days</legend>
                <div className="d-flex flex-wrap gap-2">
                  {DAYS.map((day) => {
                    const checked = days.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        className={`btn btn-sm ${
                          checked ? 'btn-primary' : 'btn-outline-primary'
                        }`}
                        aria-pressed={checked}
                        onClick={() => toggleDay(day)}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset>
                <legend className="form-label small fw-semibold">Time Windows</legend>
                {TIME_SLOTS.map((slot) => (
                  <label key={slot} className="d-flex gap-2 small mb-1">
                    <input
                      type="checkbox"
                      className="form-check-input"
                      checked={timeSlots.includes(slot)}
                      onChange={() => toggleSlot(slot)}
                    />
                    <span>{slot}</span>
                  </label>
                ))}
              </fieldset>

              <button type="submit" className="btn-ss-primary">
                Save Profile
              </button>
            </form>
          </section>

          <section className="ss-card" aria-labelledby="verify-heading">
            <h2 id="verify-heading" className="h6 fw-bold mb-2">
              Email Verification
            </h2>
            {currentUser.emailVerified ? (
              <p className="small text-success mb-0">
                <i className="bi bi-patch-check-fill me-1" aria-hidden="true" />
                Your email address is verified.
              </p>
            ) : (
              <>
                <p className="small text-muted mb-2">
                  Verify your email address to build trust with matched partners.
                </p>
                <button type="button" className="btn-ss-outline btn-sm" onClick={openVerify}>
                  Verify Email Now
                </button>
              </>
            )}
          </section>
        </div>

        <div className="col-lg-7">
          <section className="ss-card" aria-labelledby="reviews-heading">
            <h2 id="reviews-heading" className="h5 fw-bold mb-3">
              Received Reviews ({currentUser.reviews.length})
            </h2>
            {currentUser.reviews.length ? (
              currentUser.reviews.map((r) => (
                <div key={r.id} className="py-3 border-top">
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <div className="d-inline-flex align-items-center gap-2">
                      <StarRatingDisplay rating={r.stars} showValue />
                      <strong className="small">{r.fromName}</strong>
                    </div>
                    <span className="small text-muted ss-mono">{r.createdAt}</span>
                  </div>
                  {r.text && <div className="small text-secondary mt-1">{r.text}</div>}
                </div>
              ))
            ) : (
              <p className="small text-muted mb-0">No reviews yet.</p>
            )}
          </section>
        </div>
      </div>

      <ModalDialog
        isOpen={verifyOpen}
        title="Verify Email Address"
        onClose={() => setVerifyOpen(false)}
        onConfirm={handleVerify}
        confirmLabel="I Have Verified"
      >
        <div className="d-grid gap-3">
          <div className="alert alert-info small mb-0">
            We sent a verification link to <strong>{currentUser.email}</strong>. Open your email
            inbox (or spam folder), click the link, and then press <strong>I Have Verified</strong>.
            {codePreview && codePreview !== 'EMAIL_SENT' && (
              <div className="mt-1">
                Code: <strong className="ss-mono">{codePreview}</strong>
              </div>
            )}
          </div>
          {codeError && (
            <div className="alert alert-danger small mb-0" role="alert">
              {codeError}
            </div>
          )}
        </div>
      </ModalDialog>
    </div>
  );
};
