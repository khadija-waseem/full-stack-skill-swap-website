import React from 'react';
import { Link } from 'react-router-dom';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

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
    text: 'Complete sessions to earn credits, collect verified reviews, and reach your learning milestones.',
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
    text: 'Email verification, peer reviews, availability status, and user reporting keep the community trustworthy.',
  },
  {
    icon: 'bi-award',
    title: 'Goal Tracking & Achievement Badges',
    text: 'Set personal skill targets, log completed lessons, and earn milestone badges as you teach and learn.',
  },
];

export const HomePage: React.FC = () => {
  const { currentUser } = useSkillSwap();
  useDocumentTitle('Peer-to-Peer Skill Exchange');

  return (
    <div className="py-2">
      <section className="ss-card p-4 p-lg-5 mb-5" aria-labelledby="hero-heading">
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
              Teach what you know and learn what you need. SkillSwap connects verified learners and
              mentors to exchange sessions directly or through non-monetary time credits.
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
              <span>Mutual &amp; credit-based swaps</span>
              <span aria-hidden="true">·</span>
              <span>Email-verified profiles</span>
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

      <section className="ss-card p-4 p-lg-5" aria-labelledby="cta-heading">
        <div className="row g-3 align-items-center">
          <div className="col-lg-8">
            <h2 id="cta-heading" className="h3 fw-bold mb-1">
              Ali teaches Python. Sara teaches Graphic Design.
            </h2>
            <p className="text-secondary mb-0">
              SkillSwap matches complementary learners and awards virtual credits whenever you mentor
              others.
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
