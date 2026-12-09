import React, { useState } from 'react';
import { Bookmark, Film, Search, Trash2, Upload } from 'lucide-react';
import { DIALECT_OPTIONS, DubbingProject } from '../types/paninia';
import { formatTimecode } from '../utils/audio';

interface LibraryViewProps {
  projects: DubbingProject[];
  onOpenProject: (id: string) => void;
  onToggleSave: (project: DubbingProject) => void;
  onDeleteProject: (id: string) => void;
  onStartNew: () => void;
}

type LibraryFilter = 'all' | 'processing' | 'ready' | 'saved';

export const LibraryView: React.FC<LibraryViewProps> = ({
  projects,
  onOpenProject,
  onToggleSave,
  onDeleteProject,
  onStartNew,
}) => {
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [query, setQuery] = useState('');

  const dialectLabel = (id: string) =>
    DIALECT_OPTIONS.find((d) => d.id === id)?.labelAr || 'المصرية العامية';

  const filtered = projects.filter((p) => {
    const matchesSearch =
      !query.trim() ||
      p.title.toLowerCase().includes(query.trim().toLowerCase()) ||
      p.sourceLanguage.toLowerCase().includes(query.trim().toLowerCase());
    if (!matchesSearch) return false;
    if (filter === 'processing') return p.status === 'processing' || p.status === 'draft' || p.status === 'error';
    if (filter === 'ready') return p.status === 'ready' || p.status === 'exported';
    if (filter === 'saved') return p.isSaved;
    return true;
  });

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            مكتبة المشاريع والأعمال المدبلجة
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            استكمل أي مشروع من حيث توقفت، أو شاهد وحمّل الفيديوهات المدبلجة المكتملة.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartNew}
          className="min-h-[42px] px-5 py-2 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-sm font-semibold flex items-center gap-2 self-start cursor-pointer whitespace-nowrap"
        >
          <Upload className="w-4 h-4" />
          <span>مشروع جديد</span>
        </button>
      </div>

      {/* Filter Tabs + Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 self-start">
          {(
            [
              { id: 'all', label: `الكل (${projects.length})` },
              {
                id: 'processing',
                label: `قيد التنفيذ (${projects.filter((p) => p.status === 'processing' || p.status === 'error').length})`,
              },
              {
                id: 'ready',
                label: `المكتملة (${projects.filter((p) => p.status === 'ready' || p.status === 'exported').length})`,
              },
              {
                id: 'saved',
                label: `المحفوظة (${projects.filter((p) => p.isSaved).length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم المشروع أو اللغة..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141026] pr-9 pl-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>
      </div>

      {/* Projects Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#141026] p-12 text-center space-y-3">
          <Film className="w-10 h-10 mx-auto text-slate-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            لا توجد مشاريع مطابقة
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            جرّب تغيير تصنيف العرض أو ابدأ مشروع دبلجة جديد الآن.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] overflow-hidden flex flex-col justify-between"
            >
              <button
                type="button"
                onClick={() => onOpenProject(p.id)}
                className="text-right w-full cursor-pointer group"
              >
                <div className="relative aspect-video bg-slate-100 dark:bg-slate-900 overflow-hidden">
                  {p.thumbnailUrl ? (
                    <img
                      src={p.thumbnailUrl}
                      alt={p.title}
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
                  <h3 className="font-bold text-base text-slate-900 dark:text-white truncate">
                    {p.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span>{p.sourceLanguage}</span>
                    <span aria-hidden="true">←</span>
                    <span>{dialectLabel(p.targetDialect)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTimecode(p.durationSeconds)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                    {p.status === 'ready'
                      ? 'جاهز للمشاهدة والتصدير'
                      : p.status === 'error'
                        ? `متوقف عند المرحلة ${p.currentStage}`
                        : `المرحلة ${p.currentStage} من 7 (${p.progress}%)`}
                  </p>
                </div>
              </button>

              <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenProject(p.id)}
                  className="px-3 py-1.5 rounded-lg bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50 text-xs font-semibold cursor-pointer"
                >
                  {p.status === 'ready' ? 'فتح والمشاهدة' : 'استكمال المشروع'}
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onToggleSave(p)}
                    aria-label="حفظ المشروع"
                    className={`p-2 rounded-lg transition-colors cursor-pointer ${
                      p.isSaved
                        ? 'text-orange-500 bg-orange-50 dark:bg-orange-950/40'
                        : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                    }`}
                  >
                    <Bookmark className="w-4 h-4" fill={p.isSaved ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
                    aria-label="حذف المشروع"
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
