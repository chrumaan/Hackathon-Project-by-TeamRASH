import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ImagePlus,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneOff,
  Radio,
  Send,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AgentBriefReport,
  AiChatMessage,
  DispatchLogEntry,
  LiveCallStatus,
  LiveCallTranscriptEntry,
  LiveCallVoice,
} from '../types/orbital';
import { formatCallDuration } from '../utils/liveAudio';
import { AgenticDispatchPanel } from './AgenticDispatchPanel';

export interface LiveCallControllerView {
  status: LiveCallStatus;
  voice: LiveCallVoice;
  setVoice: (v: LiveCallVoice) => void;
  isMicMuted: boolean;
  isSpeakerMuted: boolean;
  micActive: boolean;
  micLevel: number;
  aiLevel: number;
  callSeconds: number;
  notice: string | null;
  errorMessage: string | null;
  transcript: LiveCallTranscriptEntry[];
  startCall: () => Promise<void>;
  endCall: () => void;
  toggleMicMute: () => void;
  toggleSpeakerMute: () => void;
  sendLiveTextPrompt: (text: string) => void;
}

interface OrbitalAiPanelProps {
  messages: AiChatMessage[];
  isSending: boolean;
  contextSummary: string;
  onSendMessage: (text: string, image?: { base64: string; mimeType: string; dataUrl: string }) => Promise<void>;
  onClearChat: () => void;
  agentReport: AgentBriefReport | null;
  dispatches: DispatchLogEntry[];
  autoShareEnabled: boolean;
  onToggleAutoShare: () => void;
  emergencyOverride: boolean;
  onToggleEmergencyOverride: () => void;
  isDispatching: boolean;
  dispatchError: string | null;
  customWebhookUrl: string;
  onWebhookUrlChange: (url: string) => void;
  onDispatchNow: (forceEmergency?: boolean) => Promise<void>;
  liveCall: LiveCallControllerView;
  requestedSubTab?: 'call' | 'chat' | 'dispatch';
  onSubTabChange?: (tab: 'call' | 'chat' | 'dispatch') => void;
}

const SUGGESTED_PROMPTS = [
  'What is the flood and disaster possibility percentage here right now?',
  'Summarize nearby mountains, lakes, rivers, and grounds for this location.',
  'Compare disasters from the last 6 months vs last year and state the most recent one.',
];

const LIVE_CALL_VOICES: Array<{ id: LiveCallVoice; label: string }> = [
  { id: 'Kore', label: 'Kore · Calm Briefer' },
  { id: 'Zephyr', label: 'Zephyr · Clear Ops' },
  { id: 'Puck', label: 'Puck · Fast Field' },
  { id: 'Fenrir', label: 'Fenrir · Command' },
  { id: 'Aoede', label: 'Aoede · Warm Desk' },
];

const LIVE_CALL_QUICK_COMMANDS = [
  'Give me a live hazard & landform report.',
  'Move map to Swat Valley and check risks.',
  'Send emergency brief to authorities now.',
];

export const OrbitalAiPanel: React.FC<OrbitalAiPanelProps> = ({
  messages,
  isSending,
  contextSummary,
  onSendMessage,
  onClearChat,
  agentReport,
  dispatches,
  autoShareEnabled,
  onToggleAutoShare,
  emergencyOverride,
  onToggleEmergencyOverride,
  isDispatching,
  dispatchError,
  customWebhookUrl,
  onWebhookUrlChange,
  onDispatchNow,
  liveCall,
  requestedSubTab,
  onSubTabChange,
}) => {
  const [aiSubTab, setAiSubTab] = useState<'call' | 'chat' | 'dispatch'>(requestedSubTab || 'call');
  const [liveCallPromptInput, setLiveCallPromptInput] = useState('');
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState<{
    base64: string;
    mimeType: string;
    dataUrl: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    if (requestedSubTab) {
      setAiSubTab(requestedSubTab);
    }
  }, [requestedSubTab]);

  const switchSubTab = (tab: 'call' | 'chat' | 'dispatch') => {
    setAiSubTab(tab);
    onSubTabChange?.(tab);
  };

  // Resilient dual-engine voice capture (Web Speech API live dictation + MediaRecorder -> Gemini 3.5 Transcribe)
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [micNotice, setMicNotice] = useState<string | null>(null);

  // Voice Output (TTS)
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const speechRecRef = useRef<any>(null);
  const speechTranscriptRef = useRef<string>('');
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const callTranscriptContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = chatScrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, isSending]);

  useEffect(() => {
    const el = callTranscriptContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [liveCall.transcript]);

  const cleanupRecordingResources = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (levelRafRef.current) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  };

  useEffect(() => {
    return () => {
      cleanupRecordingResources();
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const transcribeAudioBlob = async (blob: Blob, mimeType: string) => {
    setIsTranscribing(true);
    setMicNotice(null);
    try {
      const reader = new FileReader();
      const base64: string = await new Promise((resolve, reject) => {
        reader.onerror = () => reject(new Error('Could not read recorded audio.'));
        reader.onload = () => {
          const res = String(reader.result || '');
          const commaIdx = res.indexOf(',');
          resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
        };
        reader.readAsDataURL(blob);
      });

      const resp = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: mimeType || 'audio/webm',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Voice transcription service returned an error.');
      }
      const transcript = String(data.transcript || '').trim();
      if (!transcript) {
        if (!speechTranscriptRef.current.trim()) {
          setMicNotice('No speech detected. Speak clearly or attach an audio file below.');
        }
        return;
      }
      setInput((prev) => {
        const cleanPrev = prev.trim();
        if (!cleanPrev) return transcript;
        if (cleanPrev.toLowerCase().includes(transcript.toLowerCase())) return prev;
        return `${cleanPrev} ${transcript}`;
      });
    } catch (err: any) {
      if (!speechTranscriptRef.current.trim()) {
        setMicNotice(err?.message || 'Unable to transcribe audio right now. You can type or upload an audio clip.');
      }
    } finally {
      setIsTranscribing(false);
    }
  };

  const stopRecording = () => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.requestData?.();
      } catch {
        // ignore
      }
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecordingResources();
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    setMicNotice(null);

    if (isRecording) {
      stopRecording();
      return;
    }

    if (!window.isSecureContext) {
      setMicNotice('Microphone access requires HTTPS or localhost. You can upload an audio clip or type your question.');
      return;
    }

    speechTranscriptRef.current = '';
    const SpeechRecCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    const tryStartWebSpeechOnlyFallback = (): boolean => {
      if (!SpeechRecCtor) return false;
      try {
        const rec = new SpeechRecCtor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = 'en-US';
        const baseInput = input.trim();
        rec.onresult = (event: any) => {
          let collected = '';
          for (let i = 0; i < event.results.length; i++) {
            collected += event.results[i][0]?.transcript || '';
          }
          const clean = collected.trim();
          speechTranscriptRef.current = clean;
          if (clean) {
            setInput(baseInput ? `${baseInput} ${clean}` : clean);
          }
        };
        rec.onerror = () => {
          setIsRecording(false);
          cleanupRecordingResources();
        };
        rec.onend = () => {
          setIsRecording(false);
        };
        speechRecRef.current = rec;
        rec.start();
        setIsRecording(true);
        setRecordSeconds(0);
        timerRef.current = window.setInterval(() => {
          setRecordSeconds((s) => s + 1);
        }, 1000);
        return true;
      } catch {
        return false;
      }
    };

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      if (!tryStartWebSpeechOnlyFallback()) {
        setMicNotice('Live microphone capture is unavailable in this browser. Use "Upload Audio" or type your message.');
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      // Start Web Speech API in parallel for instant live captions in the input box
      if (SpeechRecCtor) {
        try {
          const rec = new SpeechRecCtor();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = 'en-US';
          const baseInput = input.trim();
          rec.onresult = (event: any) => {
            let collected = '';
            for (let i = 0; i < event.results.length; i++) {
              collected += event.results[i][0]?.transcript || '';
            }
            const clean = collected.trim();
            speechTranscriptRef.current = clean;
            if (clean) {
              setInput(baseInput ? `${baseInput} ${clean}` : clean);
            }
          };
          rec.onerror = () => {
            // Silently let MediaRecorder + Gemini Transcribe handle it
          };
          speechRecRef.current = rec;
          rec.start();
        } catch {
          // Proceed with MediaRecorder alone
        }
      }

      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
      const chosenMime = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        cleanupRecordingResources();
        setIsRecording(false);
        setMicNotice('Microphone recording was interrupted. Please try again or upload an audio clip.');
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        const capturedViaSpeech = speechTranscriptRef.current.trim();
        cleanupRecordingResources();
        if (capturedViaSpeech) {
          // SpeechRecognition already populated clean text instantaneously
          return;
        }
        if (blob.size > 150) {
          void transcribeAudioBlob(blob, mime);
        } else {
          setMicNotice('Recording was too brief. Click mic, speak clearly, then press Stop.');
        }
      };

      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          src.connect(analyser);
          const dataArr = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteFrequencyData(dataArr);
            const avg = dataArr.reduce((s, v) => s + v, 0) / dataArr.length;
            setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
            levelRafRef.current = requestAnimationFrame(tick);
          };
          tick();
        }
      } catch {
        // Level visualization is optional
      }

      mediaRecorderRef.current = recorder;
      recorder.start(200);
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      cleanupRecordingResources();
      setIsRecording(false);
      if (tryStartWebSpeechOnlyFallback()) {
        return;
      }
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicNotice(
          'Microphone permission was blocked. Allow microphone access in your browser site settings, or upload an audio clip below.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setMicNotice(
          'No physical microphone device was detected on this system. You can attach an audio clip or type your query.'
        );
      } else if (name === 'NotReadableError') {
        setMicNotice(
          'Your microphone is currently busy in another application. Close other audio apps or upload an audio clip.'
        );
      } else {
        setMicNotice(
          'Unable to start microphone capture in this environment. Use "Upload Audio" or type directly.'
        );
      }
    }
  };

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await transcribeAudioBlob(file, file.type || 'audio/mp3');
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl) return;

      const fallbackRaw = () => {
        const comma = rawDataUrl.indexOf(',');
        const base64 = comma >= 0 ? rawDataUrl.slice(comma + 1) : rawDataUrl;
        setPendingImage({
          base64,
          mimeType: file.type === 'image/jpg' ? 'image/jpeg' : file.type || 'image/jpeg',
          dataUrl: rawDataUrl,
          name: file.name,
        });
      };

      const img = new Image();
      img.onload = () => {
        try {
          const maxEdge = 1600;
          const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const targetW = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
          const targetH = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            fallbackRaw();
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const keepPng = file.type === 'image/png' && file.size < 900_000;
          const outMime = keepPng ? 'image/png' : 'image/jpeg';
          const outDataUrl = keepPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.86);
          const comma = outDataUrl.indexOf(',');
          const base64 = comma >= 0 ? outDataUrl.slice(comma + 1) : outDataUrl;
          setPendingImage({
            base64,
            mimeType: outMime,
            dataUrl: outDataUrl,
            name: `${file.name} (${targetW}×${targetH})`,
          });
        } catch {
          fallbackRaw();
        }
      };
      img.onerror = fallbackRaw;
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const speakText = async (text: string) => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    setIsSpeaking(true);
    try {
      const resp = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data.audioBase64) {
          const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
          activeAudioRef.current = audio;
          audio.onended = () => setIsSpeaking(false);
          audio.onerror = () => setIsSpeaking(false);
          await audio.play();
          return;
        }
      }
      throw new Error('Fallback to browser speech');
    } catch {
      if ('speechSynthesis' in window) {
        const utt = new SpeechSynthesisUtterance(text);
        utt.onend = () => setIsSpeaking(false);
        utt.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utt);
      } else {
        setIsSpeaking(false);
      }
    }
  };

  const stopSpeaking = () => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const lastSpokenIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!voiceEnabled || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (latest.role === 'assistant' && latest.id !== lastSpokenIdRef.current) {
      lastSpokenIdRef.current = latest.id;
      void speakText(latest.text);
    }
  }, [messages, voiceEnabled]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !pendingImage) || isSending) return;
    const text = input.trim();
    const img = pendingImage
      ? { base64: pendingImage.base64, mimeType: pendingImage.mimeType, dataUrl: pendingImage.dataUrl }
      : undefined;
    setInput('');
    setPendingImage(null);
    await onSendMessage(text, img);
  };

  const handleLivePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveCallPromptInput.trim() || liveCall.status !== 'connected') return;
    liveCall.sendLiveTextPrompt(liveCallPromptInput);
    setLiveCallPromptInput('');
  };

  const isCallActive = liveCall.status === 'connected' || liveCall.status === 'connecting';
  const combinedOrbLevel = Math.max(liveCall.micLevel, liveCall.aiLevel);
  const orbScale = isCallActive ? 1 + (combinedOrbLevel / 100) * 0.28 : 1;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5" data-testid="orbital-ai-panel">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-sm font-bold tracking-wide text-orbital-text">
            <Bot className="h-4 w-4 text-orbital-accent" />
            <span>ORBITAL AI · Live Voice Agent</span>
          </h2>
          <p className="mt-0.5 text-xs text-orbital-muted">
            Real-time two-way phone call with ORBITAL AI, voice/image chat, and instant agency dispatch.
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {aiSubTab === 'chat' && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (isSpeaking) stopSpeaking();
                  setVoiceEnabled((v) => !v);
                }}
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  voiceEnabled
                    ? 'border-orbital-wind/60 bg-orbital-wind/15 text-orbital-wind'
                    : 'border-orbital-border bg-orbital-surface text-orbital-muted hover:text-orbital-text'
                }`}
              >
                {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>{voiceEnabled ? 'Voice ON' : 'Voice OFF'}</span>
              </button>
              <button
                type="button"
                onClick={onClearChat}
                aria-label="Clear AI chat history"
                className="rounded-lg border border-orbital-border bg-orbital-surface p-1.5 text-orbital-muted hover:text-orbital-text"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mode Switcher: Live Call | Chat & Voice | Brief & Dispatch */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-orbital-border bg-[#070D19] p-1">
        <button
          type="button"
          onClick={() => switchSubTab('call')}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
            aiSubTab === 'call'
              ? isCallActive
                ? 'bg-orbital-wind text-[#050911]'
                : 'bg-orbital-accent text-[#050911]'
              : 'text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <PhoneCall className="h-3.5 w-3.5 shrink-0" />
          <span>{isCallActive ? `Live ${formatCallDuration(liveCall.callSeconds)}` : 'Live Call'}</span>
        </button>
        <button
          type="button"
          onClick={() => switchSubTab('chat')}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
            aiSubTab === 'chat'
              ? 'bg-orbital-accent text-[#050911]'
              : 'text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <Bot className="h-3.5 w-3.5 shrink-0" />
          <span>Chat &amp; Voice</span>
        </button>
        <button
          type="button"
          onClick={() => switchSubTab('dispatch')}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
            aiSubTab === 'dispatch'
              ? agentReport?.isEmergency
                ? 'bg-orbital-fire text-white'
                : 'bg-orbital-accent text-[#050911]'
              : 'text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <Radio className="h-3.5 w-3.5 shrink-0" />
          <span>Dispatch ({dispatches.length})</span>
        </button>
      </div>

      {aiSubTab === 'call' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5" data-testid="orbital-live-call-stage">
          {/* Active Telemetry & Location Strip */}
          {agentReport && (
            <div className="flex shrink-0 items-center justify-between gap-2 rounded-lg border border-orbital-border bg-[#070D19] px-3 py-1.5 text-[11px]">
              <div className="min-w-0 truncate">
                <span className="font-semibold text-orbital-text">
                  {agentReport.location.city}, {agentReport.location.country}
                </span>
                <span className="text-orbital-muted"> · </span>
                <span
                  className={
                    agentReport.isEmergency
                      ? 'font-mono font-bold text-orbital-fire tabular-nums'
                      : 'font-mono font-semibold text-orbital-wind tabular-nums'
                  }
                >
                  {agentReport.severityLevel} {agentReport.intensityScore}%
                </span>
              </div>
              <span className="shrink-0 font-mono text-[10px] text-orbital-muted tabular-nums">
                {liveCall.status === 'connected'
                  ? `● LIVE ${formatCallDuration(liveCall.callSeconds)}`
                  : liveCall.status === 'connecting'
                  ? '◐ CONNECTING'
                  : liveCall.status === 'error'
                  ? '✖ CALL ERROR'
                  : '○ STANDBY'}
              </span>
            </div>
          )}

          {/* Live Phone Call Transceiver Orb & Controls */}
          <div className="flex shrink-0 flex-col items-center rounded-xl border border-orbital-border bg-[#070D19] px-3.5 py-3 text-center">
            <div className="relative flex h-20 w-20 items-center justify-center">
              <div
                aria-hidden="true"
                className={`absolute inset-0 rounded-full border transition-transform duration-150 ${
                  liveCall.status === 'connected'
                    ? liveCall.aiLevel > 8
                      ? 'border-orbital-accent/70 bg-orbital-accent/10'
                      : 'border-orbital-wind/60 bg-orbital-wind/10'
                    : liveCall.status === 'connecting'
                    ? 'border-orbital-caution/60 bg-orbital-caution/10'
                    : 'border-orbital-border bg-[#0B1322]'
                }`}
                style={{ transform: `scale(${orbScale.toFixed(3)})` }}
              />
              <div
                aria-hidden="true"
                className="absolute inset-2.5 rounded-full border border-orbital-border/80 bg-[#0B1322]"
              />
              <div className="relative flex flex-col items-center justify-center">
                {liveCall.status === 'connected' ? (
                  <PhoneCall className="h-5 w-5 text-orbital-wind" />
                ) : liveCall.status === 'connecting' ? (
                  <Radio className="h-5 w-5 text-orbital-caution" />
                ) : (
                  <Phone className="h-5 w-5 text-orbital-accent" />
                )}
                <span className="mt-0.5 font-mono text-[11px] font-semibold text-orbital-text tabular-nums">
                  {formatCallDuration(liveCall.callSeconds)}
                </span>
              </div>
            </div>

            <div className="mt-2">
              <div className="font-display text-[13px] font-bold text-orbital-text">
                {liveCall.status === 'connected'
                  ? liveCall.aiLevel > 8
                    ? 'ORBITAL AI Speaking...'
                    : liveCall.micActive && !liveCall.isMicMuted
                    ? 'Listening Live · Speak Anytime'
                    : 'Connected · Listen & Prompt Mode'
                  : liveCall.status === 'connecting'
                  ? 'Connecting Live Voice Agent...'
                  : liveCall.status === 'ended'
                  ? 'Call Ended · Ready to Redial'
                  : 'ORBITAL AI Live Voice Agent'}
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-orbital-muted">
                {liveCall.status === 'connected'
                  ? 'Ask about flood %, landforms, 6M vs 1Y trends, or say "fly to Swat" or "send emergency brief".'
                  : 'Connect a continuous two-way live voice call with instant interruption & map/dispatch control.'}
              </p>
            </div>

            {/* Voice Selection when not on an active call */}
            {!isCallActive && (
              <div className="mt-3 flex w-full max-w-xs items-center gap-2">
                <label
                  htmlFor="live-call-voice-select"
                  className="shrink-0 font-mono text-[10px] text-orbital-muted"
                >
                  Agent Voice
                </label>
                <select
                  id="live-call-voice-select"
                  value={liveCall.voice}
                  onChange={(e) => liveCall.setVoice(e.target.value as LiveCallVoice)}
                  className="flex-1 rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-1.5 text-xs text-orbital-text focus:border-orbital-accent focus:outline-none"
                >
                  {LIVE_CALL_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Primary Call Action Row */}
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
              {!isCallActive ? (
                <button
                  type="button"
                  onClick={() => void liveCall.startCall()}
                  className="flex items-center gap-2 rounded-xl bg-orbital-wind px-5 py-2 text-xs font-bold text-[#050911] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  <PhoneCall className="h-4 w-4" />
                  <span>{liveCall.status === 'ended' ? 'Call ORBITAL AI Again' : 'Start Live Call'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={liveCall.toggleMicMute}
                    disabled={!liveCall.micActive}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      !liveCall.micActive
                        ? 'border-orbital-border bg-orbital-surface/40 text-orbital-muted/60 cursor-not-allowed'
                        : liveCall.isMicMuted
                        ? 'border-orbital-caution/60 bg-orbital-caution/15 text-orbital-caution'
                        : 'border-orbital-border bg-orbital-surface text-orbital-text hover:border-orbital-wind'
                    }`}
                  >
                    {liveCall.isMicMuted || !liveCall.micActive ? (
                      <MicOff className="h-3.5 w-3.5" />
                    ) : (
                      <Mic className="h-3.5 w-3.5 text-orbital-wind" />
                    )}
                    <span>{liveCall.micActive ? (liveCall.isMicMuted ? 'Mic Muted' : 'Mic Live') : 'No Mic'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={liveCall.toggleSpeakerMute}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      liveCall.isSpeakerMuted
                        ? 'border-orbital-caution/60 bg-orbital-caution/15 text-orbital-caution'
                        : 'border-orbital-border bg-orbital-surface text-orbital-text hover:border-orbital-accent'
                    }`}
                  >
                    {liveCall.isSpeakerMuted ? (
                      <VolumeX className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-orbital-accent" />
                    )}
                    <span>{liveCall.isSpeakerMuted ? 'Audio Muted' : 'Speaker ON'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={liveCall.endCall}
                    className="flex items-center gap-1.5 rounded-lg bg-orbital-fire px-3.5 py-1.5 text-xs font-bold text-white transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                  >
                    <PhoneOff className="h-3.5 w-3.5" />
                    <span>End Call</span>
                  </button>
                </>
              )}
            </div>

            {liveCall.notice && (
              <p className="mt-2 rounded-lg border border-orbital-caution/50 bg-orbital-caution/10 px-2.5 py-1 text-[10px] leading-snug text-[#FFD58E]">
                {liveCall.notice}
              </p>
            )}

            {liveCall.errorMessage && (
              <p className="mt-2 rounded-lg border border-orbital-fire/60 bg-orbital-fire/15 px-2.5 py-1 text-[10px] leading-snug text-[#FFB4A2]">
                {liveCall.errorMessage}
              </p>
            )}
          </div>

          {/* Quick Live Voice / Prompt Commands while connected */}
          {liveCall.status === 'connected' && (
            <div className="flex shrink-0 gap-1.5 overflow-x-auto pb-0.5">
              {LIVE_CALL_QUICK_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => liveCall.sendLiveTextPrompt(cmd)}
                  className="shrink-0 rounded-lg border border-orbital-border bg-orbital-surface/70 px-2 py-1 text-left text-[10px] text-orbital-text hover:border-orbital-accent/60 hover:bg-orbital-surface whitespace-nowrap"
                >
                  {cmd}
                </button>
              ))}
            </div>
          )}

          {/* Real-Time Call Captions */}
          <div
            ref={callTranscriptContainerRef}
            className="min-h-[88px] flex-1 space-y-2 overflow-y-auto rounded-xl border border-orbital-border bg-[#070D19] p-2.5"
          >
            {liveCall.transcript.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-4 text-center text-xs text-orbital-muted">
                <p>Live call captions and agent tool actions appear here in real time.</p>
                <p className="mt-1 text-[10px] text-orbital-muted/80">
                  Press Start Live Call to open a real-time duplex voice session.
                </p>
              </div>
            ) : (
              liveCall.transcript.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-lg border px-2.5 py-2 text-xs ${
                    item.role === 'user'
                      ? 'ml-5 border-orbital-accent/40 bg-orbital-surface'
                      : item.role === 'system'
                      ? 'border-orbital-border/70 bg-[#050911] text-[11px] text-orbital-muted'
                      : 'mr-2 border-orbital-border bg-orbital-panel'
                  }`}
                >
                  <div className="mb-0.5 flex items-center justify-between font-mono text-[10px] text-orbital-muted">
                    <span
                      className={
                        item.role === 'user'
                          ? 'font-semibold text-orbital-accent'
                          : item.role === 'system'
                          ? 'font-semibold text-orbital-caution'
                          : 'font-semibold text-orbital-wind'
                      }
                    >
                      {item.role === 'user' ? 'CALLER' : item.role === 'system' ? 'SYSTEM' : `ORBITAL AI · ${liveCall.voice}`}
                    </span>
                    <span className="tabular-nums">{item.timestampUtc}</span>
                  </div>
                  <p className="leading-relaxed text-orbital-text whitespace-pre-wrap">{item.text}</p>
                </div>
              ))
            )}
          </div>

          {/* Inline Live Call Prompt Input */}
          <form onSubmit={handleLivePromptSubmit} className="flex shrink-0 items-center gap-1.5">
            <input
              type="text"
              value={liveCallPromptInput}
              onChange={(e) => setLiveCallPromptInput(e.target.value)}
              disabled={liveCall.status !== 'connected'}
              placeholder={
                liveCall.status === 'connected'
                  ? 'Speak on mic or send a live message during the call...'
                  : 'Start a live call to talk or send live prompts...'
              }
              aria-label="Send live prompt during call"
              className="h-9 flex-1 rounded-lg border border-orbital-border bg-[#050911] px-3 text-xs text-orbital-text placeholder:text-orbital-muted/60 focus:border-orbital-accent focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={liveCall.status !== 'connected' || !liveCallPromptInput.trim()}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-orbital-accent px-3 text-xs font-semibold text-[#050911] hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>
      ) : aiSubTab === 'dispatch' ? (
        <AgenticDispatchPanel
          report={agentReport}
          dispatches={dispatches}
          autoShareEnabled={autoShareEnabled}
          onToggleAutoShare={onToggleAutoShare}
          emergencyOverride={emergencyOverride}
          onToggleEmergencyOverride={onToggleEmergencyOverride}
          isDispatching={isDispatching}
          dispatchError={dispatchError}
          customWebhookUrl={customWebhookUrl}
          onWebhookUrlChange={onWebhookUrlChange}
          onDispatchNow={onDispatchNow}
        />
      ) : (
        <>
          {/* Compact Auto-Share Status Strip */}
          {agentReport && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-orbital-border/80 bg-[#070D19] px-2.5 py-1.5 text-[11px]">
              <div className="min-w-0 truncate">
                <span className={agentReport.isEmergency ? 'font-mono font-bold text-orbital-fire' : 'font-mono font-semibold text-orbital-wind'}>
                  {agentReport.severityLevel} {agentReport.intensityScore}%
                </span>
                <span className="text-orbital-muted"> · {agentReport.location.city}, {agentReport.location.country}</span>
              </div>
              <button
                type="button"
                onClick={() => switchSubTab('dispatch')}
                className="shrink-0 font-mono text-[10px] font-semibold text-orbital-accent hover:underline whitespace-nowrap"
              >
                {autoShareEnabled ? 'Auto-Sharing →' : 'Share Brief →'}
              </button>
            </div>
          )}

          {/* Quick Prompts */}
          <div className="space-y-1.5">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void onSendMessage(prompt)}
                disabled={isSending}
                className="block w-full rounded-lg border border-orbital-border bg-orbital-surface/70 px-3 py-1.5 text-left text-[11px] text-orbital-text hover:border-orbital-accent/60 hover:bg-orbital-surface disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div
            ref={chatScrollContainerRef}
            className="min-h-[160px] flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-orbital-border bg-[#070D19] p-3"
          >
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-6 text-center text-xs text-orbital-muted">
                <Bot className="mb-2 h-6 w-6 text-orbital-accent/70" />
                <p>Grounded strictly in live telemetry, landform context, and 6M/1Y comparison data.</p>
                <p className="mt-1 text-[10px] text-orbital-muted/80">
                  Active target: {contextSummary.split('\n')[0]}
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl border p-2.5 text-xs ${
                    msg.role === 'user'
                      ? 'ml-6 border-orbital-accent/40 bg-orbital-surface'
                      : 'mr-2 border-orbital-border bg-orbital-panel'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-orbital-muted">
                    <span className={msg.role === 'user' ? 'text-orbital-accent font-semibold' : 'text-orbital-wind font-semibold'}>
                      {msg.role === 'user' ? 'YOU' : `ORBITAL AI · ${msg.modelLabel || 'Gemini 4 Flash'}`}
                    </span>
                    <div className="flex items-center gap-2">
                      {msg.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => (isSpeaking ? stopSpeaking() : void speakText(msg.text))}
                          className="text-orbital-wind hover:underline"
                        >
                          {isSpeaking ? 'Stop' : 'Speak'}
                        </button>
                      )}
                      <span>{msg.timestampUtc}</span>
                    </div>
                  </div>

                  {msg.imageDataUrl && (
                    <img
                      src={msg.imageDataUrl}
                      alt="Uploaded hazard frame"
                      className="mb-2 max-h-32 rounded-lg border border-orbital-border object-cover"
                    />
                  )}

                  <p className="leading-relaxed text-orbital-text whitespace-pre-wrap">{msg.text}</p>

                  {msg.epistemicSections && msg.epistemicSections.length > 0 && (
                    <details className="mt-2 border-t border-orbital-border/60 pt-1.5">
                      <summary className="cursor-pointer font-mono text-[10px] text-orbital-accent">
                        View Epistemic Breakdown ({msg.epistemicSections.length} Sections)
                      </summary>
                      <div className="mt-1.5 space-y-1.5">
                        {msg.epistemicSections.map((sec, idx) => (
                          <div key={idx} className="rounded border border-orbital-border/50 bg-[#050911] p-2 text-[11px]">
                            <div className="font-semibold text-orbital-accent">{sec.title}</div>
                            <div className="mt-0.5 text-orbital-muted">{sec.content}</div>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              ))
            )}

            {isSending && (
              <div className="rounded-xl border border-orbital-accent/40 bg-orbital-surface/60 p-3 font-mono text-xs text-orbital-accent">
                Analyzing live telemetry &amp; multimodal inputs with ORBITAL AI...
              </div>
            )}
          </div>

          {/* Recording / Transcription / Friendly Error Recovery Bar */}
          {(isRecording || isTranscribing || micNotice) && (
            <div
              data-testid="mic-status-banner"
              className={`rounded-xl border p-2.5 text-xs ${
                isRecording
                  ? 'border-orbital-wind/60 bg-orbital-wind/10 text-orbital-text'
                  : isTranscribing
                  ? 'border-orbital-accent/60 bg-orbital-accent/10 text-orbital-accent'
                  : 'border-orbital-caution/60 bg-orbital-caution/10 text-[#FFD58E]'
              }`}
            >
              {isRecording && (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-orbital-fire" />
                    <span className="font-mono text-[11px]">
                      Recording Audio ({recordSeconds}s)
                    </span>
                    <div className="flex h-3 items-end gap-0.5">
                      {[0.3, 0.6, 1, 0.7, 0.4].map((scale, idx) => (
                        <span
                          key={idx}
                          className="w-1 rounded-xs bg-orbital-wind transition-all"
                          style={{
                            height: `${Math.max(20, Math.round(micLevel * scale))}%`,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="flex items-center gap-1 rounded-md bg-orbital-fire px-2.5 py-1 font-mono text-[10px] font-semibold text-white"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" />
                    <span>Stop &amp; Transcribe</span>
                  </button>
                </div>
              )}

              {isTranscribing && (
                <div className="font-mono text-[11px]">
                  Transcribing voice input with Gemini 3.5 Transcribe...
                </div>
              )}

              {micNotice && !isRecording && !isTranscribing && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex-1 text-[11px] leading-snug">{micNotice}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => audioFileInputRef.current?.click()}
                      className="flex items-center gap-1 rounded border border-orbital-caution/60 bg-[#050911] px-2 py-1 font-mono text-[10px] text-orbital-caution hover:bg-orbital-surface"
                    >
                      <Upload className="h-3 w-3" />
                      <span>Upload Audio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMicNotice(null)}
                      aria-label="Dismiss microphone notice"
                      className="rounded p-1 hover:bg-[#050911]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pending Image Preview */}
          {pendingImage && (
            <div
              data-testid="pending-image-preview"
              className="flex items-center justify-between rounded-lg border border-orbital-accent/50 bg-orbital-surface px-2.5 py-1.5 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={pendingImage.dataUrl}
                  alt="Pending attachment"
                  className="h-9 w-9 shrink-0 rounded object-cover"
                />
                <div className="min-w-0">
                  <div className="truncate font-mono text-[11px] text-orbital-text">{pendingImage.name}</div>
                  <div className="text-[10px] text-orbital-accent">Ready to scan — add a prompt or press Send</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingImage(null)}
                aria-label="Remove attached image"
                className="text-orbital-muted hover:text-orbital-text"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
            <input
              ref={audioFileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleAudioFileUpload}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              aria-label="Attach hazard image"
              title="Attach hazard image"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-orbital-border bg-orbital-surface text-orbital-accent hover:border-orbital-accent"
            >
              <ImagePlus className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => void startRecording()}
              disabled={isTranscribing}
              aria-label={isRecording ? 'Stop voice recording' : 'Record voice question'}
              title={isRecording ? 'Stop & transcribe' : 'Speak with microphone'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                isRecording
                  ? 'border-orbital-fire bg-orbital-fire/25 text-orbital-fire'
                  : 'border-orbital-border bg-orbital-surface text-orbital-wind hover:border-orbital-wind'
              }`}
            >
              {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask, speak, or attach an image..."
              aria-label="Ask ORBITAL AI"
              className="h-9 flex-1 rounded-lg border border-orbital-border bg-[#050911] px-3 text-xs text-orbital-text placeholder:text-orbital-muted/60 focus:border-orbital-accent focus:outline-none"
            />

            <button
              type="submit"
              disabled={isSending || (!input.trim() && !pendingImage)}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-orbital-accent px-3 text-xs font-semibold text-[#050911] hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send</span>
            </button>
          </form>
        </>
      )}
    </div>
  );
};
