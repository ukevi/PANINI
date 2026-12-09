import { GoogleGenAI, Type } from '@google/genai';
import {
  ArabicDialect,
  CharacterProfile,
  DIALECT_OPTIONS,
  DialogueSegment,
  LipSyncSegmentMetrics,
  MouthWindow,
  PresetVoice,
} from '../src/types/paninia.js';

const USER_AGENT_HEADERS = {
  'User-Agent': 'aistudio-build',
};

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') {
    throw new Error('لم يتم العثور على مفتاح GEMINI_API_KEY في إعدادات الخادم (Settings > Secrets).');
  }
  return key;
}

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: USER_AGENT_HEADERS },
});

export const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: USER_AGENT_HEADERS },
});

export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: USER_AGENT_HEADERS },
});

export const ANALYSIS_MODEL = 'gemini-4-hydrogen';
export const TTS_MODEL = 'gemini-3.8-flash-tts';
export const TTS_LITE_MODEL = 'gemini-3.8-flash-lite-tts';
export const LIVE_TRANSLATE_MODEL = 'gemini-4-live-translate';

const CURATED_VOICES: PresetVoice[] = [
  {
    id: 'Puck',
    displayName: 'باك — شاب كرتوني مرح',
    description: 'صوت شبابي حيوي ومليء بالطاقة مناسب للأبطال والمغامرين',
    gender: 'cartoon',
    accent: 'Expressive',
    pitch: 'medium-high',
    categoryLabel: 'كرتوني / بطل',
  },
  {
    id: 'Kore',
    displayName: 'كوري — فتاة حيوية',
    description: 'صوت نسائي واضح ودافئ مناسب للشخصيات النسائية والبطلات',
    gender: 'female',
    accent: 'Warm',
    pitch: 'medium-high',
    categoryLabel: 'نسائي',
  },
  {
    id: 'Fenrir',
    displayName: 'فنرير — صوت عميق وقوي',
    description: 'صوت رجالي رصين وقوي مثالي للقادة والأشرار الظرفاء',
    gender: 'male',
    accent: 'Deep',
    pitch: 'low',
    categoryLabel: 'رجالي عميق',
  },
  {
    id: 'Charon',
    displayName: 'شارون — الحكيم / المخترع',
    description: 'صوت متزن ومميز مناسب للمعلمين والراوي والشخصيات الغريبة',
    gender: 'male',
    accent: 'Calm',
    pitch: 'medium-low',
    categoryLabel: 'رجالي متزن',
  },
  {
    id: 'Zephyr',
    displayName: 'زفير — ناعم ومشرق',
    description: 'صوت خفيف ولطيف مناسب للشخصيات اللطيفة والصغيرة',
    gender: 'female',
    accent: 'Bright',
    pitch: 'high',
    categoryLabel: 'نسائي / طفولي',
  },
  {
    id: 'Aoede',
    displayName: 'أويدي — معبّر ودرامي',
    description: 'صوت أنثوي دافئ بقدرة تعبيرية عالية للمشاهد العاطفية',
    gender: 'female',
    accent: 'Melodic',
    pitch: 'medium',
    categoryLabel: 'نسائي درامي',
  },
  {
    id: 'Orus',
    displayName: 'أورس — حازم وقيادي',
    description: 'صوت رجالي واثق وحاد يناسب الأبطال الجادين والمنافسين',
    gender: 'male',
    accent: 'Confident',
    pitch: 'medium',
    categoryLabel: 'رجالي حازم',
  },
  {
    id: 'Leda',
    displayName: 'ليدا — طفولي / كرتوني',
    description: 'صوت خفيف ومبهج مناسب للأصدقاء الظرفاء والشخصيات الكرتونية الصغيرة',
    gender: 'cartoon',
    accent: 'Playful',
    pitch: 'high',
    categoryLabel: 'كرتوني خفيف',
  },
];

export async function listAvailableVoices(): Promise<PresetVoice[]> {
  try {
    getApiKey();
    const res = await liveAi.voices.list({
      type: ['prebuilt'],
      page_size: 40,
    });
    const apiVoices = res.voices ?? [];
    if (apiVoices.length === 0) return CURATED_VOICES;

    const curatedMap = new Map(CURATED_VOICES.map((v) => [v.id.toLowerCase(), v]));
    const merged: PresetVoice[] = [...CURATED_VOICES];

    for (const v of apiVoices) {
      const id = v.id || '';
      if (!id || curatedMap.has(id.toLowerCase())) continue;
      const gRaw = (v.gender || '').toLowerCase();
      const gender: 'male' | 'female' | 'cartoon' =
        gRaw.includes('female') ? 'female' : gRaw.includes('male') ? 'male' : 'cartoon';
      merged.push({
        id,
        displayName: v.display_name || id,
        description: v.description || 'صوت اصطناعي مرخص من استوديو Gemini',
        gender,
        accent: v.accent || 'Neutral',
        pitch: v.pitch || 'medium',
        categoryLabel: gender === 'female' ? 'نسائي' : gender === 'male' ? 'رجالي' : 'كرتوني',
      });
      if (merged.length >= 20) break;
    }
    return merged;
  } catch {
    return CURATED_VOICES;
  }
}

const CHARACTER_COLORS = ['#7C3AED', '#EA580C', '#0D9488', '#DB2777', '#2563EB', '#D97706'];

export interface AnalyzedCartoonResult {
  sourceLanguage: string;
  characters: CharacterProfile[];
  segments: DialogueSegment[];
}

export async function analyzeCartoonMedia(params: {
  mp3Buffer: Buffer | null;
  keyframeBuffers: Buffer[];
  durationSeconds: number;
}): Promise<AnalyzedCartoonResult> {
  getApiKey();
  const { mp3Buffer, keyframeBuffers, durationSeconds } = params;

  if (!mp3Buffer || mp3Buffer.length === 0) {
    throw new Error('الفيديو المرفوع لا يحتوي على مسار صوتي منطوق يمكن تحليله ودبلجته.');
  }

  const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
  parts.push({
    inlineData: {
      mimeType: 'audio/mp3',
      data: mp3Buffer.toString('base64'),
    },
  });

  for (const kf of keyframeBuffers.slice(0, 4)) {
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: kf.toString('base64'),
      },
    });
  }

  parts.push({
    text: `Analyze this cartoon clip (total duration ${durationSeconds.toFixed(1)} seconds).
1. Identify the primary spoken language (e.g. "English", "Japanese", "French", "Spanish").
2. Identify each distinct speaking character based on vocal timbre and the visual cartoon frames. Assign short IDs like "char_1", "char_2", etc., give a natural Arabic character label (e.g. "البطل الشاب", "البومة الحكيمة", "المخترع الظريف"), detect gender ("male", "female", or "cartoon"), describe traits in Arabic, and suggest a concise English acting style prompt.
3. Transcribe every spoken dialogue line accurately in its original language with precise startSec and endSec timestamps (between 0 and ${durationSeconds.toFixed(1)}), characterId, and emotion (in Arabic, e.g. "متحمس", "مندهش", "مازح", "قلق").
Ensure segments are ordered chronologically and do not overlap.`,
  });

  const response = await ai.models.generateContent({
    model: ANALYSIS_MODEL,
    contents: { parts },
    config: {
      systemInstruction:
        'You are a senior animation dubbing director and audio diarization specialist. Return strictly accurate timestamps and transcriptions matching the actual audio.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          sourceLanguage: { type: Type.STRING },
          characters: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                name: { type: Type.STRING },
                gender: { type: Type.STRING },
                traits: { type: Type.STRING },
                stylePrompt: { type: Type.STRING },
              },
              required: ['id', 'name', 'gender', 'traits', 'stylePrompt'],
            },
          },
          segments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                characterId: { type: Type.STRING },
                startSec: { type: Type.NUMBER },
                endSec: { type: Type.NUMBER },
                originalText: { type: Type.STRING },
                emotion: { type: Type.STRING },
              },
              required: ['characterId', 'startSec', 'endSec', 'originalText', 'emotion'],
            },
          },
        },
        required: ['sourceLanguage', 'characters', 'segments'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    sourceLanguage?: string;
    characters?: Array<{
      id: string;
      name: string;
      gender: string;
      traits: string;
      stylePrompt: string;
    }>;
    segments?: Array<{
      characterId: string;
      startSec: number;
      endSec: number;
      originalText: string;
      emotion: string;
    }>;
  };

  if (!parsed.segments || parsed.segments.length === 0) {
    throw new Error('لم يتم اكتشاف حوار منطوق واضح داخل هذا الفيديو.');
  }

  const maleVoices = ['Fenrir', 'Charon', 'Orus'];
  const femaleVoices = ['Kore', 'Zephyr', 'Aoede'];
  const cartoonVoices = ['Puck', 'Leda'];

  let mIdx = 0;
  let fIdx = 0;
  let cIdx = 0;

  const characters: CharacterProfile[] = (parsed.characters ?? []).map((ch, idx) => {
    const g = ch.gender === 'female' ? 'female' : ch.gender === 'male' ? 'male' : 'cartoon';
    const voiceName =
      g === 'female'
        ? femaleVoices[fIdx++ % femaleVoices.length]
        : g === 'male'
          ? maleVoices[mIdx++ % maleVoices.length]
          : cartoonVoices[cIdx++ % cartoonVoices.length];

    return {
      id: ch.id || `char_${idx + 1}`,
      name: ch.name || `شخصية ${idx + 1}`,
      detectedTraits: ch.traits || 'شخصية كرتونية',
      voiceName,
      voiceGender: g,
      stylePrompt: ch.stylePrompt || 'Expressive animated cartoon character performance',
      speed: 1.0,
      pitch: 1.0,
      colorHex: CHARACTER_COLORS[idx % CHARACTER_COLORS.length],
    };
  });

  if (characters.length === 0) {
    characters.push({
      id: 'char_1',
      name: 'الشخصية الرئيسية',
      detectedTraits: 'الشخصية المتحدثة في المقطع',
      voiceName: 'Puck',
      voiceGender: 'cartoon',
      stylePrompt: 'Expressive cheerful cartoon character',
      speed: 1.0,
      pitch: 1.0,
      colorHex: CHARACTER_COLORS[0],
    });
  }

  const validCharIds = new Set(characters.map((c) => c.id));
  const segments: DialogueSegment[] = parsed.segments.map((seg, i) => ({
    id: `seg_${i + 1}`,
    characterId: validCharIds.has(seg.characterId) ? seg.characterId : characters[0].id,
    startSec: Math.max(0, Math.min(durationSeconds - 0.3, Number(seg.startSec) || 0)),
    endSec: Math.max(0.4, Math.min(durationSeconds, Number(seg.endSec) || 1)),
    originalText: seg.originalText.trim(),
    translatedText: '',
    emotion: seg.emotion || 'عادي',
  }));

  return {
    sourceLanguage: parsed.sourceLanguage || 'English',
    characters,
    segments,
  };
}

export async function translateSegmentsToDialect(params: {
  segments: DialogueSegment[];
  characters: CharacterProfile[];
  sourceLanguage: string;
  dialect: ArabicDialect;
}): Promise<DialogueSegment[]> {
  getApiKey();
  const { segments, characters, sourceLanguage, dialect } = params;
  const dialectInfo = DIALECT_OPTIONS.find((d) => d.id === dialect) ?? DIALECT_OPTIONS[0];

  const charNames = new Map(characters.map((c) => [c.id, `${c.name} (${c.detectedTraits})`]));

  const dialectRules: Record<ArabicDialect, string> = {
    egyptian:
      'استخدم العامية المصرية الأصيلة والطبيعية تماماً مثل أفلام ديزني المدبلجة بالمصري (مثل: يا نهار أبيض، إيه ده، بص يا سيدي، يلا بينا، متخافش، على فكرة، جامد، يا خبر). تجنب الفصحى والترجمة الحرفية نهائياً، واجعل الجمل خفيفة ومضحكة وعفوية تناسب الكرتون.',
    saudi:
      'استخدم اللهجة السعودية الطبيعية الدارجة (مثل: وش السالفة، يلا مشينا، والله كفو، يا رجال، لا تشيل هم، من جد). تجنب الترجمة الحرفية واجعل الإيقاع كرتونياً حيوياً.',
    gulf:
      'استخدم اللهجة الخليجية الدافئة والسلسة (مثل: شخبارك، ترى، يالله عاد، زين والله، الحين، ما عليك). اجعل الحوار طبيعياً ومناسباً لحركة الشفاه.',
    levantine:
      'استخدم اللهجة الشامية المحكية العفوية (مثل: شو صاير، لك يلا، عن جد، هلق، كتير حلو، ما تخاف). اجعلها نابضة بالحياة ومناسبة للكرتون.',
    msa:
      'استخدم العربية الفصحى المشرقة السلسة المناسبة لدبلجة الكرتون الكلاسيكي، بعبارات قوية وممتعة دون تكلف جامد.',
  };

  const payload = segments.map((s) => ({
    id: s.id,
    speaker: charNames.get(s.characterId) || s.characterId,
    durationSec: Number(Math.max(0.5, s.endSec - s.startSec).toFixed(2)),
    emotion: s.emotion,
    originalText: s.originalText,
  }));

  const response = await ai.models.generateContent({
    model: ANALYSIS_MODEL,
    contents: `Source Language: ${sourceLanguage}
Target Dialect: ${dialectInfo.labelAr} (${dialectInfo.labelEn})
Rules: ${dialectRules[dialect]}

Translate and culturally adapt each cartoon dialogue line below so its spoken duration fits comfortably within its durationSec window while preserving humor, emotion, and character voice:
${JSON.stringify(payload, null, 2)}`,
    config: {
      systemInstruction:
        'You are an award-winning Arabic cartoon dubbing scriptwriter and dialogue adapter. Adapt lines naturally—never translate word-for-word.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            translatedText: { type: Type.STRING },
          },
          required: ['id', 'translatedText'],
        },
      },
    },
  });

  const rows = JSON.parse((response.text ?? '[]').trim()) as Array<{
    id: string;
    translatedText: string;
  }>;
  const map = new Map(rows.map((r) => [r.id, r.translatedText]));

  return segments.map((s) => ({
    ...s,
    translatedText: map.get(s.id)?.trim() || s.originalText,
  }));
}

export async function synthesizeSegmentSpeech(params: {
  text: string;
  voiceName: string;
  stylePrompt: string;
  emotion?: string;
  dialect?: ArabicDialect;
}): Promise<Buffer> {
  getApiKey();
  const { text, voiceName, stylePrompt, emotion, dialect } = params;

  const dialectNote =
    dialect === 'egyptian'
      ? 'Speak in natural Egyptian colloquial Arabic.'
      : dialect === 'saudi'
        ? 'Speak in natural Saudi Arabic.'
        : dialect === 'gulf'
          ? 'Speak in natural Gulf Arabic.'
          : dialect === 'levantine'
            ? 'Speak in natural Levantine Arabic.'
            : 'Speak in expressive Arabic.';

  const fullStyle = `${stylePrompt}. Emotion: ${emotion || 'expressive'}. ${dialectNote} Cartoon voice acting performance.`;

  try {
    const response = await ttsAi.models.generateContent({
      model: TTS_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text,
              speechMetadata: {
                style: fullStyle,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voiceName || 'Puck' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error('لم يُرجع نموذج الصوت بيانات صوتية.');
    }
    return Buffer.from(base64Audio, 'base64');
  } catch (err) {
    // Fallback to lite TTS if flagship fails for a voice
    const response = await ttsAi.models.generateContent({
      model: TTS_LITE_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text,
              speechMetadata: { style: fullStyle },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voiceName || 'Puck' },
          },
        },
      },
    });
    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw err;
    }
    return Buffer.from(base64Audio, 'base64');
  }
}

export async function generateSampleEnglishCartoonDialogueWav(): Promise<Buffer> {
  getApiKey();
  const response = await ttsAi.models.generateContent({
    model: TTS_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: 'Leo: Whoa! Look at the golden clocktower across the city! If we do not hurry, the skyship will leave without us!',
            speechMetadata: {
              speaker: 'Leo',
              style: 'Excited young animated adventure boy, energetic',
            },
          },
          {
            text: 'Hoot: Calm down, Leo! My gears are warmed up and ready to fly. Hold onto your goggles, here we go!',
            speechMetadata: {
              speaker: 'Hoot',
              style: 'Quirky wise mechanical cartoon owl, playful and witty',
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: [
            {
              speaker: 'Leo',
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } },
            },
            {
              speaker: 'Hoot',
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } },
            },
          ],
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('تعذر توليد الصوت التجريبي للكرتون.');
  }
  return Buffer.from(base64Audio, 'base64');
}

export async function analyzeLipSyncForSegments(params: {
  segments: DialogueSegment[];
  frameBuffers: Buffer[];
  mp3Buffer: Buffer | null;
  durationSeconds: number;
}): Promise<Map<string, LipSyncSegmentMetrics>> {
  getApiKey();
  const { segments, frameBuffers, mp3Buffer, durationSeconds } = params;
  const resultMap = new Map<string, LipSyncSegmentMetrics>();

  if (segments.length === 0) return resultMap;

  const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
  if (mp3Buffer && mp3Buffer.length > 0) {
    parts.push({
      inlineData: {
        mimeType: 'audio/mp3',
        data: mp3Buffer.toString('base64'),
      },
    });
  }
  for (const frame of frameBuffers.slice(0, 6)) {
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: frame.toString('base64'),
      },
    });
  }

  const segSummary = segments.map((s) => ({
    id: s.id,
    startSec: s.startSec,
    endSec: s.endSec,
    originalText: s.originalText,
    translatedText: s.translatedText,
    dubbedAudioSec: s.durationAudioSec ?? null,
  }));

  parts.push({
    text: `Analyze lip-sync mouth movements and speech cadence for each cartoon dialogue segment (video duration: ${durationSeconds.toFixed(1)}s).
For each segment, estimate:
1. mouthOpenStartOffsetSec: seconds after segment startSec when the character's mouth actually begins articulating (typically 0.0 to 0.25s).
2. mouthOpenEndOffsetSec: seconds from startSec when the character's mouth finishes closing (up to endSec - startSec).
3. mouthWindows: 1 to 3 sub-intervals of mouth movement inside the segment (startOffsetSec, endOffsetSec, intensity: "low" | "medium" | "high") capturing natural speech pauses.
4. leadingPauseMs: recommended micro-pause in milliseconds (0 to 350) before Arabic voice starts so it matches mouth opening.
5. trailingPauseMs: recommended micro-pause in milliseconds (0 to 350) after voice finishes before next cut.
6. visualNotes: brief Arabic note describing mouth cadence & lip-sync fit (e.g. "حركة فم سريعة متصلة تتطلب تسريعاً طفيفاً").

Segments:
${JSON.stringify(segSummary, null, 2)}`,
  });

  const response = await ai.models.generateContent({
    model: ANALYSIS_MODEL,
    contents: { parts },
    config: {
      systemInstruction:
        'You are an animation lip-sync timing engineer. Provide realistic frame-accurate mouth articulation offsets and micro-pause timings.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            mouthOpenStartOffsetSec: { type: Type.NUMBER },
            mouthOpenEndOffsetSec: { type: Type.NUMBER },
            leadingPauseMs: { type: Type.NUMBER },
            trailingPauseMs: { type: Type.NUMBER },
            visualNotes: { type: Type.STRING },
            mouthWindows: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  startOffsetSec: { type: Type.NUMBER },
                  endOffsetSec: { type: Type.NUMBER },
                  intensity: { type: Type.STRING },
                },
                required: ['startOffsetSec', 'endOffsetSec', 'intensity'],
              },
            },
          },
          required: [
            'id',
            'mouthOpenStartOffsetSec',
            'mouthOpenEndOffsetSec',
            'leadingPauseMs',
            'trailingPauseMs',
            'visualNotes',
            'mouthWindows',
          ],
        },
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '[]').trim()) as Array<{
    id: string;
    mouthOpenStartOffsetSec: number;
    mouthOpenEndOffsetSec: number;
    leadingPauseMs: number;
    trailingPauseMs: number;
    visualNotes: string;
    mouthWindows: Array<{
      startOffsetSec: number;
      endOffsetSec: number;
      intensity: string;
    }>;
  }>;

  const parsedMap = new Map(parsed.map((item) => [item.id, item]));
  const now = new Date().toISOString();

  for (const seg of segments) {
    const slotDur = Math.max(0.4, seg.endSec - seg.startSec);
    const raw = parsedMap.get(seg.id);
    const openStart = Math.max(0, Math.min(slotDur * 0.35, Number(raw?.mouthOpenStartOffsetSec ?? 0.04)));
    const openEnd = Math.max(
      openStart + 0.3,
      Math.min(slotDur, Number(raw?.mouthOpenEndOffsetSec ?? slotDur * 0.94)),
    );
    const targetMouthDur = Math.max(0.35, openEnd - openStart);
    const leadingPauseMs = Math.max(0, Math.min(450, Math.round(raw?.leadingPauseMs ?? openStart * 1000)));
    const trailingPauseMs = Math.max(0, Math.min(450, Math.round(raw?.trailingPauseMs ?? 60)));

    const audioDur = seg.durationAudioSec && seg.durationAudioSec > 0 ? seg.durationAudioSec : targetMouthDur;
    const rawRatio = audioDur / targetMouthDur;
    const autoTempoMultiplier = Number(Math.max(0.82, Math.min(1.35, rawRatio)).toFixed(2));
    const adjustedDur = audioDur / autoTempoMultiplier;
    const deltaRatio = Math.abs(adjustedDur - targetMouthDur) / Math.max(0.4, targetMouthDur);
    const lipSyncScore = Math.max(60, Math.min(99, Math.round((1 - deltaRatio * 0.65) * 100)));

    const mouthWindows: MouthWindow[] =
      raw?.mouthWindows && raw.mouthWindows.length > 0
        ? raw.mouthWindows.map((w) => ({
            startOffsetSec: Math.max(0, Math.min(slotDur, Number(w.startOffsetSec) || 0)),
            endOffsetSec: Math.max(0.1, Math.min(slotDur, Number(w.endOffsetSec) || slotDur)),
            intensity:
              w.intensity === 'high' || w.intensity === 'low' ? w.intensity : 'medium',
          }))
        : [{ startOffsetSec: openStart, endOffsetSec: openEnd, intensity: 'medium' }];

    resultMap.set(seg.id, {
      enabled: true,
      mouthOpenStartOffsetSec: Number(openStart.toFixed(2)),
      mouthOpenEndOffsetSec: Number(openEnd.toFixed(2)),
      mouthWindows,
      leadingPauseMs,
      trailingPauseMs,
      autoTempoMultiplier,
      lipSyncScore,
      visualNotes: raw?.visualNotes || 'مزامنة تلقائية لحركة الشفاه مع توقيت الجملة.',
      analyzedAt: now,
    });
  }

  return resultMap;
}
