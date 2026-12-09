import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Film,
  Loader2,
  Music,
  Sparkles,
  Upload,
} from 'lucide-react';
import { createSampleProject, uploadCartoonVideo } from '../api/client';
import {
  AppSettings,
  ArabicDialect,
  DIALECT_OPTIONS,
  DUBBING_STAGES,
  DubbingProject,
  VideoQuality,
} from '../types/paninia';

interface NewDubbingViewProps {
  settings: AppSettings;
  activeProject: DubbingProject | null;
  onProjectCreated: (project: DubbingProject) => void;
  onOpenStudio: (projectId: string) => void;
}

export const NewDubbingView: React.FC<NewDubbingViewProps> = ({
  settings,
  activeProject,
  onProjectCreated,
  onOpenStudio,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [dialect, setDialect] = useState<ArabicDialect>(settings.defaultDialect || 'egyptian');
  const [quality, setQuality] = useState<VideoQuality>(settings.videoQuality || 'hd');
  const [keepBgAudio, setKeepBgAudio] = useState<boolean>(settings.keepBackgroundAudio);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [isSampleLoading, setIsSampleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFilePicked = (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleStartUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg('يرجى اختيار ملف فيديو كرتون أولاً.');
      return;
    }
    setErrorMsg(null);
    setIsUploading(true);
    setUploadPct(0);

    try {
      const project = await uploadCartoonVideo(
        {
          file: selectedFile,
          title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
          targetDialect: dialect,
          quality,
          keepBackgroundAudio: keepBgAudio,
        },
        (pct) => setUploadPct(pct),
      );
      onProjectCreated(project);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء رفع الفيديو.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleLaunchSample = async () => {
    setErrorMsg(null);
    setIsSampleLoading(true);
    try {
      const project = await createSampleProject(dialect);
      onProjectCreated(project);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إنشاء المقطع التجريبي.');
    } finally {
      setIsSampleLoading(false);
    }
  };

  const selectedDialectInfo =
    DIALECT_OPTIONS.find((d) => d.id === dialect) ?? DIALECT_OPTIONS[0];

  // Show live 7-stage progress screen when a newly launched project is processing
  const showProgressTracker =
    activeProject && (activeProject.status === 'processing' || activeProject.status === 'ready' || activeProject.status === 'error');

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          بدء مشروع دبلجة جديد
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          ارفع فيديو الكرتون وحدد اللهجة العربية المطلوبة، وسيتولى النظام استخراج الحوار وتوليد
          الأصوات ومزامنتها تلقائياً.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 flex items-start gap-3 text-sm text-red-800 dark:text-red-200">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Active 7-Stage Pipeline Monitor */}
      {showProgressTracker && (
        <section className="rounded-2xl border border-violet-200 dark:border-violet-800/70 bg-white dark:bg-[#141026] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {activeProject.title}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                {activeProject.stageMessage}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono tabular-nums text-lg font-bold text-violet-700 dark:text-violet-300">
                {activeProject.progress}%
              </span>
              {activeProject.status === 'ready' && (
                <button
                  type="button"
                  onClick={() => onOpenStudio(activeProject.id)}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-sm cursor-pointer whitespace-nowrap"
                >
                  افتح الاستوديو للمعاينة والتصدير
                </button>
              )}
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-l from-orange-500 to-violet-600 transition-all duration-300"
              style={{ width: `${activeProject.progress}%` }}
            />
          </div>

          {activeProject.status === 'error' && activeProject.errorMessage && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-4 text-sm text-red-700 dark:text-red-300">
              {activeProject.errorMessage}
            </div>
          )}

          {/* 7 Clear Stages */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
            {DUBBING_STAGES.map((stage) => {
              const isDone =
                activeProject.status === 'ready' || activeProject.currentStage > stage.step;
              const isCurrent =
                activeProject.status === 'processing' && activeProject.currentStage === stage.step;
              return (
                <div
                  key={stage.key}
                  className={`rounded-xl border p-3 text-center space-y-1.5 transition-colors ${
                    isDone
                      ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-200'
                      : isCurrent
                        ? 'border-violet-400 dark:border-violet-500 bg-violet-50 dark:bg-violet-950/40 text-violet-900 dark:text-violet-100'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <div className="w-7 h-7 mx-auto rounded-full flex items-center justify-center text-xs font-bold font-mono tabular-nums border border-current">
                    {isDone ? (
                      <Check className="w-4 h-4" />
                    ) : isCurrent ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      stage.step
                    )}
                  </div>
                  <p className="text-xs font-semibold leading-snug">{stage.titleAr}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Upload Form */}
      <form
        onSubmit={handleStartUpload}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* Left / Main Dropzone & Title */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 space-y-5">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFilePicked(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            className="rounded-2xl border-2 border-dashed border-violet-300 dark:border-violet-700 hover:border-orange-400 dark:hover:border-orange-500 bg-violet-50/40 dark:bg-violet-950/20 p-8 text-center cursor-pointer transition-colors space-y-3"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => handleFilePicked(e.target.files?.[0])}
            />
            <div className="w-12 h-12 mx-auto rounded-xl bg-violet-600 text-white flex items-center justify-center">
              <Upload className="w-6 h-6" />
            </div>
            {selectedFile ? (
              <div className="space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white flex items-center justify-center gap-2">
                  <Film className="w-4 h-4 text-orange-500" />
                  <span>{selectedFile.name}</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · اضغط لتغيير الملف
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  اسحب فيديو الكرتون وأفلته هنا أو اضغط للاختيار
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  يدعم MP4, MOV, WebM, MKV بحد أقصى 350 ميجابايت
                </p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
              اسم المشروع
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: حلقة مغامرة الغابة - الجزء الأول"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          {isUploading && (
            <div className="space-y-2 rounded-xl bg-violet-50 dark:bg-violet-950/30 p-4 border border-violet-200 dark:border-violet-800">
              <div className="flex items-center justify-between text-xs font-semibold text-violet-800 dark:text-violet-200">
                <span>جاري رفع الفيديو إلى الخادم...</span>
                <span className="font-mono tabular-nums">{uploadPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-violet-200 dark:bg-violet-900 overflow-hidden">
                <div
                  className="h-full bg-violet-600 transition-all"
                  style={{ width: `${uploadPct}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={isUploading || !selectedFile}
              className="min-h-[46px] flex-1 px-6 py-3 rounded-xl bg-violet-700 hover:bg-violet-600 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isUploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>{isUploading ? 'جاري الرفع والتحليل...' : 'بدء الدبلجة بالذكاء الاصطناعي'}</span>
            </button>

            <button
              type="button"
              disabled={isSampleLoading || isUploading}
              onClick={handleLaunchSample}
              className="min-h-[46px] px-5 py-3 rounded-xl border border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/30 hover:bg-orange-100 dark:hover:bg-orange-950/50 text-orange-800 dark:text-orange-200 font-semibold text-sm flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isSampleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>جرّب بمقطع كرتون جاهز</span>
            </button>
          </div>
        </div>

        {/* Right / Dialect & Audio Options */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 space-y-5">
          <div className="space-y-2">
            <label className="block text-sm font-bold text-slate-900 dark:text-white">
              اختيار اللهجة العربية للدبلجة
            </label>
            <div className="space-y-2">
              {DIALECT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDialect(opt.id)}
                  className={`w-full text-right rounded-xl border p-3 transition-colors cursor-pointer ${
                    dialect === opt.id
                      ? 'border-violet-600 bg-violet-50/70 dark:bg-violet-950/40 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{opt.labelAr}</span>
                    {opt.id === 'egyptian' && (
                      <span className="text-[11px] font-medium text-orange-600 dark:text-orange-400">
                        الافتراضية
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {opt.descriptionAr}
                  </p>
                </button>
              ))}
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 p-3 text-xs text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800">
              <span className="font-semibold text-violet-700 dark:text-violet-300">نموذج الحوار: </span>
              «{selectedDialectInfo.sampleLine}»
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Music className="w-4 h-4 text-orange-500" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    الحفاظ على الموسيقى والمؤثرات
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    عزل صوت الحوار الأصلي ودمج الموسيقى مع الدبلجة
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={keepBgAudio}
                onChange={(e) => setKeepBgAudio(e.target.checked)}
                className="w-5 h-5 accent-violet-600 rounded cursor-pointer"
              />
            </label>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-slate-900 dark:text-white">
                جودة الفيديو النهائي
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'standard', label: '720p قياسية' },
                    { id: 'hd', label: 'أصلية HD' },
                    { id: 'ultra', label: 'فائقة Ultra' },
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setQuality(q.id)}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      quality === q.id
                        ? 'border-orange-500 bg-orange-500 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
