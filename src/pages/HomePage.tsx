import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';
import type { PlatformReview } from '../types/skillswap';
import { apiRequest } from '../utils/api';

interface PublicStats {
  members: number;
  sessions: number;
  resources: number;
  onlineNow: number;
  ratingCount: number;
  ratingAverage: number;
  recentRatings: PlatformReview[];
}

const STEPS = [
  {
    num: '01',
    icon: 'bi-person-vcard',
    title: 'Build Your Skill Profile',
    text: 'List skills you can teach and skills you want to learn with proficiency levels and weekly availability.',
  },
  {
    num: '02',
    icon: 'bi-intersect',
    title: 'Match or Spend Credits',
    text: 'Pair directly with mutual skill-swap partners or book any mentor using virtual time credits.',
  },
  {
    num: '03',
    icon: 'bi-calendar2-check',
    title: 'Schedule & Collaborate',
    text: 'Send session requests, view your monthly calendar, chat safely, and share study resources.',
  },
  {
    num: '04',
    icon: 'bi-graph-up-arrow',
    title: 'Track Progress & Grow',
    text: 'Complete sessions to earn credits, collect real peer ratings, and reach your learning milestones.',
  },
];

const FEATURES = [
  {
    icon: 'bi-bullseye',
    title: 'Smart Mutual & Credit Matching',
    text: 'Weighted compatibility checks desired skills, proficiency levels, and overlapping schedules.',
  },
  {
    icon: 'bi-calendar3',
    title: 'Interactive Calendar & Rescheduling',
    text: 'Inspect upcoming sessions on a monthly calendar with instant cancel or reschedule alerts.',
  },
  {
    icon: 'bi-coin',
    title: 'Virtual Credit Ledger',
    text: 'Earn one credit per hour taught and spend credits to learn from anyone without monetary fees.',
  },
  {
    icon: 'bi-chat-square-text',
    title: 'Protected In-Platform Messaging',
    text: 'Discuss lesson goals and share documents or notes while keeping personal contact details private.',
  },
  {
    icon: 'bi-shield-check',
    title: 'Verified Profiles & Safety Controls',
    text: 'Email verification, live presence status, peer ratings, and user reporting keep the community trustworthy.',
  },
  {
    icon: 'bi-award',
    title: 'Goal Tracking & Achievement Badges',
    text: 'Set personal skill targets, log completed lessons, and earn milestone badges as you teach and learn.',
  },
];

export const HomePage: React.FC = () => {
  const { currentUser, addToast } = useSkillSwap();
  useDocumentTitle('Peer-to-Peer Skill Exchange');

  const [stats, setStats] = useState<PublicStats | null>(null);
  const [reviews, setReviews] = useState<PlatformReview[]>([]);
  const [ratingAvg, setRatingAvg] = useState(0);
  const [ratingCount, setRatingCount] = useState(0);

  const [authorName, setAuthorName] = useState('');
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSaved, setReviewSaved] = useState(false);

  const loadCommunityData = useCallback(async () => {
    try {
      const [statsRes, revRes] = await Promise.all([
        apiRequest<PublicStats>('/api/public/stats'),
        apiRequest<{ count: number; average: number; reviews: PlatformReview[] }>('/api/platform-reviews'),
      ]);
      setStats(statsRes);
      setReviews(revRes.reviews);
      setRatingAvg(revRes.average);
      setRatingCount(revRes.count);
    } catch {
      // Keep UI clean if backend is still initializing
    }
  }, []);

  useEffect(() => {
    void loadCommunityData();
  }, [loadCommunityData]);

  const handleSubmitExperience = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    setReviewSaved(false);
    const nameToSend = currentUser ? currentUser.name : authorName.trim();
    if (nameToSend.length < 2) {
      setReviewError('Please enter your name (at least 2 characters).');
      return;
    }
    if (stars < 1 || stars > 5) {
      setReviewError('Please select a star rating from 1 to 5.');
      return;
    }
    if (comment.trim().length < 5) {
      setReviewError('Please write a short comment (at least 5 characters).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ review: PlatformReview; count: number; average: number }>(
        '/api/platform-reviews',
        {
          method: 'POST',
          body: JSON.stringify({
            authorName: nameToSend,
            stars,
            comment: comment.trim(),
          }),
        }
      );
      setRatingCount(res.count);
      setRatingAvg(res.average);
      setReviews((prev) => [res.review, ...prev.filter((r) => r.id !== res.review.id)]);
      setStats((prev) =>
        prev
          ? {
              ...prev,
              ratingCount: res.count,
              ratingAverage: res.average,
            }
          : prev
      );
      setComment('');
      setStars(0);
      if (!currentUser) setAuthorName('');
      setReviewSaved(true);
      addToast('Thank you for rating your experience!', 'success');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to save your rating right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="py-2">
      <section className="ss-card p-4 p-lg-5 mb-4" aria-labelledby="hero-heading">
        <div className="row g-4 align-items-stretch">
          <div className="col-lg-6 d-flex flex-column justify-content-center">
            <div className="small fw-semibold text-primary mb-2">Peer-to-Peer Learning Network</div>
            <h1
              id="hero-heading"
              className="fw-bold mb-3"
              style={{ fontSize: 'clamp(2rem, 3.6vw, 3rem)', lineHeight: 1.12 }}
            >
              Your knowledge is your <span style={{ color: 'var(--ss-brand)' }}>currency</span>
            </h1>
            <p className="text-secondary fs-5 mb-4">
              Teach what you know and learn what you need. SkillSwap connects real registered
              learners and mentors to exchange sessions directly or through non-monetary time
              credits.
            </p>
            <div className="d-flex flex-wrap gap-3">
              {currentUser ? (
                <Link to="/dashboard" className="btn-ss-primary btn-lg px-4">
                  Open My Workspace
                </Link>
              ) : (
                <>
                  <Link to="/register" className="btn-ss-primary btn-lg px-4">
                    Create Free Account
                  </Link>
                  <Link to="/login" className="btn-ss-outline btn-lg px-4">
                    Sign In to Workspace
                  </Link>
                </>
              )}
            </div>
            <div className="d-flex flex-wrap gap-3 text-muted small mt-4 pt-3 border-top">
              <span>Zero tuition fees</span>
              <span aria-hidden="true">·</span>
              <span>Real members only</span>
              <span aria-hidden="true">·</span>
              <span>Live online status</span>
            </div>
          </div>

          <div className="col-lg-6">
            <div className="ss-media-frame h-100" style={{ minHeight: '290px' }}>
              <img
                src="/assets/aistudio/hero_9a3f9840.jpg"
                alt="Two peers collaborating at a wooden table with a laptop and wireframe notebook"
                width={800}
                height={500}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="ss-grid-4 mb-5" aria-label="Live community overview">
        <article className="ss-card">
          <div className="small text-muted mb-1">Registered Members</div>
          <div className="h3 fw-bold ss-mono mb-0">{stats ? stats.members : 0}</div>
        </article>
        <article className="ss-card">
          <div className="small text-muted mb-1">Online Right Now</div>
          <div className="h3 fw-bold ss-mono text-success mb-0">{stats ? stats.onlineNow : 0}</div>
        </article>
        <article className="ss-card">
          <div className="small text-muted mb-1">Sessions Scheduled</div>
          <div className="h3 fw-bold ss-mono mb-0">{stats ? stats.sessions : 0}</div>
        </article>
        <article className="ss-card">
          <div className="small text-muted mb-1">Community Rating</div>
          <div className="h3 fw-bold ss-mono mb-0">
            {ratingCount > 0 ? `${ratingAvg}/5` : 'No ratings'}
          </div>
          {ratingCount > 0 && (
            <div className="small text-muted">
              Based on {ratingCount} {ratingCount === 1 ? 'review' : 'reviews'}
            </div>
          )}
        </article>
      </section>

      <section className="mb-5" aria-labelledby="steps-heading">
        <h2 id="steps-heading" className="h3 fw-bold mb-3">
          How SkillSwap Works
        </h2>
        <div className="ss-grid-4">
          {STEPS.map((step) => (
            <article key={step.num} className="ss-card h-100">
              <div className="d-flex justify-content-between mb-3">
                <span className="ss-mono fw-bold text-primary">{step.num}.</span>
                <i className={`bi ${step.icon} fs-4 text-secondary`} aria-hidden="true" />
              </div>
              <h3 className="h6 fw-bold">{step.title}</h3>
              <p className="small text-secondary mb-0">{step.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mb-5" aria-labelledby="spotlight-heading">
        <h2 id="spotlight-heading" className="h3 fw-bold mb-3">
          Mentorship &amp; Study Workspace
        </h2>
        <div className="ss-grid-2">
          <article className="ss-card d-flex flex-column gap-3">
            <div className="ss-media-frame" style={{ height: '220px' }}>
              <img
                src="/assets/aistudio/mentorship_8123f007.jpg"
                alt="Peer mentor reviewing code and user interface design side by side on a laptop"
                loading="lazy"
                width={640}
                height={420}
              />
            </div>
            <div>
              <h3 className="h5 fw-bold">Live Peer Mentorship &amp; Calling</h3>
              <p className="small text-secondary mb-0">
                Discuss goals in protected chat and launch peer audio or video sessions directly
                from your matched partner thread.
              </p>
            </div>
          </article>
          <article className="ss-card d-flex flex-column gap-3">
            <div className="ss-media-frame" style={{ height: '220px' }}>
              <img
                src="/assets/aistudio/resources_58c4d699.jpg"
                alt="Organized study desk with tablet wireframes, notebooks, and design reference books"
                loading="lazy"
                width={640}
                height={420}
              />
            </div>
            <div>
              <h3 className="h5 fw-bold">Shared Notes, Links &amp; Progress Goals</h3>
              <p className="small text-secondary mb-0">
                Curate structured study checklists, attach resources in chat, and track completed
                sessions toward your learning milestones.
              </p>
            </div>
          </article>
        </div>
      </section>

      <section className="mb-5" aria-labelledby="features-heading">
        <h2 id="features-heading" className="h3 fw-bold mb-3">
          Complete Learning Workspace
        </h2>
        <div className="ss-grid-3">
          {FEATURES.map((feat) => (
            <article key={feat.title} className="ss-card h-100">
              <i className={`bi ${feat.icon} fs-4 text-primary d-block mb-3`} aria-hidden="true" />
              <h3 className="h6 fw-bold">{feat.title}</h3>
              <p className="small text-secondary mb-0">{feat.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mb-5" aria-labelledby="experience-heading">
        <div className="row g-4">
          <div className="col-lg-5">
            <article className="ss-card h-100">
              <h2 id="experience-heading" className="h4 fw-bold mb-1">
                Rate Your Experience
              </h2>
              <p className="small text-muted mb-3">
                Share honest feedback about SkillSwap. Every rating here comes directly from real
                visitors and members.
              </p>

              {reviewSaved && (
                <div className="alert alert-success small py-2" role="status">
                  Your experience rating has been saved. Thank you!
                </div>
              )}
              {reviewError && (
                <div className="alert alert-danger small py-2" role="alert">
                  {reviewError}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmitExperience(e)} noValidate className="d-grid gap-3">
                {!currentUser && (
                  <div>
                    <label htmlFor="expName" className="form-label small fw-semibold">
                      Your Name
                    </label>
                    <input
                      id="expName"
                      type="text"
                      className="form-control"
                      value={authorName}
                      onChange={(e) => setAuthorName(e.target.value)}
                      placeholder="Enter your name"
                      required
                    />
                  </div>
                )}

                <div>
                  <span className="form-label small fw-semibold d-block mb-1">
                    Your Rating {stars > 0 ? `(${stars}/5)` : '(select 1–5 stars)'}
                  </span>
                  <div className="d-flex flex-wrap gap-2" role="group" aria-label="Choose rating stars">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        className={`btn btn-sm ${value <= stars ? 'btn-warning text-dark fw-semibold' : 'btn-outline-secondary'}`}
                        onClick={() => {
                          setStars(value);
                          if (reviewError) setReviewError('');
                        }}
                        aria-pressed={value === stars}
                        aria-label={`${value} ${value === 1 ? 'star' : 'stars'}`}
                      >
                        {value <= stars ? '★' : '☆'} {value}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="expComment" className="form-label small fw-semibold">
                    Your Experience
                  </label>
                  <textarea
                    id="expComment"
                    className="form-control"
                    rows={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="What did you like or what can we improve?"
                    required
                  />
                </div>

                <button type="submit" className="btn-ss-primary" disabled={submitting}>
                  {submitting ? 'Submitting…' : 'Submit Experience Rating'}
                </button>
              </form>
            </article>
          </div>

          <div className="col-lg-7">
            <article className="ss-card h-100">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <h2 className="h4 fw-bold mb-0">Community Feedback</h2>
                <span className="small text-muted ss-mono">
                  {ratingCount > 0
                    ? `${ratingAvg}/5 average (${ratingCount})`
                    : '0 reviews yet'}
                </span>
              </div>

              {reviews.length ? (
                <div className="d-grid gap-2">
                  {reviews.slice(0, 6).map((r) => (
                    <div key={r.id} className="p-3 border rounded-3">
                      <div className="d-flex justify-content-between align-items-center gap-2 mb-1">
                        <div>
                          <strong className="small me-2">{r.authorName}</strong>
                          <span className="text-warning small" aria-label={`${r.stars} out of 5 stars`}>
                            {'★'.repeat(r.stars)}
                            {'☆'.repeat(5 - r.stars)}
                          </span>
                        </div>
                        <span className="small text-muted ss-mono">{r.createdAt}</span>
                      </div>
                      <p className="small text-secondary mb-0">{r.comment}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 border rounded-3 text-center text-muted small">
                  No experience ratings yet. Be the first visitor or member to share your feedback.
                </div>
              )}
            </article>
          </div>
        </div>
      </section>

      <section className="ss-card p-4 p-lg-5" aria-labelledby="cta-heading">
        <div className="row g-3 align-items-center">
          <div className="col-lg-8">
            <h2 id="cta-heading" className="h3 fw-bold mb-1">
              Share what you know. Learn what you need.
            </h2>
            <p className="text-secondary mb-0">
              Create your real account to list your skills, see live online members, and earn
              credits whenever you help someone learn.
            </p>
          </div>
          <div className="col-lg-4 text-lg-end">
            <Link to={currentUser ? '/matches' : '/register'} className="btn-ss-primary btn-lg">
              {currentUser ? 'Explore Matches' : 'Join SkillSwap Now'}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
