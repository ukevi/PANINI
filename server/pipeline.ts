import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  ArabicDialect,
  CharacterProfile,
  DialogueSegment,
  DubbingProject,
  DubbingStageKey,
} from '../src/types/paninia.js';
import {
  analyzeCartoonMedia,
  analyzeLipSyncForSegments,
  synthesizeSegmentSpeech,
  translateSegmentsToDialect,
} from './gemini.js';
import {
  composeDubbedMedia,
  extractAudioAndKeyframes,
  extractLipSyncSegmentFrames,
  getAudioDuration,
  processCharacterAudio,
  probeVideo,
} from './media.js';
import {
  AUDIO_CACHE_DIR,
  KEYFRAMES_DIR,
  OUTPUTS_DIR,
  UPLOADS_DIR,
  getProjectById,
  resolveSafePath,
  upsertProject,
} from './store.js';

type JobListener = (project: DubbingProject) => void;
const listeners = new Set<JobListener>();

export function subscribeProjectUpdates(fn: JobListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function broadcastProject(project: DubbingProject): DubbingProject {
  const saved = upsertProject(project);
  for (const fn of listeners) {
    try {
      fn(saved);
    } catch {
      // ignore listener errors
    }
  }
  return saved;
}

function updateStage(
  project: DubbingProject,
  step: number,
  stageKey: DubbingStageKey,
  progress: number,
  stageMessage: string,
  extra?: Partial<DubbingProject>,
): DubbingProject {
  return broadcastProject({
    ...project,
    ...extra,
    status: 'processing',
    currentStage: step,
    stageKey,
    progress,
    stageMessage,
    errorMessage: undefined,
  });
}

export async function runFullDubbingPipeline(projectId: string): Promise<void> {
  let project = getProjectById(projectId);
  if (!project) return;

  try {
    const videoPath = resolveSafePath(UPLOADS_DIR, project.originalFilename);
    if (!fs.existsSync(videoPath)) {
      throw new Error('ملف الفيديو الأصلي غير موجود على الخادم.');
    }

    // Stage 2: Analyze Video
    project = updateStage(project, 2, 'analyze', 16, 'جاري فحص خصائص الفيديو والتعرف على المسار الصوتي...');
    const probe = await probeVideo(videoPath);

    const mp3Filename = `${projectId}_source.mp3`;
    const bgBedFilename = `${projectId}_bg.wav`;
    const posterFilename = `${projectId}_poster.jpg`;
    const mp3Path = resolveSafePath(AUDIO_CACHE_DIR, mp3Filename);
    const bgBedPath = resolveSafePath(OUTPUTS_DIR, bgBedFilename);
    const posterPath = resolveSafePath(KEYFRAMES_DIR, posterFilename);
    const kfDir = path.join(KEYFRAMES_DIR, projectId);

    const keyframes = await extractAudioAndKeyframes({
      videoPath,
      hasAudio: probe.hasAudio,
      audioChannels: probe.audioChannels,
      durationSeconds: probe.durationSeconds,
      outMp3Path: mp3Path,
      outBgBedPath: bgBedPath,
      keyframesDir: kfDir,
      posterPath,
    });

    project = updateStage(project, 2, 'analyze', 28, 'تم استخراج المسار الصوتي ولقطات الشخصيات بنجاح.', {
      durationSeconds: probe.durationSeconds,
      width: probe.width,
      height: probe.height,
      thumbnailUrl: `/media/keyframes/${posterFilename}`,
    });

    // Stage 3: Extract Dialogue & Identify Characters
    project = updateStage(
      project,
      3,
      'transcribe',
      38,
      'جاري تحليل الحوار وتحديد توقيت الجمل وتمييز الشخصيات...',
    );

    const mp3Buffer = fs.existsSync(mp3Path) ? fs.readFileSync(mp3Path) : null;
    const analyzed = await analyzeCartoonMedia({
      mp3Buffer,
      keyframeBuffers: keyframes,
      durationSeconds: probe.durationSeconds,
    });

    project = updateStage(
      project,
      3,
      'transcribe',
      50,
      `تم اكتشاف ${analyzed.characters.length} شخصية و ${analyzed.segments.length} جملة حوارية (${analyzed.sourceLanguage}).`,
      {
        sourceLanguage: analyzed.sourceLanguage,
        characters: analyzed.characters,
        segments: analyzed.segments,
      },
    );

    // Stage 4: Translate to target Arabic dialect
    project = updateStage(
      project,
      4,
      'translate',
      58,
      'جاري صياغة الحوار وترجمته باللهجة العربية المختارة...',
    );

    const translatedSegments = await translateSegmentsToDialect({
      segments: project.segments,
      characters: project.characters,
      sourceLanguage: project.sourceLanguage,
      dialect: project.targetDialect,
    });

    project = updateStage(
      project,
      4,
      'translate',
      66,
      'تمت إعادة صياغة الحوارات بأسلوب كرتوني طبيعي.',
      { segments: translatedSegments },
    );

    // Stage 5: Generate AI Character Voices
    await generateVoicesForSegments(projectId);

    // Stage 5.5: Lip-Sync visual frame & mouth cadence analysis
    if (getProjectById(projectId)?.lipSyncEnabled !== false) {
      await analyzeProjectLipSync(projectId);
    }

    // Stage 6 & 7: Compose Dubbing (with Lip-Sync pauses & tempo) & Finalize Video
    await composeProjectOutput(projectId);
  } catch (err) {
    const latest = getProjectById(projectId) ?? project;
    const msg = err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء عملية الدبلجة.';
    broadcastProject({
      ...latest,
      status: 'error',
      stageMessage: 'توقفت المعالجة بسبب خطأ.',
      errorMessage: msg,
    });
  }
}

export async function generateVoicesForSegments(projectId: string): Promise<DubbingProject> {
  let project = getProjectById(projectId);
  if (!project) throw new Error('المشروع غير موجود');

  const charMap = new Map(project.characters.map((c) => [c.id, c]));
  const total = Math.max(1, project.segments.length);
  const updatedSegments: DialogueSegment[] = [...project.segments];

  for (let i = 0; i < updatedSegments.length; i++) {
    const seg = updatedSegments[i];
    const char = charMap.get(seg.characterId) ?? project.characters[0];
    const pct = 68 + Math.round(((i + 1) / total) * 14);

    project = updateStage(
      project,
      5,
      'voices',
      pct,
      `جاري توليد صوت ${char?.name || 'الشخصية'} للجملة ${i + 1} من ${total}...`,
    );

    const rawWavBuffer = await synthesizeSegmentSpeech({
      text: seg.translatedText || seg.originalText,
      voiceName: char?.voiceName || 'Puck',
      stylePrompt: char?.stylePrompt || 'Expressive animated cartoon character',
      emotion: seg.emotion,
      dialect: project.targetDialect,
    });

    const filename = `${projectId}_${seg.id}_${crypto.randomBytes(3).toString('hex')}.wav`;
    const filePath = resolveSafePath(AUDIO_CACHE_DIR, filename);
    fs.writeFileSync(filePath, rawWavBuffer);
    const dur = await getAudioDuration(filePath);

    updatedSegments[i] = {
      ...seg,
      audioFilename: filename,
      audioUrl: `/media/audio/${filename}`,
      durationAudioSec: dur,
    };

    project = broadcastProject({
      ...project,
      segments: updatedSegments,
    });
  }

  return project;
}

export async function analyzeProjectLipSync(projectId: string): Promise<DubbingProject> {
  let project = getProjectById(projectId);
  if (!project) throw new Error('المشروع غير موجود');

  const wasProcessing = project.status === 'processing';
  if (wasProcessing) {
    project = updateStage(
      project,
      6,
      'compose',
      84,
      'جاري تحليل حركة الشفاه (Lip-Sync) ومطابقة سرعة الكلام والوقفات...',
    );
  }

  const videoPath = resolveSafePath(UPLOADS_DIR, project.originalFilename);
  const mp3Path = resolveSafePath(AUDIO_CACHE_DIR, `${projectId}_source.mp3`);
  const lipDir = path.join(KEYFRAMES_DIR, `${projectId}_lipsync`);

  const frameBuffers = fs.existsSync(videoPath)
    ? await extractLipSyncSegmentFrames(videoPath, lipDir, project.segments)
    : [];
  const mp3Buffer = fs.existsSync(mp3Path) ? fs.readFileSync(mp3Path) : null;

  const lipSyncMap = await analyzeLipSyncForSegments({
    segments: project.segments,
    frameBuffers,
    mp3Buffer,
    durationSeconds: project.durationSeconds,
  });

  const nextSegments = project.segments.map((seg) => ({
    ...seg,
    lipSync: lipSyncMap.get(seg.id) ?? seg.lipSync,
  }));

  return broadcastProject({
    ...project,
    lipSyncEnabled: true,
    segments: nextSegments,
  });
}

export async function regenerateSingleSegmentAudio(
  projectId: string,
  segmentId: string,
  overrideText?: string,
): Promise<DubbingProject> {
  const project = getProjectById(projectId);
  if (!project) throw new Error('المشروع غير موجود');

  const idx = project.segments.findIndex((s) => s.id === segmentId);
  if (idx < 0) throw new Error('الجملة غير موجودة');

  const seg = project.segments[idx];
  const textToSpeak = (overrideText ?? seg.translatedText) || seg.originalText;
  const char = project.characters.find((c) => c.id === seg.characterId) ?? project.characters[0];

  const rawWavBuffer = await synthesizeSegmentSpeech({
    text: textToSpeak,
    voiceName: char?.voiceName || 'Puck',
    stylePrompt: char?.stylePrompt || 'Expressive animated cartoon character',
    emotion: seg.emotion,
    dialect: project.targetDialect,
  });

  const rawName = `${projectId}_${seg.id}_${crypto.randomBytes(4).toString('hex')}.wav`;
  const rawPath = resolveSafePath(AUDIO_CACHE_DIR, rawName);
  fs.writeFileSync(rawPath, rawWavBuffer);
  const rawDur = await getAudioDuration(rawPath);

  const useLipSync = project.lipSyncEnabled && seg.lipSync?.enabled;
  let updatedLipSync = seg.lipSync;
  if (useLipSync && seg.lipSync) {
    const targetMouthDur = Math.max(
      0.35,
      seg.lipSync.mouthOpenEndOffsetSec - seg.lipSync.mouthOpenStartOffsetSec,
    );
    const autoTempo = Number(
      Math.max(0.82, Math.min(1.35, rawDur / targetMouthDur)).toFixed(2),
    );
    const adjustedDur = rawDur / autoTempo;
    const deltaRatio = Math.abs(adjustedDur - targetMouthDur) / targetMouthDur;
    updatedLipSync = {
      ...seg.lipSync,
      autoTempoMultiplier: autoTempo,
      lipSyncScore: Math.max(60, Math.min(99, Math.round((1 - deltaRatio * 0.65) * 100))),
    };
  }

  const tunedName = `${projectId}_${seg.id}_tuned_${crypto.randomBytes(3).toString('hex')}.wav`;
  const tunedPath = resolveSafePath(AUDIO_CACHE_DIR, tunedName);
  const dur = await processCharacterAudio({
    inputWavPath: rawPath,
    outputWavPath: tunedPath,
    speed: char?.speed ?? 1,
    pitch: char?.pitch ?? 1,
    lipSyncTempo: useLipSync ? updatedLipSync?.autoTempoMultiplier ?? 1 : 1,
    leadingPauseMs: useLipSync ? updatedLipSync?.leadingPauseMs ?? 0 : 0,
    trailingPauseMs: useLipSync ? updatedLipSync?.trailingPauseMs ?? 0 : 0,
  });

  const nextSegments = [...project.segments];
  nextSegments[idx] = {
    ...seg,
    translatedText: textToSpeak,
    audioFilename: rawName,
    audioUrl: `/media/audio/${tunedName}`,
    durationAudioSec: dur,
    lipSync: updatedLipSync,
  };

  return broadcastProject({
    ...project,
    segments: nextSegments,
  });
}

export async function composeProjectOutput(projectId: string): Promise<DubbingProject> {
  let project = getProjectById(projectId);
  if (!project) throw new Error('المشروع غير موجود');

  project = updateStage(
    project,
    6,
    'compose',
    90,
    'جاري مزامنة الشفاه والأصوات العربية ودمجها مع المؤثرات والموسيقى الأصلية...',
  );

  const originalVideoPath = resolveSafePath(UPLOADS_DIR, project.originalFilename);
  const bgBedPath = resolveSafePath(OUTPUTS_DIR, `${projectId}_bg.wav`);
  const probe = await probeVideo(originalVideoPath);

  const versionTag = crypto.randomBytes(3).toString('hex');
  const outAudioName = `${projectId}_dubbed_${versionTag}.wav`;
  const outVideoName = `${projectId}_dubbed_${versionTag}.mp4`;
  const outAudioPath = resolveSafePath(OUTPUTS_DIR, outAudioName);
  const outVideoPath = resolveSafePath(OUTPUTS_DIR, outVideoName);

  await composeDubbedMedia({
    projectId,
    originalVideoPath,
    bgBedPath,
    hasOriginalAudio: probe.hasAudio,
    keepBackgroundAudio: project.keepBackgroundAudio,
    backgroundVolume: project.backgroundVolume,
    quality: project.quality,
    durationSeconds: project.durationSeconds || probe.durationSeconds,
    lipSyncEnabled: project.lipSyncEnabled,
    characters: project.characters,
    segments: project.segments,
    outputAudioPath: outAudioPath,
    outputVideoPath: outVideoPath,
  });

  project = updateStage(project, 7, 'finalize', 97, 'جاري تجهيز ملف الفيديو النهائي للمشاهدة والتصدير...');

  const finalized = broadcastProject({
    ...project,
    status: 'ready',
    currentStage: 7,
    stageKey: 'finalize',
    progress: 100,
    stageMessage: 'تمت الدبلجة ومزامنة الشفاه بنجاح! الفيديو جاهز للمعاينة والتصدير.',
    dubbedAudioUrl: `/media/outputs/${outAudioName}`,
    dubbedVideoUrl: `/media/outputs/${outVideoName}`,
  });

  return finalized;
}

export async function retranslateAndRevoiceProject(
  projectId: string,
  dialect: ArabicDialect,
  characters?: CharacterProfile[],
): Promise<void> {
  let project = getProjectById(projectId);
  if (!project) throw new Error('المشروع غير موجود');

  try {
    project = updateStage(
      project,
      4,
      'translate',
      55,
      'جاري إعادة صياغة الحوارات باللهجة الجديدة...',
      {
        targetDialect: dialect,
        characters: characters ?? project.characters,
      },
    );

    const translatedSegments = await translateSegmentsToDialect({
      segments: project.segments,
      characters: project.characters,
      sourceLanguage: project.sourceLanguage,
      dialect,
    });

    broadcastProject({
      ...project,
      segments: translatedSegments,
    });

    await generateVoicesForSegments(projectId);
    if (getProjectById(projectId)?.lipSyncEnabled !== false) {
      await analyzeProjectLipSync(projectId);
    }
    await composeProjectOutput(projectId);
  } catch (err) {
    const latest = getProjectById(projectId) ?? project;
    const msg = err instanceof Error ? err.message : 'فشل إعادة الدبلجة.';
    broadcastProject({
      ...latest,
      status: 'error',
      stageMessage: 'تعذر إكمال إعادة الدبلجة.',
      errorMessage: msg,
    });
  }
}
