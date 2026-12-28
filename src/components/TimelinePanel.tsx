import React, { useRef, useState } from 'react';
import { Crosshair, Magnet, Trash2, UserCheck } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';
import { TimelineVfxClip } from '../types/editor';

interface ClipDragState {
  clipId: string;
  mode: 'move' | 'trim_left' | 'trim_right';
  startX: number;
  origStart: number;
  origDuration: number;
}

export const TimelinePanel: React.FC = () => {
  const tracksContainerRef = useRef<HTMLDivElement>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [isDragOverVfx, setIsDragOverVfx] = useState(false);
  const [clipDrag, setClipDrag] = useState<ClipDragState | null>(null);

  const videoSource = useEditorStore((s) => s.videoSource);
  const sceneAnalysis = useEditorStore((s) => s.sceneAnalysis);
  const subjectMatte = useEditorStore((s) => s.subjectMatte);
  const audioTrack = useEditorStore((s) => s.audioTrack);
  const vfxClips = useEditorStore((s) => s.vfxClips);
  const aiVideoClips = useEditorStore((s) => s.aiVideoClips);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectedAiVideoId = useEditorStore((s) => s.selectedAiVideoId);
  const currentTime = useEditorStore((s) => s.currentTime);

  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setSelectedClipId = useEditorStore((s) => s.setSelectedClipId);
  const setSelectedAiVideoId = useEditorStore((s) => s.setSelectedAiVideoId);
  const addArtcraftAssetAtTime = useEditorStore((s) => s.addArtcraftAssetAtTime);
  const updateLayerTiming = useEditorStore((s) => s.updateLayerTiming);
  const updateVfxClipIntensity = useEditorStore((s) => s.updateVfxClipIntensity);
  const removeVfxClip = useEditorStore((s) => s.removeVfxClip);
  const snapClipsToBeats = useEditorStore((s) => s.snapClipsToBeats);
  const pushUndoSnapshot = useEditorStore((s) => s.pushUndoSnapshot);
  const generateRotoMatteForCurrentShot = useEditorStore((s) => s.generateRotoMatteForCurrentShot);

  const duration = Math.max(0.5, videoSource?.duration ?? 1);
  const selectedClip = vfxClips.find((c) => c.id === selectedClipId);

  const frontClips = vfxClips.filter((c) => c.depthOrder !== 'behind_subject');
  const behindClips = vfxClips.filter((c) => c.depthOrder === 'behind_subject');

  const computeTimeFromClientX = (clientX: number): number => {
    const rect = tracksContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Number((ratio * duration).toFixed(3));
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!videoSource || clipDrag) return;
    setIsScrubbing(true);
    setIsPlaying(false);
    setCurrentTime(computeTimeFromClientX(e.clientX));
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!videoSource) return;

    if (clipDrag) {
      const rect = tracksContainerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const deltaSec = ((e.clientX - clipDrag.startX) / rect.width) * duration;

      if (clipDrag.mode === 'move') {
        const nextStart = Math.max(
          0,
          Math.min(duration - clipDrag.origDuration, clipDrag.origStart + deltaSec)
        );
        updateLayerTiming(clipDrag.clipId, nextStart, clipDrag.origDuration);
      } else if (clipDrag.mode === 'trim_left') {
        const maxShift = clipDrag.origDuration - 0.25;
        const shift = Math.max(-clipDrag.origStart, Math.min(maxShift, deltaSec));
        updateLayerTiming(
          clipDrag.clipId,
          clipDrag.origStart + shift,
          clipDrag.origDuration - shift
        );
      } else if (clipDrag.mode === 'trim_right') {
        const nextDur = Math.max(
          0.25,
          Math.min(duration - clipDrag.origStart, clipDrag.origDuration + deltaSec)
        );
        updateLayerTiming(clipDrag.clipId, clipDrag.origStart, nextDur);
      }
      return;
    }

    if (isScrubbing) {
      setCurrentTime(computeTimeFromClientX(e.clientX));
    }
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (clipDrag) {
      setClipDrag(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    if (isScrubbing) {
      setIsScrubbing(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  const startClipDrag = (
    e: React.PointerEvent,
    clip: TimelineVfxClip,
    mode: ClipDragState['mode']
  ) => {
    e.stopPropagation();
    setSelectedClipId(clip.id);
    pushUndoSnapshot();
    setClipDrag({
      clipId: clip.id,
      mode,
      startX: e.clientX,
      origStart: clip.startTime,
      origDuration: clip.duration,
    });
    tracksContainerRef.current?.setPointerCapture(e.pointerId);
  };

  const renderClipBar = (clip: TimelineVfxClip) => {
    const left = (clip.startTime / duration) * 100;
    const width = Math.max(1.8, (clip.duration / duration) * 100);
    const isSelected = clip.id === selectedClipId;

    return (
      <div
        key={clip.id}
        onPointerDown={(e) => startClipDrag(e, clip, 'move')}
        style={{
          left: `${left}%`,
          width: `${Math.min(100 - left, width)}%`,
          borderLeftColor: clip.color,
        }}
        title={`${clip.name} (${clip.startTime.toFixed(2)}s – ${(clip.startTime + clip.duration).toFixed(2)}s)`}
        className={`group absolute top-1 bottom-1 rounded-[2px] border border-l-[3px] px-2 flex items-center justify-between gap-1 text-[10px] cursor-grab active:cursor-grabbing overflow-hidden transition ${
          clip.visible === false ? 'opacity-40 ' : ''
        }${
          isSelected
            ? 'bg-ac-selected border-[#5E7CE2] text-ac-ink z-10 shadow'
            : 'bg-ac-action/90 border-ac-line-action text-ac-muted hover:text-ac-ink'
        }`}
      >
        {/* Poignée trim gauche */}
        <div
          onPointerDown={(e) => startClipDrag(e, clip, 'trim_left')}
          className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/30"
        />

        <span className="truncate font-medium flex items-center gap-1">
          {clip.tracking && <Crosshair className="w-2.5 h-2.5 text-[#E5A93C] shrink-0" />}
          <span className="truncate">{clip.name}</span>
        </span>

        {/* Diamants de keyframes internes */}
        {clip.keyframes && clip.keyframes.length > 0 && (
          <div className="flex items-center gap-0.5 text-[#E5A93C] text-[8px] shrink-0">
            ◆{clip.keyframes.length}
          </div>
        )}

        {/* Poignée trim droite */}
        <div
          onPointerDown={(e) => startClipDrag(e, clip, 'trim_right')}
          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/30"
        />
      </div>
    );
  };

  const playheadPercent = videoSource
    ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
    : 0;

  return (
    <section className="h-52 bg-ac-surface border-t border-ac-line flex flex-col shrink-0 select-none">
      {/* Barre supérieure Timeline */}
      <div className="h-8 px-3.5 bg-ac-topbar border-b border-ac-line flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-ac-ink">Timeline Multipiste</span>
          {audioTrack && (
            <span className="text-ac-faint font-mono">{audioTrack.bpm} BPM</span>
          )}
          {subjectMatte ? (
            <span className="px-1.5 py-0.2 bg-[#3CC98E]/15 text-[#3CC98E] rounded-[2px] text-[10px] flex items-center gap-1">
              <UserCheck className="w-3 h-3" />
              <span>Roto Sujet actif</span>
            </span>
          ) : (
            videoSource && (
              <button
                type="button"
                onClick={() => void generateRotoMatteForCurrentShot()}
                className="text-[10px] text-ac-muted hover:text-[#3CC98E] flex items-center gap-1 transition"
              >
                <UserCheck className="w-3 h-3" />
                <span>Activer Roto Sujet</span>
              </button>
            )
          )}
        </div>

        <div className="flex items-center gap-3">
          {selectedClip && (
            <div className="flex items-center gap-2 pr-2 border-r border-ac-line">
              <span className="text-ac-ink font-medium truncate max-w-[140px]">
                {selectedClip.name}
              </span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedClip.intensity}
                onChange={(e) =>
                  updateVfxClipIntensity(selectedClip.id, Number(e.target.value))
                }
                title="Intensité du calque"
                className="w-16 accent-[#5E7CE2]"
              />
              <button
                type="button"
                onClick={() => removeVfxClip(selectedClip.id)}
                title="Supprimer ce calque"
                className="text-ac-faint hover:text-[#E05A47] transition"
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
              title="Aligner les calques sur les temps forts"
            >
              <Magnet className="w-3 h-3 text-[#5E7CE2]" />
              <span>Caler rythme</span>
            </button>
          )}
        </div>
      </div>

      {/* Corps des pistes */}
      <div className="flex-1 flex min-h-0">
        {/* En-têtes des pistes */}
        <div className="w-28 shrink-0 border-r border-ac-line bg-ac-topbar/60 flex flex-col text-[10px] text-ac-muted">
          <div className="h-6 px-2.5 flex items-center border-b border-ac-line/60 text-ac-faint">
            Plans détectés
          </div>
          <div className="flex-1 px-2.5 flex items-center border-b border-ac-line/60">
            Avant-plan VFX
          </div>
          <div className="flex-1 px-2.5 flex items-center border-b border-ac-line/60 text-[#3CC98E]/90">
            Derrière sujet
          </div>
          <div className="h-7 px-2.5 flex items-center border-b border-ac-line/60 text-[#E5A93C]">
            Plans Vidéo IA
          </div>
          <div className="h-9 px-2.5 flex items-center text-ac-faint">
            Rush & Audio
          </div>
        </div>

        {/* Zone temporelle interactive */}
        <div
          ref={tracksContainerRef}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-artcraft-id')) {
              e.preventDefault();
              setIsDragOverVfx(true);
            }
          }}
          onDragLeave={() => setIsDragOverVfx(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOverVfx(false);
            if (!videoSource) return;
            const assetId = e.dataTransfer.getData('application/x-artcraft-id');
            if (assetId) {
              addArtcraftAssetAtTime(assetId, computeTimeFromClientX(e.clientX));
            }
          }}
          className={`flex-1 relative flex flex-col bg-ac-bg overflow-hidden ${
            videoSource ? 'cursor-ew-resize' : ''
          }`}
        >
          {/* 1. Bandeau Plans / Cuts détectés */}
          <div className="h-6 border-b border-ac-line/60 relative flex items-center">
            {videoSource &&
              (sceneAnalysis?.shots || [{ id: 's1', index: 1, startTime: 0, endTime: duration }]).map(
                (shot) => {
                  const left = (shot.startTime / duration) * 100;
                  const width = ((shot.endTime - shot.startTime) / duration) * 100;
                  return (
                    <div
                      key={shot.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setCurrentTime(shot.startTime);
                      }}
                      style={{ left: `${left}%`, width: `${width}%` }}
                      className="absolute top-0 bottom-0 border-r border-ac-line px-1.5 flex items-center text-[9px] font-mono text-ac-faint hover:bg-ac-hover/50 hover:text-ac-ink cursor-pointer truncate"
                    >
                      P{shot.index}
                    </div>
                  );
                }
              )}
          </div>

          {/* 2. Piste Avant-Plan VFX */}
          <div
            className={`flex-1 border-b border-ac-line/60 relative transition ${
              isDragOverVfx ? 'bg-[#5E7CE2]/15' : ''
            }`}
          >
            {videoSource && frontClips.map(renderClipBar)}
          </div>

          {/* 3. Piste Derrière le Sujet (Rotoscopie) */}
          <div className="flex-1 border-b border-ac-line/60 relative bg-[#3CC98E]/[0.03]">
            {videoSource && behindClips.map(renderClipBar)}
          </div>

          {/* 3b. Piste Plans Vidéo IA (V2V / Morph / B-Roll) */}
          <div className="h-7 border-b border-ac-line/60 relative bg-[#E5A93C]/[0.04]">
            {videoSource &&
              aiVideoClips.map((ac) => {
                const left = (ac.startTime / duration) * 100;
                const width = Math.max(2.5, (ac.duration / duration) * 100);
                const isSel = ac.id === selectedAiVideoId;
                return (
                  <div
                    key={ac.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedAiVideoId(ac.id);
                      setCurrentTime(ac.startTime);
                    }}
                    style={{ left: `${left}%`, width: `${Math.min(100 - left, width)}%` }}
                    title={`${ac.name} (${ac.modelUsed})`}
                    className={`absolute top-1 bottom-1 rounded-[2px] border border-l-[3px] border-l-[#E5A93C] px-2 flex items-center justify-between text-[10px] cursor-pointer overflow-hidden ${
                      !ac.visible ? 'opacity-40 ' : ''
                    }${
                      isSel
                        ? 'bg-[#E5A93C]/20 border-[#E5A93C] text-ac-ink'
                        : 'bg-ac-action border-ac-line-action text-[#E5A93C]'
                    }`}
                  >
                    <span className="truncate font-medium">AI · {ac.name}</span>
                  </div>
                );
              })}
          </div>

          {/* 4. Piste Rush & Forme d'onde Audio */}
          <div className="h-9 relative px-1 flex items-end pb-1 gap-[2px]">
            {videoSource &&
              (audioTrack?.waveform || []).map((bar, idx) => (
                <div
                  key={idx}
                  style={{ height: `${Math.max(14, bar * 90)}%` }}
                  className="flex-1 bg-[#5E7CE2]/25 rounded-t-[1px]"
                />
              ))}

            {videoSource &&
              (audioTrack?.beats || [])
                .filter((b) => b.strength === 'drop')
                .map((beat) => (
                  <div
                    key={beat.id}
                    style={{ left: `${(beat.time / duration) * 100}%` }}
                    title={`Drop · ${beat.time.toFixed(2)}s`}
                    className="absolute bottom-0 top-1 w-px bg-[#E5A93C]/55 pointer-events-none"
                  />
                ))}
          </div>

          {/* Tête de lecture */}
          {videoSource && (
            <div
              style={{ left: `${playheadPercent}%` }}
              className="absolute top-0 bottom-0 w-px bg-white z-30 pointer-events-none"
            >
              <div className="w-2.5 h-2.5 -ml-[4.5px] bg-white rotate-45 -mt-1" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
