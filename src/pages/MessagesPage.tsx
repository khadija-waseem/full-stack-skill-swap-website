import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AvatarBadge } from '../components/AvatarBadge';
import { CallOverlay } from '../components/CallOverlay';
import { ModalDialog } from '../components/ModalDialog';
import { StatusIndicator } from '../components/StatusIndicator';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

export const MessagesPage: React.FC = () => {
  const {
    currentUser,
    contacts,
    resources,
    getThread,
    sendMessage,
    reportUser,
    sendSignal,
    subscribeSignals,
  } = useSkillSwap();
  useDocumentTitle('In-Platform Messaging');

  const [searchParams] = useSearchParams();
  const requestedId = Number(searchParams.get('with'));
  const activePartner = contacts.find((c) => c.id === requestedId) || contacts[0] || null;

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [msgError, setMsgError] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedResourceId, setSelectedResourceId] = useState<number>(resources[0]?.id || 0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Inappropriate Behavior');
  const [reportDetails, setReportDetails] = useState('');
  const [partnerTyping, setPartnerTyping] = useState(false);

  const [callState, setCallState] = useState<{
    partnerId: number | null;
    partnerName: string | null;
    type: 'audio' | 'video';
    isInitiator: boolean;
  }>({
    partnerId: null,
    partnerName: null,
    type: 'audio',
    isInitiator: true,
  });

  const [incomingCall, setIncomingCall] = useState<{
    fromUserId: number;
    fromName: string;
    callType: 'audio' | 'video';
  } | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const thread = activePartner ? getThread(activePartner.id) : [];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread.length, activePartner?.id]);

  // Listen for live incoming calls & typing indicators over WebSocket
  useEffect(() => {
    const unsubscribe = subscribeSignals((sig) => {
      const fromId = sig.payload.fromUserId;
      const fromName = sig.payload.fromName || 'Member';
      if (!fromId) return;

      if (sig.event === 'chat:typing' && activePartner?.id === fromId) {
        setPartnerTyping(true);
        if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = window.setTimeout(() => setPartnerTyping(false), 2000);
      } else if (sig.event === 'call:ring') {
        setIncomingCall({
          fromUserId: fromId,
          fromName,
          callType: sig.payload.callType === 'video' ? 'video' : 'audio',
        });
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

      {incomingCall && (
        <div
          className="alert alert-primary d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3"
          role="alert"
        >
          <div>
            <strong>Incoming {incomingCall.callType} call</strong> from {incomingCall.fromName}
          </div>
          <div className="d-flex gap-2">
            <button
              type="button"
              className="btn btn-sm btn-success"
              onClick={() => {
                setCallState({
                  partnerId: incomingCall.fromUserId,
                  partnerName: incomingCall.fromName,
                  type: incomingCall.callType,
                  isInitiator: false,
                });
                setIncomingCall(null);
              }}
            >
              Accept
            </button>
            <button
              type="button"
              className="btn btn-sm btn-outline-danger"
              onClick={() => {
                sendSignal(incomingCall.fromUserId, 'call:reject', {});
                setIncomingCall(null);
              }}
            >
              Decline
            </button>
          </div>
        </div>
      )}

      <div className="row g-3">
        <aside className="col-md-4" aria-label="Partner conversations">
          <div className="ss-card p-3 h-100">
            {contacts.length ? (
              contacts.map((c) => (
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
              <p className="small text-muted mb-0">Match or book a session to unlock chat.</p>
            )}
          </div>
        </aside>

        <section className="col-md-8" aria-label="Active chat thread">
          <div className="ss-card h-100">
            {activePartner ? (
              <>
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 border-bottom pb-2 mb-3">
                  <div>
                    <strong>{activePartner.name}</strong>
                    {partnerTyping && (
                      <div className="small text-primary">Typing…</div>
                    )}
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-success"
                      onClick={() =>
                        setCallState({
                          partnerId: activePartner.id,
                          partnerName: activePartner.name,
                          type: 'audio',
                          isInitiator: true,
                        })
                      }
                    >
                      <i className="bi bi-telephone me-1" aria-hidden="true" />
                      Audio
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary"
                      onClick={() =>
                        setCallState({
                          partnerId: activePartner.id,
                          partnerName: activePartner.name,
                          type: 'video',
                          isInitiator: true,
                        })
                      }
                    >
                      <i className="bi bi-camera-video me-1" aria-hidden="true" />
                      Video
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

      <CallOverlay
        partnerId={callState.partnerId}
        partnerName={callState.partnerName}
        callType={callState.type}
        isInitiator={callState.isInitiator}
        onEnd={() => setCallState((prev) => ({ ...prev, partnerId: null, partnerName: null }))}
      />
    </div>
  );
};
