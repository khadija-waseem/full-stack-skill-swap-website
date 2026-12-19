import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSkillSwap } from '../context/SkillSwapContext';
import { downloadProjectZip } from '../utils/downloadProjectZip';

export const Footer: React.FC = () => {
  const { addToast } = useSkillSwap();
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const { sizeMb } = await downloadProjectZip();
      addToast(`Downloaded skillswap-fullstack.zip (${sizeMb} MB)`, 'success');
    } catch {
      addToast('Could not generate project ZIP. Please try again.', 'danger');
    } finally {
      setDownloading(false);
    }
  };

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
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={downloading}
            className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
            style={{ color: 'var(--ss-brand)' }}
          >
            {downloading ? 'Preparing ZIP…' : 'Download Project (.zip)'}
          </button>
        </div>
      </div>
    </footer>
  );
};
