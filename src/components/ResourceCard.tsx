import React, { useState } from 'react';
import type { LearningResource } from '../types/skillswap';
import { formatFileSize } from '../utils/resourceFiles';

interface ResourceCardProps {
  resource: LearningResource;
  currentUserId: number;
  onDelete: (id: number) => void;
  onDownload?: (id: number) => Promise<void>;
}

export const ResourceCard: React.FC<ResourceCardProps> = ({
  resource,
  currentUserId,
  onDelete,
  onDownload,
}) => {
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    if (!onDownload || downloading) return;
    setDownloading(true);
    try {
      await onDownload(resource.id);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <article className="ss-card h-100 d-flex flex-column">
      <div className="d-flex justify-content-between align-items-center gap-2 mb-1">
        <div className="small fw-semibold text-primary text-capitalize">
          {resource.type} <span aria-hidden="true">·</span> {resource.skill}
        </div>
        <span className="small text-muted">
          {resource.sharedWithId ? `Shared` : 'Personal'}
        </span>
      </div>
      <h3 className="h6 fw-bold mb-2">{resource.title}</h3>
      {resource.content && (
        <p className="small text-secondary mb-2" style={{ whiteSpace: 'pre-line' }}>
          {resource.content}
        </p>
      )}
      {resource.hasFile && resource.fileName && (
        <div className="d-flex align-items-center gap-2 rounded bg-light border px-2 py-2 mb-2 small">
          <i className="bi bi-file-earmark-arrow-down text-primary fs-6" aria-hidden="true" />
          <div className="text-truncate flex-grow-1" title={resource.fileName}>
            <div className="fw-semibold text-truncate">{resource.fileName}</div>
            {resource.fileSize ? (
              <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                {formatFileSize(resource.fileSize)}
              </div>
            ) : null}
          </div>
        </div>
      )}
      <div className="flex-grow-1" />
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 border-top small">
        <span className="text-muted">By {resource.ownerName}</span>
        <div className="d-flex flex-wrap gap-2">
          {resource.hasFile && onDownload && (
            <button
              type="button"
              className="btn-ss-primary btn-sm d-inline-flex align-items-center gap-1"
              onClick={handleDownload}
              disabled={downloading}
            >
              <i
                className={downloading ? 'bi bi-hourglass-split' : 'bi bi-download'}
                aria-hidden="true"
              />
              {downloading ? 'Downloading...' : 'Download'}
            </button>
          )}
          {resource.url && (
            <a
              href={resource.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ss-outline btn-sm d-inline-flex align-items-center gap-1"
            >
              <i className="bi bi-box-arrow-up-right" aria-hidden="true" />
              Open Link
            </a>
          )}
          {resource.ownerId === currentUserId && (
            <button
              type="button"
              className="btn btn-sm btn-outline-danger"
              onClick={() => onDelete(resource.id)}
              aria-label={`Delete ${resource.title}`}
            >
              <i className="bi bi-trash" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
