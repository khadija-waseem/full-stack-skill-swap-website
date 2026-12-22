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
    { urls: 'stun:stun3.l.google.com:19302' },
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
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const remoteAudioStreamRef = useRef<MediaStream | null>(null);
  const remoteVideoStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const onEndRef = useRef(onEnd);
  const endedRef = useRef(false);
  const wasConnectedRef = useRef(false);
  const hasRemoteAudioTrackRef = useRef(false);
  const ringTimeoutRef = useRef<number | null>(null);

  const [status, setStatus] = useState('Connecting…');
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [hasRemoteAudio, setHasRemoteAudio] = useState(false);
  const [hasLocalMic, setHasLocalMic] = useState(false);
  const [hasLocalVideo, setHasLocalVideo] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [remoteAudioLevel, setRemoteAudioLevel] = useState(0);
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

  const tryPlayRemoteAudio = async () => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    audioEl.muted = false;
    audioEl.volume = 1;
    try {
      await audioEl.play();
      setAudioBlocked(false);
    } catch (err) {
      if (err instanceof Error && err.name === 'NotAllowedError') {
        setAudioBlocked(true);
      }
    }
  };

  useEffect(() => {
    if (!partnerId || !partnerName) return;
    let active = true;
    endedRef.current = false;
    wasConnectedRef.current = false;
    hasRemoteAudioTrackRef.current = false;
    pendingIceRef.current = [];
    setMediaNotice(null);
    setMuted(false);
    setCameraOff(false);
    setHasRemoteVideo(false);
    setHasRemoteAudio(false);
    setHasLocalMic(false);
    setHasLocalVideo(false);
    setAudioBlocked(false);
    setMicLevel(0);
    setRemoteAudioLevel(0);
    setConnectedAt(null);

    const remoteAudioStream = new MediaStream();
    const remoteVideoStream = new MediaStream();
    remoteAudioStreamRef.current = remoteAudioStream;
    remoteVideoStreamRef.current = remoteVideoStream;

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteAudioStream;
      remoteAudioRef.current.muted = false;
      remoteAudioRef.current.volume = 1;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteVideoStream;
    }

    const startAudioMeters = (localStream: MediaStream | null, incomingAudio: MediaStream) => {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = audioCtxRef.current || new AudioCtx();
        audioCtxRef.current = ctx;
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }

        let localAnalyser: AnalyserNode | null = null;
        if (localStream && localStream.getAudioTracks().length > 0) {
          const src = ctx.createMediaStreamSource(localStream);
          localAnalyser = ctx.createAnalyser();
          localAnalyser.fftSize = 256;
          src.connect(localAnalyser);
        }

        let remoteAnalyser: AnalyserNode | null = null;
        const localBuf = new Uint8Array(128);
        const remoteBuf = new Uint8Array(128);

        if (meterTimerRef.current) window.clearInterval(meterTimerRef.current);
        meterTimerRef.current = window.setInterval(() => {
          if (!active) return;
          if (localAnalyser) {
            localAnalyser.getByteFrequencyData(localBuf);
            const avg = localBuf.reduce((s, v) => s + v, 0) / localBuf.length;
            setMicLevel(Math.min(100, Math.round((avg / 64) * 100)));
          }
          if (!remoteAnalyser && incomingAudio.getAudioTracks().length > 0) {
            try {
              const rSrc = ctx.createMediaStreamSource(incomingAudio);
              remoteAnalyser = ctx.createAnalyser();
              remoteAnalyser.fftSize = 256;
              rSrc.connect(remoteAnalyser);
            } catch {
              // Ignore if browser rejects analysing remote stream
            }
          }
          if (remoteAnalyser) {
            remoteAnalyser.getByteFrequencyData(remoteBuf);
            const avg = remoteBuf.reduce((s, v) => s + v, 0) / remoteBuf.length;
            setRemoteAudioLevel(Math.min(100, Math.round((avg / 64) * 100)));
          }
        }, 180);
      } catch {
        // Audio metering is strictly optional UI feedback
      }
    };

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
      const audioTracks = stream?.getAudioTracks() || [];
      const videoTracks = stream?.getVideoTracks() || [];

      if (stream) {
        audioTracks.forEach((track) => {
          track.enabled = true;
          pc.addTrack(track, stream);
        });
        videoTracks.forEach((track) => {
          track.enabled = true;
          pc.addTrack(track, stream);
        });
      }

      // Ensure receive-only transceivers exist if local mic/camera is unavailable
      if (audioTracks.length === 0) {
        try {
          pc.addTransceiver('audio', { direction: 'recvonly' });
        } catch {
          // Ignore if browser rejects transceiver
        }
      }
      if (callType === 'video' && videoTracks.length === 0) {
        try {
          pc.addTransceiver('video', { direction: 'recvonly' });
        } catch {
          // Ignore if browser rejects transceiver
        }
      }
    };

    const handleIncomingTrack = (track: MediaStreamTrack) => {
      if (!active) return;
      track.enabled = true;

      if (track.kind === 'audio') {
        const exists = remoteAudioStream.getAudioTracks().some((t) => t.id === track.id);
        if (!exists) {
          remoteAudioStream.addTrack(track);
        }
        hasRemoteAudioTrackRef.current = true;
        setHasRemoteAudio(true);

        const audioEl = remoteAudioRef.current;
        if (audioEl) {
          if (audioEl.srcObject !== remoteAudioStream) {
            audioEl.srcObject = remoteAudioStream;
          }
          void tryPlayRemoteAudio();
        }

        // Retry playback once the browser unmutes/activates the incoming audio track
        track.onunmute = () => {
          if (!active) return;
          void tryPlayRemoteAudio();
        };
      } else if (track.kind === 'video') {
        const exists = remoteVideoStream.getVideoTracks().some((t) => t.id === track.id);
        if (!exists) {
          remoteVideoStream.addTrack(track);
        }
        setHasRemoteVideo(true);

        const videoEl = remoteVideoRef.current;
        if (videoEl) {
          videoEl.muted = true;
          if (videoEl.srcObject !== remoteVideoStream) {
            videoEl.srcObject = remoteVideoStream;
          }
          void videoEl.play().catch(() => {});
        }
      }

      wasConnectedRef.current = true;
      setConnectedAt((prev) => prev ?? Date.now());
      setStatus('Connected (Live)');
      clearRingTimeout();
    };

    const createPeer = () => {
      if (pcRef.current) return pcRef.current;
      const pc = new RTCPeerConnection(RTC_CONFIG);

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendSignal(partnerId, 'call:ice', { candidate: e.candidate.toJSON() });
        }
      };

      pc.ontrack = (e) => {
        handleIncomingTrack(e.track);
        if (e.streams && e.streams[0]) {
          e.streams[0].getTracks().forEach((t) => {
            if (t.id !== e.track.id) handleIncomingTrack(t);
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (!active) return;
        if (pc.connectionState === 'connected') {
          wasConnectedRef.current = true;
          setConnectedAt((prev) => prev ?? Date.now());
          setStatus('Connected (Live)');
          clearRingTimeout();
          // Re-verify remote audio playback as soon as ICE/DTLS settles
          void tryPlayRemoteAudio();
          if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
            void audioCtxRef.current.resume().catch(() => {});
          }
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
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      };
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video:
            callType === 'video'
              ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }
              : false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return null;
        }
        stream.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });
        streamRef.current = stream;
        setHasLocalMic(stream.getAudioTracks().length > 0);
        if (stream.getAudioTracks().length === 0) {
          setMediaNotice('No microphone track detected — the other person cannot hear you.');
        }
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
              audio: audioConstraints,
              video: false,
            });
            if (!active) {
              audioOnly.getTracks().forEach((t) => t.stop());
              return null;
            }
            audioOnly.getAudioTracks().forEach((t) => {
              t.enabled = true;
            });
            streamRef.current = audioOnly;
            setHasLocalMic(audioOnly.getAudioTracks().length > 0);
            setMediaNotice('Camera unavailable — continuing with audio only.');
            return audioOnly;
          } catch {
            // Fall through to video-only attempt or receive-only
          }
          // Try video-only if mic failed/blocked so user sees clear audio warning
          try {
            const videoOnly = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
            });
            if (!active) {
              videoOnly.getTracks().forEach((t) => t.stop());
              return null;
            }
            streamRef.current = videoOnly;
            setHasLocalMic(false);
            if (localVideoRef.current && videoOnly.getVideoTracks().length > 0) {
              localVideoRef.current.srcObject = videoOnly;
              void localVideoRef.current.play().catch(() => {});
              setHasLocalVideo(true);
            }
            setMediaNotice('Microphone is blocked or unavailable — the other person cannot hear you.');
            return videoOnly;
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
      startAudioMeters(stream, remoteAudioStream);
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
          if (active && !endedRef.current && !hasRemoteAudioTrackRef.current && pc.connectionState !== 'connected') {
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
      if (meterTimerRef.current) {
        window.clearInterval(meterTimerRef.current);
        meterTimerRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      unsubscribe();
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      remoteAudioStreamRef.current = null;
      remoteVideoStreamRef.current = null;
    };
    // Intentionally exclude onEnd & state flags so renders never restart the call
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

  const handleEnableSound = () => {
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    void tryPlayRemoteAudio();
  };

  const toggleMute = () => {
    const tracks = streamRef.current?.getAudioTracks() || [];
    const nextMuted = !muted;
    tracks.forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMuted(nextMuted);
    if (nextMuted) setMicLevel(0);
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
    <section
      className="ss-call-panel"
      aria-live="polite"
      aria-label="Active peer call"
      onClick={() => {
        if (audioBlocked) handleEnableSound();
      }}
    >
      {/* Dedicated always-mounted audio element keeps remote voice clear for both audio and video calls */}
      <audio ref={remoteAudioRef} autoPlay playsInline />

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

      {audioBlocked && (
        <div className="px-3 py-2 bg-warning text-dark d-flex justify-content-between align-items-center gap-2 small">
          <span>
            <i className="bi bi-volume-mute-fill me-1" aria-hidden="true" />
            Browser paused call audio.
          </span>
          <button type="button" className="btn btn-sm btn-dark py-0" onClick={handleEnableSound}>
            Enable Sound
          </button>
        </div>
      )}

      {mediaNotice && (
        <div className="px-3 py-2 small bg-warning-subtle text-dark border-bottom">
          {mediaNotice}
        </div>
      )}

      <div className="ss-call-videos">
        {callType === 'video' ? (
          <>
            <video
              ref={remoteVideoRef}
              autoPlay
              muted
              playsInline
              className="w-100 rounded"
              style={{ display: hasRemoteVideo ? 'block' : 'none', maxHeight: '240px', objectFit: 'cover' }}
            />
            {!hasRemoteVideo && (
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
            <i className="bi bi-telephone-outbound fs-2 d-block mb-2" aria-hidden="true" />
            <div>{connectedAt ? `Live audio with ${partnerName}` : status}</div>
          </div>
        )}
      </div>

      {connectedAt && (
        <div className="px-3 py-2 bg-dark bg-opacity-75 text-light small d-flex justify-content-between align-items-center gap-3">
          <div className="d-flex align-items-center gap-2 flex-grow-1">
            <i
              className={`bi ${!hasLocalMic || muted ? 'bi-mic-mute-fill text-warning' : 'bi-mic-fill text-success'}`}
              aria-hidden="true"
            />
            <div className="progress flex-grow-1" style={{ height: '6px' }}>
              <div
                className={`progress-bar ${muted || !hasLocalMic ? 'bg-warning' : 'bg-success'}`}
                style={{ width: `${muted || !hasLocalMic ? 0 : micLevel}%` }}
              />
            </div>
            <span className="ss-mono" style={{ fontSize: '0.7rem' }}>Mic</span>
          </div>
          <div className="d-flex align-items-center gap-2 flex-grow-1">
            <i
              className={`bi ${hasRemoteAudio && !audioBlocked ? 'bi-volume-up-fill text-info' : 'bi-volume-mute-fill text-warning'}`}
              aria-hidden="true"
            />
            <div className="progress flex-grow-1" style={{ height: '6px' }}>
              <div
                className="progress-bar bg-info"
                style={{ width: `${hasRemoteAudio && !audioBlocked ? remoteAudioLevel : 0}%` }}
              />
            </div>
            <span className="ss-mono" style={{ fontSize: '0.7rem' }}>Audio</span>
          </div>
        </div>
      )}

      <div className="ss-call-controls">
        <button
          type="button"
          className={`btn btn-sm ${muted ? 'btn-warning text-dark' : 'btn-outline-light'}`}
          onClick={toggleMute}
          aria-pressed={muted}
          disabled={!hasLocalMic}
        >
          <i className={`bi ${muted ? 'bi-mic-mute-fill' : 'bi-mic-fill'} me-1`} aria-hidden="true" />
          {!hasLocalMic ? 'No Mic' : muted ? 'Unmute' : 'Mute'}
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
