import React from 'react';
import { Activity, Loader2, RefreshCw, Sliders } from 'lucide-react';
import {
  CharacterProfile,
  DialogueSegment,
  LipSyncSegmentMetrics,
} from '../types/paninia';
import { formatTimecode } from '../utils/audio';

interface LipSyncPanelProps {
  segments: DialogueSegment[];
  characters: CharacterProfile[];
  lipSyncEnabled: boolean;
  canEdit: boolean;
  isAnalyzing: boolean;
  isComposing: boolean;
  onToggleGlobalLipSync: (enabled: boolean) => void;
  onRunAnalysis: () => void;
  onUpdateSegmentLipSync: (segId: string, patch: Partial<LipSyncSegmentMetrics>) => void;
  onApplyAndCompose: () => void;
  onSeekTo: (sec: number) => void;
}

export const LipSyncPanel: React.FC<LipSyncPanelProps> = ({
  segments,
  characters,
  lipSyncEnabled,
  canEdit,
  isAnalyzing,
  isComposing,
  onToggleGlobalLipSync,
  onRunAnalysis,
  onUpdateSegmentLipSync,
  onApplyAndCompose,
  onSeekTo,
}) => {
  const charMap = new Map(characters.map((c) => [c.id, c]));
  const analyzedSegments = segments.filter((s) => s.lipSync);
  const avgScore =
    analyzedSegments.length > 0
      ? Math.round(
          analyzedSegments.reduce((sum, s) => sum + (s.lipSync?.lipSyncScore ?? 0), 0) /
            analyzedSegments.length,
        )
      : null;

  return (
    <div className="max-h-[640px] overflow-y-auto p-4 space-y-5">
      {/* Header Control Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                وحدة تحليل ومزامنة الشفاه (Lip-Sync)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تعديل سرعة الكلام وإضافة وقفات دقيقة لمطابقة حركة فم الشخصية الكرتونية
              </p>
            </div>
          </div>

          {avgScore !== null && (
            <div className="text-left">
              <span className="text-xs text-slate-500 dark:text-slate-400 block">
                متوسط التطابق
              </span>
              <span className="font-mono tabular-nums text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {avgScore}%
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={lipSyncEnabled}
              onChange={(e) => onToggleGlobalLipSync(e.target.checked)}
              className="w-4 h-4 accent-violet-600 cursor-pointer"
            />
            <span>تفعيل ضبط Lip-Sync عند تركيب الفيديو</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canEdit || isAnalyzing || segments.length === 0}
              onClick={onRunAnalysis}
              className="px-3 py-1.5 rounded-lg border border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isAnalyzing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{isAnalyzing ? 'جاري التحليل...' : 'تحليل حركة الشفاه'}</span>
            </button>

            <button
              type="button"
              disabled={!canEdit || isComposing || segments.length === 0}
              onClick={onApplyAndCompose}
              className="px-3.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isComposing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sliders className="w-3.5 h-3.5" />
              )}
              <span>تطبيق المزامنة بالفيديو</span>
            </button>
          </div>
        </div>
      </div>

      {/* Per-Segment Lip-Sync Controls */}
      {segments.length === 0 ? (
        <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-6">
          لا توجد جمل حوارية لتحليل حركة الشفاه بعد.
        </p>
      ) : (
        <div className="space-y-3">
          {segments.map((seg, idx) => {
            const ch = charMap.get(seg.characterId);
            const slotDur = Math.max(0.4, seg.endSec - seg.startSec);
            const ls: LipSyncSegmentMetrics = seg.lipSync ?? {
              enabled: true,
              mouthOpenStartOffsetSec: 0.04,
              mouthOpenEndOffsetSec: Number((slotDur * 0.92).toFixed(2)),
              mouthWindows: [
                { startOffsetSec: 0.04, endOffsetSec: slotDur * 0.92, intensity: 'medium' },
              ],
              leadingPauseMs: 40,
              trailingPauseMs: 60,
              autoTempoMultiplier: 1,
              lipSyncScore: 85,
              visualNotes: 'في انتظار التحليل المرئي الدقيق لحركة الشفاه.',
            };

            const mouthStartPct = Math.min(90, (ls.mouthOpenStartOffsetSec / slotDur) * 100);
            const mouthWidthPct = Math.max(
              10,
              Math.min(
                100 - mouthStartPct,
                ((ls.mouthOpenEndOffsetSec - ls.mouthOpenStartOffsetSec) / slotDur) * 100,
              ),
            );

            return (
              <div
                key={seg.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSeekTo(seg.startSec)}
                      className="font-mono tabular-nums text-xs font-bold text-violet-700 dark:text-violet-300 hover:underline cursor-pointer"
                      dir="ltr"
                    >
                      #{idx + 1} · {formatTimecode(seg.startSec)}-{formatTimecode(seg.endSec)}
                    </button>
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {ch?.name || 'الشخصية'}
                    </span>
                  </div>

                  <span className="font-mono tabular-nums text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    تطابق {ls.lipSyncScore}%
                  </span>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {seg.translatedText || seg.originalText}
                </p>

                {/* Visual Mouth Articulation Window Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>نطاق حركة الفم المكتشف</span>
                    <span className="font-mono tabular-nums" dir="ltr">
                      +{ls.mouthOpenStartOffsetSec.toFixed(2)}s → +{ls.mouthOpenEndOffsetSec.toFixed(2)}s
                    </span>
                  </div>
                  <div className="relative h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="absolute top-0 bottom-0 rounded-full bg-violet-500/80"
                      style={{ left: `${mouthStartPct}%`, width: `${mouthWidthPct}%` }}
                    />
                    {ls.mouthWindows.map((w, wi) => {
                      const wl = Math.min(95, (w.startOffsetSec / slotDur) * 100);
                      const ww = Math.max(4, ((w.endOffsetSec - w.startOffsetSec) / slotDur) * 100);
                      return (
                        <div
                          key={wi}
                          className={`absolute top-0.5 bottom-0.5 rounded-full ${
                            w.intensity === 'high'
                              ? 'bg-orange-500'
                              : w.intensity === 'medium'
                                ? 'bg-orange-400/80'
                                : 'bg-orange-300/60'
                          }`}
                          style={{ left: `${wl}%`, width: `${Math.min(100 - wl, ww)}%` }}
                        />
                      );
                    })}
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {ls.visualNotes}
                </p>

                {/* Tempo & Micro-Pause Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                      <span>سرعة التزامن</span>
                      <span className="font-mono tabular-nums">
                        {ls.autoTempoMultiplier.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      disabled={!canEdit}
                      min={0.8}
                      max={1.35}
                      step={0.02}
                      value={ls.autoTempoMultiplier}
                      onChange={(e) =>
                        onUpdateSegmentLipSync(seg.id, {
                          ...ls,
                          enabled: true,
                          autoTempoMultiplier: Number(e.target.value),
                        })
                      }
                      className="w-full accent-violet-600 cursor-pointer disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                      <span>وقفة البداية</span>
                      <span className="font-mono tabular-nums">{ls.leadingPauseMs} ms</span>
                    </div>
                    <input
                      type="range"
                      disabled={!canEdit}
                      min={0}
                      max={450}
                      step={10}
                      value={ls.leadingPauseMs}
                      onChange={(e) =>
                        onUpdateSegmentLipSync(seg.id, {
                          ...ls,
                          enabled: true,
                          leadingPauseMs: Number(e.target.value),
                        })
                      }
                      className="w-full accent-orange-500 cursor-pointer disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                      <span>وقفة النهاية</span>
                      <span className="font-mono tabular-nums">{ls.trailingPauseMs} ms</span>
                    </div>
                    <input
                      type="range"
                      disabled={!canEdit}
                      min={0}
                      max={450}
                      step={10}
                      value={ls.trailingPauseMs}
                      onChange={(e) =>
                        onUpdateSegmentLipSync(seg.id, {
                          ...ls,
                          enabled: true,
                          trailingPauseMs: Number(e.target.value),
                        })
                      }
                      className="w-full accent-orange-500 cursor-pointer disabled:opacity-50"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
