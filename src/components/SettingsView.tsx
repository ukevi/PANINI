import React, { useState } from 'react';
import { Check, Moon, Save, Sun } from 'lucide-react';
import { updateSettings } from '../api/client';
import {
  AppSettings,
  ArabicDialect,
  DIALECT_OPTIONS,
  ServerCapabilities,
  VideoQuality,
} from '../types/paninia';

interface SettingsViewProps {
  settings: AppSettings;
  capabilities: ServerCapabilities | null;
  onSettingsChanged: (next: AppSettings) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  capabilities,
  onSettingsChanged,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [isSaving, setIsSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSavedToast(false);
    try {
      const updated = await updateSettings(draft);
      onSettingsChanged(updated);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleImmediateTheme = async (theme: 'light' | 'dark') => {
    const next = { ...draft, theme };
    setDraft(next);
    const updated = await updateSettings({ theme });
    onSettingsChanged(updated);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          إعدادات Paninia
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          خصّص اللهجة الافتراضية، جودة التصدير، توازن الصوت، والمظهر العام للاستوديو.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Theme & Language */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 space-y-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            المظهر واللغة
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                وضع العرض
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleImmediateTheme('light')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                    draft.theme === 'light'
                      ? 'border-violet-600 bg-violet-50 text-violet-800'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Sun className="w-4 h-4" />
                  <span>الوضع الفاتح</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleImmediateTheme('dark')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                    draft.theme === 'dark'
                      ? 'border-violet-500 bg-violet-950/60 text-violet-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Moon className="w-4 h-4" />
                  <span>الوضع الداكن</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                لغة الواجهة
              </label>
              <select
                value={draft.uiLanguage}
                onChange={(e) =>
                  setDraft({ ...draft, uiLanguage: e.target.value as 'ar' | 'en' })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              >
                <option value="ar">العربية (RTL)</option>
                <option value="en">English + Arabic Studio</option>
              </select>
            </div>
          </div>
        </section>

        {/* Dubbing Defaults: Dialect, Video Quality & Audio Mixing */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 space-y-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            إعدادات الدبلجة والصوت والفيديو
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                اللهجة العربية الافتراضية
              </label>
              <select
                value={draft.defaultDialect}
                onChange={(e) =>
                  setDraft({ ...draft, defaultDialect: e.target.value as ArabicDialect })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              >
                {DIALECT_OPTIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.labelAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                جودة تصدير الفيديو
              </label>
              <select
                value={draft.videoQuality}
                onChange={(e) =>
                  setDraft({ ...draft, videoQuality: e.target.value as VideoQuality })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              >
                <option value="standard">قياسية (720p سريعة)</option>
                <option value="hd">عالية (الدقة الأصلية HD)</option>
                <option value="ultra">فائقة (Ultra Quality)</option>
              </select>
            </div>
          </div>

          <div className="pt-2 space-y-4 border-t border-slate-100 dark:border-slate-800">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  دمج الموسيقى والمؤثرات الصوتية الأصلية
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  الحفاظ على خلفية الكرتون الموسيقية مع خفض الحوار الأجنبي الأصلي
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.keepBackgroundAudio}
                onChange={(e) =>
                  setDraft({ ...draft, keepBackgroundAudio: e.target.checked })
                }
                className="w-5 h-5 accent-violet-600 cursor-pointer"
              />
            </label>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>مستوى صوت الخلفية الموسيقية</span>
                <span className="font-mono tabular-nums">
                  {Math.round(draft.backgroundVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.9}
                step={0.05}
                value={draft.backgroundVolume}
                onChange={(e) =>
                  setDraft({ ...draft, backgroundVolume: Number(e.target.value) })
                }
                className="w-full accent-orange-500 cursor-pointer"
              />
            </div>
          </div>
        </section>

        {/* Account Management */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">إدارة الحساب</h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الاسم
              </label>
              <input
                type="text"
                value={draft.userName}
                onChange={(e) => setDraft({ ...draft, userName: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                البريد الإلكتروني
              </label>
              <input
                type="email"
                value={draft.userEmail}
                onChange={(e) => setDraft({ ...draft, userEmail: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الدور في الاستوديو
              </label>
              <input
                type="text"
                value={draft.studioRole}
                onChange={(e) => setDraft({ ...draft, studioRole: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </section>

        <div className="flex items-center justify-between gap-4">
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[46px] px-7 py-2.5 rounded-xl bg-violet-700 hover:bg-violet-600 text-white font-semibold text-sm flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
          </button>

          {savedToast && (
            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <Check className="w-4 h-4" />
              تم حفظ الإعدادات بنجاح
            </span>
          )}
        </div>
      </form>

      {/* About Paninia & Real Backend Capabilities */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-6 space-y-3">
        <div className="flex items-center gap-3">
          <img
            src="/src/assets/images/paninia_mascot_logo_1796640993548.jpg"
            alt="Paninia"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-xl object-cover"
          />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              عن تطبيق Paninia
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Paninia – كرتونك بيتكلم عربي! · منصة الذكاء الاصطناعي لدبلجة الرسوم المتحركة
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          يعتمد Paninia على معالجة الصوت والفيديو الفعلية عبر FFmpeg ونماذج الذكاء الاصطناعي لتحليل
          الحوار وتمييز الشخصيات، ثم صياغة النص بلهجات عربية طبيعية وإنتاج أصوات متزامنة مع الحفاظ
          على المؤثرات الموسيقية.
        </p>

        {capabilities && (
          <div className="pt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>
              حالة محرك الذكاء الاصطناعي:{' '}
              <strong
                className={
                  capabilities.geminiConfigured
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }
              >
                {capabilities.geminiConfigured ? 'متصل وجاهز' : 'غير مُعد'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              معالج الفيديو FFmpeg:{' '}
              <strong
                className={
                  capabilities.ffmpegAvailable
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }
              >
                {capabilities.ffmpegAvailable ? 'متاح' : 'غير متاح'}
              </strong>
            </span>
          </div>
        )}
      </section>
    </div>
  );
};
