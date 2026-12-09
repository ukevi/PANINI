export type ArabicDialect = 'egyptian' | 'saudi' | 'gulf' | 'levantine' | 'msa';

export type DubbingStageKey =
  | 'upload'
  | 'analyze'
  | 'transcribe'
  | 'translate'
  | 'voices'
  | 'compose'
  | 'finalize';

export type ProjectStatus = 'draft' | 'processing' | 'ready' | 'exported' | 'error';

export type VideoQuality = 'standard' | 'hd' | 'ultra';

export type ProjectRole = 'owner' | 'export' | 'edit' | 'view';

export interface ProjectMember {
  id: string;
  email: string;
  name: string;
  role: ProjectRole;
  addedAt: string;
  addedBy: string;
  status: 'active' | 'invited';
}

export type ChangeActionType =
  | 'dialogue_edit'
  | 'voice_change'
  | 'lipsync_update'
  | 'segment_regen'
  | 'compose'
  | 'dialect_change'
  | 'member_added'
  | 'member_role_changed'
  | 'member_removed'
  | 'export';

export interface ProjectChangeLog {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorName: string;
  actorRole: ProjectRole;
  actionType: ChangeActionType;
  summaryAr: string;
  targetId?: string;
  previousValue?: string;
  newValue?: string;
}

export interface MouthWindow {
  startOffsetSec: number;
  endOffsetSec: number;
  intensity: 'low' | 'medium' | 'high';
}

export interface LipSyncSegmentMetrics {
  enabled: boolean;
  mouthOpenStartOffsetSec: number;
  mouthOpenEndOffsetSec: number;
  mouthWindows: MouthWindow[];
  leadingPauseMs: number;
  trailingPauseMs: number;
  autoTempoMultiplier: number; // applied on top of character speed to fit mouth window
  lipSyncScore: number; // 0..100 alignment percentage
  visualNotes: string;
  analyzedAt?: string;
}

export interface CharacterProfile {
  id: string;
  name: string;
  detectedTraits: string;
  voiceName: string;
  voiceGender: 'male' | 'female' | 'cartoon';
  stylePrompt: string;
  speed: number; // 0.75 - 1.35
  pitch: number; // 0.85 - 1.2
  colorHex: string;
}

export interface DialogueSegment {
  id: string;
  characterId: string;
  startSec: number;
  endSec: number;
  originalText: string;
  translatedText: string;
  emotion: string;
  audioUrl?: string;
  audioFilename?: string;
  durationAudioSec?: number;
  lipSync?: LipSyncSegmentMetrics;
}

export interface DubbingProject {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  status: ProjectStatus;
  currentStage: number; // 1..7
  stageKey: DubbingStageKey;
  progress: number; // 0..100
  stageMessage: string;
  errorMessage?: string;
  sourceLanguage: string;
  targetDialect: ArabicDialect;
  originalVideoUrl: string;
  originalFilename: string;
  dubbedVideoUrl?: string;
  dubbedAudioUrl?: string;
  thumbnailUrl?: string;
  durationSeconds: number;
  width: number;
  height: number;
  isSaved: boolean;
  quality: VideoQuality;
  keepBackgroundAudio: boolean;
  backgroundVolume: number; // 0..1
  lipSyncEnabled: boolean;
  ownerEmail: string;
  members: ProjectMember[];
  changeLog: ProjectChangeLog[];
  characters: CharacterProfile[];
  segments: DialogueSegment[];
}

export interface PresetVoice {
  id: string;
  displayName: string;
  description: string;
  gender: 'male' | 'female' | 'cartoon';
  accent: string;
  pitch: string;
  categoryLabel: string;
}

export interface AppSettings {
  uiLanguage: 'ar' | 'en';
  defaultDialect: ArabicDialect;
  videoQuality: VideoQuality;
  keepBackgroundAudio: boolean;
  backgroundVolume: number;
  theme: 'light' | 'dark';
  userName: string;
  userEmail: string;
  studioRole: string;
}

export interface ServerCapabilities {
  geminiConfigured: boolean;
  ffmpegAvailable: boolean;
  liveTranslateModel: string;
  ttsModel: string;
  analysisModel: string;
}

export const ROLE_LABELS: Record<ProjectRole, { labelAr: string; descriptionAr: string }> = {
  owner: {
    labelAr: 'مالك المشروع',
    descriptionAr: 'تحكم كامل، إدارة أعضاء الفريق، التعديل، التركيب، والتصدير',
  },
  export: {
    labelAr: 'تصدير وتعديل',
    descriptionAr: 'تعديل الحوار والأصوات ومزامنة الشفاه وتصدير الفيديو النهائي',
  },
  edit: {
    labelAr: 'تعديل فقط',
    descriptionAr: 'تعديل النصوص والأصوات ومزامنة الشفاه ومعاينة الاستوديو دون تصدير',
  },
  view: {
    labelAr: 'مشاهدة فقط',
    descriptionAr: 'مشاهدة الفيديو والاطلاع على الحوار وسجل التغييرات دون تعديل',
  },
};

export const DIALECT_OPTIONS: Array<{
  id: ArabicDialect;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  sampleLine: string;
}> = [
  {
    id: 'egyptian',
    labelAr: 'المصرية العامية',
    labelEn: 'Egyptian Colloquial',
    descriptionAr: 'لهجة مصرية يومية خفيفة وطبيعية مناسبة للكوميديا والمغامرات (الافتراضية)',
    sampleLine: 'يا نهار أبيض! بص يا سيدي، إحنا لو فضلنا واقفين كده المغامرة هتروح علينا!',
  },
  {
    id: 'saudi',
    labelAr: 'السعودية',
    labelEn: 'Saudi Arabic',
    descriptionAr: 'لهجة سعودية حيوية ودافئة مناسبة لشخصيات الحركة والكرتون العائلي',
    sampleLine: 'وش السالفة يا صاحبي؟ يلا مشينا قبل لا يفوتنا القطار!',
  },
  {
    id: 'gulf',
    labelAr: 'الخليجية',
    labelEn: 'Gulf Arabic',
    descriptionAr: 'لهجة خليجية سلسة ومعبّرة قريبة من الجمهور الخليجي',
    sampleLine: 'شخبارك يا بطل؟ ترى الوقت يمشي ولازم نتحرك الحين!',
  },
  {
    id: 'levantine',
    labelAr: 'الشامية',
    labelEn: 'Levantine Arabic',
    descriptionAr: 'لهجة شامية لطيفة ومرنة تمنح الحوار دفئاً وعفوية',
    sampleLine: 'شو صاير هون يا جماعة؟ يلا خلينا نلحق القصة من أولها!',
  },
  {
    id: 'msa',
    labelAr: 'العربية الفصحى',
    labelEn: 'Modern Standard Arabic',
    descriptionAr: 'فصحى مشرقة متقنة بطابع دبلجة الكرتون الكلاسيكي',
    sampleLine: 'يا إلهي! انظروا إلى تلك القلعة، لا بد أن نكتشف سرّها الآن!',
  },
];

export const DUBBING_STAGES: Array<{
  step: number;
  key: DubbingStageKey;
  titleAr: string;
  titleEn: string;
}> = [
  { step: 1, key: 'upload', titleAr: 'رفع الفيديو', titleEn: 'Upload Video' },
  { step: 2, key: 'analyze', titleAr: 'تحليل الفيديو', titleEn: 'Analyze Video' },
  { step: 3, key: 'transcribe', titleAr: 'استخراج الحوار', titleEn: 'Extract Dialogue' },
  { step: 4, key: 'translate', titleAr: 'ترجمة الحوار', titleEn: 'Translate to Dialect' },
  { step: 5, key: 'voices', titleAr: 'إنشاء الأصوات', titleEn: 'Generate AI Voices' },
  { step: 6, key: 'compose', titleAr: 'تركيب الدبلجة', titleEn: 'Compose Dubbing' },
  { step: 7, key: 'finalize', titleAr: 'تجهيز الفيديو النهائي', titleEn: 'Finalize Video' },
];
