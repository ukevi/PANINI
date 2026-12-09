import {
  AppSettings,
  ArabicDialect,
  CharacterProfile,
  DubbingProject,
  PresetVoice,
  ProjectRole,
  ServerCapabilities,
  VideoQuality,
} from '../types/paninia';

let activeActorEmail = '';

export function setActiveActorEmail(email: string): void {
  activeActorEmail = email.trim().toLowerCase();
}

export function getActiveActorEmail(): string {
  return activeActorEmail;
}

function actorHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (activeActorEmail) {
    headers['X-Actor-Email'] = activeActorEmail;
  }
  return headers;
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `خطأ في الخادم (${res.status})`);
  }
  return data as T;
}

export async function fetchCapabilities(): Promise<ServerCapabilities> {
  const res = await fetch('/api/health');
  return handleJson<ServerCapabilities>(res);
}

export async function fetchSettings(): Promise<AppSettings> {
  const res = await fetch('/api/settings');
  return handleJson<AppSettings>(res);
}

export async function updateSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(partial),
  });
  return handleJson<AppSettings>(res);
}

export async function fetchVoices(): Promise<PresetVoice[]> {
  const res = await fetch('/api/voices');
  const data = await handleJson<{ voices: PresetVoice[] }>(res);
  return data.voices;
}

export async function previewVoice(payload: {
  text?: string;
  voiceName: string;
  stylePrompt?: string;
  speed?: number;
  pitch?: number;
  dialect?: ArabicDialect;
}): Promise<{ audioBase64: string; mimeType: string }> {
  const res = await fetch('/api/voices/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ audioBase64: string; mimeType: string }>(res);
}

export async function fetchProjects(): Promise<DubbingProject[]> {
  const res = await fetch('/api/projects');
  const data = await handleJson<{ projects: DubbingProject[] }>(res);
  return data.projects;
}

export async function fetchProject(id: string): Promise<DubbingProject> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`);
  const data = await handleJson<{ project: DubbingProject }>(res);
  return data.project;
}

export async function deleteProject(id: string): Promise<void> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: actorHeaders(),
  });
  await handleJson<{ success: boolean }>(res);
}

export function uploadCartoonVideo(
  params: {
    file: File;
    title: string;
    targetDialect: ArabicDialect;
    quality: VideoQuality;
    keepBackgroundAudio: boolean;
  },
  onUploadProgress: (pct: number) => void,
): Promise<DubbingProject> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('video', params.file);
    formData.append('title', params.title);
    formData.append('targetDialect', params.targetDialect);
    formData.append('quality', params.quality);
    formData.append('keepBackgroundAudio', String(params.keepBackgroundAudio));

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/projects/upload');
    if (activeActorEmail) {
      xhr.setRequestHeader('X-Actor-Email', activeActorEmail);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        onUploadProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && parsed.project) {
          onUploadProgress(100);
          resolve(parsed.project as DubbingProject);
        } else {
          reject(new Error(parsed.error || 'فشل رفع الفيديو.'));
        }
      } catch {
        reject(new Error('استجابة غير صالحة من الخادم.'));
      }
    };

    xhr.onerror = () => reject(new Error('تعذر الاتصال بالخادم أثناء رفع الفيديو.'));
    xhr.send(formData);
  });
}

export async function createSampleProject(targetDialect: ArabicDialect): Promise<DubbingProject> {
  const res = await fetch('/api/projects/sample', {
    method: 'POST',
    headers: actorHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ targetDialect }),
  });
  const data = await handleJson<{ project: DubbingProject }>(res);
  return data.project;
}

export async function patchProject(
  id: string,
  payload: Partial<DubbingProject>,
): Promise<DubbingProject> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: actorHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ project: DubbingProject }>(res);
  return data.project;
}

export async function analyzeLipSync(projectId: string): Promise<DubbingProject> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/lipsync/analyze`, {
    method: 'POST',
    headers: actorHeaders(),
  });
  const data = await handleJson<{ project: DubbingProject }>(res);
  return data.project;
}

export async function regenerateSegmentVoice(
  projectId: string,
  segmentId: string,
  translatedText: string,
): Promise<DubbingProject> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/segments/${encodeURIComponent(segmentId)}/regenerate`,
    {
      method: 'POST',
      headers: actorHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ translatedText }),
    },
  );
  const data = await handleJson<{ project: DubbingProject }>(res);
  return data.project;
}

export async function redubProject(
  projectId: string,
  dialect: ArabicDialect,
  characters?: CharacterProfile[],
): Promise<void> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/redub`, {
    method: 'POST',
    headers: actorHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ dialect, characters }),
  });
  await handleJson<{ started: boolean }>(res);
}

export async function composeProject(projectId: string): Promise<DubbingProject> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/compose`, {
    method: 'POST',
    headers: actorHeaders(),
  });
  const data = await handleJson<{ project: DubbingProject }>(res);
  return data.project;
}

export async function exportProjectVideo(
  projectId: string,
): Promise<{ project: DubbingProject; downloadUrl: string }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/export`, {
    method: 'POST',
    headers: actorHeaders(),
  });
  return handleJson<{ project: DubbingProject; downloadUrl: string }>(res);
}

export async function addProjectMember(
  projectId: string,
  payload: { email: string; name?: string; role: ProjectRole },
): Promise<DubbingProject> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/members`, {
    method: 'POST',
    headers: actorHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ project: DubbingProject }>(res);
  return data.project;
}

export async function updateProjectMemberRole(
  projectId: string,
  memberId: string,
  role: ProjectRole,
): Promise<DubbingProject> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: 'PATCH',
      headers: actorHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ role }),
    },
  );
  const data = await handleJson<{ project: DubbingProject }>(res);
  return data.project;
}

export async function removeProjectMember(
  projectId: string,
  memberId: string,
): Promise<DubbingProject> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: 'DELETE',
      headers: actorHeaders(),
    },
  );
  const data = await handleJson<{ project: DubbingProject }>(res);
  return data.project;
}

export async function retryProject(projectId: string): Promise<void> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/retry`, {
    method: 'POST',
    headers: actorHeaders(),
  });
  await handleJson<{ started: boolean }>(res);
}
