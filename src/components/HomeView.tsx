import React from 'react';
import {
  Bookmark,
  Film,
  FolderOpen,
  Mic,
  Play,
  Settings,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  AppSettings,
  DIALECT_OPTIONS,
  DubbingProject,
  ServerCapabilities,
} from '../types/paninia';
import { formatTimecode } from '../utils/audio';

interface HomeViewProps {
  projects: DubbingProject[];
  settings: AppSettings;
  capabilities: ServerCapabilities | null;
  isCreatingSample: boolean;
  onStartDubbing: () => void;
  onCreateSample: () => void;
  onOpenProject: (id: string) => void;
  onToggleSave: (project: DubbingProject) => void;
  onNavigate: (tab: 'home' | 'dub' | 'studio' | 'live' | 'voices' | 'library' | 'settings') => void;
  onQuickThemeToggle: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  projects,
  settings,
  capabilities,
  isCreatingSample,
  onStartDubbing,
  onCreateSample,
  onOpenProject,
  onToggleSave,
  onNavigate,
  onQuickThemeToggle,
}) => {
  const recentProjects = projects.slice(0, 4);
  const savedProjects = projects.filter((p) => p.isSaved).slice(0, 4);
  const completedCartoons = projects
    .filter((p) => p.status === 'ready' || p.status === 'exported')
    .slice(0, 4);

  const dialectLabel = (id: string) =>
    DIALECT_OPTIONS.find((d) => d.id === id)?.labelAr || 'المصرية العامية';

  const statusText = (p: DubbingProject) => {
    if (p.status === 'processing') return `جاري التنفيذ (${p.progress}%)`;
    if (p.status === 'error') return 'بحاجة لمراجعة';
    if (p.status === 'ready' || p.status === 'exported') return 'مكتمل وجاهز';
    return 'مسودة';
  };

  return (
    <div className="space-y-12 pb-8">
      {/* Honest Connectivity Notice if API Key or FFmpeg missing */}
      {capabilities && (!capabilities.geminiConfigured || !capabilities.ffmpegAvailable) && (
        <div className="rounded-xl border border-orange-200 dark:border-orange-900/60 bg-orange-50 dark:bg-orange-950/30 p-4 text-sm text-orange-900 dark:text-orange-200">
          {!capabilities.geminiConfigured && (
            <p>
              تنبيه: مفتاح الذكاء الاصطناعي <span className="font-mono">GEMINI_API_KEY</span> غير مفعّل
              في إعدادات البيئة بعد. قم بإضافته في لوحة <strong>Settings &gt; Secrets</strong> لتشغيل
              تحليل الحوار والأصوات والترجمة الفورية.
            </p>
          )}
          {!capabilities.ffmpegAvailable && (
            <p className="mt-1">تنبيه: أداة معالجة الفيديو FFmpeg غير متوفرة على الخادم حالياً.</p>
          )}
        </div>
      )}

      {/* Hero Section: 2-Column Balanced Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 sm:p-10">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <img
                src="/src/assets/images/paninia_mascot_logo_1796640993548.jpg"
                alt="شعار Paninia"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl object-cover border border-violet-200 dark:border-violet-800"
              />
              <div>
                <p className="text-sm font-semibold text-violet-700 dark:text-violet-300">
                  أهلاً بك، {settings.userName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Paninia – كرتونك بيتكلم عربي!
                </p>
              </div>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-bold leading-tight text-slate-900 dark:text-white">
              حوّل أي كرتون أجنبي إلى حكاية عربية نابضة بالحياة
            </h1>

            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              ارفع مقطع الكرتون بأي لغة، وسيقوم استوديو Paninia باستخراج الحوار، تمييز الشخصيات،
              صياغة النص بالعامية المصرية أو لهجتك المفضلة، وتوليد أصوات عربية متزامنة مع الحفاظ على
              الموسيقى والمؤثرات الصوتية.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStartDubbing}
              className="min-h-[48px] px-7 py-3 rounded-xl bg-violet-700 hover:bg-violet-600 active:scale-[0.99] text-white font-semibold text-base flex items-center gap-2.5 transition-all shadow-sm cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-5 h-5" />
              <span>ابدأ الدبلجة</span>
            </button>

            <button
              type="button"
              disabled={isCreatingSample}
              onClick={onCreateSample}
              className="min-h-[48px] px-5 py-3 rounded-xl border border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/30 hover:bg-orange-100 dark:hover:bg-orange-950/50 text-orange-800 dark:text-orange-200 font-semibold text-sm flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isCreatingSample ? 'جاري تجهيز المقطع...' : 'جرّب بمقطع كرتون جاهز'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200 font-medium text-sm flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Mic className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>الترجمة الصوتية الفورية</span>
            </button>
          </div>
        </div>

        {/* Studio Artwork Visual */}
        <div className="lg:col-span-5 relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-violet-900 to-slate-900 min-h-[260px]">
          <img
            src="/src/assets/images/paninia_studio_hero_1796640993963.jpg"
            alt="استوديو دبلجة الكرتون Paninia"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover lg:h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-end p-6">
            <div className="text-white space-y-1">
              <p className="text-xs text-orange-300 font-medium">
                اللهجة الافتراضية · {dialectLabel(settings.defaultDialect)}
              </p>
              <p className="text-lg font-bold">استوديو دبلجة متكامل بـ 5 لهجات عربية</p>
            </div>
          </div>
        </div>
      </section>

      {/* Recent Dubbing Works */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">آخر أعمال الدبلجة</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              تابع مشاريعك النشطة أو افتحها مباشرة في الاستوديو
            </p>
          </div>
          {projects.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="text-sm font-medium text-violet-700 dark:text-violet-300 hover:underline whitespace-nowrap cursor-pointer"
            >
              عرض المكتبة الكاملة
            </button>
          )}
        </div>

        {recentProjects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#141026] p-8 text-center space-y-3">
            <Film className="w-8 h-8 mx-auto text-violet-600 dark:text-violet-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              لا توجد مشاريع دبلجة بعد
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              ارفع مقطع كرتون من جهازك أو اضغط على «جرّب بمقطع كرتون جاهز» لتجربة الدبلجة الذكية فوراً.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {recentProjects.map((project) => (
              <div
                key={project.id}
                className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] overflow-hidden flex flex-col justify-between transition-colors hover:border-violet-300 dark:hover:border-violet-700"
              >
                <button
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="text-right w-full cursor-pointer"
                >
                  <div className="relative aspect-video bg-slate-100 dark:bg-slate-900 overflow-hidden">
                    {project.thumbnailUrl ? (
                      <img
                        src={project.thumbnailUrl}
                        alt={project.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-violet-950/60 to-orange-950/40">
                        <Film className="w-8 h-8 text-violet-300" />
                      </div>
                    )}
                  </div>
                  <div className="p-4 space-y-1.5">
                    <h3 className="font-semibold text-slate-900 dark:text-white truncate">
                      {project.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{dialectLabel(project.targetDialect)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatTimecode(project.durationSeconds)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          project.status === 'error'
                            ? 'text-red-600 dark:text-red-400 font-medium'
                            : project.status === 'ready'
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-orange-600 dark:text-orange-400 font-medium'
                        }
                      >
                        {statusText(project)}
                      </span>
                    </div>
                  </div>
                </button>

                <div className="px-4 pb-3 pt-1 flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="text-xs font-semibold text-violet-700 dark:text-violet-300 hover:underline py-1 cursor-pointer"
                  >
                    فتح في الاستوديو
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSave(project)}
                    aria-label={project.isSaved ? 'إزالة من المحفوظات' : 'حفظ المشروع'}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      project.isSaved
                        ? 'text-orange-500 bg-orange-50 dark:bg-orange-950/40'
                        : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                    }`}
                  >
                    <Bookmark className="w-4 h-4" fill={project.isSaved ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Saved Projects + Completed Dubbed Cartoons (2-column structured grid) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Saved Projects */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">المشاريع المحفوظة</h2>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="text-xs font-medium text-violet-700 dark:text-violet-300 hover:underline cursor-pointer"
            >
              إدارة المحفوظات
            </button>
          </div>

          {savedProjects.length === 0 ? (
            <div className="py-6 text-sm text-slate-500 dark:text-slate-400 flex items-center gap-3">
              <Bookmark className="w-5 h-5 text-slate-400 shrink-0" />
              <span>احفظ أي مشروع من الاستوديو أو المكتبة للوصول السريع إليه هنا.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {savedProjects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenProject(p.id)}
                  className="w-full py-3 flex items-center justify-between gap-3 text-right hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {p.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {dialectLabel(p.targetDialect)} · {p.characters.length} شخصيات
                    </p>
                  </div>
                  <span className="text-xs font-medium text-violet-700 dark:text-violet-300 shrink-0">
                    استكمال
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Completed Dubbed Cartoons */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              الكرتون الذي تمت دبلجته
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="text-xs font-medium text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
            >
              كل الأعمال الجاهزة
            </button>
          </div>

          {completedCartoons.length === 0 ? (
            <div className="py-6 text-sm text-slate-500 dark:text-slate-400 flex items-center gap-3">
              <Play className="w-5 h-5 text-slate-400 shrink-0" />
              <span>ستظهر هنا أعمال الكرتون بعد اكتمال دبلجتها لتشاهدها وتصدّرها.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {completedCartoons.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenProject(p.id)}
                  className="w-full py-3 flex items-center justify-between gap-3 text-right hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {p.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {p.sourceLanguage} ← {dialectLabel(p.targetDialect)} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatTimecode(p.durationSeconds)}
                      </span>
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-lg bg-orange-500/10 text-orange-700 dark:text-orange-300 text-xs font-semibold shrink-0">
                    مشاهدة
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Quick Studio & Settings Strip */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            إعدادات الاستوديو والوصول السريع
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            اللهجة الحالية: {dialectLabel(settings.defaultDialect)} · الجودة:{' '}
            {settings.videoQuality === 'ultra'
              ? 'فائقة'
              : settings.videoQuality === 'hd'
                ? 'عالية HD'
                : 'قياسية'}{' '}
            · المظهر: {settings.theme === 'dark' ? 'داكن' : 'فاتح'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onQuickThemeToggle}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
          >
            {settings.theme === 'dark' ? 'التبديل للوضع الفاتح' : 'التبديل للوضع الداكن'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('voices')}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Sliders className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <span>مكتبة الأصوات</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-violet-700 hover:bg-slate-800 dark:hover:bg-violet-600 text-white text-sm font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-4 h-4" />
            <span>الإعدادات</span>
          </button>
        </div>
      </section>
    </div>
  );
};
