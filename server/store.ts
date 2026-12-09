import fs from 'fs';
import path from 'path';
import { AppSettings, DubbingProject } from '../src/types/paninia.js';
import { normalizeProjectCollaboration } from './collaboration.js';

export const ROOT_DIR = process.cwd();
export const DATA_DIR = path.resolve(ROOT_DIR, 'data');
export const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads');
export const OUTPUTS_DIR = path.resolve(ROOT_DIR, 'outputs');
export const AUDIO_CACHE_DIR = path.resolve(ROOT_DIR, 'audio_cache');
export const KEYFRAMES_DIR = path.resolve(ROOT_DIR, 'keyframes');

const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

export function ensureDirectories(): void {
  for (const dir of [DATA_DIR, UPLOADS_DIR, OUTPUTS_DIR, AUDIO_CACHE_DIR, KEYFRAMES_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

/**
 * Confinement helper to prevent path traversal outside a base directory.
 */
export function resolveSafePath(baseDir: string, untrustedSegment: string): string {
  const baseResolved = path.resolve(baseDir);
  const cleanName = path.basename(untrustedSegment);
  const target = path.resolve(baseResolved, cleanName);
  if (!target.startsWith(baseResolved + path.sep)) {
    throw new Error('Invalid file path');
  }
  return target;
}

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

export function loadProjects(): DubbingProject[] {
  ensureDirectories();
  if (!fs.existsSync(PROJECTS_FILE)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(PROJECTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((p) => normalizeProjectCollaboration(p as DubbingProject))
      : [];
  } catch {
    return [];
  }
}

export function saveProjects(projects: DubbingProject[]): void {
  ensureDirectories();
  const tmpFile = `${PROJECTS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(projects, null, 2), 'utf8');
  fs.renameSync(tmpFile, PROJECTS_FILE);
}

export function getProjectById(id: string): DubbingProject | undefined {
  return loadProjects().find((p) => p.id === id);
}

export function upsertProject(project: DubbingProject): DubbingProject {
  const projects = loadProjects();
  const idx = projects.findIndex((p) => p.id === project.id);
  const next = normalizeProjectCollaboration({ ...project, updatedAt: new Date().toISOString() });
  if (idx >= 0) {
    projects[idx] = next;
  } else {
    projects.unshift(next);
  }
  saveProjects(projects);
  return next;
}

export function deleteProjectById(id: string): boolean {
  const projects = loadProjects();
  const filtered = projects.filter((p) => p.id !== id);
  if (filtered.length === projects.length) return false;
  saveProjects(filtered);
  return true;
}

export function loadSettings(): AppSettings {
  ensureDirectories();
  if (!fs.existsSync(SETTINGS_FILE)) {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const raw = fs.readFileSync(SETTINGS_FILE, 'utf8');
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const current = loadSettings();
  const updated: AppSettings = {
    ...current,
    ...partial,
    backgroundVolume:
      typeof partial.backgroundVolume === 'number'
        ? Math.min(1, Math.max(0, partial.backgroundVolume))
        : current.backgroundVolume,
  };
  ensureDirectories();
  const tmpFile = `${SETTINGS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(updated, null, 2), 'utf8');
  fs.renameSync(tmpFile, SETTINGS_FILE);
  return updated;
}
