import React, { useState } from 'react';
import { AlertCircle, Loader2, Play, Volume2 } from 'lucide-react';
import { previewVoice } from '../api/client';
import { ArabicDialect, DIALECT_OPTIONS, PresetVoice } from '../types/paninia';

interface VoicesLabViewProps {
  voices: PresetVoice[];
  defaultDialect: ArabicDialect;
}

export const VoicesLabView: React.FC<VoicesLabViewProps> = ({
  voices,
  defaultDialect,
}) => {
  const [filter, setFilter] = useState<'all' | 'male' | 'female' | 'cartoon'>('all');
  const [dialect, setDialect] = useState<ArabicDialect>(defaultDialect);
  const [testText, setTestText] = useState(
    DIALECT_OPTIONS.find((d) => d.id === defaultDialect)?.sampleLine ||
      'يا أهلاً بيكم في بانينيا! جاهزين نبدأ المغامرة؟',
  );
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredVoices = voices.filter((v) => (filter === 'all' ? true : v.gender === filter));

  const handleAudition = async (voice: PresetVoice) => {
    setPlayingId(voice.id);
    setErrorMsg(null);
    try {
      const res = await previewVoice({
        text: testText,
        voiceName: voice.id,
        stylePrompt: voice.description,
        speed,
        pitch,
        dialect,
      });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      await audio.play();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تشغيل الصوت.');
    } finally {
      setPlayingId(null);
    }
  };

  const getAvatarUrl = (voice: PresetVoice, idx: number) => {
    if (voice.gender === 'female') return '/src/assets/images/voice_avatar_youth_1796640995269.jpg';
    if (voice.id === 'Charon' || voice.id === 'Fenrir' || idx % 2 === 1) {
      return '/src/assets/images/voice_avatar_mentor_1796640995857.jpg';
    }
    return '/src/assets/images/paninia_mascot_logo_1796640993548.jpg';
  };

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            مكتبة الشخصيات والأصوات الذكية
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            استمع إلى الأصوات الاصطناعية المرخصة، واضبط السرعة والنبرة واللهجة قبل اعتمادها لشخصيات الكرتون.
          </p>
        </div>

        {/* Segmented Category Filter */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 self-start">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'cartoon', label: 'كرتوني' },
              { id: 'male', label: 'رجالي' },
              { id: 'female', label: 'نسائي' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Audition Bench Controls */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 space-y-2">
          <label className="block text-sm font-bold text-slate-900 dark:text-white">
            نص اختبار الصوت
          </label>
          <textarea
            rows={2}
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>

        <div className="lg:col-span-3 space-y-2">
          <label className="block text-sm font-bold text-slate-900 dark:text-white">
            اللهجة التجريبية
          </label>
          <select
            value={dialect}
            onChange={(e) => {
              const nextD = e.target.value as ArabicDialect;
              setDialect(nextD);
              const sample = DIALECT_OPTIONS.find((d) => d.id === nextD)?.sampleLine;
              if (sample) setTestText(sample);
            }}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
          >
            {DIALECT_OPTIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.labelAr}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3 space-y-3">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              <span>سرعة الكلام</span>
              <span className="font-mono tabular-nums">{speed.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.35}
              step={0.05}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              <span>نبرة الصوت</span>
              <span className="font-mono tabular-nums">{pitch.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.85}
              max={1.2}
              step={0.02}
              value={pitch}
              onChange={(e) => setPitch(Number(e.target.value))}
              className="w-full accent-orange-500 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Voice Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {filteredVoices.map((voice, idx) => {
          const isTesting = playingId === voice.id;
          return (
            <div
              key={voice.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src={getAvatarUrl(voice, idx)}
                    alt={voice.displayName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {voice.displayName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {voice.categoryLabel} · {voice.pitch}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {voice.description}
                </p>
              </div>

              <button
                type="button"
                disabled={isTesting}
                onClick={() => handleAudition(voice)}
                className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-violet-700 hover:bg-violet-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isTesting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
                <span>{isTesting ? 'جاري التوليد...' : 'تجربة الصوت'}</span>
                {!isTesting && <Play className="w-3 h-3" />}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
