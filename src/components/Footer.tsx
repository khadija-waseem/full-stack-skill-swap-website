import React from 'react';
import { Link } from 'react-router-dom';

export const Footer: React.FC = () => {
  return (
    <footer className="ss-footer py-4 mt-5">
      <div className="container d-flex flex-column flex-md-row justify-content-between align-items-center gap-3 small">
        <div>
          <strong className="text-dark">SkillSwap</strong> — Your Knowledge Is Your Currency
        </div>
        <div className="d-flex flex-wrap gap-3 align-items-center justify-content-center">
          <span>Web Engineering · Lahore Garrison University</span>
          <span aria-hidden="true">·</span>
          <Link to="/support" className="text-decoration-none text-muted">
            Feedback &amp; Support
          </Link>
          <span aria-hidden="true">·</span>
          <Link to="/testing" className="text-decoration-none text-muted">
            QA &amp; Lighthouse Report
          </Link>
        </div>
      </div>
    </footer>
  );
};
