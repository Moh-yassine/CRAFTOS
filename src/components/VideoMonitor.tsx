import React, { useEffect, useRef, useState } from 'react';
import {
  Columns2,
  Crosshair,
  Eye,
  Monitor,
  Move,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Smartphone,
  Upload,
  UserCheck,
} from 'lucide-react';
import {
  evaluateLayerTransformAtTime,
  WebGL2StudioCompositor,
} from '../services/webglCompositor';
import { useEditorStore } from '../store/useEditorStore';

function formatSmpte(timeSec: number, fps: number): string {
  const safe = Math.max(0, timeSec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frame = Math.floor((safe - Math.floor(safe)) * fps);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frame).padStart(2, '0')}`;
}

export const VideoMonitor: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportBoxRef = useRef<HTMLDivElement>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const matteVideoElRef = useRef<HTMLVideoElement | null>(null);
  const aiVideoElRef = useRef<HTMLVideoElement | null>(null);
  const loadedAiVideoUrlRef = useRef<string>('');
  const compositorRef = useRef<WebGL2StudioCompositor | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [dragMode, setDragMode] = useState<
    null | 'move' | 'scale_rotate' | 'secondary' | 'split_ab'
  >(null);

  const videoSource = useEditorStore((s) => s.videoSource);
  const subjectMatte = useEditorStore((s) => s.subjectMatte);
  const vfxClips = useEditorStore((s) => s.vfxClips);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const monitorViewMode = useEditorStore((s) => s.monitorViewMode);
  const splitAbPosition = useEditorStore((s) => s.splitAbPosition);
  const monitorToolMode = useEditorStore((s) => s.monitorToolMode);
  const showGizmos = useEditorStore((s) => s.showGizmos);

  const stepFrame = useEditorStore((s) => s.stepFrame);
  const togglePlay = useEditorStore((s) => s.togglePlay);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const setMonitorViewMode = useEditorStore((s) => s.setMonitorViewMode);
  const setSplitAbPosition = useEditorStore((s) => s.setSplitAbPosition);
  const setShowGizmos = useEditorStore((s) => s.setShowGizmos);
  const importUserVideo = useEditorStore((s) => s.importUserVideo);
  const pushUndoSnapshot = useEditorStore((s) => s.pushUndoSnapshot);
  const updateLayerTransform = useEditorStore((s) => s.updateLayerTransform);
  const updateLayerMeta = useEditorStore((s) => s.updateLayerMeta);
  const trackLayerAtPoint = useEditorStore((s) => s.trackLayerAtPoint);
  const removeVfxClip = useEditorStore((s) => s.removeVfxClip);

  // Keyboard shortcuts (Space, Left/Right frame step, Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepFrame(e.shiftKey ? -10 : -1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepFrame(e.shiftKey ? 10 : 1);
      } else if ((e.key === 'Backspace' || e.key === 'Delete') && selectedClipId) {
        e.preventDefault();
        removeVfxClip(selectedClipId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, stepFrame, selectedClipId, removeVfxClip]);

  // Initialize WebGL2 Compositor once canvas mounts
  useEffect(() => {
    if (!canvasRef.current) return;
    const comp = new WebGL2StudioCompositor(canvasRef.current);
    compositorRef.current = comp;
    return () => {
      comp.dispose();
      compositorRef.current = null;
    };
  }, [videoSource?.url]);

  // Sync main HTMLVideoElement
  useEffect(() => {
    const video = videoElRef.current;
    if (!video || !videoSource) return;
    video.src = videoSource.url;
    video.load();
  }, [videoSource?.url]);

  // Sync Roto Matte HTMLVideoElement
  useEffect(() => {
    const matteVid = matteVideoElRef.current;
    if (!matteVid) return;
    if (subjectMatte?.matteUrl) {
      matteVid.src = subjectMatte.matteUrl;
      matteVid.load();
    } else {
      matteVid.removeAttribute('src');
    }
  }, [subjectMatte?.matteUrl]);

  // Play / Pause control
  useEffect(() => {
    const video = videoElRef.current;
    const matteVid = matteVideoElRef.current;
    if (!video || !videoSource) return;

    if (isPlaying) {
      video.play().catch(() => setIsPlaying(false));
      if (matteVid && subjectMatte?.matteUrl) {
        matteVid.currentTime = video.currentTime;
        matteVid.play().catch(() => {});
      }
    } else {
      video.pause();
      matteVid?.pause();
    }
  }, [isPlaying, videoSource, subjectMatte?.matteUrl, setIsPlaying]);

  // Scrubbing seek sync when paused
  useEffect(() => {
    const video = videoElRef.current;
    const matteVid = matteVideoElRef.current;
    if (!video || !videoSource) return;
    if (!isPlaying && Math.abs(video.currentTime - currentTime) > 0.025) {
      video.currentTime = currentTime;
    }
    if (matteVid && subjectMatte?.matteUrl && Math.abs(matteVid.currentTime - currentTime) > 0.04) {
      matteVid.currentTime = currentTime;
    }
  }, [currentTime, isPlaying, videoSource, subjectMatte?.matteUrl]);

  // 60 FPS WebGL2 Render Loop
  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const st = useEditorStore.getState();
      const video = videoElRef.current;
      const matteVid = matteVideoElRef.current;
      const comp = compositorRef.current;

      if (video && comp && st.videoSource) {
        let t = st.currentTime;
        if (st.isPlaying && !video.paused) {
          t = video.currentTime;
          if (Math.abs(t - st.currentTime) > 0.015) {
            useEditorStore.setState({ currentTime: t });
          }
          if (matteVid && st.subjectMatte?.matteUrl && Math.abs(matteVid.currentTime - t) > 0.08) {
            matteVid.currentTime = t;
          }
        }

        // Dynamic playback speed ramp near drop beats
        if (st.speedRampEnabled && st.audioTrack) {
          const nearDrop = st.audioTrack.beats.some(
            (b) => b.strength === 'drop' && Math.abs(b.time - t) < 0.22
          );
          video.playbackRate = nearDrop ? 1.35 : 1.0;
        } else if (video.playbackRate !== 1.0) {
          video.playbackRate = 1.0;
        }

        const activeClips = st.vfxClips.filter(
          (c) => c.visible !== false && t >= c.startTime && t <= c.startTime + c.duration
        );

        // Synchronize active AI Video Segment clip (<video> element) with timeline playhead
        const activeAiClip =
          st.aiVideoClips.find(
            (ac) => ac.visible && t >= ac.startTime && t <= ac.startTime + ac.duration
          ) || null;
        const aiVid = aiVideoElRef.current;
        if (aiVid && activeAiClip) {
          if (loadedAiVideoUrlRef.current !== activeAiClip.localVideoUrl) {
            loadedAiVideoUrlRef.current = activeAiClip.localVideoUrl;
            aiVid.src = activeAiClip.localVideoUrl;
            aiVid.load();
          }
          const localTime = Math.max(0, t - activeAiClip.startTime);
          const aiDur = Number.isFinite(aiVid.duration) && aiVid.duration > 0.1 ? aiVid.duration : activeAiClip.duration;
          const mappedTime = Math.min(aiDur - 0.02, (localTime / Math.max(0.1, activeAiClip.duration)) * aiDur);

          if (st.isPlaying) {
            if (aiVid.paused && aiVid.readyState >= 2) {
              aiVid.currentTime = Math.max(0, mappedTime);
              aiVid.play().catch(() => {});
            } else if (Math.abs(aiVid.currentTime - mappedTime) > 0.14) {
              aiVid.currentTime = Math.max(0, mappedTime);
            }
          } else {
            if (!aiVid.paused) aiVid.pause();
            if (aiVid.readyState >= 2 && Math.abs(aiVid.currentTime - mappedTime) > 0.03) {
              aiVid.currentTime = Math.max(0, mappedTime);
            }
          }
        } else if (aiVid && !aiVid.paused) {
          aiVid.pause();
        }

        comp.renderFrame({
          videoEl: video,
          matteVideoEl: matteVid,
          aiVideoEl: aiVid,
          activeAiVideoClip: activeAiClip,
          hasMatte: Boolean(st.subjectMatte),
          matteFeather: st.subjectMatte?.feather ?? 0.35,
          lightWrapStrength: st.subjectMatte?.lightWrapStrength ?? 0.55,
          activeClips,
          currentTime: t,
          colorGrade: st.colorGrade,
          speedRampEnabled: st.speedRampEnabled,
          viewMode: st.monitorViewMode,
          splitAbPosition: st.splitAbPosition,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const canvasWidth = aspectRatio === '9:16' ? 720 : 1280;
  const canvasHeight = aspectRatio === '9:16' ? 1280 : 720;
  const fps = videoSource?.fps || 30;

  const selectedClip = vfxClips.find((c) => c.id === selectedClipId) || null;
  const isSelectedClipActiveNow = Boolean(
    selectedClip &&
      selectedClip.visible !== false &&
      currentTime >= selectedClip.startTime &&
      currentTime <= selectedClip.startTime + selectedClip.duration
  );
  const selectedState = selectedClip
    ? evaluateLayerTransformAtTime(selectedClip, currentTime)
    : null;

  const clientToNormalized = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = viewportBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0.5, y: 0.5 };
    return {
      x: Math.max(0.01, Math.min(0.99, (clientX - rect.left) / rect.width)),
      y: Math.max(0.01, Math.min(0.99, (clientY - rect.top) / rect.height)),
    };
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!videoSource) return;
    const pt = clientToNormalized(e.clientX, e.clientY);

    // 1. Optical Tracking Target Picker Mode
    if (monitorToolMode === 'pick_track' && selectedClip) {
      e.preventDefault();
      e.stopPropagation();
      void trackLayerAtPoint(
        selectedClip.id,
        pt.x,
        pt.y,
        `Point (${Math.round(pt.x * 100)}%, ${Math.round(pt.y * 100)}%)`,
        currentTime
      );
      return;
    }

    // 2. Split A/B wipe drag
    if (monitorViewMode === 'split_ab' && Math.abs(pt.x - splitAbPosition) < 0.04) {
      setDragMode('split_ab');
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragMode) return;
    const pt = clientToNormalized(e.clientX, e.clientY);

    if (dragMode === 'split_ab') {
      setSplitAbPosition(pt.x);
      return;
    }

    if (!selectedClip || !selectedState) return;

    if (dragMode === 'move') {
      updateLayerTransform(selectedClip.id, { x: pt.x, y: pt.y }, false);
    } else if (dragMode === 'secondary') {
      updateLayerMeta(selectedClip.id, { secondaryAnchor: { x: pt.x, y: pt.y } });
    } else if (dragMode === 'scale_rotate') {
      const dx = pt.x - selectedState.x;
      const dy = pt.y - selectedState.y;
      const dist = Math.hypot(dx, dy);
      const nextScale = Math.max(0.2, Math.min(3.2, Number((dist / 0.14).toFixed(3))));
      const angleDeg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI + 45);
      updateLayerTransform(
        selectedClip.id,
        { scale: nextScale, rotation: angleDeg },
        false
      );
    }
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragMode) {
      setDragMode(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  return (
    <section className="flex-1 min-h-0 bg-[#0D0E10] flex flex-col select-none">
      {/* Barre d'instruments du Moniteur */}
      <div className="h-9 px-3.5 bg-ac-topbar border-b border-ac-line flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <span className="text-ac-ink font-medium">
              {formatSmpte(currentTime, fps)}
            </span>
            <span className="text-ac-faint">/</span>
            <span className="text-ac-muted">
              {formatSmpte(videoSource?.duration ?? 0, fps)}
            </span>
            {videoSource && (
              <span className="ml-1 px-1.5 py-0.2 bg-ac-sunken border border-ac-line rounded-[2px] text-[10px] text-ac-faint">
                F{String(Math.floor(currentTime * fps)).padStart(4, '0')}
              </span>
            )}
          </div>
        </div>

        {/* Modes de vue : Composite / Split Avant-Après / Alpha Roto + Gizmos */}
        <div className="flex items-center gap-2">
          <div className="flex items-center border border-ac-line-nav bg-ac-sunken rounded-[2px] h-6">
            <button
              type="button"
              onClick={() => setMonitorViewMode('composite')}
              className={`h-full px-2 text-[11px] border-r border-ac-line-nav transition ${
                monitorViewMode === 'composite'
                  ? 'bg-ac-selected text-ac-ink font-medium'
                  : 'text-ac-muted hover:text-ac-ink'
              }`}
            >
              Composite
            </button>
            <button
              type="button"
              onClick={() =>
                setMonitorViewMode(monitorViewMode === 'split_ab' ? 'composite' : 'split_ab')
              }
              title="Comparer Original vs Composite WebGL2"
              className={`h-full px-2 text-[11px] flex items-center gap-1 border-r border-ac-line-nav transition ${
                monitorViewMode === 'split_ab'
                  ? 'bg-ac-selected text-ac-ink font-medium'
                  : 'text-ac-muted hover:text-ac-ink'
              }`}
            >
              <Columns2 className="w-3 h-3" />
              <span>A/B</span>
            </button>
            <button
              type="button"
              disabled={!subjectMatte}
              onClick={() =>
                setMonitorViewMode(monitorViewMode === 'matte_xray' ? 'composite' : 'matte_xray')
              }
              title="Inspecter le masque de rotoscopie"
              className={`h-full px-2 text-[11px] flex items-center gap-1 disabled:opacity-35 transition ${
                monitorViewMode === 'matte_xray'
                  ? 'bg-[#3CC98E]/20 text-[#3CC98E] font-medium'
                  : 'text-ac-muted hover:text-ac-ink'
              }`}
            >
              <UserCheck className="w-3 h-3" />
              <span>Matte</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowGizmos(!showGizmos)}
            title="Afficher / Masquer les poignées de manipulation"
            className={`h-6 px-2 rounded-[2px] border text-[11px] flex items-center gap-1 transition ${
              showGizmos
                ? 'bg-ac-selected border-ac-line-strong text-ac-ink'
                : 'bg-ac-sunken border-ac-line text-ac-faint'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Gizmos</span>
          </button>

          <div className="flex items-center border border-ac-line-nav bg-ac-sunken rounded-[2px] h-6">
            <button
              type="button"
              onClick={() => setAspectRatio('16:9')}
              title="Format 16:9"
              className={`h-full px-2 flex items-center gap-1 text-[11px] border-r border-ac-line-nav ${
                aspectRatio === '16:9' ? 'bg-ac-selected text-ac-ink' : 'text-ac-muted'
              }`}
            >
              <Monitor className="w-3 h-3" />
              <span>16:9</span>
            </button>
            <button
              type="button"
              onClick={() => setAspectRatio('9:16')}
              title="Format 9:16"
              className={`h-full px-2 flex items-center gap-1 text-[11px] ${
                aspectRatio === '9:16' ? 'bg-ac-selected text-ac-ink' : 'text-ac-muted'
              }`}
            >
              <Smartphone className="w-3 h-3" />
              <span>9:16</span>
            </button>
          </div>
        </div>
      </div>

      {/* Zone Centrale WebGL2 + Gizmos */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFile(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void importUserVideo(f);
        }}
        className="flex-1 min-h-0 flex items-center justify-center p-4 relative overflow-hidden"
      >
        <video ref={videoElRef} playsInline preload="auto" className="hidden" onEnded={() => setIsPlaying(false)} />
        <video ref={matteVideoElRef} playsInline muted preload="auto" className="hidden" />
        <video ref={aiVideoElRef} playsInline muted preload="auto" crossOrigin="anonymous" className="hidden" />
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importUserVideo(f);
            e.target.value = '';
          }}
          className="hidden"
        />

        {!videoSource ? (
          <div
            onClick={() => fileInputRef.current?.click()}
            className={`w-full max-w-xl py-14 px-8 rounded-[2px] border border-dashed cursor-pointer flex flex-col items-center text-center gap-3 transition ${
              isDraggingFile
                ? 'border-[#5E7CE2] bg-[#5E7CE2]/10'
                : 'border-ac-line-strong bg-ac-surface/50 hover:border-ac-ink/40'
            }`}
          >
            <div className="w-11 h-11 rounded-[2px] bg-ac-sunken border border-ac-line flex items-center justify-center">
              <Upload className="w-5 h-5 text-[#5E7CE2]" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ac-ink">
                Déposez un rush vidéo (MP4, MOV) pour démarrer la session VFX
              </h2>
              <p className="text-xs text-ac-muted max-w-md leading-relaxed">
                Extraction automatique des plans FFmpeg, compréhension visuelle <strong>gpt-6-3-astra</strong>, suivi optique 60 fps OpenCV et compositing RGBA <strong>Nano Banana 3</strong>.
              </p>
            </div>
          </div>
        ) : (
          <div
            ref={viewportBoxRef}
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerUp}
            style={{
              aspectRatio: aspectRatio === '9:16' ? '9 / 16' : '16 / 9',
            }}
            className={`relative max-h-full max-w-full h-full shadow-2xl border border-ac-line-strong bg-black overflow-hidden ${
              monitorToolMode === 'pick_track' ? 'cursor-crosshair' : ''
            }`}
          >
            <canvas
              id="craft-monitor-canvas"
              ref={canvasRef}
              width={canvasWidth}
              height={canvasHeight}
              className="w-full h-full block object-contain"
            />

            {/* Bandeau d'instruction en mode Pick Track */}
            {monitorToolMode === 'pick_track' && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-[#141619]/90 border border-[#E5A93C] rounded-[2px] text-[11px] text-[#E5A93C] flex items-center gap-1.5 pointer-events-none shadow-lg">
                <Crosshair className="w-3.5 h-3.5" />
                <span>Cliquez sur l’élément de la vidéo à verrouiller à 60 fps</span>
              </div>
            )}

            {/* Barre de séparation Split A/B interactive */}
            {monitorViewMode === 'split_ab' && (
              <div
                style={{ left: `${splitAbPosition * 100}%` }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDragMode('split_ab');
                  viewportBoxRef.current?.setPointerCapture(e.pointerId);
                }}
                className="absolute top-0 bottom-0 w-0.5 bg-white/90 cursor-ew-resize z-20"
              >
                <div className="absolute top-2 -left-14 px-1.5 py-0.5 bg-black/75 text-[10px] font-mono text-white/80 rounded-[2px] pointer-events-none">
                  ORIGINAL
                </div>
                <div className="absolute top-2 left-2 px-1.5 py-0.5 bg-[#5E7CE2]/90 text-[10px] font-mono text-white rounded-[2px] pointer-events-none">
                  VFX
                </div>
              </div>
            )}

            {/* SVG Courbe de trajectoire optique + Gizmo de manipulation du calque actif */}
            {showGizmos && isSelectedClipActiveNow && selectedClip && selectedState && (
              <>
                {/* Courbe de trajectoire optique 60fps */}
                <svg className="absolute inset-0 w-full h-full pointer-events-none z-10">
                  {selectedClip.tracking && selectedClip.tracking.points.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#E5A93C"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                      opacity="0.75"
                      points={selectedClip.tracking.points
                        .filter((_, idx) => idx % 2 === 0)
                        .map((p) => {
                          const px = (p.x + (selectedClip.tracking?.offsetX || 0)) * 100;
                          const py = (p.y + (selectedClip.tracking?.offsetY || 0)) * 100;
                          return `${px}%,${py}%`;
                        })
                        .join(' ')}
                    />
                  )}
                  {selectedClip.secondaryAnchor && (
                    <line
                      x1={`${selectedState.x * 100}%`}
                      y1={`${selectedState.y * 100}%`}
                      x2={`${selectedClip.secondaryAnchor.x * 100}%`}
                      y2={`${selectedClip.secondaryAnchor.y * 100}%`}
                      stroke="#5E7CE2"
                      strokeWidth="1"
                      strokeDasharray="4 3"
                    />
                  )}
                </svg>

                {/* Poignée Centrale (Déplacement X/Y) */}
                <div
                  style={{
                    left: `${selectedState.x * 100}%`,
                    top: `${selectedState.y * 100}%`,
                  }}
                  onPointerDown={(e) => {
                    if (monitorToolMode === 'pick_track') return;
                    e.stopPropagation();
                    pushUndoSnapshot();
                    setDragMode('move');
                    viewportBoxRef.current?.setPointerCapture(e.pointerId);
                  }}
                  title={`${selectedClip.name} · Glisser pour déplacer`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-20 cursor-move group"
                >
                  <div
                    className={`w-7 h-7 rounded-full border flex items-center justify-center shadow-md transition ${
                      selectedClip.tracking
                        ? 'border-[#E5A93C] bg-[#E5A93C]/20 text-[#E5A93C]'
                        : 'border-[#5E7CE2] bg-[#5E7CE2]/20 text-white'
                    }`}
                  >
                    <Move className="w-3.5 h-3.5" />
                  </div>
                  <span className="absolute left-8 top-1/2 -translate-y-1/2 px-1.5 py-0.5 bg-[#141619]/90 border border-ac-line rounded-[2px] text-[10px] font-mono text-ac-ink whitespace-nowrap pointer-events-none">
                    {selectedClip.name}
                    {selectedClip.depthOrder === 'behind_subject' ? ' · ROTO' : ''}
                  </span>
                </div>

                {/* Poignée Échelle & Rotation */}
                <div
                  style={{
                    left: `${Math.min(0.96, Math.max(0.04, selectedState.x + 0.1 * selectedState.scale)) * 100}%`,
                    top: `${Math.min(0.96, Math.max(0.04, selectedState.y - 0.1 * selectedState.scale)) * 100}%`,
                  }}
                  onPointerDown={(e) => {
                    if (monitorToolMode === 'pick_track') return;
                    e.stopPropagation();
                    pushUndoSnapshot();
                    setDragMode('scale_rotate');
                    viewportBoxRef.current?.setPointerCapture(e.pointerId);
                  }}
                  title="Glisser pour ajuster l'échelle et la rotation"
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 bg-white border-2 border-[#5E7CE2] rounded-[2px] cursor-nwse-resize z-20 shadow"
                />

                {/* Poignée Secondaire (Direction Flux / Cible Éclair / Étiquette HUD) */}
                {(selectedClip.engine === 'webgl_lightning' ||
                  selectedClip.engine === 'webgl_neon_hud' ||
                  selectedClip.engine === 'webgl_wind_vortex' ||
                  selectedClip.engine === 'webgl_custom_glsl' ||
                  selectedClip.engine === 'nano_bana_vfx') && (
                  <div
                    style={{
                      left: `${(selectedClip.secondaryAnchor?.x ?? Math.min(0.88, selectedState.x + 0.18)) * 100}%`,
                      top: `${(selectedClip.secondaryAnchor?.y ?? Math.max(0.14, selectedState.y - 0.16)) * 100}%`,
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      pushUndoSnapshot();
                      setDragMode('secondary');
                      viewportBoxRef.current?.setPointerCapture(e.pointerId);
                    }}
                    title="Déplacer le point secondaire (cible de l'éclair / position du callout)"
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#141619] border-2 border-[#5EEAD4] cursor-move z-20 shadow"
                  />
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Transport Bas : Frame-step + Play/Pause */}
      {videoSource && (
        <div className="h-9 px-4 bg-ac-topbar border-t border-ac-line flex items-center justify-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => stepFrame(-1)}
            title="Image précédente (←)"
            className="w-7 h-7 ac-btn flex items-center justify-center text-ac-muted hover:text-ac-ink"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            title="Lecture / Pause (Espace)"
            className="w-9 h-7 ac-btn-primary flex items-center justify-center"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => stepFrame(1)}
            title="Image suivante (→)"
            className="w-7 h-7 ac-btn flex items-center justify-center text-ac-muted hover:text-ac-ink"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </section>
  );
};
