import { useEffect, useMemo, useState } from 'react';
import {
  Film,
  Home,
  Library,
  Mic,
  PlusCircle,
  Settings as SettingsIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  createSampleProject,
  deleteProject,
  fetchCapabilities,
  fetchProjects,
  fetchSettings,
  fetchVoices,
  patchProject,
  setActiveActorEmail,
  updateSettings,
} from './api/client';
import { DubbingStudioView } from './components/DubbingStudioView';
import { HomeView } from './components/HomeView';
import { LibraryView } from './components/LibraryView';
import { LiveTranslateView } from './components/LiveTranslateView';
import { NewDubbingView } from './components/NewDubbingView';
import { SettingsView } from './components/SettingsView';
import { VoicesLabView } from './components/VoicesLabView';
import {
  AppSettings,
  DubbingProject,
  PresetVoice,
  ServerCapabilities,
} from './types/paninia';

type AppTab = 'home' | 'dub' | 'studio' | 'live' | 'voices' | 'library' | 'settings';

const DEFAULT_SETTINGS: AppSettings = {
  uiLanguage: 'ar',
  defaultDialect: 'egyptian',
  videoQuality: 'hd',
  keepBackgroundAudio: true,
  backgroundVolume: 0.35,
  theme: 'light',
  userName: 'مخرج الدبلجة',
  userEmail: 'studio@paninia.app',
  studioRole: 'مدير استوديو الدبلجة',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [projects, setProjects] = useState<DubbingProject[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [voices, setVoices] = useState<PresetVoice[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeActorEmail, setActorEmailState] = useState<string>(DEFAULT_SETTINGS.userEmail);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreatingSample, setIsCreatingSample] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const handleSwitchActorEmail = (email: string) => {
    setActorEmailState(email);
    setActiveActorEmail(email);
  };

  // Apply light/dark class and document direction cleanly
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = settings.uiLanguage;
    root.dir = settings.uiLanguage === 'en' ? 'ltr' : 'rtl';
  }, [settings.theme, settings.uiLanguage]);

  // Initial load from backend APIs
  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        const [projList, voiceList, userSettings, caps] = await Promise.all([
          fetchProjects(),
          fetchVoices(),
          fetchSettings(),
          fetchCapabilities(),
        ]);
        if (!mounted) return;
        setProjects(projList);
        if (projList.length > 0) {
          setSelectedProjectId(projList[0].id);
        }
        setVoices(voiceList);
        setSettings(userSettings);
        setActorEmailState(userSettings.userEmail);
        setActiveActorEmail(userSettings.userEmail);
        setCapabilities(caps);
      } catch (err) {
        if (mounted) {
          setGlobalError(err instanceof Error ? err.message : 'تعذر تحميل بيانات التطبيق.');
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    void init();
    return () => {
      mounted = false;
    };
  }, []);

  // Subscribe to live job progress WebSocket (/ws/jobs)
  useEffect(() => {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    function connect() {
      if (stopped) return;
      ws = new WebSocket(`${proto}//${location.host}/ws/jobs`);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as {
            type: string;
            project?: DubbingProject;
          };
          if (msg.type === 'projectUpdate' && msg.project) {
            const updated = msg.project;
            setProjects((prev) => {
              const idx = prev.findIndex((p) => p.id === updated.id);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = updated;
                return copy;
              }
              return [updated, ...prev];
            });
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!stopped) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
    }

    connect();
    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, []);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const handleProjectCreated = (project: DubbingProject) => {
    setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
    setSelectedProjectId(project.id);
    setActiveTab('dub');
  };

  const handleOpenProject = (id: string) => {
    setSelectedProjectId(id);
    setActiveTab('studio');
  };

  const handleProjectUpdated = (updated: DubbingProject) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleToggleSave = async (project: DubbingProject) => {
    try {
      const updated = await patchProject(project.id, { isSaved: !project.isSaved });
      handleProjectUpdated(updated);
    } catch {
      // ignore
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (selectedProjectId === id) {
        setSelectedProjectId(null);
      }
    } catch {
      // ignore
    }
  };

  const handleQuickSample = async () => {
    setIsCreatingSample(true);
    setGlobalError(null);
    try {
      const project = await createSampleProject(settings.defaultDialect);
      handleProjectCreated(project);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'تعذر إنشاء المقطع التجريبي.');
    } finally {
      setIsCreatingSample(false);
    }
  };

  const handleQuickThemeToggle = async () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    const updated = await updateSettings({ theme: nextTheme });
    setSettings(updated);
  };

  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'home', label: 'الرئيسية' },
    { id: 'studio', label: 'الاستوديو' },
    { id: 'live', label: 'ترجمة فورية' },
    { id: 'library', label: 'المكتبة' },
    { id: 'settings', label: 'الإعدادات' },
  ];

  const mobileTabs: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'الرئيسية', icon: Home },
    { id: 'dub', label: 'دبلجة', icon: PlusCircle },
    { id: 'live', label: 'مباشر', icon: Mic },
    { id: 'library', label: 'المكتبة', icon: Library },
    { id: 'settings', label: 'الإعدادات', icon: SettingsIcon },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0914] dark:text-slate-100 transition-colors">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 bg-white/90 dark:bg-[#0B0914]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/src/assets/images/paninia_mascot_logo_1796640993548.jpg"
              alt="Paninia"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover"
            />
            <span className="font-display text-lg font-extrabold tracking-tight text-violet-700 dark:text-violet-300 whitespace-nowrap shrink-0">
              Paninia
            </span>
          </button>

          {/* Zone 2: 5 single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                  activeTab === item.id
                    ? 'text-violet-700 dark:text-violet-300 border-orange-500 font-bold'
                    : 'border-transparent hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('dub')}
              className="px-4 py-2 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              ابدأ الدبلجة
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-20 md:pb-10">
        {globalError && (
          <div className="mb-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
            <span>{globalError}</span>
            <button
              type="button"
              onClick={() => setGlobalError(null)}
              className="text-xs font-bold underline cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="space-y-6 animate-pulse">
            <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
              <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'home' && (
                <HomeView
                  projects={projects}
                  settings={settings}
                  capabilities={capabilities}
                  isCreatingSample={isCreatingSample}
                  onStartDubbing={() => setActiveTab('dub')}
                  onCreateSample={handleQuickSample}
                  onOpenProject={handleOpenProject}
                  onToggleSave={handleToggleSave}
                  onNavigate={(tab) => setActiveTab(tab)}
                  onQuickThemeToggle={handleQuickThemeToggle}
                />
              )}

              {activeTab === 'dub' && (
                <NewDubbingView
                  settings={settings}
                  activeProject={activeProject}
                  onProjectCreated={handleProjectCreated}
                  onOpenStudio={handleOpenProject}
                />
              )}

              {activeTab === 'studio' && (
                <DubbingStudioView
                  project={activeProject}
                  voices={voices}
                  activeActorEmail={activeActorEmail}
                  onSwitchActorEmail={handleSwitchActorEmail}
                  onProjectUpdated={handleProjectUpdated}
                  onStartNew={() => setActiveTab('dub')}
                />
              )}

              {activeTab === 'live' && <LiveTranslateView voices={voices} />}

              {activeTab === 'voices' && (
                <VoicesLabView
                  voices={voices}
                  defaultDialect={settings.defaultDialect}
                />
              )}

              {activeTab === 'library' && (
                <LibraryView
                  projects={projects}
                  onOpenProject={handleOpenProject}
                  onToggleSave={handleToggleSave}
                  onDeleteProject={handleDeleteProject}
                  onStartNew={() => setActiveTab('dub')}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  settings={settings}
                  capabilities={capabilities}
                  onSettingsChanged={(next) => {
                    setSettings(next);
                    handleSwitchActorEmail(next.userEmail);
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* Desktop Footer (Quiet Studio Attribution & Quick Switch) */}
      <footer className="hidden md:block border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0914] py-4">
        <div className="max-w-7xl mx-auto px-6 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Paninia – كرتونك بيتكلم عربي!</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('voices')}
              className="hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
            >
              مكتبة الأصوات
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className="hover:text-violet-700 dark:hover:text-violet-300 flex items-center gap-1 cursor-pointer"
            >
              <Film className="w-3.5 h-3.5" />
              <span>استوديو الدبلجة</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile & Tablet Bottom Navigation Bar (compact 58px height to stay <= 15% mobile viewport cap) */}
      <nav
        aria-label="شريط التنقل السفلي"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[58px] bg-white/95 dark:bg-[#0B0914]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active
                  ? 'text-violet-700 dark:text-violet-300 font-bold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'text-orange-500' : ''}`} />
              <span className="text-[10px] whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
