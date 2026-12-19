import React from 'react';
import type { LearningResource } from '../types/skillswap';

interface ResourceCardProps {
  resource: LearningResource;
  currentUserId: number;
  onDelete: (id: number) => void;
}

export const ResourceCard: React.FC<ResourceCardProps> = ({
  resource,
  currentUserId,
  onDelete,
}) => {
  return (
    <article className="ss-card h-100 d-flex flex-column">
      <div className="small fw-semibold text-primary text-capitalize mb-1">
        {resource.type} <span aria-hidden="true">·</span> {resource.skill}
      </div>
      <h3 className="h6 fw-bold mb-2">{resource.title}</h3>
      <p className="small text-secondary flex-grow-1 mb-3" style={{ whiteSpace: 'pre-line' }}>
        {resource.content || resource.fileName || 'Shared study material'}
      </p>
      <div className="d-flex justify-content-between align-items-center pt-2 border-top small">
        <span className="text-muted">By {resource.ownerName}</span>
        <div className="d-flex gap-2">
          {resource.url && (
            <a
              href={resource.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ss-outline btn-sm"
            >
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
