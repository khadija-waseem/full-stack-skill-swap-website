import React, { useEffect, useRef, useState } from 'react';
import { useSkillSwap } from '../context/SkillSwapContext';

interface CallOverlayProps {
  partnerId: number | null;
  partnerName: string | null;
  callType: 'audio' | 'video';
  isInitiator?: boolean;
  onEnd: (didConnect?: boolean) => void;
}

const DEFAULT_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.stun.twilio.com:3478' },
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
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const statsTimerRef = useRef<number | null>(null);
  const iceRetryTimerRef = useRef<number | null>(null);
  const prevBytesSentRef = useRef(0);
  const prevBytesRecvRef = useRef(0);
  const onEndRef = useRef(onEnd);
  const endedRef = useRef(false);
  const wasConnectedRef = useRef(false);
  const ringTimeoutRef = useRef<number | null>(null);
  const remoteAudioTrackRef = useRef<MediaStreamTrack | null>(null);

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
  const [audioFlowLabel, setAudioFlowLabel] = useState('');
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    onEndRef.current = onEnd;
  }, [onEnd]);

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

  const forcePlayRemoteAudio = async (freshTrack?: MediaStreamTrack | null) => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    const track = freshTrack || remoteAudioTrackRef.current;
    if (track) {
      track.enabled = true;
      // Assign a fresh MediaStream containing only the remote audio track so Chrome always binds the decoder sink
      audioEl.srcObject = new MediaStream([track]);
    }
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
    pendingIceRef.current = [];
    remoteAudioTrackRef.current = null;
    prevBytesSentRef.current = 0;
    prevBytesRecvRef.current = 0;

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
    setAudioFlowLabel('');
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

    const clearIceRetry = () => {
      if (iceRetryTimerRef.current) {
        window.clearTimeout(iceRetryTimerRef.current);
        iceRetryTimerRef.current = null;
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
          // Ignore stale candidates
        }
      }
    };

    const ensureAudioSendRecv = (pc: RTCPeerConnection, stream: MediaStream | null) => {
      const localAudio = stream?.getAudioTracks()[0] || null;
      const audioTransceiver = pc.getTransceivers().find(
        (tr) => tr.receiver?.track?.kind === 'audio' || tr.sender?.track?.kind === 'audio'
      );
      if (audioTransceiver) {
        if (localAudio) {
          localAudio.enabled = true;
          audioTransceiver.direction = 'sendrecv';
          if (audioTransceiver.sender.track !== localAudio) {
            void audioTransceiver.sender.replaceTrack(localAudio).catch(() => {});
          }
        } else if (audioTransceiver.direction === 'inactive') {
          audioTransceiver.direction = 'recvonly';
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

      if (audioTracks.length === 0) {
        try {
          pc.addTransceiver('audio', { direction: 'recvonly' });
        } catch {
          // Ignore unsupported transceiver options
        }
      }
      if (callType === 'video' && videoTracks.length === 0) {
        try {
          pc.addTransceiver('video', { direction: 'recvonly' });
        } catch {
          // Ignore unsupported transceiver options
        }
      }
    };

    const handleIncomingTrack = (track: MediaStreamTrack) => {
      if (!active) return;
      track.enabled = true;

      if (track.kind === 'audio') {
        remoteAudioTrackRef.current = track;
        setHasRemoteAudio(true);
        void forcePlayRemoteAudio(track);

        track.onunmute = () => {
          if (!active) return;
          void forcePlayRemoteAudio(track);
        };
      } else if (track.kind === 'video') {
        setHasRemoteVideo(true);
        const videoEl = remoteVideoRef.current;
        if (videoEl) {
          videoEl.muted = true;
          videoEl.srcObject = new MediaStream([track]);
          void videoEl.play().catch(() => {});
        }
      }
    };

    // Real WebRTC getStats() polling — avoids Chromium crbug.com/933677 (AudioContext hijacking remote WebRTC audio)
    const startStatsPolling = (pc: RTCPeerConnection) => {
      if (statsTimerRef.current) window.clearInterval(statsTimerRef.current);
      statsTimerRef.current = window.setInterval(() => {
        if (!active || pc.connectionState === 'closed') return;
        void pc
          .getStats()
          .then((report) => {
            if (!active) return;
            let bytesSent = 0;
            let bytesRecv = 0;
            let localLevel = 0;
            let remoteLevel = 0;

            report.forEach((stat) => {
              if (stat.type === 'outbound-rtp' && stat.kind === 'audio') {
                bytesSent += Number(stat.bytesSent || 0);
              } else if (stat.type === 'inbound-rtp' && stat.kind === 'audio') {
                bytesRecv += Number(stat.bytesReceived || 0);
                if (typeof stat.audioLevel === 'number') {
                  remoteLevel = Math.max(remoteLevel, stat.audioLevel);
                }
              } else if (stat.type === 'media-source' && stat.kind === 'audio') {
                if (typeof stat.audioLevel === 'number') {
                  localLevel = Math.max(localLevel, stat.audioLevel);
                }
              }
            });

            const sentDelta = bytesSent - prevBytesSentRef.current;
            const recvDelta = bytesRecv - prevBytesRecvRef.current;
            prevBytesSentRef.current = bytesSent;
            prevBytesRecvRef.current = bytesRecv;

            setMicLevel(Math.min(100, Math.round(localLevel * 180)));
            setRemoteAudioLevel(Math.min(100, Math.round(remoteLevel * 180)));

            const iceOk = pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed';
            if (iceOk) {
              if (sentDelta > 0 && recvDelta > 0) {
                setAudioFlowLabel('Two-way audio live');
              } else if (sentDelta === 0 && recvDelta === 0) {
                setAudioFlowLabel('No audio packets yet — check network/Wi-Fi or mic');
              } else if (sentDelta === 0) {
                setAudioFlowLabel('Receiving audio only — check your mic');
              } else {
                setAudioFlowLabel('Sending audio only — waiting for partner voice');
              }
            } else if (pc.iceConnectionState === 'checking') {
              setAudioFlowLabel('Negotiating direct audio path…');
            } else if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
              setAudioFlowLabel('Network blocked direct audio — try same Wi-Fi');
            }
          })
          .catch(() => {});
      }, 900);
    };

    const loadRtcConfig = async (): Promise<RTCConfiguration> => {
      try {
        const resp = await fetch('/api/rtc-config');
        if (resp.ok) {
          const data = (await resp.json()) as { iceServers?: RTCIceServer[] };
          if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
            return { iceServers: data.iceServers };
          }
        }
      } catch {
        // Fallback to built-in STUN servers
      }
      return DEFAULT_RTC_CONFIG;
    };

    const createPeer = async (stream: MediaStream | null) => {
      if (pcRef.current) return pcRef.current;
      const cfg = await loadRtcConfig();
      if (!active) return null;
      const pc = new RTCPeerConnection(cfg);

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendSignal(partnerId, 'call:ice', { candidate: e.candidate.toJSON() });
        }
      };

      pc.ontrack = (e) => {
        handleIncomingTrack(e.track);
      };

      const markMediaConnected = () => {
        wasConnectedRef.current = true;
        setConnectedAt((prev) => prev ?? Date.now());
        setStatus('Connected (Live)');
        clearRingTimeout();
        clearIceRetry();
        void forcePlayRemoteAudio();
      };

      pc.oniceconnectionstatechange = () => {
        if (!active) return;
        const st = pc.iceConnectionState;
        if (st === 'connected' || st === 'completed') {
          markMediaConnected();
        } else if (st === 'checking') {
          setStatus('Connecting audio path…');
          clearIceRetry();
          iceRetryTimerRef.current = window.setTimeout(() => {
            if (!active || pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') return;
            setMediaNotice('Direct audio is slow on this network. Trying to reconnect — if it stays silent, both users should try the same Wi-Fi or mobile hotspot.');
            try {
              pc.restartIce();
            } catch {
              // Ignore if restartIce is unavailable
            }
          }, 8000);
        } else if (st === 'disconnected') {
          setStatus('Reconnecting audio…');
        } else if (st === 'failed') {
          setStatus('Audio blocked by network/firewall');
          setMediaNotice('This network/firewall blocked the direct peer connection. Try switching Wi-Fi or using a hotspot.');
          try {
            pc.restartIce();
          } catch {
            // Ignore
          }
        }
      };

      pc.onconnectionstatechange = () => {
        if (!active) return;
        if (pc.connectionState === 'connected') {
          markMediaConnected();
        } else if (pc.connectionState === 'failed') {
          setStatus('Connection failed — check network/firewall');
        }
      };

      attachLocalTracks(pc, stream);
      startStatsPolling(pc);
      pcRef.current = pc;
      return pc;
    };

    const acquireLocalMedia = async (): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('Browser requires HTTPS to access microphone/camera. Receive-only mode active.');
        return null;
      }

      const tryGetMedia = async (constraints: MediaStreamConstraints) => {
        return navigator.mediaDevices.getUserMedia(constraints);
      };

      let stream: MediaStream | null = null;
      try {
        stream = await tryGetMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video:
            callType === 'video'
              ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }
              : false,
        });
      } catch {
        // Retry with unconstrained audio in case a USB/Bluetooth headset rejects advanced audio flags
        try {
          stream = await tryGetMedia({
            audio: true,
            video: callType === 'video' ? true : false,
          });
        } catch (err) {
          if (callType === 'video') {
            try {
              stream = await tryGetMedia({ audio: true, video: false });
              setMediaNotice('Camera unavailable — continuing with audio only.');
            } catch {
              try {
                stream = await tryGetMedia({ audio: false, video: true });
                setMediaNotice('Microphone is blocked or unavailable — the other person cannot hear you.');
              } catch {
                // Fall through
              }
            }
          }
          if (!stream) {
            const name = err instanceof Error ? err.name : '';
            if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
              setMediaNotice('Microphone/camera blocked. Allow access in Chrome address bar lock icon.');
            } else {
              setMediaNotice('No mic/camera detected — joined in receive-only mode.');
            }
            return null;
          }
        }
      }

      if (!active) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }

      const audioTracks = stream.getAudioTracks();
      audioTracks.forEach((t) => {
        t.enabled = true;
      });
      streamRef.current = stream;
      setHasLocalMic(audioTracks.length > 0);
      if (audioTracks.length === 0) {
        setMediaNotice('No microphone detected — the other person cannot hear you.');
      }

      if (localVideoRef.current && callType === 'video' && stream.getVideoTracks().length > 0) {
        localVideoRef.current.srcObject = new MediaStream(stream.getVideoTracks());
        void localVideoRef.current.play().catch(() => {});
        setHasLocalVideo(true);
      }

      return stream;
    };

    const mediaReadyPromise = (async () => {
      const stream = await acquireLocalMedia();
      if (!active) return null;
      return createPeer(stream);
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
          ensureAudioSendRecv(pc, streamRef.current);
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
          ensureAudioSendRecv(pc, streamRef.current);
          await flushPendingIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal(partnerId, 'call:answer', { sdp: answer });
          setStatus('Connecting audio path…');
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
          if (
            active &&
            !endedRef.current &&
            pc.iceConnectionState !== 'connected' &&
            pc.iceConnectionState !== 'completed'
          ) {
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
      clearIceRetry();
      if (statsTimerRef.current) {
        window.clearInterval(statsTimerRef.current);
        statsTimerRef.current = null;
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
      remoteAudioTrackRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerId, partnerName, callType, isInitiator, sendSignal, subscribeSignals]);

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
    void forcePlayRemoteAudio();
  };

  const handleTestSpeaker = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 523.25;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
      osc.onended = () => {
        void ctx.close().catch(() => {});
      };
    } catch {
      // Ignore if AudioContext unavailable
    }
    void forcePlayRemoteAudio();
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
      {/* Dedicated audio element populated with a fresh MediaStream([track]) when remote audio arrives */}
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
            Chrome paused call audio.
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
        <div className="px-3 py-2 bg-dark bg-opacity-75 text-light small">
          <div className="d-flex justify-content-between align-items-center gap-3 mb-1">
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
                  className={`progress-bar ${hasRemoteAudio && !audioBlocked ? 'bg-info' : 'bg-warning'}`}
                  style={{ width: `${hasRemoteAudio && !audioBlocked ? remoteAudioLevel : 0}%` }}
                />
              </div>
              <span className="ss-mono" style={{ fontSize: '0.7rem' }}>Audio</span>
            </div>
          </div>
          {audioFlowLabel && (
            <div className="text-center text-light opacity-75" style={{ fontSize: '0.7rem' }}>
              {audioFlowLabel}
            </div>
          )}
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

        <button
          type="button"
          className="btn btn-sm btn-outline-light"
          onClick={handleTestSpeaker}
          title="Play a quick chime to verify speaker output"
        >
          <i className="bi bi-volume-up me-1" aria-hidden="true" />
          Sound Test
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
