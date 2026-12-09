import React, { useEffect, useRef, useState } from 'react';
import {
  Captions,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CharacterProfile, DialogueSegment } from '../types/paninia';
import { formatTimecode } from '../utils/audio';

interface VideoPlayerProps {
  originalVideoUrl: string;
  dubbedVideoUrl?: string;
  posterUrl?: string;
  segments: DialogueSegment[];
  characters: CharacterProfile[];
  seekToSec?: number | null;
  onTimeUpdate?: (sec: number) => void;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  originalVideoUrl,
  dubbedVideoUrl,
  posterUrl,
  segments,
  characters,
  seekToSec,
  onTimeUpdate,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [audioTrack, setAudioTrack] = useState<'dubbed' | 'original'>(
    dubbedVideoUrl ? 'dubbed' : 'original',
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [subtitleLang, setSubtitleLang] = useState<'ar' | 'orig'>('ar');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const activeSrc =
    audioTrack === 'dubbed' && dubbedVideoUrl ? dubbedVideoUrl : originalVideoUrl;

  useEffect(() => {
    if (dubbedVideoUrl) {
      setAudioTrack('dubbed');
    } else {
      setAudioTrack('original');
    }
  }, [dubbedVideoUrl]);

  // Preserve exact timestamp when switching between dubbed & original video streams
  const handleSwitchTrack = (nextTrack: 'dubbed' | 'original') => {
    if (nextTrack === 'dubbed' && !dubbedVideoUrl) return;
    if (nextTrack === audioTrack) return;
    const vid = videoRef.current;
    const savedTime = vid?.currentTime ?? currentTime;
    const wasPlaying = Boolean(vid && !vid.paused);
    setAudioTrack(nextTrack);

    requestAnimationFrame(() => {
      const nextVid = videoRef.current;
      if (!nextVid) return;
      const restore = () => {
        nextVid.currentTime = savedTime;
        if (wasPlaying) {
          void nextVid.play().catch(() => {});
        }
        nextVid.removeEventListener('loadedmetadata', restore);
      };
      if (nextVid.readyState >= 1) {
        restore();
      } else {
        nextVid.addEventListener('loadedmetadata', restore);
      }
    });
  };

  useEffect(() => {
    if (typeof seekToSec === 'number' && videoRef.current) {
      videoRef.current.currentTime = seekToSec;
      setCurrentTime(seekToSec);
    }
  }, [seekToSec]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  };

  const skip = (delta: number) => {
    const vid = videoRef.current;
    if (!vid) return;
    const next = Math.max(0, Math.min(duration || vid.duration || 0, vid.currentTime + delta));
    vid.currentTime = next;
    setCurrentTime(next);
  };

  const handleVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    setIsMuted(nextVol === 0);
    if (videoRef.current) {
      videoRef.current.volume = nextVol;
      videoRef.current.muted = nextVol === 0;
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const next = !isMuted;
    setIsMuted(next);
    videoRef.current.muted = next;
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  };

  const activeSegment = segments.find(
    (s) => currentTime >= s.startSec && currentTime <= s.endSec + 0.15,
  );
  const activeCharacter = activeSegment
    ? characters.find((c) => c.id === activeSegment.characterId)
    : undefined;

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-white shadow-sm"
    >
      {/* Video Viewport */}
      <div className="relative aspect-video w-full bg-black flex items-center justify-center">
        <video
          ref={videoRef}
          src={activeSrc}
          poster={posterUrl}
          playsInline
          onClick={togglePlay}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            setCurrentTime(t);
            onTimeUpdate?.(t);
          }}
          className="h-full w-full object-contain cursor-pointer"
        />

        {/* Optional Subtitle Overlay */}
        {showSubtitles && activeSegment && (
          <div className="pointer-events-none absolute inset-x-4 bottom-4 flex flex-col items-center">
            <div className="max-w-2xl rounded-xl bg-black/75 px-4 py-2 text-center backdrop-blur-sm">
              {activeCharacter && (
                <div className="text-[11px] font-semibold text-orange-300 mb-0.5">
                  {activeCharacter.name}
                </div>
              )}
              <p className="text-sm sm:text-base font-medium leading-relaxed text-white">
                {subtitleLang === 'ar'
                  ? activeSegment.translatedText || activeSegment.originalText
                  : activeSegment.originalText}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Controls Bar */}
      <div className="bg-slate-900/95 px-4 py-3 space-y-2.5 border-t border-slate-800">
        {/* Progress Scrubber with dialogue tick markers */}
        <div className="relative flex items-center">
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.05}
            value={currentTime}
            aria-label="شريط وقت الفيديو"
            onChange={(e) => {
              const val = Number(e.target.value);
              if (videoRef.current) videoRef.current.currentTime = val;
              setCurrentTime(val);
            }}
            className="w-full h-1.5 accent-orange-500 cursor-pointer rounded-lg bg-slate-700"
          />
        </div>

        {/* Control Actions Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Play / Skip / Timecode */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-violet-600 hover:bg-violet-500 text-white transition-colors"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => skip(-5)}
              title="تأخير 5 ثوانٍ"
              className="min-h-[40px] px-2.5 flex items-center gap-1 rounded-lg hover:bg-slate-800 text-xs text-slate-200 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="font-mono tabular-nums">5s</span>
            </button>

            <button
              type="button"
              onClick={() => skip(5)}
              title="تقديم 5 ثوانٍ"
              className="min-h-[40px] px-2.5 flex items-center gap-1 rounded-lg hover:bg-slate-800 text-xs text-slate-200 transition-colors"
            >
              <RotateCw className="w-4 h-4" />
              <span className="font-mono tabular-nums">5s</span>
            </button>

            <span className="font-mono tabular-nums text-xs text-slate-300 px-2" dir="ltr">
              {formatTimecode(currentTime)} / {formatTimecode(duration)}
            </span>
          </div>

          {/* Audio Track Switcher + Subtitles + Volume + Fullscreen */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Audio Track Selector */}
            <div
              className="flex items-center rounded-lg bg-slate-800 p-1"
              role="group"
              aria-label="اختيار المسار الصوتي"
            >
              <button
                type="button"
                disabled={!dubbedVideoUrl}
                onClick={() => handleSwitchTrack('dubbed')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  audioTrack === 'dubbed' && dubbedVideoUrl
                    ? 'bg-orange-500 text-white'
                    : 'text-slate-300 hover:text-white disabled:opacity-40'
                }`}
              >
                الصوت المدبلج
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTrack('original')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  audioTrack === 'original'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                الصوت الأصلي
              </button>
            </div>

            {/* Subtitles Toggle */}
            <div className="flex items-center rounded-lg bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setShowSubtitles((v) => !v)}
                className={`px-2.5 py-1 flex items-center gap-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  showSubtitles ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Captions className="w-3.5 h-3.5" />
                <span>الترجمة</span>
              </button>
              {showSubtitles && (
                <button
                  type="button"
                  onClick={() => setSubtitleLang((l) => (l === 'ar' ? 'orig' : 'ar'))}
                  className="px-2 py-1 text-[11px] font-medium text-orange-300 hover:text-orange-200 whitespace-nowrap"
                >
                  {subtitleLang === 'ar' ? 'عربي' : 'أصلي'}
                </button>
              )}
            </div>

            {/* Volume */}
            <div className="hidden sm:flex items-center gap-1.5 px-1">
              <button
                type="button"
                onClick={toggleMute}
                aria-label="كتم الصوت"
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-200"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-orange-400" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                aria-label="مستوى الصوت"
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="w-16 h-1 accent-violet-500 cursor-pointer"
              />
            </div>

            {/* Fullscreen */}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="ملء الشاشة"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-slate-800 text-slate-200 transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
