import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  LiveCallStatus,
  LiveCallTranscriptEntry,
  LiveCallVoice,
} from '../types/orbital';
import {
  appendLiveTranscriptChunk,
  base64Pcm16ToFloat32,
  computePcmRmsLevel,
  downsampleFloat32ToInt16Pcm,
  int16PcmToBase64,
} from '../utils/liveAudio';

interface UseOrbitalLiveCallOptions {
  contextSummary: string;
  onToolDispatchBrief: (emergency: boolean, summaryNote?: string) => Promise<void> | void;
  onToolFocusLocation: (target: { name: string; lat: number; lng: number }) => void;
  onToolCreatePrecaution?: (payload: {
    title: string;
    category: string;
    severity: string;
    leadTime: string;
    triggerNotes: string;
  }) => Promise<void> | void;
}

function nowUtcLabel(): string {
  return new Date().toISOString().slice(11, 19) + ' UTC';
}

export function useOrbitalLiveCall({
  contextSummary,
  onToolDispatchBrief,
  onToolFocusLocation,
  onToolCreatePrecaution,
}: UseOrbitalLiveCallOptions) {
  const [status, setStatus] = useState<LiveCallStatus>('idle');
  const [voice, setVoice] = useState<LiveCallVoice>('Kore');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [aiLevel, setAiLevel] = useState(0);
  const [callSeconds, setCallSeconds] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<LiveCallTranscriptEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeOutputSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextStartTimeRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const aiLevelDecayRef = useRef<number | null>(null);
  const lastMicUiAtRef = useRef<number>(0);
  const lastAiUiAtRef = useRef<number>(0);
  const lastTurnCompletedRef = useRef<boolean>(false);
  const lastSyncedRegionRef = useRef<string>('');

  const isMicMutedRef = useRef(isMicMuted);
  isMicMutedRef.current = isMicMuted;

  const isSpeakerMutedRef = useRef(isSpeakerMuted);
  isSpeakerMutedRef.current = isSpeakerMuted;

  const contextSummaryRef = useRef(contextSummary);
  contextSummaryRef.current = contextSummary;

  const onToolDispatchRef = useRef(onToolDispatchBrief);
  onToolDispatchRef.current = onToolDispatchBrief;

  const onToolFocusRef = useRef(onToolFocusLocation);
  onToolFocusRef.current = onToolFocusLocation;

  const onToolPrecautionRef = useRef(onToolCreatePrecaution);
  onToolPrecautionRef.current = onToolCreatePrecaution;

  const appendTranscript = useCallback(
    (role: LiveCallTranscriptEntry['role'], rawText: string, mergeIfSameRole = true) => {
      const text = rawText;
      if (!text.trim()) return;
      const shouldMerge = mergeIfSameRole && !lastTurnCompletedRef.current;
      if (role === 'assistant' || role === 'user') {
        lastTurnCompletedRef.current = false;
      }
      setTranscript((prev) => {
        if (shouldMerge && prev.length > 0 && prev[prev.length - 1].role === role) {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          updated[updated.length - 1] = {
            ...last,
            text: appendLiveTranscriptChunk(last.text, text),
            timestampUtc: nowUtcLabel(),
          };
          return updated;
        }
        return [
          ...prev.slice(-40),
          {
            id: `lc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            role,
            text: text.trim(),
            timestampUtc: nowUtcLabel(),
          },
        ];
      });
    },
    []
  );

  const stopOutputPlayback = useCallback(() => {
    for (const src of activeOutputSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    activeOutputSourcesRef.current = [];
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setAiLevel(0);
  }, []);

  const cleanupAudioAndTimer = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (aiLevelDecayRef.current) {
      window.clearTimeout(aiLevelDecayRef.current);
      aiLevelDecayRef.current = null;
    }
    stopOutputPlayback();
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }
    setMicActive(false);
    setMicLevel(0);
    setAiLevel(0);
  }, [stopOutputPlayback]);

  const scheduleOutputAudio = useCallback((base64Pcm: string) => {
    if (isSpeakerMutedRef.current) return;
    const ctx = outputAudioCtxRef.current;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const samples = base64Pcm16ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const nowMs = performance.now();
    if (nowMs - lastAiUiAtRef.current >= 95) {
      lastAiUiAtRef.current = nowMs;
      const rms = computePcmRmsLevel(samples);
      setAiLevel(Math.max(16, rms));
    }
    if (aiLevelDecayRef.current) window.clearTimeout(aiLevelDecayRef.current);
    aiLevelDecayRef.current = window.setTimeout(() => setAiLevel(0), 280);

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    // Stitch consecutive 24kHz chunks sample-tightly after initial 45ms jitter lead-in
    const now = ctx.currentTime;
    const startAt =
      nextStartTimeRef.current <= now + 0.004
        ? now + 0.045
        : nextStartTimeRef.current;
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeOutputSourcesRef.current.push(source);
    source.onended = () => {
      activeOutputSourcesRef.current = activeOutputSourcesRef.current.filter((s) => s !== source);
    };
  }, []);

  const endCall = useCallback(() => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'end' }));
        }
        ws.close();
      } catch {
        // ignore
      }
    }
    cleanupAudioAndTimer();
    setStatus((prev) => (prev === 'idle' ? 'idle' : 'ended'));
  }, [cleanupAudioAndTimer]);

  const startCall = useCallback(async () => {
    if (status === 'connecting' || status === 'connected') return;

    setErrorMessage(null);
    setNotice(null);
    setCallSeconds(0);
    setTranscript([]);
    lastTurnCompletedRef.current = false;
    lastSyncedRegionRef.current = contextSummaryRef.current.split('\n')[0] || '';
    setStatus('connecting');

    // Prepare 24kHz playback context directly from user gesture
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioCtx) {
      try {
        const outCtx = new AudioCtx({ sampleRate: 24000 });
        if (outCtx.state === 'suspended') {
          await outCtx.resume().catch(() => {});
        }
        outputAudioCtxRef.current = outCtx;
        nextStartTimeRef.current = outCtx.currentTime;
      } catch {
        try {
          const outCtx = new AudioCtx();
          outputAudioCtxRef.current = outCtx;
          nextStartTimeRef.current = outCtx.currentTime;
        } catch {
          // ignore
        }
      }
    }

    // Attempt microphone capture (gracefully stay connected in Listen+Prompt mode if no mic)
    let localMicReady = false;
    if (window.isSecureContext && navigator.mediaDevices?.getUserMedia && AudioCtx) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        mediaStreamRef.current = stream;
        const inCtx = new AudioCtx({ sampleRate: 16000 });
        if (inCtx.state === 'suspended') {
          await inCtx.resume().catch(() => {});
        }
        inputAudioCtxRef.current = inCtx;

        const source = inCtx.createMediaStreamSource(stream);
        const processor = inCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        // Keep processor alive with silent gain sink
        const muteSink = inCtx.createGain();
        muteSink.gain.value = 0;
        source.connect(processor);
        processor.connect(muteSink);
        muteSink.connect(inCtx.destination);

        processor.onaudioprocess = (ev) => {
          const ws = wsRef.current;
          if (!ws || ws.readyState !== WebSocket.OPEN) return;
          const channel = ev.inputBuffer.getChannelData(0);
          const nowMs = performance.now();
          if (isMicMutedRef.current) {
            if (nowMs - lastMicUiAtRef.current >= 120) {
              lastMicUiAtRef.current = nowMs;
              setMicLevel(0);
            }
            return;
          }
          const rms = computePcmRmsLevel(channel);
          if (nowMs - lastMicUiAtRef.current >= 95) {
            lastMicUiAtRef.current = nowMs;
            setMicLevel(rms);
          }

          // When AI is actively speaking aloud, suppress ultra-quiet room noise to prevent self-echo barge-in glitches
          if (activeOutputSourcesRef.current.length > 0 && !isSpeakerMutedRef.current && rms < 3) {
            return;
          }

          const pcm16 = downsampleFloat32ToInt16Pcm(channel, inCtx.sampleRate, 16000);
          if (pcm16.length > 0) {
            ws.send(JSON.stringify({ type: 'audio', data: int16PcmToBase64(pcm16) }));
          }
        };
        localMicReady = true;
        setMicActive(true);
      } catch (err: any) {
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setNotice('Microphone blocked — call active in listen + typed prompt mode.');
        } else {
          setNotice('No physical microphone detected — call active in listen + typed prompt mode.');
        }
      }
    } else {
      setNotice('Microphone unavailable in this browser — call active in listen + typed prompt mode.');
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/api/ai/live-call`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'start',
          voiceName: voice,
          contextSummary: contextSummaryRef.current,
          autoGreet: true,
        })
      );
    };

    ws.onmessage = (event) => {
      let msg: any;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }

      if (msg.type === 'status') {
        if (msg.status === 'connected') {
          setStatus('connected');
          if (!timerRef.current) {
            timerRef.current = window.setInterval(() => {
              setCallSeconds((s) => s + 1);
            }, 1000);
          }
          appendTranscript(
            'system',
            `Live call connected (${voice}${localMicReady ? ' · Full-duplex voice' : ' · Listen + prompt'}).`,
            false
          );
        } else if (msg.status === 'ended') {
          cleanupAudioAndTimer();
          setStatus('ended');
        }
      } else if (msg.type === 'audio' && typeof msg.data === 'string') {
        scheduleOutputAudio(msg.data);
      } else if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
        appendTranscript('user', msg.text, true);
      } else if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
        appendTranscript('assistant', msg.text, true);
      } else if (msg.type === 'turnComplete') {
        lastTurnCompletedRef.current = true;
      } else if (msg.type === 'interrupted') {
        lastTurnCompletedRef.current = true;
        stopOutputPlayback();
      } else if (msg.type === 'toolAction') {
        if (msg.action === 'dispatch_incident_brief') {
          const isEm = Boolean(msg.payload?.emergency);
          appendTranscript(
            'system',
            isEm
              ? 'Agent triggered immediate Emergency Authority dispatch.'
              : 'Agent dispatched live telemetry brief to related departments.',
            false
          );
          void onToolDispatchRef.current(isEm, msg.payload?.summaryNote);
        } else if (msg.action === 'focus_location' && msg.payload) {
          const { name, lat, lng } = msg.payload;
          if (typeof lat === 'number' && typeof lng === 'number') {
            appendTranscript('system', `Agent focused satellite map on ${name}.`, false);
            onToolFocusRef.current({ name: String(name || 'Target'), lat, lng });
          }
        } else if (msg.action === 'create_disaster_precaution' && msg.payload) {
          appendTranscript(
            'system',
            `Agent registered "${msg.payload.title}" and opened the Precautions Window.`,
            false
          );
          void onToolPrecautionRef.current?.(msg.payload);
        }
      } else if (msg.type === 'error') {
        setErrorMessage(String(msg.message || 'Live call connection failed.'));
        cleanupAudioAndTimer();
        setStatus('error');
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };

    ws.onerror = () => {
      setErrorMessage('WebSocket connection error while contacting ORBITAL AI Live Agent.');
      cleanupAudioAndTimer();
      setStatus('error');
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
        cleanupAudioAndTimer();
        setStatus((prev) => (prev === 'error' || prev === 'idle' ? prev : 'ended'));
      }
    };
  }, [status, voice, appendTranscript, cleanupAudioAndTimer, scheduleOutputAudio, stopOutputPlayback]);

  // Keep live agent synced only when target region meaningfully changes
  useEffect(() => {
    const ws = wsRef.current;
    const regionHeader = contextSummary.split('\n')[0] || '';
    if (
      status === 'connected' &&
      ws &&
      ws.readyState === WebSocket.OPEN &&
      regionHeader &&
      regionHeader !== lastSyncedRegionRef.current
    ) {
      lastSyncedRegionRef.current = regionHeader;
      ws.send(JSON.stringify({ type: 'context', contextSummary }));
    }
  }, [contextSummary, status]);

  const sendLiveTextPrompt = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      const ws = wsRef.current;
      if (!trimmed || !ws || ws.readyState !== WebSocket.OPEN) return;
      stopOutputPlayback();
      lastTurnCompletedRef.current = true;
      appendTranscript('user', trimmed, false);
      ws.send(JSON.stringify({ type: 'text', text: trimmed }));
    },
    [appendTranscript, stopOutputPlayback]
  );

  const toggleMicMute = useCallback(() => {
    setIsMicMuted((m) => !m);
  }, []);

  const toggleSpeakerMute = useCallback(() => {
    setIsSpeakerMuted((prev) => {
      const next = !prev;
      if (next) stopOutputPlayback();
      return next;
    });
  }, [stopOutputPlayback]);

  // Teardown on unmount
  useEffect(() => {
    return () => {
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      cleanupAudioAndTimer();
    };
  }, [cleanupAudioAndTimer]);

  return {
    status,
    voice,
    setVoice,
    isMicMuted,
    isSpeakerMuted,
    micActive,
    micLevel,
    aiLevel,
    callSeconds,
    notice,
    errorMessage,
    transcript,
    startCall,
    endCall,
    toggleMicMute,
    toggleSpeakerMute,
    sendLiveTextPrompt,
  };
}
