import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Languages, Mic, Square, Volume2 } from 'lucide-react';
import { PresetVoice } from '../types/paninia';
import { base64Pcm16ToFloat32, float32ToPcm16Base64 } from '../utils/audio';

interface LiveTranslateViewProps {
  voices: PresetVoice[];
}

interface TranscriptEntry {
  id: string;
  input: string;
  output: string;
}

export const LiveTranslateView: React.FC<LiveTranslateViewProps> = ({ voices }) => {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [targetLang, setTargetLang] = useState('ar');
  const [presetVoice, setPresetVoice] = useState('');
  const [liveInputText, setLiveInputText] = useState('');
  const [liveOutputText, setLiveOutputText] = useState('');
  const [history, setHistory] = useState<TranscriptEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Refs to prevent stale closures inside audio processor & WebSocket callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const inputAccRef = useRef<string>('');
  const outputAccRef = useRef<string>('');

  const clearAudioQueue = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  };

  const stopSession = () => {
    setIsConnected(false);
    setIsConnecting(false);

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) {
        t.stop();
      }
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    clearAudioQueue();

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const play24kPcmChunk = (base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const float32 = base64Pcm16ToFloat32(base64Audio);
    if (float32.length === 0) return;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    if (nextStartTimeRef.current < now) {
      nextStartTimeRef.current = now + 0.02;
    }
    source.start(nextStartTimeRef.current);
    nextStartTimeRef.current += buffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };
  };

  const startSession = async () => {
    setErrorMsg(null);
    setIsConnecting(true);
    inputAccRef.current = '';
    outputAccRef.current = '';
    setLiveInputText('');
    setLiveOutputText('');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await inputCtx.resume();
      await outputCtx.resume();

      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({ targetLang });
      if (presetVoice) qs.set('voiceName', presetVoice);

      const ws = new WebSocket(`${proto}//${location.host}/ws/live-translate?${qs.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        // Wait for server 'ready' event or start mic streaming cleanly
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (ev) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const samples = ev.inputBuffer.getChannelData(0);
          const base64 = float32ToPcm16Base64(samples);
          ws.send(JSON.stringify({ audio: base64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          type: string;
          text?: string;
          audio?: string;
          message?: string;
        };

        if (msg.type === 'ready') {
          setIsConnecting(false);
          setIsConnected(true);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          inputAccRef.current += msg.text;
          setLiveInputText(inputAccRef.current);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          outputAccRef.current += msg.text;
          setLiveOutputText(outputAccRef.current);
        } else if (msg.type === 'audio' && msg.audio) {
          play24kPcmChunk(msg.audio);
        } else if (msg.type === 'interrupted') {
          clearAudioQueue();
        } else if (msg.type === 'error') {
          setErrorMsg(msg.message || 'تعذر الاتصال بخدمة الترجمة الفورية.');
          stopSession();
        } else if (msg.type === 'closed') {
          if (inputAccRef.current.trim() || outputAccRef.current.trim()) {
            setHistory((prev) => [
              {
                id: `${Date.now()}`,
                input: inputAccRef.current.trim(),
                output: outputAccRef.current.trim(),
              },
              ...prev,
            ]);
          }
          stopSession();
        }
      };

      ws.onerror = () => {
        setErrorMsg('انقطع اتصال WebSocket مع خادم الترجمة الفورية.');
        stopSession();
      };
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'يرجى السماح بالوصول إلى الميكروفون لتشغيل الترجمة الفورية.',
      );
      stopSession();
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          الترجمة الصوتية الفورية للأداء الكرتوني
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          تحدّث بالميكروفون بأي لغة أو شغّل حوار كرتون مباشر، وسينطق المترجم الفوري الترجمة صوتياً
          بأقل زمن استجابة عبر Gemini Live API.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Session Controls Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              اللغة المترجم إليها
            </label>
            <select
              disabled={isConnected || isConnecting}
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white disabled:opacity-60"
            >
              <option value="ar">العربية</option>
              <option value="en">الإنجليزية (English)</option>
              <option value="fr">الفرنسية (Français)</option>
              <option value="es">الإسبانية (Español)</option>
              <option value="ja">اليابانية (日本語)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              نبرة الصوت الصادر
            </label>
            <select
              disabled={isConnected || isConnecting}
              value={presetVoice}
              onChange={(e) => setPresetVoice(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white disabled:opacity-60"
            >
              <option value="">محاكاة نبرة المتحدث تلقائياً</option>
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.displayName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Live Microphone Trigger */}
        <div className="flex flex-col items-center justify-center py-6 space-y-4 border-y border-slate-100 dark:border-slate-800">
          {!isConnected ? (
            <button
              type="button"
              disabled={isConnecting}
              onClick={startSession}
              className="min-h-[56px] px-8 py-3.5 rounded-2xl bg-violet-700 hover:bg-violet-600 disabled:opacity-60 text-white font-bold text-base flex items-center gap-3 transition-colors cursor-pointer"
            >
              <Mic className="w-5 h-5" />
              <span>{isConnecting ? 'جاري فتح البث الصوتي...' : 'بدء الترجمة الصوتية الفورية'}</span>
            </button>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>الميكروفون متصل · البث الصوتي المباشر نشط</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (inputAccRef.current.trim() || outputAccRef.current.trim()) {
                    setHistory((prev) => [
                      {
                        id: `${Date.now()}`,
                        input: inputAccRef.current.trim(),
                        output: outputAccRef.current.trim(),
                      },
                      ...prev,
                    ]);
                  }
                  stopSession();
                }}
                className="min-h-[48px] px-7 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-sm flex items-center gap-2 cursor-pointer"
              >
                <Square className="w-4 h-4" fill="currentColor" />
                <span>إيقاف الجلسة</span>
              </button>
            </div>
          )}
        </div>

        {/* Live Stream Transcripts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-2 min-h-[120px]">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
              <Languages className="w-4 h-4 text-violet-600" />
              <span>الكلام الملتقط (الأصلي)</span>
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed" dir="auto">
              {liveInputText || 'سيظهر نص الحوار المنطوق هنا فور التحدث...'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-violet-50/50 dark:bg-violet-950/20 p-4 space-y-2 min-h-[120px]">
            <div className="flex items-center gap-1.5 text-xs font-bold text-violet-800 dark:text-violet-300">
              <Volume2 className="w-4 h-4 text-orange-500" />
              <span>الترجمة الصوتية الفورية</span>
            </div>
            <p className="text-sm text-slate-900 dark:text-white leading-relaxed" dir="auto">
              {liveOutputText || 'سيظهر نص وصوت الترجمة الفورية هنا...'}
            </p>
          </div>
        </div>
      </div>

      {/* Previous Session Logs */}
      {history.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">سجل الجلسات السابقة</h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {history.map((item) => (
              <div key={item.id} className="py-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                <p className="text-slate-600 dark:text-slate-400" dir="auto">
                  {item.input}
                </p>
                <p className="text-slate-900 dark:text-white font-medium" dir="auto">
                  {item.output}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
