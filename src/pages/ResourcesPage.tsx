import React, { useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { ModalDialog } from '../components/ModalDialog';
import { ResourceCard } from '../components/ResourceCard';
import { SegmentedFilter } from '../components/SegmentedFilter';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';
import type { ResourceType } from '../types/skillswap';

type ResFilter = 'all' | ResourceType;

export const ResourcesPage: React.FC = () => {
  const { currentUser, resources, contacts, addResource, deleteResource } = useSkillSwap();
  useDocumentTitle('Learning Resources');

  const [filter, setFilter] = useState<ResFilter>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [resType, setResType] = useState<ResourceType>('note');
  const [title, setTitle] = useState('');
  const [skill, setSkill] = useState('');
  const [sharedWithId, setSharedWithId] = useState('');
  const [url, setUrl] = useState('');
  const [content, setContent] = useState('');
  const [formError, setFormError] = useState('');

  if (!currentUser) return null;

  const filtered = resources.filter(
    (r) =>
      (filter === 'all' || r.type === filter) &&
      (!search.trim() ||
        `${r.title} ${r.skill}`.toLowerCase().includes(search.toLowerCase().trim()))
  );

  const handleSave = () => {
    if (title.trim().length < 2 || skill.trim().length < 2) {
      setFormError('Please provide both a resource title and skill name.');
      return;
    }
    if (resType === 'link' && url.trim() && !/^https?:\/\//i.test(url.trim())) {
      setFormError('Study link URL must start with http:// or https://');
      return;
    }
    addResource({
      title,
      type: resType,
      skill,
      sharedWithId: sharedWithId ? Number(sharedWithId) : null,
      url,
      content,
    });
    setModalOpen(false);
    setTitle('');
    setSkill('');
    setUrl('');
    setContent('');
    setFormError('');
  };

  return (
    <div className="py-2">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h1 className="h2 fw-bold mb-1">Learning Resources</h1>
          <p className="text-muted mb-0">
            Share documents, study links, and lesson notes with matched partners.
          </p>
        </div>
        <button
          type="button"
          className="btn-ss-primary"
          onClick={() => {
            setFormError('');
            setModalOpen(true);
          }}
        >
          Add Resource
        </button>
      </div>

      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
        <SegmentedFilter<ResFilter>
          ariaLabel="Filter resources by type"
          value={filter}
          onChange={setFilter}
          options={[
            { key: 'all', label: 'All' },
            { key: 'document', label: 'Documents' },
            { key: 'link', label: 'Links' },
            { key: 'note', label: 'Notes' },
          ]}
        />
        <div>
          <label htmlFor="resSearch" className="visually-hidden">
            Search resources
          </label>
          <input
            id="resSearch"
            type="search"
            className="form-control"
            style={{ maxWidth: '280px' }}
            placeholder="Search resources..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {filtered.length ? (
        <div className="ss-grid-3">
          {filtered.map((res) => (
            <ResourceCard
              key={res.id}
              resource={res}
              currentUserId={currentUser.id}
              onDelete={deleteResource}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title="No learning resources yet"
          description="Create study checklists, reference links, or lesson notes to share with your partners."
          actionLabel="Add First Resource"
          onAction={() => setModalOpen(true)}
        />
      )}

      <ModalDialog
        isOpen={modalOpen}
        title="Add Learning Resource"
        onClose={() => setModalOpen(false)}
        onConfirm={handleSave}
        confirmLabel="Save Resource"
      >
        <div className="d-grid gap-3">
          {formError && (
            <div className="alert alert-danger small mb-0" role="alert">
              {formError}
            </div>
          )}
          <div>
            <label htmlFor="resType" className="form-label small fw-semibold">
              Resource Type
            </label>
            <select
              id="resType"
              className="form-select"
              value={resType}
              onChange={(e) => setResType(e.target.value as ResourceType)}
            >
              <option value="note">Study Note</option>
              <option value="link">Study Link</option>
              <option value="document">Document</option>
            </select>
          </div>
          <div>
            <label htmlFor="resTitle" className="form-label small fw-semibold">
              Title
            </label>
            <input
              id="resTitle"
              type="text"
              className="form-control"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Figma Auto-Layout Guide"
            />
          </div>
          <div>
            <label htmlFor="resSkill" className="form-label small fw-semibold">
              Related Skill
            </label>
            <input
              id="resSkill"
              type="text"
              className="form-control"
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              placeholder="e.g. UI/UX Design"
            />
          </div>
          <div>
            <label htmlFor="resShare" className="form-label small fw-semibold">
              Share With
            </label>
            <select
              id="resShare"
              className="form-select"
              value={sharedWithId}
              onChange={(e) => setSharedWithId(e.target.value)}
            >
              <option value="">All Matched Partners</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {resType === 'link' && (
            <div>
              <label htmlFor="resUrl" className="form-label small fw-semibold">
                URL
              </label>
              <input
                id="resUrl"
                type="url"
                className="form-control"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>
          )}
          <div>
            <label htmlFor="resBody" className="form-label small fw-semibold">
              Notes or Summary
            </label>
            <textarea
              id="resBody"
              className="form-control"
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
