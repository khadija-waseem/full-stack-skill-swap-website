import React, { useState } from 'react';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const SupportPage: React.FC = () => {
  const { currentUser, supportTickets, submitSupportTicket } = useSkillSwap();
  useDocumentTitle('Feedback & Support');

  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [category, setCategory] = useState('Question');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const validate = () => {
    const next: Record<string, string> = {};
    if (!currentUser) {
      if (guestName.trim().length < 2) next.guestName = 'Please enter your name.';
      if (!EMAIL_REGEX.test(guestEmail.trim())) next.guestEmail = 'Please enter a valid email.';
    }
    if (subject.trim().length < 4) next.subject = 'Subject must be at least 4 characters.';
    if (message.trim().length < 15) {
      next.message = 'Please describe your inquiry in at least 15 characters.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(false);
    if (!validate()) return;
    try {
      await submitSupportTicket({ category, subject, message, guestName, guestEmail });
      setGuestName('');
      setGuestEmail('');
      setSubject('');
      setMessage('');
      setErrors({});
      setSubmitted(true);
    } catch (err) {
      setErrors({ message: err instanceof Error ? err.message : 'Unable to submit request.' });
    }
  };

  return (
    <div className="py-2">
      <h1 className="h2 fw-bold mb-4">Feedback &amp; Support</h1>
      <div className="row g-4">
        <div className="col-lg-5">
          <section className="ss-card" aria-labelledby="sup-form-heading">
            <h2 id="sup-form-heading" className="h5 fw-bold mb-3">
              Submit a Request
            </h2>
            {submitted && (
              <div className="alert alert-success small" role="status">
                Your support request has been recorded. Thank you for helping improve SkillSwap.
              </div>
            )}
            <form onSubmit={handleSubmit} noValidate className="d-grid gap-3">
              {!currentUser && (
                <>
                  <div>
                    <label htmlFor="supName" className="form-label small fw-semibold">
                      Your Name
                    </label>
                    <input
                      id="supName"
                      type="text"
                      className={`form-control ${errors.guestName ? 'is-invalid' : ''}`}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="e.g. Ayesha Noor"
                    />
                    {errors.guestName && <div className="invalid-feedback">{errors.guestName}</div>}
                  </div>
                  <div>
                    <label htmlFor="supEmail" className="form-label small fw-semibold">
                      Email Address
                    </label>
                    <input
                      id="supEmail"
                      type="email"
                      className={`form-control ${errors.guestEmail ? 'is-invalid' : ''}`}
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="name@example.com"
                    />
                    {errors.guestEmail && <div className="invalid-feedback">{errors.guestEmail}</div>}
                  </div>
                </>
              )}

              <div>
                <label htmlFor="supCat" className="form-label small fw-semibold">
                  Category
                </label>
                <select
                  id="supCat"
                  className="form-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option>Question</option>
                  <option>Suggestion</option>
                  <option>Technical Complaint</option>
                  <option>Account Help</option>
                </select>
              </div>

              <div>
                <label htmlFor="supSubject" className="form-label small fw-semibold">
                  Subject
                </label>
                <input
                  id="supSubject"
                  type="text"
                  className={`form-control ${errors.subject ? 'is-invalid' : ''}`}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Short summary of your request"
                />
                {errors.subject && <div className="invalid-feedback">{errors.subject}</div>}
              </div>

              <div>
                <label htmlFor="supMsg" className="form-label small fw-semibold">
                  Message ({message.trim().length}/15 min characters)
                </label>
                <textarea
                  id="supMsg"
                  className={`form-control ${errors.message ? 'is-invalid' : ''}`}
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your inquiry or feedback..."
                />
                {errors.message && <div className="invalid-feedback">{errors.message}</div>}
              </div>

              <button type="submit" className="btn-ss-primary">
                Submit Request
              </button>
            </form>
          </section>
        </div>

        <div className="col-lg-7">
          <section className="ss-card" aria-labelledby="sup-history-heading">
            <h2 id="sup-history-heading" className="h5 fw-bold mb-3">
              Submitted Tickets
            </h2>
            {currentUser ? (
              supportTickets.length ? (
                supportTickets.map((t) => (
                  <div key={t.id} className="p-3 border rounded-3 mb-2">
                    <div className="d-flex justify-content-between">
                      <strong>{t.subject}</strong>
                      <span className="small ss-mono text-capitalize">{t.status}</span>
                    </div>
                    <div className="small text-muted mb-1">
                      {t.category} <span aria-hidden="true">·</span> {t.createdAt}
                    </div>
                    <p className="small mb-0">{t.message}</p>
                    {t.adminReply && (
                      <div className="mt-2 p-2 bg-light border rounded small">
                        <strong>Admin Reply:</strong> {t.adminReply}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="small text-muted mb-0">No support tickets yet.</p>
              )
            ) : (
              <p className="small text-muted mb-0">Sign in to view your submitted ticket history.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
