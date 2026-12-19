import React, { useEffect, useRef, useState } from 'react';
import { useSkillSwap } from '../context/SkillSwapContext';

interface CallOverlayProps {
  partnerId: number | null;
  partnerName: string | null;
  callType: 'audio' | 'video';
  isInitiator?: boolean;
  onEnd: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export const CallOverlay: React.FC<CallOverlayProps> = ({
  partnerId,
  partnerName,
  callType,
  isInitiator = true,
  onEnd,
}) => {
  const { sendSignal, subscribeSignals } = useSkillSwap();
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const [status, setStatus] = useState('Connecting…');
  const [muted, setMuted] = useState(false);
  const [hasRemoteStream, setHasRemoteStream] = useState(false);

  useEffect(() => {
    if (!partnerId || !partnerName) return;
    let active = true;

    const cleanupMedia = () => {
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setHasRemoteStream(false);
    };

    const createPeer = () => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendSignal(partnerId, 'call:ice', { candidate: e.candidate });
        }
      };
      pc.ontrack = (e) => {
        if (remoteVideoRef.current && e.streams[0]) {
          remoteVideoRef.current.srcObject = e.streams[0];
          setHasRemoteStream(true);
          setStatus('Connected (Live Peer-to-Peer)');
        }
      };
      pc.onconnectionstatechange = () => {
        if (!active) return;
        if (pc.connectionState === 'connected') setStatus('Connected (Live Peer-to-Peer)');
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          setStatus('Peer disconnected — retrying…');
        }
      };
      pcRef.current = pc;
      return pc;
    };

    const unsubscribe = subscribeSignals(async (sig) => {
      if (!active || sig.payload.fromUserId !== partnerId) return;
      try {
        if (sig.event === 'call:accept' && isInitiator) {
          const pc = pcRef.current || createPeer();
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignal(partnerId, 'call:offer', { sdp: offer, callType });
          setStatus('Exchanging secure media stream…');
        } else if (sig.event === 'call:offer') {
          const pc = pcRef.current || createPeer();
          await pc.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp as RTCSessionDescriptionInit));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal(partnerId, 'call:answer', { sdp: answer });
          setStatus('Connecting peer stream…');
        } else if (sig.event === 'call:answer' && pcRef.current) {
          await pcRef.current.setRemoteDescription(
            new RTCSessionDescription(sig.payload.sdp as RTCSessionDescriptionInit)
          );
        } else if (sig.event === 'call:ice' && pcRef.current && sig.payload.candidate) {
          await pcRef.current.addIceCandidate(
            new RTCIceCandidate(sig.payload.candidate as RTCIceCandidateInit)
          );
        } else if (sig.event === 'call:reject' || sig.event === 'call:end') {
          setStatus(sig.event === 'call:reject' ? 'Call declined' : 'Call ended');
          window.setTimeout(() => {
            if (active) onEnd();
          }, 900);
        }
      } catch {
        // Ignore transient WebRTC negotiation errors
      }
    });

    const start = async () => {
      const pc = createPeer();
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: callType === 'video',
          });
          if (!active) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          stream.getTracks().forEach((track) => pc.addTrack(track, stream));
          if (localVideoRef.current && callType === 'video') {
            localVideoRef.current.srcObject = stream;
          }
        } catch {
          setStatus('Microphone/camera unavailable — signaling active without local media');
        }
      } else {
        setStatus('Media requires HTTPS — signaling active');
      }

      if (isInitiator) {
        sendSignal(partnerId, 'call:ring', { callType });
        setStatus(`Calling ${partnerName}…`);
      } else {
        sendSignal(partnerId, 'call:accept', { callType });
        setStatus(`Joining ${partnerName}…`);
      }
    };

    void start();

    return () => {
      active = false;
      unsubscribe();
      cleanupMedia();
    };
  }, [partnerId, partnerName, callType, isInitiator, sendSignal, subscribeSignals, onEnd]);

  if (!partnerName || !partnerId) return null;

  const handleHangup = () => {
    sendSignal(partnerId, 'call:end', {});
    onEnd();
  };

  const toggleMute = () => {
    const track = streamRef.current?.getAudioTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
    }
    setMuted((m) => !m);
  };

  return (
    <section className="ss-call-panel" aria-live="polite" aria-label="Active peer call">
      <div className="ss-call-topbar">
        <div>
          <div className="fw-bold">{partnerName}</div>
          <div className="small opacity-75">{status}</div>
        </div>
        <button type="button" className="btn btn-sm btn-light" onClick={handleHangup} aria-label="Close call">
          ×
        </button>
      </div>
      <div className="ss-call-videos">
        {callType === 'video' ? (
          <>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-100 rounded"
              style={{ display: hasRemoteStream ? 'block' : 'none', maxHeight: '220px', objectFit: 'cover' }}
            />
            {!hasRemoteStream && (
              <div className="text-center small text-light opacity-75 py-4">
                <i className="bi bi-camera-video fs-2 d-block mb-2" aria-hidden="true" />
                Waiting for {partnerName} to join…
              </div>
            )}
            <video ref={localVideoRef} autoPlay muted playsInline className="ss-local-pip" />
          </>
        ) : (
          <div className="text-center small text-light opacity-75 py-3">
            <audio ref={remoteVideoRef} autoPlay playsInline />
            <i className="bi bi-telephone-outbound fs-2 d-block mb-2" aria-hidden="true" />
            Audio session with {partnerName}
          </div>
        )}
      </div>
      <div className="ss-call-controls">
        <button type="button" className="btn btn-outline-light btn-sm" onClick={toggleMute}>
          <i className={`bi ${muted ? 'bi-mic' : 'bi-mic-mute'} me-1`} aria-hidden="true" />
          {muted ? 'Unmute' : 'Mute'}
        </button>
        <button type="button" className="btn btn-danger btn-sm" onClick={handleHangup}>
          <i className="bi bi-telephone-x me-1" aria-hidden="true" />
          End Call
        </button>
      </div>
    </section>
  );
};
