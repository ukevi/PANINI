import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { CharacterProfile, DialogueSegment, VideoQuality } from '../src/types/paninia.js';
import { AUDIO_CACHE_DIR, resolveSafePath } from './store.js';

const execFileAsync = promisify(execFile);

export interface VideoProbeInfo {
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
  audioChannels: number;
}

export async function checkFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version']);
    return true;
  } catch {
    return false;
  }
}

export async function probeVideo(videoPath: string): Promise<VideoProbeInfo> {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    videoPath,
  ]);
  const info = JSON.parse(stdout);
  const streams = Array.isArray(info.streams) ? info.streams : [];
  const videoStream = streams.find((s: { codec_type?: string }) => s.codec_type === 'video');
  const audioStream = streams.find((s: { codec_type?: string }) => s.codec_type === 'audio');

  const durationSeconds = Number(info.format?.duration || videoStream?.duration || 0);
  return {
    durationSeconds: Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 10,
    width: Number(videoStream?.width || 1280),
    height: Number(videoStream?.height || 720),
    hasAudio: Boolean(audioStream),
    audioChannels: Number(audioStream?.channels || 0),
  };
}

export async function getAudioDuration(audioPath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      audioPath,
    ]);
    const info = JSON.parse(stdout);
    const d = Number(info.format?.duration || 0);
    return Number.isFinite(d) ? d : 0;
  } catch {
    return 0;
  }
}

export async function extractAudioAndKeyframes(params: {
  videoPath: string;
  hasAudio: boolean;
  audioChannels: number;
  durationSeconds: number;
  outMp3Path: string;
  outBgBedPath: string;
  keyframesDir: string;
  posterPath: string;
}): Promise<Buffer[]> {
  const {
    videoPath,
    hasAudio,
    audioChannels,
    durationSeconds,
    outMp3Path,
    outBgBedPath,
    keyframesDir,
    posterPath,
  } = params;

  if (!fs.existsSync(keyframesDir)) {
    fs.mkdirSync(keyframesDir, { recursive: true });
  }

  // Extract poster thumbnail at ~15% of duration
  const posterAt = Math.min(Math.max(0.5, durationSeconds * 0.15), Math.max(0.5, durationSeconds - 0.5));
  await execFileAsync('ffmpeg', [
    '-y',
    '-ss',
    posterAt.toFixed(2),
    '-i',
    videoPath,
    '-frames:v',
    '1',
    '-vf',
    'scale=720:-2',
    '-q:v',
    '3',
    posterPath,
  ]);

  // Extract up to 4 keyframes for visual character context
  const keyframeCount = Math.min(4, Math.max(1, Math.floor(durationSeconds / 2)));
  const fpsVal = Math.max(0.05, keyframeCount / Math.max(1, durationSeconds));
  await execFileAsync('ffmpeg', [
    '-y',
    '-i',
    videoPath,
    '-vf',
    `fps=${fpsVal.toFixed(4)},scale=640:-2`,
    '-frames:v',
    '4',
    '-q:v',
    '4',
    path.join(keyframesDir, 'kf_%02d.jpg'),
  ]);

  const keyframeBuffers: Buffer[] = [];
  for (const file of fs.readdirSync(keyframesDir).sort()) {
    if (file.endsWith('.jpg')) {
      keyframeBuffers.push(fs.readFileSync(path.join(keyframesDir, file)));
    }
  }

  if (hasAudio) {
    // Compact 16kHz mono MP3 for Gemini multimodal analysis & transcription
    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      videoPath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-b:a',
      '64k',
      outMp3Path,
    ]);

    // Extract music/SFX background bed with center-channel dialogue attenuation when stereo
    const bgFilter =
      audioChannels >= 2
        ? 'pan=stereo|c0=c0-0.82*c1|c1=c1-0.82*c0,highpass=f=70,lowpass=f=12000,volume=0.85'
        : 'highpass=f=90,lowpass=f=4500,volume=0.35';

    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      videoPath,
      '-vn',
      '-af',
      bgFilter,
      '-ar',
      '24000',
      '-ac',
      '2',
      outBgBedPath,
    ]);
  }

  return keyframeBuffers;
}

/**
 * Extracts representative frames at dialogue segment timestamps for Lip-Sync visual analysis.
 */
export async function extractLipSyncSegmentFrames(
  videoPath: string,
  outDir: string,
  segments: DialogueSegment[],
): Promise<Buffer[]> {
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  const buffers: Buffer[] = [];
  const sampled = segments.slice(0, 6);

  for (let i = 0; i < sampled.length; i++) {
    const seg = sampled[i];
    const midSec = Math.max(0.1, (seg.startSec + seg.endSec) / 2);
    const framePath = path.join(outDir, `lipsync_${i}.jpg`);
    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-ss',
        midSec.toFixed(2),
        '-i',
        videoPath,
        '-frames:v',
        '1',
        '-vf',
        'scale=640:-2',
        '-q:v',
        '4',
        framePath,
      ]);
      if (fs.existsSync(framePath)) {
        buffers.push(fs.readFileSync(framePath));
      }
    } catch {
      // skip frame if seek fails
    }
  }
  return buffers;
}

/**
 * Applies character speed, pitch, and Lip-Sync tempo/micro-pause adjustments safely via ffmpeg.
 */
export async function processCharacterAudio(params: {
  inputWavPath: string;
  outputWavPath: string;
  speed: number;
  pitch: number;
  maxTargetDurationSec?: number;
  lipSyncTempo?: number;
  leadingPauseMs?: number;
  trailingPauseMs?: number;
}): Promise<number> {
  const {
    inputWavPath,
    outputWavPath,
    speed,
    pitch,
    maxTargetDurationSec,
    lipSyncTempo = 1,
    leadingPauseMs = 0,
    trailingPauseMs = 0,
  } = params;
  const rawDur = await getAudioDuration(inputWavPath);

  const clampedPitch = Math.min(1.25, Math.max(0.8, pitch || 1));
  let clampedSpeed = Math.min(1.45, Math.max(0.75, (speed || 1) * (lipSyncTempo || 1)));

  // If the dubbed line runs well past its slot before the next speaker, gently speed it up to stay synced
  if (maxTargetDurationSec && maxTargetDurationSec > 0.7 && rawDur > 0) {
    const predictedDur = rawDur / clampedSpeed;
    if (predictedDur > maxTargetDurationSec * 1.15) {
      const neededSpeed = predictedDur / (maxTargetDurationSec * 1.04);
      clampedSpeed = Math.min(1.48, clampedSpeed * neededSpeed);
    }
  }

  // Compensate atempo when asetrate shifts speed along with pitch
  const compensatedTempo = clampedSpeed / clampedPitch;
  const tempoFilters: string[] = [];
  let remaining = compensatedTempo;
  while (remaining > 2.0) {
    tempoFilters.push('atempo=2.0');
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    tempoFilters.push('atempo=0.5');
    remaining /= 0.5;
  }
  tempoFilters.push(`atempo=${remaining.toFixed(4)}`);

  const filterSteps = [
    `asetrate=${Math.round(24000 * clampedPitch)}`,
    'aresample=24000',
    ...tempoFilters,
  ];

  if (leadingPauseMs > 0) {
    const padMs = Math.min(600, Math.round(leadingPauseMs));
    filterSteps.push(`adelay=${padMs}|${padMs}`);
  }
  if (trailingPauseMs > 0) {
    const padSec = Math.min(0.6, trailingPauseMs / 1000);
    filterSteps.push(`apad=pad_dur=${padSec.toFixed(3)}`);
  }

  filterSteps.push('aformat=sample_fmts=s16:sample_rates=24000:channel_layouts=stereo');

  await execFileAsync('ffmpeg', [
    '-y',
    '-i',
    inputWavPath,
    '-af',
    filterSteps.join(','),
    outputWavPath,
  ]);

  return getAudioDuration(outputWavPath);
}

/**
 * Composes all dubbed dialogue segments + Lip-Sync micro-pauses + background music/SFX bed and muxes into final MP4.
 */
export async function composeDubbedMedia(params: {
  projectId: string;
  originalVideoPath: string;
  bgBedPath: string;
  hasOriginalAudio: boolean;
  keepBackgroundAudio: boolean;
  backgroundVolume: number;
  quality: VideoQuality;
  durationSeconds: number;
  lipSyncEnabled?: boolean;
  characters: CharacterProfile[];
  segments: DialogueSegment[];
  outputAudioPath: string;
  outputVideoPath: string;
}): Promise<void> {
  const {
    projectId,
    originalVideoPath,
    bgBedPath,
    hasOriginalAudio,
    keepBackgroundAudio,
    backgroundVolume,
    quality,
    durationSeconds,
    lipSyncEnabled = true,
    characters,
    segments,
    outputAudioPath,
    outputVideoPath,
  } = params;

  const charMap = new Map(characters.map((c) => [c.id, c]));
  const activeSegments = segments
    .filter((s) => s.audioFilename)
    .sort((a, b) => a.startSec - b.startSec);

  const tempDir = path.join(AUDIO_CACHE_DIR, `mix_${projectId}`);
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  const inputArgs: string[] = [];
  const filterParts: string[] = [];
  const mixInputs: string[] = [];
  let inputIdx = 0;

  // Input 0: silent base track matching full video duration so output length stays exact
  inputArgs.push('-f', 'lavfi', '-i', `anullsrc=r=24000:cl=stereo:d=${Math.max(1, durationSeconds).toFixed(2)}`);
  filterParts.push(`[${inputIdx}:a]volume=1.0[base]`);
  mixInputs.push('[base]');
  inputIdx++;

  // Optional background music/SFX bed
  if (hasOriginalAudio && keepBackgroundAudio && fs.existsSync(bgBedPath)) {
    const bgVol = Math.min(1, Math.max(0.05, backgroundVolume));
    inputArgs.push('-i', bgBedPath);
    filterParts.push(`[${inputIdx}:a]volume=${bgVol.toFixed(2)}[bgbed]`);
    mixInputs.push('[bgbed]');
    inputIdx++;
  }

  // Each dubbed line placed at exact millisecond start offset + Lip-Sync micro-pause & tempo fit
  for (let i = 0; i < activeSegments.length; i++) {
    const seg = activeSegments[i];
    const nextSeg = activeSegments[i + 1];
    const rawWavPath = resolveSafePath(AUDIO_CACHE_DIR, seg.audioFilename!);
    if (!fs.existsSync(rawWavPath)) continue;

    const char = charMap.get(seg.characterId);
    const useLipSync = lipSyncEnabled && seg.lipSync?.enabled;
    const lipTempo = useLipSync ? seg.lipSync!.autoTempoMultiplier : 1;
    const leadingMs = useLipSync ? seg.lipSync!.leadingPauseMs : 0;
    const trailingMs = useLipSync ? seg.lipSync!.trailingPauseMs : 0;

    const processedPath = path.join(tempDir, `seg_${i}.wav`);
    const slotWindow = nextSeg
      ? Math.max(0.8, nextSeg.startSec - seg.startSec - leadingMs / 1000 - 0.06)
      : Math.max(0.8, seg.endSec - seg.startSec + 0.4);

    await processCharacterAudio({
      inputWavPath: rawWavPath,
      outputWavPath: processedPath,
      speed: char?.speed ?? 1,
      pitch: char?.pitch ?? 1,
      lipSyncTempo: lipTempo,
      trailingPauseMs: trailingMs,
      maxTargetDurationSec: slotWindow,
    });

    const delayMs = Math.max(0, Math.round(seg.startSec * 1000 + leadingMs));
    const label = `d${i}`;
    inputArgs.push('-i', processedPath);
    filterParts.push(`[${inputIdx}:a]adelay=${delayMs}|${delayMs},volume=1.25[${label}]`);
    mixInputs.push(`[${label}]`);
    inputIdx++;
  }

  const mixFilter = `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[outa]`;
  filterParts.push(mixFilter);

  await execFileAsync('ffmpeg', [
    '-y',
    ...inputArgs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[outa]',
    '-ar',
    '44100',
    '-ac',
    '2',
    outputAudioPath,
  ]);

  // Mux final Arabic audio with video stream
  const videoCodecArgs =
    quality === 'standard'
      ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-vf', 'scale=-2:720']
      : quality === 'ultra'
        ? ['-c:v', 'libx264', '-preset', 'fast', '-crf', '18']
        : ['-c:v', 'copy'];

  await execFileAsync('ffmpeg', [
    '-y',
    '-i',
    originalVideoPath,
    '-i',
    outputAudioPath,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    ...videoCodecArgs,
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-shortest',
    '-movflags',
    '+faststart',
    outputVideoPath,
  ]);
}

/**
 * Builds a real playable sample English cartoon MP4 from the generated illustration and Gemini TTS dialogue.
 */
export async function createSampleCartoonMp4(params: {
  imagePath: string;
  dialogueWavPath: string;
  outMp4Path: string;
}): Promise<void> {
  const { imagePath, dialogueWavPath, outMp4Path } = params;
  const dur = Math.max(6, await getAudioDuration(dialogueWavPath));

  await execFileAsync('ffmpeg', [
    '-y',
    '-loop',
    '1',
    '-i',
    imagePath,
    '-i',
    dialogueWavPath,
    '-vf',
    `scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,zoompan=z='min(zoom+0.0007,1.12)':d=${Math.ceil(dur * 25)}:s=1280x720:fps=25`,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-shortest',
    '-movflags',
    '+faststart',
    outMp4Path,
  ]);
}
