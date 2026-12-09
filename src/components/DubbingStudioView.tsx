import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  Download,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  analyzeLipSync,
  composeProject,
  exportProjectVideo,
  patchProject,
  previewVoice,
  redubProject,
  regenerateSegmentVoice,
  retryProject,
} from '../api/client';
import {
  ArabicDialect,
  CharacterProfile,
  DIALECT_OPTIONS,
  DUBBING_STAGES,
  DialogueSegment,
  DubbingProject,
  LipSyncSegmentMetrics,
  PresetVoice,
  ProjectRole,
  ROLE_LABELS,
} from '../types/paninia';
import { formatTimecode } from '../utils/audio';
import { LipSyncPanel } from './LipSyncPanel';
import { TeamCollaborationPanel } from './TeamCollaborationPanel';
import { VideoPlayer } from './VideoPlayer';

interface DubbingStudioViewProps {
  project: DubbingProject | null;
  voices: PresetVoice[];
  activeActorEmail: string;
  onSwitchActorEmail: (email: string) => void;
  onProjectUpdated: (project: DubbingProject) => void;
  onStartNew: () => void;
}

export const DubbingStudioView: React.FC<DubbingStudioViewProps> = ({
  project,
  voices,
  activeActorEmail,
  onSwitchActorEmail,
  onProjectUpdated,
  onStartNew,
}) => {
  const [localSegments, setLocalSegments] = useState<DialogueSegment[]>([]);
  const [localChars, setLocalChars] = useState<CharacterProfile[]>([]);
  const [localDialect, setLocalDialect] = useState<ArabicDialect>('egyptian');
  const [localLipSyncEnabled, setLocalLipSyncEnabled] = useState<boolean>(true);
  const [seekToSec, setSeekToSec] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [activePanel, setActivePanel] = useState<
    'dialogue' | 'characters' | 'lipsync' | 'team'
  >('dialogue');

  const [regenSegId, setRegenSegId] = useState<string | null>(null);
  const [auditionCharId, setAuditionCharId] = useState<string | null>(null);
  const [isAnalyzingLipSync, setIsAnalyzingLipSync] = useState(false);
  const [isComposing, setIsComposing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (project) {
      setLocalSegments(project.segments);
      setLocalChars(project.characters);
      setLocalDialect(project.targetDialect);
      setLocalLipSyncEnabled(project.lipSyncEnabled ?? true);
    }
  }, [project]);

  if (!project) {
    return (
      <div className="max-w-3xl mx-auto rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#141026] p-10 text-center space-y-4">
        <Wand2 className="w-10 h-10 mx-auto text-violet-600 dark:text-violet-400" />
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          اختر مشروعاً لفتحه في استوديو الدبلجة
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          يمكنك فتح أي مشروع من المكتبة أو بدء دبلجة فيديو كرتون جديد الآن.
        </p>
        <button
          type="button"
          onClick={onStartNew}
          className="px-6 py-2.5 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-sm font-semibold cursor-pointer"
        >
          ابدأ الدبلجة الآن
        </button>
      </div>
    );
  }

  // Resolve current actor role in this project
  const normalizedActor = activeActorEmail.trim().toLowerCase();
  const matchedMember = (project.members ?? []).find(
    (m) => m.email.toLowerCase() === normalizedActor,
  );
  const currentRole: ProjectRole =
    project.ownerEmail?.toLowerCase() === normalizedActor
      ? 'owner'
      : matchedMember?.role ?? 'owner';
  const canEdit = currentRole === 'owner' || currentRole === 'export' || currentRole === 'edit';
  const canExport = currentRole === 'owner' || currentRole === 'export';

  const charMap = new Map(localChars.map((c) => [c.id, c]));

  const handleSegmentTextChange = (segId: string, translatedText: string) => {
    setLocalSegments((prev) =>
      prev.map((s) => (s.id === segId ? { ...s, translatedText } : s)),
    );
  };

  const handleSegmentCharChange = (segId: string, characterId: string) => {
    setLocalSegments((prev) =>
      prev.map((s) => (s.id === segId ? { ...s, characterId } : s)),
    );
  };

  const handleSegmentLipSyncUpdate = (
    segId: string,
    patch: Partial<LipSyncSegmentMetrics>,
  ) => {
    setLocalSegments((prev) =>
      prev.map((s) =>
        s.id === segId
          ? {
              ...s,
              lipSync: {
                ...(s.lipSync ?? {
                  enabled: true,
                  mouthOpenStartOffsetSec: 0.04,
                  mouthOpenEndOffsetSec: Math.max(0.4, s.endSec - s.startSec),
                  mouthWindows: [],
                  leadingPauseMs: 40,
                  trailingPauseMs: 60,
                  autoTempoMultiplier: 1,
                  lipSyncScore: 85,
                  visualNotes: 'تعديل يدوي لتوقيت الشفاه.',
                }),
                ...patch,
              },
            }
          : s,
      ),
    );
  };

  const handleCharUpdate = (charId: string, patch: Partial<CharacterProfile>) => {
    setLocalChars((prev) =>
      prev.map((c) => (c.id === charId ? { ...c, ...patch } : c)),
    );
  };

  const handleSaveChanges = async (bookmark?: boolean) => {
    setIsSaving(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const updated = await patchProject(project.id, {
        segments: localSegments,
        characters: localChars,
        targetDialect: localDialect,
        lipSyncEnabled: localLipSyncEnabled,
        isSaved: bookmark !== undefined ? bookmark : project.isSaved,
      });
      onProjectUpdated(updated);
      setFeedbackMsg(bookmark ? 'تم حفظ المشروع في قائمة المحفوظات.' : 'تم حفظ التعديلات وتسجيلها في السجل.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ المشروع.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRunLipSyncAnalysis = async () => {
    setIsAnalyzingLipSync(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await patchProject(project.id, {
        segments: localSegments,
        characters: localChars,
        lipSyncEnabled: true,
      });
      const updated = await analyzeLipSync(project.id);
      onProjectUpdated(updated);
      setFeedbackMsg('تم تحليل حركة الشفاه وحساب سرعة الكلام والوقفات لكل جملة.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحليل حركة الشفاه.');
    } finally {
      setIsAnalyzingLipSync(false);
    }
  };

  const handleRegenerateLine = async (seg: DialogueSegment) => {
    setRegenSegId(seg.id);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await patchProject(project.id, {
        segments: localSegments,
        characters: localChars,
        lipSyncEnabled: localLipSyncEnabled,
      });
      const updated = await regenerateSegmentVoice(
        project.id,
        seg.id,
        seg.translatedText,
      );
      onProjectUpdated(updated);
      setFeedbackMsg('تم إعادة توليد صوت الجملة مع ضبط المزامنة. اضغط «معاينة وتحديث الدبلجة» لدمجها بالفيديو.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'فشل إعادة توليد الصوت.');
    } finally {
      setRegenSegId(null);
    }
  };

  const handleAuditionCharacter = async (char: CharacterProfile) => {
    setAuditionCharId(char.id);
    setErrorMsg(null);
    try {
      const dialectInfo =
        DIALECT_OPTIONS.find((d) => d.id === localDialect) ?? DIALECT_OPTIONS[0];
      const charLine =
        localSegments.find((s) => s.characterId === char.id)?.translatedText ||
        dialectInfo.sampleLine;

      const res = await previewVoice({
        text: charLine,
        voiceName: char.voiceName,
        stylePrompt: char.stylePrompt,
        speed: char.speed,
        pitch: char.pitch,
        dialect: localDialect,
      });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      await audio.play();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تشغيل معاينة الصوت.');
    } finally {
      setAuditionCharId(null);
    }
  };

  const handleComposeFinal = async () => {
    setIsComposing(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await patchProject(project.id, {
        segments: localSegments,
        characters: localChars,
        targetDialect: localDialect,
        lipSyncEnabled: localLipSyncEnabled,
      });
      const updated = await composeProject(project.id);
      onProjectUpdated(updated);
      setFeedbackMsg('تم تحديث دبلجة الفيديو النهائي ومزامنة الشفاه بنجاح!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'فشل تركيب الفيديو المدبلج.');
    } finally {
      setIsComposing(false);
    }
  };

  const handleExportFinal = async () => {
    setIsExporting(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const { project: updated, downloadUrl } = await exportProjectVideo(project.id);
      onProjectUpdated(updated);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `${project.title}-dubbed.mp4`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setFeedbackMsg('تم تصدير الفيديو النهائي وتسجيل العملية في سجل التغييرات.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تصدير الفيديو.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleRedubDialect = async () => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await redubProject(project.id, localDialect, localChars);
      setFeedbackMsg('بدأت إعادة ترجمة الحوار وتوليد الأصوات باللهجة المختارة...');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر بدء إعادة الدبلجة.');
    }
  };

  const handleRetryPipeline = async () => {
    setErrorMsg(null);
    try {
      await retryProject(project.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إعادة المحاولة.');
    }
  };

  const playSegmentClip = (url?: string) => {
    if (!url) return;
    const audio = new Audio(url);
    void audio.play().catch(() => {});
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Studio Top Header & Primary Actions */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white truncate">
            {project.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>اللغة الأصلية: {project.sourceLanguage}</span>
            <span aria-hidden="true">·</span>
            <span>{localChars.length} شخصيات</span>
            <span aria-hidden="true">·</span>
            <span>{localSegments.length} جملة حوارية</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatTimecode(project.durationSeconds)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-violet-700 dark:text-violet-300 font-semibold">
              صلاحيتك: {ROLE_LABELS[currentRole].labelAr}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isSaving || !canEdit}
            onClick={() => handleSaveChanges(!project.isSaved)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors disabled:opacity-50 ${
              project.isSaved
                ? 'border-orange-300 dark:border-orange-700 bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Bookmark className="w-4 h-4" fill={project.isSaved ? 'currentColor' : 'none'} />
            <span>{project.isSaved ? 'محفوظ في المكتبة' : 'حفظ المشروع'}</span>
          </button>

          <button
            type="button"
            disabled={isComposing || project.status === 'processing' || !canEdit}
            onClick={handleComposeFinal}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-violet-700 hover:bg-violet-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {isComposing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>{isComposing ? 'جاري تركيب الدبلجة...' : 'معاينة وتحديث الدبلجة'}</span>
          </button>

          {project.dubbedVideoUrl && (
            <button
              type="button"
              disabled={isExporting || !canExport}
              onClick={handleExportFinal}
              title={!canExport ? 'صلاحيتك الحالية لا تسمح بتصدير الفيديو النهائي' : ''}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-45 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {isExporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>تصدير الفيديو النهائي</span>
            </button>
          )}
        </div>
      </div>

      {/* Role Read-Only Notice */}
      {!canEdit && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          أنت تشاهد هذا المشروع بصلاحية <strong>«مشاهدة فقط»</strong>. يمكنك تشغيل الفيديو والاطلاع
          على الحوار وسجل التغييرات، بينما أدوات التعديل والتصدير مقيدة.
        </div>
      )}

      {/* Processing / Error Banner */}
      {project.status === 'processing' && (
        <div className="rounded-2xl border border-violet-200 dark:border-violet-800 bg-violet-50/70 dark:bg-violet-950/30 p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-violet-900 dark:text-violet-100">
              <Loader2 className="w-4 h-4 animate-spin text-violet-600" />
              <span>{project.stageMessage}</span>
            </div>
            <span className="font-mono tabular-nums text-sm font-bold text-violet-700 dark:text-violet-300">
              {project.progress}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-violet-200 dark:bg-violet-900 overflow-hidden">
            <div
              className="h-full bg-gradient-to-l from-orange-500 to-violet-600 transition-all duration-300"
              style={{ width: `${project.progress}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            {DUBBING_STAGES.map((st) => (
              <span
                key={st.key}
                className={
                  project.currentStage > st.step
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : project.currentStage === st.step
                      ? 'text-violet-700 dark:text-violet-300 font-bold'
                      : 'opacity-50'
                }
              >
                {st.step}. {st.titleAr}
              </span>
            ))}
          </div>
        </div>
      )}

      {project.status === 'error' && (
        <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 text-sm text-red-800 dark:text-red-200">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">توقفت عملية الدبلجة</p>
              <p className="mt-0.5">{project.errorMessage || project.stageMessage}</p>
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={handleRetryPipeline}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة المحاولة</span>
            </button>
          )}
        </div>
      )}

      {feedbackMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Studio Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Video Player + Timeline Bar */}
        <div className="xl:col-span-7 space-y-5">
          <VideoPlayer
            originalVideoUrl={project.originalVideoUrl}
            dubbedVideoUrl={project.dubbedVideoUrl}
            posterUrl={project.thumbnailUrl}
            segments={localSegments}
            characters={localChars}
            seekToSec={seekToSec}
            onTimeUpdate={setCurrentTime}
          />

          {/* Interactive Dialogue Timeline Strip */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                الشريط الزمني للحوار ومزامنة الشفاه
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {formatTimecode(currentTime)} / {formatTimecode(project.durationSeconds)}
              </span>
            </div>

            <div className="relative h-12 rounded-xl bg-slate-100 dark:bg-slate-900 overflow-hidden border border-slate-200 dark:border-slate-800">
              {localSegments.map((seg) => {
                const dur = Math.max(1, project.durationSeconds);
                const leftPct = (seg.startSec / dur) * 100;
                const widthPct = Math.max(2, ((seg.endSec - seg.startSec) / dur) * 100);
                const ch = charMap.get(seg.characterId);
                const isActive = currentTime >= seg.startSec && currentTime <= seg.endSec;

                return (
                  <button
                    key={seg.id}
                    type="button"
                    title={`${ch?.name || ''}: ${seg.translatedText}`}
                    onClick={() => setSeekToSec(seg.startSec)}
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      backgroundColor: ch?.colorHex || '#7C3AED',
                    }}
                    className={`absolute top-2 bottom-2 rounded-md transition-opacity cursor-pointer ${
                      isActive ? 'opacity-100 ring-2 ring-white dark:ring-orange-300' : 'opacity-75 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>

            {/* Dialect Quick Switcher in Studio */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  اللهجة المستهدفة:
                </label>
                <select
                  disabled={!canEdit}
                  value={localDialect}
                  onChange={(e) => setLocalDialect(e.target.value as ArabicDialect)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-white disabled:opacity-50"
                >
                  {DIALECT_OPTIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.labelAr}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={!canEdit || project.status === 'processing' || localSegments.length === 0}
                onClick={handleRedubDialect}
                className="px-3.5 py-1.5 rounded-lg border border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                إعادة صياغة ودبلجة باللهجة المختارة
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Script, Characters, Lip-Sync, Team & Audit Log */}
        <div className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
              {(
                [
                  { id: 'dialogue', label: `الحوار (${localSegments.length})` },
                  { id: 'characters', label: `الأصوات (${localChars.length})` },
                  { id: 'lipsync', label: 'Lip-Sync' },
                  { id: 'team', label: `الفريق (${project.members?.length ?? 1})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivePanel(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    activePanel === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {canEdit && (activePanel === 'dialogue' || activePanel === 'characters' || activePanel === 'lipsync') && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSaveChanges()}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ</span>
              </button>
            )}
          </div>

          {activePanel === 'dialogue' && (
            <div className="max-h-[640px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {localSegments.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  جاري استخراج جمل الحوار...
                </div>
              ) : (
                localSegments.map((seg, idx) => {
                  const ch = charMap.get(seg.characterId);
                  const isActive = currentTime >= seg.startSec && currentTime <= seg.endSec;
                  const isRegenerating = regenSegId === seg.id;

                  return (
                    <div
                      key={seg.id}
                      className={`p-4 space-y-2.5 transition-colors ${
                        isActive ? 'bg-violet-50/70 dark:bg-violet-950/30' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSeekToSec(seg.startSec)}
                            className="font-mono tabular-nums text-xs font-semibold text-violet-700 dark:text-violet-300 hover:underline cursor-pointer"
                            dir="ltr"
                          >
                            {formatTimecode(seg.startSec)} - {formatTimecode(seg.endSec)}
                          </button>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <select
                            disabled={!canEdit}
                            value={seg.characterId}
                            onChange={(e) => handleSegmentCharChange(seg.id, e.target.value)}
                            className="text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-slate-800 dark:text-slate-200 disabled:opacity-60"
                          >
                            {localChars.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          #{idx + 1} · {seg.emotion}
                          {seg.lipSync ? ` · Lip-Sync ${seg.lipSync.lipSyncScore}%` : ''}
                        </span>
                      </div>

                      <p
                        className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed"
                        dir="auto"
                      >
                        {seg.originalText}
                      </p>

                      <textarea
                        rows={2}
                        disabled={!canEdit}
                        value={seg.translatedText}
                        onChange={(e) => handleSegmentTextChange(seg.id, e.target.value)}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500 disabled:opacity-70"
                      />

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {seg.audioUrl && (
                            <button
                              type="button"
                              onClick={() => playSegmentClip(seg.audioUrl)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                            >
                              <Play className="w-3 h-3 text-orange-500" />
                              <span>سماع الجملة</span>
                            </button>
                          )}
                          <span className="text-[11px] text-slate-400">
                            {ch?.voiceName}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={!canEdit || isRegenerating}
                          onClick={() => handleRegenerateLine(seg)}
                          className="px-3 py-1 rounded-lg border border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          {isRegenerating ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>إعادة إنشاء الصوت</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activePanel === 'characters' && (
            <div className="max-h-[640px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 p-4 space-y-4">
              {localChars.map((ch) => (
                <div key={ch.id} className="pt-4 first:pt-0 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-1">
                      <span
                        className="w-3 h-8 rounded-full shrink-0"
                        style={{ backgroundColor: ch.colorHex }}
                      />
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={ch.name}
                        onChange={(e) => handleCharUpdate(ch.id, { name: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-sm font-bold text-slate-900 dark:text-white disabled:opacity-70"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={auditionCharId === ch.id}
                      onClick={() => handleAuditionCharacter(ch)}
                      className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {auditionCharId === ch.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      <span>تجربة الصوت</span>
                    </button>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {ch.detectedTraits}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        صوت الذكاء الاصطناعي
                      </label>
                      <select
                        disabled={!canEdit}
                        value={ch.voiceName}
                        onChange={(e) => handleCharUpdate(ch.id, { voiceName: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                      >
                        {voices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.displayName} ({v.categoryLabel})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        أسلوب الأداء
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={ch.stylePrompt}
                        onChange={(e) => handleCharUpdate(ch.id, { stylePrompt: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-70"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 pt-1">
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                        <span>سرعة الكلام</span>
                        <span className="font-mono tabular-nums">{ch.speed.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        disabled={!canEdit}
                        min={0.75}
                        max={1.35}
                        step={0.05}
                        value={ch.speed}
                        onChange={(e) =>
                          handleCharUpdate(ch.id, { speed: Number(e.target.value) })
                        }
                        className="w-full accent-violet-600 cursor-pointer disabled:opacity-50"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                        <span>نبرة الصوت</span>
                        <span className="font-mono tabular-nums">{ch.pitch.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        disabled={!canEdit}
                        min={0.85}
                        max={1.2}
                        step={0.02}
                        value={ch.pitch}
                        onChange={(e) =>
                          handleCharUpdate(ch.id, { pitch: Number(e.target.value) })
                        }
                        className="w-full accent-orange-500 cursor-pointer disabled:opacity-50"
                      />
                    </div>
                  </div>
                </div>
              ))}

              <div className="pt-2">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={handleRedubDialect}
                  className="w-full py-2.5 rounded-xl bg-violet-700 hover:bg-violet-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sliders className="w-4 h-4" />
                  <span>تطبيق أصوات الشخصيات وإعادة التوليد</span>
                </button>
              </div>
            </div>
          )}

          {activePanel === 'lipsync' && (
            <LipSyncPanel
              segments={localSegments}
              characters={localChars}
              lipSyncEnabled={localLipSyncEnabled}
              canEdit={canEdit}
              isAnalyzing={isAnalyzingLipSync}
              isComposing={isComposing}
              onToggleGlobalLipSync={setLocalLipSyncEnabled}
              onRunAnalysis={handleRunLipSyncAnalysis}
              onUpdateSegmentLipSync={handleSegmentLipSyncUpdate}
              onApplyAndCompose={handleComposeFinal}
              onSeekTo={(sec) => setSeekToSec(sec)}
            />
          )}

          {activePanel === 'team' && (
            <TeamCollaborationPanel
              project={project}
              activeActorEmail={activeActorEmail}
              currentRole={currentRole}
              onSwitchActorEmail={onSwitchActorEmail}
              onProjectUpdated={onProjectUpdated}
            />
          )}
        </div>
      </div>
    </div>
  );
};
