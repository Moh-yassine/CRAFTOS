import React, { useRef, useState } from 'react';
import { Magnet, Trash2 } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

export const TimelinePanel: React.FC = () => {
  const tracksContainerRef = useRef<HTMLDivElement>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [isDragOverVfx, setIsDragOverVfx] = useState(false);

  const videoSource = useEditorStore((s) => s.videoSource);
  const audioTrack = useEditorStore((s) => s.audioTrack);
  const vfxClips = useEditorStore((s) => s.vfxClips);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const currentTime = useEditorStore((s) => s.currentTime);

  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setSelectedClipId = useEditorStore((s) => s.setSelectedClipId);
  const addArtcraftAssetAtTime = useEditorStore((s) => s.addArtcraftAssetAtTime);
  const updateVfxClipIntensity = useEditorStore((s) => s.updateVfxClipIntensity);
  const removeVfxClip = useEditorStore((s) => s.removeVfxClip);
  const snapClipsToBeats = useEditorStore((s) => s.snapClipsToBeats);

  const duration = Math.max(1, videoSource?.duration ?? 1);
  const selectedClip = vfxClips.find((c) => c.id === selectedClipId);

  const computeTimeFromClientX = (clientX: number): number => {
    const rect = tracksContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Number((ratio * duration).toFixed(2));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!videoSource) return;
    setIsScrubbing(true);
    setIsPlaying(false);
    setCurrentTime(computeTimeFromClientX(e.clientX));
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing || !videoSource) return;
    setCurrentTime(computeTimeFromClientX(e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    setIsScrubbing(false);
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const handleVfxDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOverVfx(false);
    if (!videoSource) return;
    const assetId = e.dataTransfer.getData('application/x-artcraft-id');
    if (assetId) {
      const dropTime = computeTimeFromClientX(e.clientX);
      addArtcraftAssetAtTime(assetId, dropTime);
    }
  };

  const playheadPercent = videoSource
    ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
    : 0;

  return (
    <section className="h-44 bg-ac-surface border-t border-ac-line flex flex-col shrink-0 select-none">
      <div className="h-8 px-4 bg-ac-topbar border-b border-ac-line flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-4">
          <span className="font-semibold text-ac-ink">Timeline</span>
          {audioTrack && (
            <span className="text-ac-faint font-mono">{audioTrack.bpm} BPM</span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {selectedClip && (
            <div className="flex items-center gap-2 pr-2 border-r border-ac-line">
              <span className="text-ac-muted truncate max-w-[130px]">
                {selectedClip.name}
              </span>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={selectedClip.intensity}
                onChange={(e) =>
                  updateVfxClipIntensity(selectedClip.id, Number(e.target.value))
                }
                title="Intensité de l'effet"
                className="w-16 accent-[#5468FF]"
              />
              <button
                type="button"
                onClick={() => removeVfxClip(selectedClip.id)}
                title="Supprimer cet effet"
                className="text-ac-faint hover:text-[#F58F99] transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {videoSource && (
            <button
              type="button"
              onClick={snapClipsToBeats}
              className="flex items-center gap-1 text-ac-muted hover:text-ac-ink transition"
              title="Aligner les effets sur les temps forts"
            >
              <Magnet className="w-3 h-3 text-ac-accent-ink" />
              <span>Caler sur le rythme</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        <div className="w-20 shrink-0 border-r border-ac-line bg-ac-topbar/50 flex flex-col text-[11px] text-ac-faint">
          <div className="flex-1 px-3 flex items-center border-b border-ac-line/60">
            Vidéo
          </div>
          <div className="flex-1 px-3 flex items-center border-b border-ac-line/60">
            Effets
          </div>
          <div className="flex-1 px-3 flex items-center">
            Audio
          </div>
        </div>

        <div
          ref={tracksContainerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-artcraft-id')) {
              e.preventDefault();
              setIsDragOverVfx(true);
            }
          }}
          onDragLeave={() => setIsDragOverVfx(false)}
          onDrop={handleVfxDrop}
          className={`flex-1 relative flex flex-col bg-ac-bg overflow-hidden ${
            videoSource ? 'cursor-ew-resize' : ''
          }`}
        >
          {/* 1. Piste Vidéo */}
          <div className="flex-1 border-b border-ac-line/60 p-1.5 flex items-center">
            {videoSource && (
              <div className="w-full h-full rounded-[2px] bg-ac-action border border-ac-line-action px-2.5 flex items-center justify-between">
                <span className="text-[11px] text-ac-ink truncate">
                  {videoSource.name}
                </span>
                <span className="text-[10px] text-ac-faint font-mono">
                  {videoSource.duration.toFixed(1)}s
                </span>
              </div>
            )}
          </div>

          {/* 2. Piste Effets */}
          <div
            className={`flex-1 border-b border-ac-line/60 relative transition ${
              isDragOverVfx ? 'bg-ac-accent/15' : ''
            }`}
          >
            {videoSource &&
              vfxClips.map((clip) => {
                const left = (clip.startTime / duration) * 100;
                const width = Math.max(2.5, (clip.duration / duration) * 100);
                const isSelected = clip.id === selectedClipId;
                const isGlobal = clip.duration >= duration * 0.85;

                return (
                  <div
                    key={clip.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedClipId(clip.id);
                      setCurrentTime(clip.startTime + 0.05);
                    }}
                    style={{
                      left: `${left}%`,
                      width: `${Math.min(100 - left, width)}%`,
                    }}
                    className={`absolute rounded-[2px] border px-2 flex items-center cursor-pointer transition overflow-hidden ${
                      isGlobal
                        ? 'bottom-1 h-2 bg-ac-control border-ac-line-strong opacity-75'
                        : isSelected
                          ? 'top-1.5 bottom-1.5 bg-ac-accent/30 border-ac-accent-ink z-20'
                          : 'top-1.5 bottom-1.5 bg-ac-selected border-ac-line-hover z-10 hover:border-ac-accent-ink'
                    }`}
                    title={clip.name}
                  >
                    {!isGlobal && (
                      <span className="text-[10px] font-medium text-ac-ink truncate">
                        {clip.name}
                      </span>
                    )}
                  </div>
                );
              })}
          </div>

          {/* 3. Piste Audio & Marqueurs de rythme */}
          <div className="flex-1 relative px-1 flex items-center overflow-hidden">
            {audioTrack && (
              <>
                <div className="w-full h-full flex items-center justify-between gap-[3px] py-2 opacity-70 pointer-events-none">
                  {audioTrack.waveform.map((amp, idx) => {
                    const barPos = (idx / audioTrack.waveform.length) * 100;
                    const isPlayed = barPos <= playheadPercent;
                    return (
                      <div
                        key={idx}
                        style={{ height: `${Math.max(18, amp * 82)}%` }}
                        className={`flex-1 rounded-[1px] ${
                          isPlayed ? 'bg-ac-accent-ink' : 'bg-ac-line-strong'
                        }`}
                      />
                    );
                  })}
                </div>

                {audioTrack.beats
                  .filter((b) => b.strength === 'drop')
                  .map((beat) => (
                    <div
                      key={beat.id}
                      style={{ left: `${(beat.time / duration) * 100}%` }}
                      className="absolute top-1 w-1.5 h-1.5 -ml-[3px] rounded-[1px] bg-ac-accent pointer-events-none"
                    />
                  ))}
              </>
            )}
          </div>

          {/* Tête de lecture */}
          {videoSource && (
            <div
              style={{ left: `${playheadPercent}%` }}
              className="absolute top-0 bottom-0 w-px bg-ac-accent-ink z-30 pointer-events-none"
            >
              <div className="w-2 h-2 -ml-[3.5px] bg-ac-accent" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
