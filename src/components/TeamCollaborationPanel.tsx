import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  History,
  Loader2,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  addProjectMember,
  removeProjectMember,
  updateProjectMemberRole,
} from '../api/client';
import {
  DubbingProject,
  ProjectMember,
  ProjectRole,
  ROLE_LABELS,
} from '../types/paninia';

interface TeamCollaborationPanelProps {
  project: DubbingProject;
  activeActorEmail: string;
  currentRole: ProjectRole;
  onSwitchActorEmail: (email: string) => void;
  onProjectUpdated: (project: DubbingProject) => void;
}

export const TeamCollaborationPanel: React.FC<TeamCollaborationPanelProps> = ({
  project,
  activeActorEmail,
  currentRole,
  onSwitchActorEmail,
  onProjectUpdated,
}) => {
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<ProjectRole>('edit');
  const [isAdding, setIsAdding] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [logFilterEmail, setLogFilterEmail] = useState<string>('all');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isOwner = currentRole === 'owner';

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setIsAdding(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const updated = await addProjectMember(project.id, {
        email: inviteEmail.trim(),
        name: inviteName.trim() || undefined,
        role: inviteRole,
      });
      onProjectUpdated(updated);
      setInviteEmail('');
      setInviteName('');
      setSuccessMsg('تمت إضافة العضو إلى فريق المشروع بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إضافة العضو.');
    } finally {
      setIsAdding(false);
    }
  };

  const handleRoleChange = async (member: ProjectMember, nextRole: ProjectRole) => {
    setBusyMemberId(member.id);
    setErrorMsg(null);
    try {
      const updated = await updateProjectMemberRole(project.id, member.id, nextRole);
      onProjectUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث الصلاحية.');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRemove = async (member: ProjectMember) => {
    setBusyMemberId(member.id);
    setErrorMsg(null);
    try {
      const updated = await removeProjectMember(project.id, member.id);
      if (activeActorEmail.toLowerCase() === member.email.toLowerCase()) {
        onSwitchActorEmail(project.ownerEmail);
      }
      onProjectUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إزالة العضو.');
    } finally {
      setBusyMemberId(null);
    }
  };

  const filteredLogs = (project.changeLog ?? []).filter((log) =>
    logFilterEmail === 'all' ? true : log.actorEmail.toLowerCase() === logFilterEmail.toLowerCase(),
  );

  return (
    <div className="max-h-[640px] overflow-y-auto p-4 space-y-5">
      {/* Active Member Session Bar (lets team members act & verify server-side permissions) */}
      <div className="rounded-xl border border-violet-200 dark:border-violet-800 bg-violet-50/60 dark:bg-violet-950/30 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-violet-900 dark:text-violet-100">
            <Shield className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <span>العضو النشط في الجلسة:</span>
          </div>
          <span className="text-xs font-semibold text-orange-600 dark:text-orange-300">
            الصلاحية: {ROLE_LABELS[currentRole].labelAr}
          </span>
        </div>

        <select
          value={activeActorEmail}
          onChange={(e) => onSwitchActorEmail(e.target.value)}
          className="w-full rounded-lg border border-violet-200 dark:border-violet-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-white"
        >
          {project.members.map((m) => (
            <option key={m.id} value={m.email}>
              {m.name} ({m.email}) — {ROLE_LABELS[m.role].labelAr}
            </option>
          ))}
        </select>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Invite New Team Member (Owner Only) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-orange-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            دعوة عضو عبر البريد الإلكتروني
          </h3>
        </div>

        {!isOwner ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            إضافة أو تعديل أعضاء الفريق متاحة لمالك المشروع فقط ({project.ownerEmail}).
          </p>
        ) : (
          <form onSubmit={handleInvite} className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="البريد الإلكتروني (مثال: sara@studio.com)"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="الاسم (اختياري)"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as ProjectRole)}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-900 dark:text-white"
              >
                <option value="view">مشاهدة فقط — عرض الفيديو والنص</option>
                <option value="edit">تعديل فقط — تعديل الحوار والأصوات وLip-Sync</option>
                <option value="export">تصدير وتعديل — كامل التحرير + تحميل MP4</option>
              </select>

              <button
                type="submit"
                disabled={isAdding}
                className="px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {isAdding ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UserPlus className="w-3.5 h-3.5" />
                )}
                <span>إضافة للفريق</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Team Members List */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-violet-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              أعضاء المشروع ({project.members.length})
            </h3>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {project.members.map((m) => (
            <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {m.name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                  {m.email}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {m.role === 'owner' ? (
                  <span className="text-xs font-semibold text-violet-700 dark:text-violet-300 px-2">
                    مالك المشروع
                  </span>
                ) : isOwner ? (
                  <>
                    <select
                      disabled={busyMemberId === m.id}
                      value={m.role}
                      onChange={(e) => handleRoleChange(m, e.target.value as ProjectRole)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-200"
                    >
                      <option value="view">مشاهدة</option>
                      <option value="edit">تعديل</option>
                      <option value="export">تصدير</option>
                    </select>
                    <button
                      type="button"
                      disabled={busyMemberId === m.id}
                      onClick={() => handleRemove(m)}
                      aria-label="إزالة العضو"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-slate-500 dark:text-slate-400 px-2">
                    {ROLE_LABELS[m.role].labelAr}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Role Architecture Matrix */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-4 space-y-2.5">
        <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
          هيكلية الصلاحيات المطبّقة على الخادم
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] text-right">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-1.5 font-semibold">الصلاحية</th>
                <th className="py-1.5 text-center font-semibold">مشاهدة</th>
                <th className="py-1.5 text-center font-semibold">تعديل</th>
                <th className="py-1.5 text-center font-semibold">تصدير</th>
                <th className="py-1.5 text-center font-semibold">إدارة الفريق</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300">
              <tr>
                <td className="py-1.5 font-semibold">مشاهدة فقط</td>
                <td className="py-1.5 text-center text-emerald-600">✓</td>
                <td className="py-1.5 text-center text-slate-400">—</td>
                <td className="py-1.5 text-center text-slate-400">—</td>
                <td className="py-1.5 text-center text-slate-400">—</td>
              </tr>
              <tr>
                <td className="py-1.5 font-semibold">تعديل فقط</td>
                <td className="py-1.5 text-center text-emerald-600">✓</td>
                <td className="py-1.5 text-center text-emerald-600">✓</td>
                <td className="py-1.5 text-center text-slate-400">—</td>
                <td className="py-1.5 text-center text-slate-400">—</td>
              </tr>
              <tr>
                <td className="py-1.5 font-semibold">تصدير وتعديل</td>
                <td className="py-1.5 text-center text-emerald-600">✓</td>
                <td className="py-1.5 text-center text-emerald-600">✓</td>
                <td className="py-1.5 text-center text-emerald-600">✓</td>
                <td className="py-1.5 text-center text-slate-400">—</td>
              </tr>
              <tr>
                <td className="py-1.5 font-semibold">مالك المشروع</td>
                <td className="py-1.5 text-center text-emerald-600">✓</td>
                <td className="py-1.5 text-center text-emerald-600">✓</td>
                <td className="py-1.5 text-center text-emerald-600">✓</td>
                <td className="py-1.5 text-center text-emerald-600">✓</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Studio Change Tracking Audit Log */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141026] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-orange-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              سجل تتبع التغييرات ({filteredLogs.length})
            </h3>
          </div>

          <select
            value={logFilterEmail}
            onChange={(e) => setLogFilterEmail(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 text-[11px] text-slate-800 dark:text-slate-200"
          >
            <option value="all">كل الأعضاء</option>
            {project.members.map((m) => (
              <option key={m.id} value={m.email}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        {filteredLogs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
            لا توجد تغييرات مسجلة بعد. أي تعديل في النص أو الأصوات أو Lip-Sync سيظهر هنا مع اسم العضو وتوقيت التعديل.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
            {filteredLogs.map((log) => (
              <div key={log.id} className="py-2.5 space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {log.actorName}{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      ({ROLE_LABELS[log.actorRole]?.labelAr || log.actorRole})
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400" dir="ltr">
                    {new Date(log.timestamp).toLocaleTimeString('ar-EG', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">{log.summaryAr}</p>
                {log.previousValue && log.newValue && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5 pt-0.5">
                    <p className="line-through opacity-75">قبل: {log.previousValue}</p>
                    <p className="text-violet-700 dark:text-violet-300">بعد: {log.newValue}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
