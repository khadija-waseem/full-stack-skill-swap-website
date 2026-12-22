import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AvatarBadge } from '../components/AvatarBadge';
import { ModalDialog } from '../components/ModalDialog';
import { StatusIndicator } from '../components/StatusIndicator';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

export const MessagesPage: React.FC = () => {
  const {
    currentUser,
    contacts,
    allMembers,
    resources,
    onlineUserIds,
    getThread,
    sendMessage,
    reportUser,
    sendSignal,
    subscribeSignals,
    startCall,
    openRatingPrompt,
  } = useSkillSwap();
  useDocumentTitle('In-Platform Messaging');

  const [searchParams] = useSearchParams();
  const requestedId = Number(searchParams.get('with'));
  const directTarget =
    requestedId && !contacts.some((c) => c.id === requestedId)
      ? allMembers.find((m) => m.id === requestedId) || null
      : null;
  const visibleContacts = directTarget ? [directTarget, ...contacts] : contacts;
  const activePartner =
    visibleContacts.find((c) => c.id === requestedId) || visibleContacts[0] || null;

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [msgError, setMsgError] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedResourceId, setSelectedResourceId] = useState<number>(resources[0]?.id || 0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Inappropriate Behavior');
  const [reportDetails, setReportDetails] = useState('');
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [dismissedPromptIds, setDismissedPromptIds] = useState<number[]>([]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const thread = activePartner ? getThread(activePartner.id) : [];
  const partnerIsLive = activePartner ? onlineUserIds.includes(activePartner.id) : false;
  const hasTwoWayChat = Boolean(
    currentUser &&
      activePartner &&
      thread.some((m) => m.from === currentUser.id) &&
      thread.some((m) => m.from === activePartner.id)
  );
  const alreadyDirectlyRated = Boolean(
    currentUser &&
      activePartner &&
      activePartner.reviews.some((r) => r.from === currentUser.id && r.session === null)
  );
  const showChatRatePrompt = Boolean(
    activePartner &&
      hasTwoWayChat &&
      !alreadyDirectlyRated &&
      !dismissedPromptIds.includes(activePartner.id)
  );

  useEffect(() => {
    setPartnerTyping(false);
  }, [activePartner?.id]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread.length, activePartner?.id]);

  // Listen for live typing indicators over WebSocket
  useEffect(() => {
    const unsubscribe = subscribeSignals((sig) => {
      const fromId = sig.payload.fromUserId;
      if (!fromId) return;

      if (sig.event === 'chat:typing' && activePartner?.id === fromId) {
        setPartnerTyping(true);
        if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = window.setTimeout(() => setPartnerTyping(false), 2000);
      }
    });
    return () => {
      unsubscribe();
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    };
  }, [subscribeSignals, activePartner?.id]);

  if (!currentUser) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePartner || sending) return;
    setMsgError('');
    if (!text.trim()) {
      setMsgError('Please enter a message before sending.');
      return;
    }
    setSending(true);
    try {
      await sendMessage(activePartner.id, text);
      setText('');
    } catch (err) {
      setMsgError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleShareResource = async () => {
    if (!activePartner) return;
    const found = resources.find((r) => r.id === selectedResourceId);
    if (found) {
      try {
        await sendMessage(activePartner.id, `Shared study resource: ${found.title}`, found.id);
      } catch (err) {
        setMsgError(err instanceof Error ? err.message : 'Unable to share resource.');
      }
    }
    setShareOpen(false);
  };

  return (
    <div className="py-2">
      <h1 className="h2 fw-bold mb-1">In-Platform Messaging</h1>
      <p className="text-muted mb-4">
        Discuss learning goals and share study resources in real time without exposing personal contact details.
      </p>

      <div className="row g-3">
        <aside className="col-md-4" aria-label="Partner conversations">
          <div className="ss-card p-3 h-100">
            {visibleContacts.length ? (
              visibleContacts.map((c) => (
                <Link
                  key={c.id}
                  to={`/messages?with=${c.id}`}
                  className={`d-flex align-items-center gap-3 p-2 rounded-3 text-decoration-none text-dark mb-1 ${
                    activePartner?.id === c.id ? 'bg-primary-subtle' : ''
                  }`}
                >
                  <AvatarBadge name={c.name} size="sm" />
                  <div>
                    <div className="fw-semibold small">{c.name}</div>
                    {c.privacy.showOnlineStatus && <StatusIndicator status={c.availabilityStatus} />}
                  </div>
                </Link>
              ))
            ) : (
              <p className="small text-muted mb-0">
                Visit <Link to="/matches">Matches</Link> to message real members.
              </p>
            )}
          </div>
        </aside>

        <section className="col-md-8" aria-label="Active chat thread">
          <div className="ss-card h-100">
            {activePartner ? (
              <>
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 border-bottom pb-2 mb-3">
                  <div>
                    <div className="d-flex align-items-center gap-2">
                      <strong>{activePartner.name}</strong>
                      <span
                        className={`small ${partnerIsLive ? 'text-success' : 'text-muted'}`}
                      >
                        {partnerIsLive ? '• Live now' : '• Offline'}
                      </span>
                    </div>
                    {partnerTyping && (
                      <div className="small text-primary">Typing…</div>
                    )}
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-success"
                      onClick={() => startCall(activePartner.id, activePartner.name, 'audio')}
                    >
                      <i className="bi bi-telephone me-1" aria-hidden="true" />
                      Audio
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => startCall(activePartner.id, activePartner.name, 'video')}
                    >
                      <i className="bi bi-camera-video me-1" aria-hidden="true" />
                      Video
                    </button>
                    <button
                      type="button"
                      className="btn-ss-outline btn-sm"
                      onClick={() =>
                        openRatingPrompt({
                          targetUserId: activePartner.id,
                          targetName: activePartner.name,
                          sessionId: null,
                          contextLabel: 'your chat interaction',
                        })
                      }
                      aria-label={`Rate ${activePartner.name}`}
                      title="Rate your interaction"
                    >
                      <i className="bi bi-star me-1" aria-hidden="true" />
                      Rate
                    </button>
                    <button
                      type="button"
                      className="btn-ss-outline btn-sm"
                      onClick={() => {
                        setSelectedResourceId(resources[0]?.id || 0);
                        setShareOpen(true);
                      }}
                    >
                      Share Resource
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger"
                      onClick={() => setReportOpen(true)}
                      aria-label={`Report ${activePartner.name}`}
                    >
                      <i className="bi bi-flag" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {showChatRatePrompt && (
                  <div
                    className="alert alert-light border d-flex flex-wrap justify-content-between align-items-center gap-2 py-2 px-3 mb-3 small"
                    role="status"
                  >
                    <span>
                      How was your interaction with <strong>{activePartner.name}</strong>? Share a
                      rating to update their average.
                    </span>
                    <div className="d-flex align-items-center gap-2">
                      <button
                        type="button"
                        className="btn-ss-primary btn-sm"
                        onClick={() =>
                          openRatingPrompt({
                            targetUserId: activePartner.id,
                            targetName: activePartner.name,
                            sessionId: null,
                            contextLabel: 'your chat interaction',
                          })
                        }
                      >
                        Rate Experience
                      </button>
                      <button
                        type="button"
                        className="btn-close"
                        aria-label="Dismiss rating prompt"
                        onClick={() =>
                          setDismissedPromptIds((prev) =>
                            prev.includes(activePartner.id) ? prev : [...prev, activePartner.id]
                          )
                        }
                      />
                    </div>
                  </div>
                )}

                <div className="ss-chat-box mb-3">
                  {thread.length ? (
                    thread.map((msg) => {
                      const att = msg.resourceId
                        ? resources.find((r) => r.id === msg.resourceId)
                        : null;
                      return (
                        <div key={msg.id} className={`ss-bubble ${msg.from === currentUser.id ? 'me' : ''}`}>
                          {msg.text}
                          {att && (
                            <div className="mt-2 p-2 rounded small bg-light text-dark border">
                              <strong>{att.title}</strong>
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="m-auto small text-muted">Start the conversation.</div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {msgError && (
                  <div className="alert alert-danger small py-2" role="alert">
                    {msgError}
                  </div>
                )}

                <form onSubmit={(e) => void handleSend(e)} noValidate className="d-flex gap-2">
                  <label htmlFor="chatInput" className="visually-hidden">
                    Message text
                  </label>
                  <input
                    id="chatInput"
                    type="text"
                    className="form-control"
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      if (msgError) setMsgError('');
                      sendSignal(activePartner.id, 'chat:typing', {});
                    }}
                    placeholder="Type a message (no phone numbers or personal emails)..."
                  />
                  <button type="submit" className="btn-ss-primary" disabled={sending}>
                    {sending ? 'Sending…' : 'Send'}
                  </button>
                </form>
              </>
            ) : (
              <p className="text-muted mb-0">Select a partner to start chatting.</p>
            )}
          </div>
        </section>
      </div>

      <ModalDialog
        isOpen={shareOpen}
        title="Share Resource in Chat"
        onClose={() => setShareOpen(false)}
        onConfirm={() => void handleShareResource()}
        confirmLabel="Share"
      >
        {resources.length ? (
          <div>
            <label htmlFor="shareResSelect" className="form-label small fw-semibold">
              Select Resource
            </label>
            <select
              id="shareResSelect"
              className="form-select"
              value={selectedResourceId}
              onChange={(e) => setSelectedResourceId(Number(e.target.value))}
            >
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="small text-muted mb-0">Add a resource first in Learning Resources.</p>
        )}
      </ModalDialog>

      <ModalDialog
        isOpen={reportOpen}
        title={activePartner ? `Report ${activePartner.name}` : 'Report User'}
        onClose={() => setReportOpen(false)}
        onConfirm={() => {
          if (activePartner) {
            void reportUser(activePartner.id, reportReason, reportDetails);
          }
          setReportOpen(false);
          setReportDetails('');
        }}
        confirmLabel="Submit Report"
      >
        <div className="d-grid gap-3">
          <div>
            <label htmlFor="chatRpReason" className="form-label small fw-semibold">
              Reason
            </label>
            <select
              id="chatRpReason"
              className="form-select"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
            >
              <option>Inappropriate Behavior</option>
              <option>Missed Scheduled Session</option>
              <option>Sharing Prohibited Contact Info</option>
            </select>
          </div>
          <div>
            <label htmlFor="chatRpDetails" className="form-label small fw-semibold">
              Details
            </label>
            <textarea
              id="chatRpDetails"
              className="form-control"
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
