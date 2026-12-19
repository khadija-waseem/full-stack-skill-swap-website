import React from 'react';
import { Link } from 'react-router-dom';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

export const NotFoundPage: React.FC = () => {
  const { currentUser } = useSkillSwap();
  useDocumentTitle('Page Not Found');

  return (
    <section className="ss-card text-center py-5 my-4" aria-labelledby="not-found-heading">
      <div className="ss-mono fw-bold text-primary fs-1 mb-2">404</div>
      <h1 id="not-found-heading" className="h3 fw-bold mb-2">
        Page Not Found
      </h1>
      <p className="text-muted mb-4">
        The route you requested does not exist or may have been moved.
      </p>
      <div className="d-flex justify-content-center gap-2">
        <Link to={currentUser ? '/dashboard' : '/'} className="btn-ss-primary">
          {currentUser ? 'Back to Dashboard' : 'Go to Home'}
        </Link>
        <Link to="/support" className="btn-ss-outline">
          Visit Support
        </Link>
      </div>
    </section>
  );
};
