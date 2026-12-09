import crypto from 'crypto';
import {
  ChangeActionType,
  DubbingProject,
  ProjectChangeLog,
  ProjectMember,
  ProjectRole,
} from '../src/types/paninia.js';
import { loadSettings } from './store.js';

const ROLE_WEIGHT: Record<ProjectRole, number> = {
  view: 1,
  edit: 2,
  export: 3,
  owner: 4,
};

/**
 * Ensures older persisted projects have collaboration fields initialized cleanly.
 */
export function normalizeProjectCollaboration(project: DubbingProject): DubbingProject {
  const settings = loadSettings();
  const ownerEmail = (project.ownerEmail || settings.userEmail || 'studio@paninia.app').toLowerCase();
  const members: ProjectMember[] = Array.isArray(project.members) ? project.members : [];
  const hasOwnerInMembers = members.some((m) => m.email.toLowerCase() === ownerEmail);

  const normalizedMembers: ProjectMember[] = hasOwnerInMembers
    ? members
    : [
        {
          id: 'member_owner',
          email: ownerEmail,
          name: settings.userName || 'مالك المشروع',
          role: 'owner',
          addedAt: project.createdAt || new Date().toISOString(),
          addedBy: ownerEmail,
          status: 'active',
        },
        ...members,
      ];

  return {
    ...project,
    lipSyncEnabled: typeof project.lipSyncEnabled === 'boolean' ? project.lipSyncEnabled : true,
    ownerEmail,
    members: normalizedMembers,
    changeLog: Array.isArray(project.changeLog) ? project.changeLog : [],
  };
}

export function resolveActorRole(project: DubbingProject, actorEmail?: string): ProjectRole | null {
  const normalized = normalizeProjectCollaboration(project);
  const email = (actorEmail || loadSettings().userEmail || '').trim().toLowerCase();
  if (!email) return null;
  if (normalized.ownerEmail.toLowerCase() === email) return 'owner';
  const member = normalized.members.find((m) => m.email.toLowerCase() === email);
  return member ? member.role : null;
}

export function hasPermission(role: ProjectRole | null, required: ProjectRole): boolean {
  if (!role) return false;
  return ROLE_WEIGHT[role] >= ROLE_WEIGHT[required];
}

export function assertProjectPermission(
  project: DubbingProject,
  actorEmail: string | undefined,
  required: ProjectRole,
): { role: ProjectRole; actorName: string; actorEmail: string } {
  const normalized = normalizeProjectCollaboration(project);
  const settings = loadSettings();
  const email = (actorEmail || settings.userEmail || '').trim().toLowerCase();
  const role = resolveActorRole(normalized, email);

  if (!role || !hasPermission(role, required)) {
    const errorMessages: Record<ProjectRole, string> = {
      view: 'ليس لديك صلاحية مشاهدة هذا المشروع.',
      edit: 'صلاحيتك الحالية (مشاهدة فقط) لا تسمح بتعديل النصوص أو الأصوات أو مزامنة الشفاه.',
      export: 'صلاحيتك الحالية لا تسمح بتصدير الفيديو النهائي (مطلوب صلاحية التصدير أو المالك).',
      owner: 'هذا الإجراء متاح لمالك المشروع فقط.',
    };
    const err = new Error(errorMessages[required]);
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }

  const member = normalized.members.find((m) => m.email.toLowerCase() === email);
  return {
    role,
    actorName: member?.name || settings.userName || email.split('@')[0],
    actorEmail: email,
  };
}

export function appendChangeLog(
  project: DubbingProject,
  entry: {
    actorEmail: string;
    actorName: string;
    actorRole: ProjectRole;
    actionType: ChangeActionType;
    summaryAr: string;
    targetId?: string;
    previousValue?: string;
    newValue?: string;
  },
): DubbingProject {
  const normalized = normalizeProjectCollaboration(project);
  const logItem: ProjectChangeLog = {
    id: `chg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };

  return {
    ...normalized,
    changeLog: [logItem, ...normalized.changeLog].slice(0, 200),
  };
}

export function diffProjectEdits(
  before: DubbingProject,
  after: DubbingProject,
  actor: { actorEmail: string; actorName: string; role: ProjectRole },
): ProjectChangeLog[] {
  const logs: ProjectChangeLog[] = [];
  const now = new Date().toISOString();

  // Compare segment text & lip-sync edits
  const beforeSegMap = new Map(before.segments.map((s) => [s.id, s]));
  for (let i = 0; i < after.segments.length; i++) {
    const seg = after.segments[i];
    const prev = beforeSegMap.get(seg.id);
    if (!prev) continue;

    if (prev.translatedText !== seg.translatedText) {
      logs.push({
        id: `chg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        timestamp: now,
        actorEmail: actor.actorEmail,
        actorName: actor.actorName,
        actorRole: actor.role,
        actionType: 'dialogue_edit',
        summaryAr: `عدّل النص العربي للجملة #${i + 1}`,
        targetId: seg.id,
        previousValue: prev.translatedText,
        newValue: seg.translatedText,
      });
    }

    if (prev.characterId !== seg.characterId) {
      const nextChar = after.characters.find((c) => c.id === seg.characterId);
      logs.push({
        id: `chg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        timestamp: now,
        actorEmail: actor.actorEmail,
        actorName: actor.actorName,
        actorRole: actor.role,
        actionType: 'voice_change',
        summaryAr: `غيّر المتحدث للجملة #${i + 1} إلى «${nextChar?.name || seg.characterId}»`,
        targetId: seg.id,
      });
    }

    if (
      prev.lipSync?.leadingPauseMs !== seg.lipSync?.leadingPauseMs ||
      prev.lipSync?.trailingPauseMs !== seg.lipSync?.trailingPauseMs ||
      prev.lipSync?.autoTempoMultiplier !== seg.lipSync?.autoTempoMultiplier
    ) {
      logs.push({
        id: `chg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        timestamp: now,
        actorEmail: actor.actorEmail,
        actorName: actor.actorName,
        actorRole: actor.role,
        actionType: 'lipsync_update',
        summaryAr: `عدّل توقيت Lip-Sync للجملة #${i + 1} (وقفة ${seg.lipSync?.leadingPauseMs ?? 0}ms · سرعة ${(seg.lipSync?.autoTempoMultiplier ?? 1).toFixed(2)}x)`,
        targetId: seg.id,
      });
    }
  }

  // Compare character voice/speed/pitch edits
  const beforeCharMap = new Map(before.characters.map((c) => [c.id, c]));
  for (const ch of after.characters) {
    const prev = beforeCharMap.get(ch.id);
    if (!prev) continue;
    if (
      prev.voiceName !== ch.voiceName ||
      prev.speed !== ch.speed ||
      prev.pitch !== ch.pitch ||
      prev.name !== ch.name
    ) {
      logs.push({
        id: `chg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        timestamp: now,
        actorEmail: actor.actorEmail,
        actorName: actor.actorName,
        actorRole: actor.role,
        actionType: 'voice_change',
        summaryAr: `حدّث إعدادات صوت «${ch.name}» (${ch.voiceName} · ${ch.speed.toFixed(2)}x)`,
        targetId: ch.id,
      });
    }
  }

  if (before.targetDialect !== after.targetDialect) {
    logs.push({
      id: `chg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      timestamp: now,
      actorEmail: actor.actorEmail,
      actorName: actor.actorName,
      actorRole: actor.role,
      actionType: 'dialect_change',
      summaryAr: `غيّر اللهجة المستهدفة من ${before.targetDialect} إلى ${after.targetDialect}`,
      previousValue: before.targetDialect,
      newValue: after.targetDialect,
    });
  }

  return logs;
}
