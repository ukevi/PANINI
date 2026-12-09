import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ArabicDialect,
  CharacterProfile,
  DialogueSegment,
  DubbingProject,
  ProjectMember,
  ProjectRole,
  VideoQuality,
} from './src/types/paninia.js';
import {
  appendChangeLog,
  assertProjectPermission,
  diffProjectEdits,
} from './server/collaboration.js';
import {
  ANALYSIS_MODEL,
  LIVE_TRANSLATE_MODEL,
  TTS_MODEL,
  generateSampleEnglishCartoonDialogueWav,
  listAvailableVoices,
  synthesizeSegmentSpeech,
} from './server/gemini.js';
import { attachLiveTranslateWs } from './server/liveBridge.js';
import {
  checkFfmpegAvailable,
  createSampleCartoonMp4,
  processCharacterAudio,
  probeVideo,
} from './server/media.js';
import {
  analyzeProjectLipSync,
  composeProjectOutput,
  regenerateSingleSegmentAudio,
  retranslateAndRevoiceProject,
  runFullDubbingPipeline,
  subscribeProjectUpdates,
} from './server/pipeline.js';
import {
  AUDIO_CACHE_DIR,
  KEYFRAMES_DIR,
  OUTPUTS_DIR,
  ROOT_DIR,
  UPLOADS_DIR,
  deleteProjectById,
  ensureDirectories,
  getProjectById,
  loadProjects,
  loadSettings,
  resolveSafePath,
  saveSettings,
  upsertProject,
} from './server/store.js';

dotenv.config();
ensureDirectories();

const app = express();
app.use(express.json({ limit: '10mb' }));

function getActorEmail(req: Request): string | undefined {
  const header = req.header('x-actor-email');
  return typeof header === 'string' && header.trim() ? header.trim().toLowerCase() : undefined;
}

function sendPermissionError(res: Response, err: unknown, fallbackMsg: string): void {
  const status = (err as { statusCode?: number })?.statusCode || 500;
  const message = err instanceof Error ? err.message : fallbackMsg;
  res.status(status).json({ error: message });
}

// Configure disk upload storage for large cartoon videos
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureDirectories();
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.mp4';
    const safeExt = ['.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v'].includes(ext)
      ? ext
      : '.mp4';
    const id = crypto.randomBytes(8).toString('hex');
    cb(null, `cartoon_${Date.now()}_${id}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 350 * 1024 * 1024, // 350MB
  },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('يرجى رفع ملف فيديو صالح (MP4, MOV, WebM, MKV).'));
    }
  },
});

// Safe media streaming with range requests for smooth video seeking
function streamMediaFile(baseDir: string, req: Request, res: Response): void {
  try {
    const rawParam = Array.isArray(req.params.file) ? req.params.file[0] : req.params.file;
    const filePath = resolveSafePath(baseDir, rawParam);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'الملف غير موجود' });
      return;
    }

    const stat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === '.mp4' || ext === '.m4v'
        ? 'video/mp4'
        : ext === '.webm'
          ? 'video/webm'
          : ext === '.mov'
            ? 'video/quicktime'
            : ext === '.wav'
              ? 'audio/wav'
              : ext === '.mp3'
                ? 'audio/mpeg'
                : ext === '.jpg' || ext === '.jpeg'
                  ? 'image/jpeg'
                  : 'application/octet-stream';

    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
    }

    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (isNaN(start) || start >= stat.size || end >= stat.size) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': mime,
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': stat.size,
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
      });
      fs.createReadStream(filePath).pipe(res);
    }
  } catch {
    res.status(400).json({ error: 'مسار غير صالح' });
  }
}

app.get('/media/uploads/:file', (req, res) => streamMediaFile(UPLOADS_DIR, req, res));
app.get('/media/outputs/:file', (req, res) => streamMediaFile(OUTPUTS_DIR, req, res));
app.get('/media/audio/:file', (req, res) => streamMediaFile(AUDIO_CACHE_DIR, req, res));
app.get('/media/keyframes/:file', (req, res) => streamMediaFile(KEYFRAMES_DIR, req, res));

// Health & Capabilities
app.get('/api/health', async (_req, res) => {
  const ffmpegAvailable = await checkFfmpegAvailable();
  const key = process.env.GEMINI_API_KEY;
  const geminiConfigured = Boolean(key && key !== 'MY_GEMINI_API_KEY');
  res.json({
    geminiConfigured,
    ffmpegAvailable,
    liveTranslateModel: LIVE_TRANSLATE_MODEL,
    ttsModel: TTS_MODEL,
    analysisModel: ANALYSIS_MODEL,
  });
});

// Settings
app.get('/api/settings', (_req, res) => {
  res.json(loadSettings());
});

app.put('/api/settings', (req, res) => {
  const updated = saveSettings(req.body ?? {});
  res.json(updated);
});

// Voices
app.get('/api/voices', async (_req, res) => {
  const voices = await listAvailableVoices();
  res.json({ voices });
});

app.post('/api/voices/preview', async (req, res) => {
  try {
    const {
      text,
      voiceName = 'Puck',
      stylePrompt = 'Expressive cartoon character',
      speed = 1.0,
      pitch = 1.0,
      dialect = 'egyptian',
    } = req.body ?? {};

    const sampleText =
      typeof text === 'string' && text.trim().length > 0
        ? text.trim().slice(0, 300)
        : 'يا أهلاً بيكم في بانينيا! ده اختبار حقيقي لصوت الشخصية الكرتونية.';

    const rawBuffer = await synthesizeSegmentSpeech({
      text: sampleText,
      voiceName,
      stylePrompt,
      dialect,
    });

    const id = crypto.randomBytes(5).toString('hex');
    const rawPath = resolveSafePath(AUDIO_CACHE_DIR, `audition_raw_${id}.wav`);
    const tunedPath = resolveSafePath(AUDIO_CACHE_DIR, `audition_${id}.wav`);
    fs.writeFileSync(rawPath, rawBuffer);

    await processCharacterAudio({
      inputWavPath: rawPath,
      outputWavPath: tunedPath,
      speed: Number(speed) || 1,
      pitch: Number(pitch) || 1,
    });

    const finalBuf = fs.readFileSync(tunedPath);
    try {
      fs.unlinkSync(rawPath);
      fs.unlinkSync(tunedPath);
    } catch {
      // ignore
    }

    res.json({
      audioBase64: finalBuf.toString('base64'),
      mimeType: 'audio/wav',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'تعذر توليد معاينة الصوت.';
    res.status(500).json({ error: msg });
  }
});

// Projects CRUD
app.get('/api/projects', (_req, res) => {
  res.json({ projects: loadProjects() });
});

app.get('/api/projects/:id', (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }
  res.json({ project });
});

app.delete('/api/projects/:id', (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }
  try {
    assertProjectPermission(project, getActorEmail(req), 'owner');
    deleteProjectById(req.params.id);
    res.json({ success: true });
  } catch (err) {
    sendPermissionError(res, err, 'تعذر حذف المشروع');
  }
});

// Upload cartoon video and launch 7-stage dubbing pipeline
app.post('/api/projects/upload', upload.single('video'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'يرجى اختيار ملف فيديو للرفع.' });
      return;
    }

    const settings = loadSettings();
    const actorEmail = (getActorEmail(req) || settings.userEmail || 'studio@paninia.app').toLowerCase();
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : req.file.originalname.replace(/\.[^.]+$/, '') || 'مشروع كرتون جديد';
    const targetDialect = (req.body?.targetDialect as ArabicDialect) || settings.defaultDialect || 'egyptian';
    const quality = (req.body?.quality as VideoQuality) || settings.videoQuality || 'hd';
    const keepBackgroundAudio =
      req.body?.keepBackgroundAudio !== undefined
        ? req.body.keepBackgroundAudio === 'true' || req.body.keepBackgroundAudio === true
        : settings.keepBackgroundAudio;

    const projectId = `proj_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const videoPath = resolveSafePath(UPLOADS_DIR, req.file.filename);
    const probe = await probeVideo(videoPath);

    const project: DubbingProject = {
      id: projectId,
      title,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'processing',
      currentStage: 1,
      stageKey: 'upload',
      progress: 12,
      stageMessage: 'تم رفع الفيديو بنجاح، جاري بدء التحليل بالذكاء الاصطناعي...',
      sourceLanguage: 'جاري الكشف...',
      targetDialect,
      originalVideoUrl: `/media/uploads/${req.file.filename}`,
      originalFilename: req.file.filename,
      durationSeconds: probe.durationSeconds,
      width: probe.width,
      height: probe.height,
      isSaved: false,
      quality,
      keepBackgroundAudio,
      backgroundVolume: settings.backgroundVolume,
      lipSyncEnabled: true,
      ownerEmail: actorEmail,
      members: [
        {
          id: 'member_owner',
          email: actorEmail,
          name: settings.userName || 'مالك المشروع',
          role: 'owner',
          addedAt: new Date().toISOString(),
          addedBy: actorEmail,
          status: 'active',
        },
      ],
      changeLog: [],
      characters: [],
      segments: [],
    };

    const saved = upsertProject(project);
    res.status(201).json({ project: saved });

    void runFullDubbingPipeline(projectId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'فشل رفع الفيديو.';
    res.status(500).json({ error: msg });
  }
});

// Create a real sample English cartoon clip and dub it end-to-end
app.post('/api/projects/sample', async (req, res) => {
  try {
    const settings = loadSettings();
    const actorEmail = (getActorEmail(req) || settings.userEmail || 'studio@paninia.app').toLowerCase();
    const targetDialect = (req.body?.targetDialect as ArabicDialect) || settings.defaultDialect || 'egyptian';

    const wavBuffer = await generateSampleEnglishCartoonDialogueWav();
    const id = `sample_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const wavPath = resolveSafePath(AUDIO_CACHE_DIR, `${id}_en.wav`);
    const mp4Filename = `cartoon_${id}.mp4`;
    const mp4Path = resolveSafePath(UPLOADS_DIR, mp4Filename);

    fs.writeFileSync(wavPath, wavBuffer);

    const sampleImageCandidates = fs
      .readdirSync(path.join(ROOT_DIR, 'src/assets/images'))
      .filter((f) => f.startsWith('cartoon_adventure_frame_'));
    const sampleImagePath = sampleImageCandidates[0]
      ? path.join(ROOT_DIR, 'src/assets/images', sampleImageCandidates[0])
      : path.join(ROOT_DIR, 'src/assets/images', fs.readdirSync(path.join(ROOT_DIR, 'src/assets/images'))[0]);

    await createSampleCartoonMp4({
      imagePath: sampleImagePath,
      dialogueWavPath: wavPath,
      outMp4Path: mp4Path,
    });

    const probe = await probeVideo(mp4Path);
    const projectId = `proj_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const project: DubbingProject = {
      id: projectId,
      title: 'مغامرة برج الساعة — مقطع تجريبي',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'processing',
      currentStage: 1,
      stageKey: 'upload',
      progress: 14,
      stageMessage: 'تم تجهيز مقطع الكرتون التجريبي، جاري بدء مراحل الدبلجة...',
      sourceLanguage: 'English',
      targetDialect,
      originalVideoUrl: `/media/uploads/${mp4Filename}`,
      originalFilename: mp4Filename,
      durationSeconds: probe.durationSeconds,
      width: probe.width,
      height: probe.height,
      isSaved: false,
      quality: settings.videoQuality,
      keepBackgroundAudio: settings.keepBackgroundAudio,
      backgroundVolume: settings.backgroundVolume,
      lipSyncEnabled: true,
      ownerEmail: actorEmail,
      members: [
        {
          id: 'member_owner',
          email: actorEmail,
          name: settings.userName || 'مالك المشروع',
          role: 'owner',
          addedAt: new Date().toISOString(),
          addedBy: actorEmail,
          status: 'active',
        },
      ],
      changeLog: [],
      characters: [],
      segments: [],
    };

    const saved = upsertProject(project);
    res.status(201).json({ project: saved });

    void runFullDubbingPipeline(projectId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'تعذر إنشاء المقطع التجريبي.';
    res.status(500).json({ error: msg });
  }
});

// Update project metadata, edited dialogue segments, Lip-Sync offsets, characters, or saved bookmark
app.patch('/api/projects/:id', (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }

  try {
    const actor = assertProjectPermission(project, getActorEmail(req), 'edit');
    const body = req.body ?? {};
    const nextCandidate: DubbingProject = {
      ...project,
      title: typeof body.title === 'string' ? body.title.trim() || project.title : project.title,
      targetDialect: body.targetDialect ?? project.targetDialect,
      isSaved: typeof body.isSaved === 'boolean' ? body.isSaved : project.isSaved,
      quality: body.quality ?? project.quality,
      keepBackgroundAudio:
        typeof body.keepBackgroundAudio === 'boolean'
          ? body.keepBackgroundAudio
          : project.keepBackgroundAudio,
      backgroundVolume:
        typeof body.backgroundVolume === 'number'
          ? Math.min(1, Math.max(0, body.backgroundVolume))
          : project.backgroundVolume,
      lipSyncEnabled:
        typeof body.lipSyncEnabled === 'boolean'
          ? body.lipSyncEnabled
          : project.lipSyncEnabled,
      characters: Array.isArray(body.characters)
        ? (body.characters as CharacterProfile[])
        : project.characters,
      segments: Array.isArray(body.segments)
        ? (body.segments as DialogueSegment[])
        : project.segments,
    };

    const diffs = diffProjectEdits(project, nextCandidate, actor);
    const updatedWithLogs: DubbingProject = {
      ...nextCandidate,
      changeLog: [...diffs, ...project.changeLog].slice(0, 200),
    };

    const saved = upsertProject(updatedWithLogs);
    res.json({ project: saved });
  } catch (err) {
    sendPermissionError(res, err, 'تعذر حفظ التعديلات.');
  }
});

// Analyze Lip-Sync mouth movement windows & auto-tempo per segment
app.post('/api/projects/:id/lipsync/analyze', async (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }

  try {
    const actor = assertProjectPermission(project, getActorEmail(req), 'edit');
    const analyzed = await analyzeProjectLipSync(req.params.id);
    const withLog = appendChangeLog(analyzed, {
      actorEmail: actor.actorEmail,
      actorName: actor.actorName,
      actorRole: actor.role,
      actionType: 'lipsync_update',
      summaryAr: 'أجرى تحليل حركة الشفاه (Lip-Sync) ومطابقة السرعة والوقفات لكل الجمل',
    });
    const saved = upsertProject(withLog);
    res.json({ project: saved });
  } catch (err) {
    sendPermissionError(res, err, 'تعذر تحليل حركة الشفاه.');
  }
});

// Regenerate audio for a single dialogue line in Studio
app.post('/api/projects/:id/segments/:segId/regenerate', async (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }

  try {
    const actor = assertProjectPermission(project, getActorEmail(req), 'edit');
    const updated = await regenerateSingleSegmentAudio(
      req.params.id,
      req.params.segId,
      req.body?.translatedText,
    );
    const segIdx = updated.segments.findIndex((s) => s.id === req.params.segId);
    const withLog = appendChangeLog(updated, {
      actorEmail: actor.actorEmail,
      actorName: actor.actorName,
      actorRole: actor.role,
      actionType: 'segment_regen',
      summaryAr: `أعاد توليد الصوت العربي للجملة #${segIdx + 1}`,
      targetId: req.params.segId,
    });
    const saved = upsertProject(withLog);
    res.json({ project: saved });
  } catch (err) {
    sendPermissionError(res, err, 'تعذر إعادة توليد صوت الجملة.');
  }
});

// Re-translate & re-dub whole project to a different Arabic dialect or voice cast
app.post('/api/projects/:id/redub', async (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }

  try {
    const actor = assertProjectPermission(project, getActorEmail(req), 'edit');
    const dialect = (req.body?.dialect as ArabicDialect) || project.targetDialect;
    const characters = Array.isArray(req.body?.characters)
      ? (req.body.characters as CharacterProfile[])
      : project.characters;

    const withLog = appendChangeLog(project, {
      actorEmail: actor.actorEmail,
      actorName: actor.actorName,
      actorRole: actor.role,
      actionType: 'dialect_change',
      summaryAr: `بدأ إعادة دبلجة المشروع بالكامل بلهجة (${dialect})`,
    });
    upsertProject(withLog);

    res.json({ started: true });
    void retranslateAndRevoiceProject(req.params.id, dialect, characters);
  } catch (err) {
    sendPermissionError(res, err, 'تعذر بدء إعادة الدبلجة.');
  }
});

// Re-compose final MP4 after edits in Studio
app.post('/api/projects/:id/compose', async (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }

  try {
    const actor = assertProjectPermission(project, getActorEmail(req), 'edit');
    const updated = await composeProjectOutput(req.params.id);
    const withLog = appendChangeLog(updated, {
      actorEmail: actor.actorEmail,
      actorName: actor.actorName,
      actorRole: actor.role,
      actionType: 'compose',
      summaryAr: 'قام بتركيب وتحديث ملف الفيديو المدبلج النهائي مع مزامنة الشفاه',
    });
    const saved = upsertProject(withLog);
    res.json({ project: saved });
  } catch (err) {
    sendPermissionError(res, err, 'فشل تركيب الفيديو المدبلج النهائي.');
  }
});

// Enforce & record Final Video Export permission
app.post('/api/projects/:id/export', (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }

  try {
    const actor = assertProjectPermission(project, getActorEmail(req), 'export');
    if (!project.dubbedVideoUrl) {
      res.status(400).json({ error: 'الفيديو المدبلج غير جاهز للتصدير بعد.' });
      return;
    }
    const withLog = appendChangeLog(
      { ...project, status: 'exported' },
      {
        actorEmail: actor.actorEmail,
        actorName: actor.actorName,
        actorRole: actor.role,
        actionType: 'export',
        summaryAr: 'قام بتصدير وتحميل الفيديو المدبلج النهائي (MP4)',
      },
    );
    const saved = upsertProject(withLog);
    res.json({
      project: saved,
      downloadUrl: `${project.dubbedVideoUrl}?download=1`,
    });
  } catch (err) {
    sendPermissionError(res, err, 'التصدير غير مسموح لصلاحيتك الحالية.');
  }
});

// Team Sharing & Member Permissions Management (Owner only)
app.post('/api/projects/:id/members', (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }

  try {
    const actor = assertProjectPermission(project, getActorEmail(req), 'owner');
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const rawRole = req.body?.role as ProjectRole;

    if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' });
      return;
    }

    const allowedRoles: ProjectRole[] = ['view', 'edit', 'export'];
    const role: ProjectRole = allowedRoles.includes(rawRole) ? rawRole : 'view';

    if (project.members.some((m) => m.email.toLowerCase() === rawEmail)) {
      res.status(409).json({ error: 'هذا العضو مضاف بالفعل إلى المشروع.' });
      return;
    }

    const newMember: ProjectMember = {
      id: `mem_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      email: rawEmail,
      name: rawName || rawEmail.split('@')[0],
      role,
      addedAt: new Date().toISOString(),
      addedBy: actor.actorEmail,
      status: 'active',
    };

    const nextProject: DubbingProject = {
      ...project,
      members: [...project.members, newMember],
    };

    const withLog = appendChangeLog(nextProject, {
      actorEmail: actor.actorEmail,
      actorName: actor.actorName,
      actorRole: actor.role,
      actionType: 'member_added',
      summaryAr: `أضاف العضو ${newMember.name} (${newMember.email}) بصلاحية «${role}»`,
      targetId: newMember.id,
      newValue: role,
    });

    const saved = upsertProject(withLog);
    res.status(201).json({ project: saved });
  } catch (err) {
    sendPermissionError(res, err, 'تعذر إضافة عضو الفريق.');
  }
});

app.patch('/api/projects/:id/members/:memberId', (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }

  try {
    const actor = assertProjectPermission(project, getActorEmail(req), 'owner');
    const target = project.members.find((m) => m.id === req.params.memberId);
    if (!target) {
      res.status(404).json({ error: 'العضو غير موجود.' });
      return;
    }
    if (target.role === 'owner') {
      res.status(400).json({ error: 'لا يمكن تغيير صلاحية مالك المشروع الأساسي.' });
      return;
    }

    const nextRole = req.body?.role as ProjectRole;
    if (!['view', 'edit', 'export'].includes(nextRole)) {
      res.status(400).json({ error: 'صلاحية غير صالحة.' });
      return;
    }

    const prevRole = target.role;
    const nextProject: DubbingProject = {
      ...project,
      members: project.members.map((m) =>
        m.id === target.id ? { ...m, role: nextRole } : m,
      ),
    };

    const withLog = appendChangeLog(nextProject, {
      actorEmail: actor.actorEmail,
      actorName: actor.actorName,
      actorRole: actor.role,
      actionType: 'member_role_changed',
      summaryAr: `عدّل صلاحية ${target.name} (${target.email}) من ${prevRole} إلى ${nextRole}`,
      targetId: target.id,
      previousValue: prevRole,
      newValue: nextRole,
    });

    const saved = upsertProject(withLog);
    res.json({ project: saved });
  } catch (err) {
    sendPermissionError(res, err, 'تعذر تحديث صلاحية العضو.');
  }
});

app.delete('/api/projects/:id/members/:memberId', (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }

  try {
    const actor = assertProjectPermission(project, getActorEmail(req), 'owner');
    const target = project.members.find((m) => m.id === req.params.memberId);
    if (!target) {
      res.status(404).json({ error: 'العضو غير موجود.' });
      return;
    }
    if (target.role === 'owner') {
      res.status(400).json({ error: 'لا يمكن إزالة مالك المشروع الأساسي.' });
      return;
    }

    const nextProject: DubbingProject = {
      ...project,
      members: project.members.filter((m) => m.id !== target.id),
    };

    const withLog = appendChangeLog(nextProject, {
      actorEmail: actor.actorEmail,
      actorName: actor.actorName,
      actorRole: actor.role,
      actionType: 'member_removed',
      summaryAr: `أزال العضو ${target.name} (${target.email}) من فريق المشروع`,
      targetId: target.id,
    });

    const saved = upsertProject(withLog);
    res.json({ project: saved });
  } catch (err) {
    sendPermissionError(res, err, 'تعذر إزالة العضو.');
  }
});

// Retry full pipeline from start if errored
app.post('/api/projects/:id/retry', (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }
  try {
    assertProjectPermission(project, getActorEmail(req), 'edit');
    res.json({ started: true });
    void runFullDubbingPipeline(req.params.id);
  } catch (err) {
    sendPermissionError(res, err, 'تعذر إعادة المحاولة.');
  }
});

async function startServer(): Promise<void> {
  const server = http.createServer(app);

  const liveWss = new WebSocketServer({ noServer: true });
  const jobsWss = new WebSocketServer({ noServer: true });

  attachLiveTranslateWs(liveWss);

  const jobClients = new Set<WebSocket>();
  jobsWss.on('connection', (ws) => {
    jobClients.add(ws);
    ws.on('close', () => jobClients.delete(ws));
  });

  subscribeProjectUpdates((project) => {
    const msg = JSON.stringify({ type: 'projectUpdate', project });
    for (const client of jobClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws/live-translate') {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        liveWss.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/jobs') {
      jobsWss.handleUpgrade(request, socket, head, (ws) => {
        jobsWss.emit('connection', ws, request);
      });
    }
  });

  const PORT = Number(process.env.PORT || 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Paninia server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Paninia server:', err);
  process.exit(1);
});
