import React, { useRef, useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { ModalDialog } from '../components/ModalDialog';
import { ResourceCard } from '../components/ResourceCard';
import { SegmentedFilter } from '../components/SegmentedFilter';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';
import type { ResourceType } from '../types/skillswap';
import {
  fileToUploadedPayload,
  formatFileSize,
  type UploadedResourceFile,
} from '../utils/resourceFiles';

type ResFilter = 'all' | ResourceType;

export const ResourcesPage: React.FC = () => {
  const {
    currentUser,
    resources,
    contacts,
    addResource,
    downloadResourceFile,
    deleteResource,
  } = useSkillSwap();
  useDocumentTitle('Learning Resources');

  const [filter, setFilter] = useState<ResFilter>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [resType, setResType] = useState<ResourceType>('document');
  const [title, setTitle] = useState('');
  const [skill, setSkill] = useState('');
  const [sharedWithId, setSharedWithId] = useState('');
  const [url, setUrl] = useState('');
  const [content, setContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<UploadedResourceFile | null>(null);
  const [readingFile, setReadingFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!currentUser) return null;

  const filtered = resources.filter(
    (r) =>
      (filter === 'all' || r.type === filter) &&
      (!search.trim() ||
        `${r.title} ${r.skill} ${r.fileName || ''} ${r.url || ''}`
          .toLowerCase()
          .includes(search.toLowerCase().trim()))
  );

  const resetForm = () => {
    setResType('document');
    setTitle('');
    setSkill('');
    setSharedWithId('');
    setUrl('');
    setContent('');
    setSelectedFile(null);
    setFormError('');
    setReadingFile(false);
    setSaving(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    resetForm();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setReadingFile(true);
    try {
      const payload = await fileToUploadedPayload(file);
      setSelectedFile(payload);
      if (!title.trim()) {
        const nameWithoutExt = file.name.replace(/\.[^.]+$/, '');
        setTitle(nameWithoutExt.slice(0, 120));
      }
    } catch (err) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setFormError(err instanceof Error ? err.message : 'Could not read file.');
    } finally {
      setReadingFile(false);
    }
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSave = async () => {
    if (saving || readingFile) return;
    if (title.trim().length < 2 || skill.trim().length < 2) {
      setFormError('Please provide both a resource title and skill name.');
      return;
    }
    const trimmedUrl = url.trim();
    if (resType === 'link' && !trimmedUrl) {
      setFormError('Please enter a link URL starting with http:// or https://');
      return;
    }
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setFormError('Link URL must start with http:// or https://');
      return;
    }
    if (resType === 'document' && !selectedFile && !trimmedUrl && !content.trim()) {
      setFormError('Please upload a document file, paste a link URL, or add notes.');
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      await addResource({
        title,
        type: resType,
        skill,
        sharedWithId: sharedWithId ? Number(sharedWithId) : null,
        url: trimmedUrl,
        content,
        file: selectedFile,
      });
      setModalOpen(false);
      resetForm();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not save resource. Please try again.'
      );
      setSaving(false);
    }
  };

  return (
    <div className="py-2">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h1 className="h2 fw-bold mb-1">Learning Resources</h1>
          <p className="text-muted mb-0">
            Upload documents or notes files, save study links, and share them with partners.
          </p>
        </div>
        <button
          type="button"
          className="btn-ss-primary"
          onClick={() => {
            resetForm();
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
              onDownload={downloadResourceFile}
              onDelete={deleteResource}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title="No learning resources yet"
          description="Upload PDFs, notes, or slides, save reference links, and share them with your partners."
          actionLabel="Add First Resource"
          onAction={() => {
            resetForm();
            setModalOpen(true);
          }}
        />
      )}

      <ModalDialog
        isOpen={modalOpen}
        title="Add Learning Resource"
        onClose={closeModal}
        onConfirm={handleSave}
        confirmLabel={saving ? 'Saving...' : 'Save Resource'}
        confirmDisabled={saving || readingFile}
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
              <option value="document">Document / File</option>
              <option value="link">Study Link</option>
              <option value="note">Study Note</option>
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
              placeholder="e.g. Figma Auto-Layout Notes"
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
              <option value="">Only Me (Personal)</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="resFile" className="form-label small fw-semibold">
              Upload Document / Notes File{' '}
              <span className="text-muted fw-normal">
                ({resType === 'document' ? 'Max 500 KB' : 'Optional · Max 500 KB'})
              </span>
            </label>
            <input
              ref={fileInputRef}
              id="resFile"
              type="file"
              className="form-control"
              accept=".pdf,.doc,.docx,.txt,.md,.csv,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.zip"
              onChange={handleFileChange}
              disabled={saving}
            />
            {readingFile && (
              <div className="form-text text-primary">Reading file...</div>
            )}
            {selectedFile && (
              <div className="d-flex align-items-center justify-content-between gap-2 mt-2 rounded border bg-light px-2 py-2 small">
                <div className="d-flex align-items-center gap-2 text-truncate">
                  <i className="bi bi-paperclip text-primary" aria-hidden="true" />
                  <span className="fw-semibold text-truncate">{selectedFile.name}</span>
                  <span className="text-muted flex-shrink-0">
                    ({formatFileSize(selectedFile.size)})
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary py-0 px-2"
                  onClick={clearSelectedFile}
                  aria-label="Remove selected file"
                >
                  Remove
                </button>
              </div>
            )}
            <div className="form-text">
              PDF, Word, Excel, PowerPoint, TXT, Markdown, images, or ZIP up to 500 KB.
            </div>
          </div>
          <div>
            <label htmlFor="resUrl" className="form-label small fw-semibold">
              Link / URL{' '}
              {resType === 'link' ? (
                <span className="text-danger">*</span>
              ) : (
                <span className="text-muted fw-normal">(Optional)</span>
              )}
            </label>
            <input
              id="resUrl"
              type="url"
              className="form-control"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://drive.google.com/... or https://..."
            />
            <div className="form-text">
              Paste any website, YouTube, Google Drive, or OneDrive link (ideal for files larger than 500 KB).
            </div>
          </div>
          <div>
            <label htmlFor="resBody" className="form-label small fw-semibold">
              Notes or Summary <span className="text-muted fw-normal">(Optional)</span>
            </label>
            <textarea
              id="resBody"
              className="form-control"
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write brief notes or instructions for your partner..."
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
