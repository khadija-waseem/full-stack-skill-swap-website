import React, { useEffect, useRef, useState } from 'react';
import { useSkillSwap } from '../context/SkillSwapContext';

interface CallOverlayProps {
  partnerId: number | null;
  partnerName: string | null;
  callType: 'audio' | 'video';
  isInitiator?: boolean;
  onEnd: (didConnect?: boolean) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  partnerId,
  partnerName,
  callType,
  isInitiator = true,
  onEnd,
}) => {
  const { sendSignal, subscribeSignals, wsConnected } = useSkillSwap();
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteMediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const onEndRef = useRef(onEnd);
  const endedRef = useRef(false);
  const wasConnectedRef = useRef(false);
  const ringTimeoutRef = useRef<number | null>(null);

  const [status, setStatus] = useState('Connecting…');
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [hasLocalVideo, setHasLocalVideo] = useState(false);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Keep latest onEnd callback without restarting the WebRTC session
  useEffect(() => {
    onEndRef.current = onEnd;
  }, [onEnd]);

  // Live call duration timer
  useEffect(() => {
    if (!connectedAt) {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - connectedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [connectedAt]);

  useEffect(() => {
    if (!partnerId || !partnerName) return;
    let active = true;
    endedRef.current = false;
    wasConnectedRef.current = false;
    pendingIceRef.current = [];
    setMediaNotice(null);
    setMuted(false);
    setCameraOff(false);
    setHasRemoteStream(false);
    setHasLocalVideo(false);
    setConnectedAt(null);

    const scheduleAutoClose = (delayMs = 1800) => {
      if (endedRef.current) return;
      endedRef.current = true;
      window.setTimeout(() => {
        if (active) onEndRef.current(wasConnectedRef.current);
      }, delayMs);
    };

    const clearRingTimeout = () => {
      if (ringTimeoutRef.current) {
        window.clearTimeout(ringTimeoutRef.current);
        ringTimeoutRef.current = null;
      }
    };

    const flushPendingIce = async (pc: RTCPeerConnection) => {
      if (!pc.remoteDescription) return;
      const queued = [...pendingIceRef.current];
      pendingIceRef.current = [];
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore individual stale candidates
        }
      }
    };

    const attachLocalTracks = (pc: RTCPeerConnection, stream: MediaStream | null) => {
      const hasAudio = Boolean(stream?.getAudioTracks().length);
      const hasVideo = Boolean(stream?.getVideoTracks().length);
      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }
      // Ensure receive-only transceivers exist if local mic/camera is unavailable
      if (!hasAudio) {
        try {
          pc.addTransceiver('audio', { direction: 'recvonly' });
        } catch {
          // Ignore if browser rejects transceiver
        }
      }
      if (callType === 'video' && !hasVideo) {
        try {
          pc.addTransceiver('video', { direction: 'recvonly' });
        } catch {
          // Ignore if browser rejects transceiver
        }
      }
    };

    const createPeer = () => {
      if (pcRef.current) return pcRef.current;
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remoteStream = new MediaStream();

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendSignal(partnerId, 'call:ice', { candidate: e.candidate.toJSON() });
        }
      };

      pc.ontrack = (e) => {
        const el = remoteMediaRef.current;
        if (e.streams && e.streams[0]) {
          if (el) {
            el.srcObject = e.streams[0];
            void el.play().catch(() => {});
          }
        } else {
          remoteStream.addTrack(e.track);
          if (el) {
            el.srcObject = remoteStream;
            void el.play().catch(() => {});
          }
        }
        wasConnectedRef.current = true;
        setHasRemoteStream(true);
        setConnectedAt((prev) => prev ?? Date.now());
        setStatus('Connected (Live)');
        clearRingTimeout();
      };

      pc.onconnectionstatechange = () => {
        if (!active) return;
        if (pc.connectionState === 'connected') {
          wasConnectedRef.current = true;
          setConnectedAt((prev) => prev ?? Date.now());
          setStatus('Connected (Live)');
          clearRingTimeout();
        } else if (pc.connectionState === 'connecting') {
          setStatus('Connecting media…');
        } else if (pc.connectionState === 'disconnected') {
          setStatus('Reconnecting…');
        } else if (pc.connectionState === 'failed') {
          setStatus('Connection failed — check network/firewall');
        }
      };

      pcRef.current = pc;
      return pc;
    };

    const acquireLocalMedia = async (): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('Browser requires HTTPS to access microphone/camera. Receive-only mode active.');
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
          video:
            callType === 'video'
              ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }
              : false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return null;
        }
        streamRef.current = stream;
        if (localVideoRef.current && callType === 'video' && stream.getVideoTracks().length > 0) {
          localVideoRef.current.srcObject = stream;
          void localVideoRef.current.play().catch(() => {});
          setHasLocalVideo(true);
        }
        return stream;
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (callType === 'video') {
          // Graceful fallback: try audio-only if camera failed/busy
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true },
              video: false,
            });
            if (!active) {
              audioOnly.getTracks().forEach((t) => t.stop());
              return null;
            }
            streamRef.current = audioOnly;
            setMediaNotice('Camera unavailable — continuing with audio only.');
            return audioOnly;
          } catch {
            // Fall through to receive-only
          }
        }
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setMediaNotice('Microphone/camera blocked. Allow access in your browser address bar.');
        } else {
          setMediaNotice('No mic/camera detected — joined in receive-only mode.');
        }
        return null;
      }
    };

    const mediaReadyPromise = (async () => {
      const stream = await acquireLocalMedia();
      if (!active) return null;
      const pc = createPeer();
      attachLocalTracks(pc, stream);
      return pc;
    })();

    const unsubscribe = subscribeSignals(async (sig) => {
      if (!active || sig.payload.fromUserId !== partnerId) return;
      try {
        if (sig.event === 'call:ringing' && isInitiator) {
          setStatus(`Ringing ${partnerName}…`);
        } else if (sig.event === 'call:unavailable' && isInitiator) {
          clearRingTimeout();
          const reason = sig.payload.reason === 'blocked' ? 'blocked' : 'offline';
          setStatus(
            reason === 'offline'
              ? `${partnerName} is currently offline.`
              : `Unable to reach ${partnerName}.`
          );
          scheduleAutoClose(2200);
        } else if (sig.event === 'call:accept' && isInitiator) {
          clearRingTimeout();
          setStatus('Setting up live connection…');
          const pc = await mediaReadyPromise;
          if (!active || !pc) return;
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: callType === 'video',
          });
          await pc.setLocalDescription(offer);
          sendSignal(partnerId, 'call:offer', { sdp: offer, callType });
        } else if (sig.event === 'call:offer') {
          clearRingTimeout();
          const pc = await mediaReadyPromise;
          if (!active || !pc) return;
          await pc.setRemoteDescription(
            new RTCSessionDescription(sig.payload.sdp as RTCSessionDescriptionInit)
          );
          await flushPendingIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal(partnerId, 'call:answer', { sdp: answer });
          setStatus('Connecting live media…');
        } else if (sig.event === 'call:answer') {
          const pc = pcRef.current;
          if (!pc) return;
          await pc.setRemoteDescription(
            new RTCSessionDescription(sig.payload.sdp as RTCSessionDescriptionInit)
          );
          await flushPendingIce(pc);
        } else if (sig.event === 'call:ice' && sig.payload.candidate) {
          const candidate = sig.payload.candidate as RTCIceCandidateInit;
          const pc = pcRef.current;
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } else {
            pendingIceRef.current.push(candidate);
          }
        } else if (sig.event === 'call:reject') {
          clearRingTimeout();
          setStatus(`${partnerName} declined the call.`);
          scheduleAutoClose(1500);
        } else if (sig.event === 'call:end') {
          clearRingTimeout();
          setStatus('Call ended.');
          scheduleAutoClose(1000);
        }
      } catch {
        // Keep call alive on transient negotiation error
      }
    });

    void mediaReadyPromise.then((pc) => {
      if (!active || !pc || endedRef.current) return;
      if (isInitiator) {
        const sent = sendSignal(partnerId, 'call:ring', { callType });
        setStatus(sent ? `Calling ${partnerName}…` : 'Reconnecting to live server…');
        ringTimeoutRef.current = window.setTimeout(() => {
          if (active && !endedRef.current && !hasRemoteStream && pc.connectionState !== 'connected') {
            sendSignal(partnerId, 'call:end', {});
            setStatus(`No answer from ${partnerName}.`);
            scheduleAutoClose(1800);
          }
        }, 30_000);
      } else {
        setStatus(`Joining ${partnerName}…`);
        sendSignal(partnerId, 'call:accept', { callType });
      }
    });

    return () => {
      active = false;
      clearRingTimeout();
      unsubscribe();
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
    // Intentionally exclude onEnd & hasRemoteStream so renders never restart the call
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerId, partnerName, callType, isInitiator, sendSignal, subscribeSignals]);

  // If WS drops & reconnects before call is answered, remind user
  useEffect(() => {
    if (!wsConnected && partnerId && !connectedAt) {
      setStatus('Live connection interrupted — reconnecting…');
    }
  }, [wsConnected, partnerId, connectedAt]);

  if (!partnerName || !partnerId) return null;

  const handleHangup = () => {
    if (!endedRef.current) {
      endedRef.current = true;
      sendSignal(partnerId, 'call:end', {});
    }
    onEndRef.current(wasConnectedRef.current);
  };

  const toggleMute = () => {
    const tracks = streamRef.current?.getAudioTracks() || [];
    const nextMuted = !muted;
    tracks.forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  };

  const toggleCamera = () => {
    const tracks = streamRef.current?.getVideoTracks() || [];
    const nextOff = !cameraOff;
    tracks.forEach((t) => {
      t.enabled = !nextOff;
    });
    setCameraOff(nextOff);
  };

  return (
    <section className="ss-call-panel" aria-live="polite" aria-label="Active peer call">
      <div className="ss-call-topbar">
        <div>
          <div className="fw-bold d-flex align-items-center gap-2">
            <span>{partnerName}</span>
            {connectedAt && (
              <span className="badge bg-success ss-mono">{formatDuration(elapsedSec)}</span>
            )}
          </div>
          <div className="small opacity-75">{status}</div>
        </div>
        <button type="button" className="btn btn-sm btn-light" onClick={handleHangup} aria-label="Close call">
          ×
        </button>
      </div>

      {mediaNotice && (
        <div className="px-3 py-2 small bg-warning-subtle text-dark border-bottom">
          {mediaNotice}
        </div>
      )}

      <div className="ss-call-videos">
        {callType === 'video' ? (
          <>
            <video
              ref={remoteMediaRef as React.RefObject<HTMLVideoElement>}
              autoPlay
              playsInline
              className="w-100 rounded"
              style={{ display: hasRemoteStream ? 'block' : 'none', maxHeight: '240px', objectFit: 'cover' }}
            />
            {!hasRemoteStream && (
              <div className="text-center small text-light opacity-75 py-4">
                <i className="bi bi-camera-video fs-2 d-block mb-2" aria-hidden="true" />
                {status}
              </div>
            )}
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="ss-local-pip"
              style={{ display: hasLocalVideo && !cameraOff ? 'block' : 'none' }}
            />
          </>
        ) : (
          <div className="text-center small text-light opacity-75 py-3">
            <audio ref={remoteMediaRef as React.RefObject<HTMLAudioElement>} autoPlay playsInline />
            <i className="bi bi-telephone-outbound fs-2 d-block mb-2" aria-hidden="true" />
            <div>{connectedAt ? `Live audio with ${partnerName}` : status}</div>
          </div>
        )}
      </div>

      <div className="ss-call-controls">
        <button
          type="button"
          className={`btn btn-sm ${muted ? 'btn-warning text-dark' : 'btn-outline-light'}`}
          onClick={toggleMute}
          aria-pressed={muted}
        >
          <i className={`bi ${muted ? 'bi-mic-mute-fill' : 'bi-mic-fill'} me-1`} aria-hidden="true" />
          {muted ? 'Unmute' : 'Mute'}
        </button>

        {callType === 'video' && (
          <button
            type="button"
            className={`btn btn-sm ${cameraOff ? 'btn-warning text-dark' : 'btn-outline-light'}`}
            onClick={toggleCamera}
            aria-pressed={cameraOff}
          >
            <i className={`bi ${cameraOff ? 'bi-camera-video-off-fill' : 'bi-camera-video-fill'} me-1`} aria-hidden="true" />
            {cameraOff ? 'Camera On' : 'Camera Off'}
          </button>
        )}

        <button type="button" className="btn btn-danger btn-sm" onClick={handleHangup}>
          <i className="bi bi-telephone-x-fill me-1" aria-hidden="true" />
          End Call
        </button>
      </div>
    </section>
  );
};
