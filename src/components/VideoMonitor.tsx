import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FolderClock,
  Grid,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Smartphone,
  Upload,
} from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';
import { TimelineVfxClip } from '../types/editor';

function renderRealTimeVfxOverlays(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  activeClips: TimelineVfxClip[],
  t: number,
  vignetteStrength: number,
  tintColor?: string
) {
  const w = canvas.width;
  const h = canvas.height;

  if (tintColor) {
    ctx.fillStyle = tintColor;
    ctx.fillRect(0, 0, w, h);
  }

  for (const clip of activeClips) {
    const progress = Math.max(
      0,
      Math.min(1, (t - clip.startTime) / Math.max(0.05, clip.duration))
    );
    const envelope = Math.sin(progress * Math.PI);
    const power = clip.intensity;

    switch (clip.engine) {
      case 'rgb_glitch': {
        for (let i = 0; i < 7; i++) {
          const sy = Math.floor(
            (Math.sin(t * 43 + i * 11) * 0.5 + 0.5) * (h - 32)
          );
          const sh = Math.floor(8 + (i % 3) * 14);
          const dx = Math.sin(t * 60 + i * 7) * 26 * power;
          ctx.drawImage(canvas, 0, sy, w, sh, dx, sy, w, sh);
        }
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = `rgba(84, 104, 255, ${0.16 * power})`;
        ctx.fillRect(Math.sin(t * 50) * 10, 0, w, h);
        ctx.fillStyle = `rgba(255, 0, 90, ${0.14 * power})`;
        ctx.fillRect(-Math.sin(t * 50) * 10, 0, w, h);
        ctx.restore();
        break;
      }

      case 'strobe_flash': {
        const flashAlpha = Math.pow(1 - progress, 1.8) * 0.85 * power;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        break;
      }

      case 'film_burn': {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const bx = w * (0.15 + progress * 0.7);
        const by = h * (0.3 + Math.sin(progress * Math.PI) * 0.3);
        const burnGrad = ctx.createRadialGradient(
          bx,
          by,
          10,
          bx,
          by,
          Math.max(w, h) * 0.65
        );
        burnGrad.addColorStop(
          0,
          `rgba(255, 220, 130, ${0.85 * envelope * power})`
        );
        burnGrad.addColorStop(
          0.45,
          `rgba(255, 90, 0, ${0.65 * envelope * power})`
        );
        burnGrad.addColorStop(1, 'rgba(255, 30, 0, 0)');
        ctx.fillStyle = burnGrad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        break;
      }

      case 'vhs_tape': {
        ctx.save();
        ctx.fillStyle = `rgba(0, 0, 0, ${0.24 * power})`;
        for (let y = 0; y < h; y += 4) {
          ctx.fillRect(0, y, w, 1.5);
        }
        const trackY = (t * 160) % h;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.18 * power})`;
        ctx.fillRect(0, trackY, w, 10);
        ctx.restore();
        break;
      }

      case 'film_grain': {
        ctx.save();
        for (let i = 0; i < 150; i++) {
          const gx = (Math.sin(i * 91.7 + t * 97) * 0.5 + 0.5) * w;
          const gy = (Math.cos(i * 57.3 + t * 83) * 0.5 + 0.5) * h;
          ctx.fillStyle =
            i % 2 === 0
              ? `rgba(255,255,255,${0.12 * power})`
              : `rgba(0,0,0,${0.16 * power})`;
          ctx.fillRect(gx, gy, 2, 2);
        }
        ctx.restore();
        break;
      }

      case 'neon_halide': {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const aura = ctx.createRadialGradient(
          w * 0.5,
          h * 0.5,
          w * 0.1,
          w * 0.5,
          h * 0.5,
          w * 0.58
        );
        aura.addColorStop(0, 'rgba(84, 104, 255, 0)');
        aura.addColorStop(0.7, `rgba(84, 104, 255, ${0.2 * power})`);
        aura.addColorStop(1, `rgba(0, 240, 255, ${0.32 * power})`);
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        break;
      }

      case 'thermal_infra': {
        ctx.save();
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = `rgba(255, 50, 160, ${0.58 * power * envelope})`;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        break;
      }

      case 'motion_shutter': {
        ctx.save();
        ctx.globalAlpha = 0.28 * power;
        ctx.drawImage(canvas, -14, -6, w + 28, h + 12);
        ctx.restore();
        break;
      }

      case 'nano_bana_vfx': {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        if (clip.nanoStyle === 'fire_embers') {
          const glow = ctx.createLinearGradient(0, h, 0, h * 0.35);
          glow.addColorStop(0, `rgba(255, 85, 0, ${0.55 * power})`);
          glow.addColorStop(1, 'rgba(255, 85, 0, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(0, 0, w, h);

          for (let i = 0; i < 26; i++) {
            const ex = (Math.sin(i * 14.2 + t * 1.8) * 0.5 + 0.5) * w;
            const ey = h - ((t * 190 + i * 28) % h);
            ctx.fillStyle = i % 2 === 0 ? '#FFAA00' : '#FF4400';
            ctx.beginPath();
            ctx.arc(ex, ey, 2 + (i % 4), 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (clip.nanoStyle === 'liquid_chrome') {
          for (let r = 0; r < 4; r++) {
            ctx.strokeStyle = `rgba(226, 232, 240, ${0.42 * power})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(
              w * 0.5,
              h * 0.5,
              w * (0.14 + r * 0.08 + Math.sin(t * 4 + r) * 0.02),
              h * (0.1 + r * 0.07 + Math.cos(t * 3 + r) * 0.02),
              t * 0.8 + r,
              0,
              Math.PI * 2
            );
            ctx.stroke();
          }
        } else if (clip.nanoStyle === 'neon_smoke') {
          for (let s = 0; s < 5; s++) {
            const sx = w * (0.2 + s * 0.15) + Math.sin(t * 2 + s) * 35;
            const sy = h * 0.55 + Math.cos(t * 1.7 + s) * 40;
            const smoke = ctx.createRadialGradient(sx, sy, 5, sx, sy, w * 0.22);
            smoke.addColorStop(0, `rgba(84, 104, 255, ${0.34 * power})`);
            smoke.addColorStop(1, 'rgba(84, 104, 255, 0)');
            ctx.fillStyle = smoke;
            ctx.fillRect(0, 0, w, h);
          }
        } else {
          ctx.strokeStyle = '#8EA2FF';
          ctx.shadowColor = '#5468FF';
          ctx.shadowBlur = 16;
          ctx.lineWidth = 2.5;
          for (let arc = 0; arc < 4; arc++) {
            ctx.beginPath();
            let lx = w * (0.22 + arc * 0.18);
            let ly = h * 0.18;
            ctx.moveTo(lx, ly);
            for (let seg = 1; seg <= 6; seg++) {
              lx += Math.sin(t * 32 + arc * 9 + seg * 5) * 28;
              ly += (h * 0.64) / 6;
              ctx.lineTo(lx, ly);
            }
            ctx.stroke();
          }
        }
        ctx.restore();
        break;
      }
    }
  }

  if (vignetteStrength > 0.05) {
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.32,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, vignetteStrength)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
}

export const VideoMonitor: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const videoSource = useEditorStore((s) => s.videoSource);
  const advances = useEditorStore((s) => s.advances);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const beforeAfterOriginal = useEditorStore((s) => s.beforeAfterOriginal);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);

  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const togglePlay = useEditorStore((s) => s.togglePlay);
  const setBeforeAfterOriginal = useEditorStore((s) => s.setBeforeAfterOriginal);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const importUserVideo = useEditorStore((s) => s.importUserVideo);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const setToolLauncherOpen = useEditorStore((s) => s.setToolLauncherOpen);
  const setAdvancesOpen = useEditorStore((s) => s.setAdvancesOpen);

  useEffect(() => {
    if (videoSource?.url) {
      const vid = document.createElement('video');
      vid.src = videoSource.url;
      vid.crossOrigin = 'anonymous';
      vid.playsInline = true;
      vid.loop = true;
      vid.muted = false;
      videoElRef.current = vid;
      if (isPlaying) {
        vid.play().catch(() => {
          vid.muted = true;
          vid.play().catch(() => undefined);
        });
      }
      return () => {
        vid.pause();
        videoElRef.current = null;
      };
    } else {
      videoElRef.current = null;
    }
  }, [videoSource]);

  useEffect(() => {
    const vid = videoElRef.current;
    if (!vid) return;
    if (isPlaying) {
      vid.play().catch(() => undefined);
    } else {
      vid.pause();
    }
  }, [isPlaying]);

  useEffect(() => {
    const vid = videoElRef.current;
    if (!vid) return;
    if (Math.abs(vid.currentTime - currentTime) > 0.35) {
      vid.currentTime = currentTime;
    }
  }, [currentTime]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay]);

  useEffect(() => {
    let rafId: number;

    const tick = () => {
      const state = useEditorStore.getState();
      const vid = videoElRef.current;
      let displayTime = state.currentTime;

      if (state.videoSource && vid) {
        if (state.isPlaying) {
          let speedFactor = 1.0;
          if (state.speedRampEnabled && !state.beforeAfterOriginal && state.audioTrack) {
            const nearDrop = state.audioTrack.beats.some(
              (b) => b.strength === 'drop' && Math.abs(b.time - displayTime) < 0.18
            );
            speedFactor = nearDrop ? 1.55 : 0.94;
          }
          vid.playbackRate = speedFactor;
          displayTime = vid.currentTime;
          if (displayTime >= state.videoSource.duration) {
            vid.currentTime = 0;
            displayTime = 0;
          }
          state.setCurrentTime(displayTime);
        }

        const canvas = canvasRef.current;
        if (canvas && vid.readyState >= 2) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const w = canvas.width;
            const h = canvas.height;
            ctx.clearRect(0, 0, w, h);

            const activeClips = state.beforeAfterOriginal
              ? []
              : state.vfxClips.filter(
                  (c) =>
                    displayTime >= c.startTime &&
                    displayTime <= c.startTime + c.duration
                );

            ctx.save();

            if (!state.beforeAfterOriginal) {
              let zoom = 1;
              let offsetX = 0;
              let offsetY = 0;

              for (const clip of activeClips) {
                const p =
                  (displayTime - clip.startTime) / Math.max(0.05, clip.duration);
                if (clip.engine === 'punch_zoom') {
                  zoom += Math.sin(p * Math.PI) * 0.24 * clip.intensity;
                } else if (clip.engine === 'shake_impact') {
                  const damp = 1 - p;
                  offsetX += Math.sin(displayTime * 75) * 16 * clip.intensity * damp;
                  offsetY += Math.cos(displayTime * 68) * 12 * clip.intensity * damp;
                  zoom += 0.05 * clip.intensity;
                } else if (clip.engine === 'whip_pan') {
                  offsetX += Math.sin(p * Math.PI) * (w * 0.22) * clip.intensity;
                }
              }

              if (zoom !== 1 || offsetX !== 0 || offsetY !== 0) {
                ctx.translate(w * 0.5 + offsetX, h * 0.5 + offsetY);
                ctx.scale(zoom, zoom);
                ctx.translate(-w * 0.5, -h * 0.5);
              }

              const g = state.colorGrade;
              ctx.filter = `contrast(${g.contrast}) saturate(${g.saturation}) brightness(${g.brightness}) hue-rotate(${g.hueRotate}deg)`;
            } else {
              ctx.filter = 'none';
            }

            const vw = vid.videoWidth || w;
            const vh = vid.videoHeight || h;
            const targetRatio = w / h;
            const sourceRatio = vw / vh;

            let sx = 0;
            let sy = 0;
            let sw = vw;
            let sh = vh;

            if (sourceRatio > targetRatio) {
              sw = vh * targetRatio;
              sx = (vw - sw) * 0.5;
            } else {
              sh = vw / targetRatio;
              sy = (vh - sh) * 0.5;
            }
            ctx.drawImage(vid, sx, sy, sw, sh, 0, 0, w, h);

            ctx.restore();

            if (!state.beforeAfterOriginal) {
              renderRealTimeVfxOverlays(
                ctx,
                canvas,
                activeClips,
                displayTime,
                state.colorGrade.vignette,
                state.colorGrade.tintColor
              );
            }
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (
      file &&
      (file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name))
    ) {
      importUserVideo(file);
    }
  };

  const canvasWidth = aspectRatio === '16:9' ? 896 : 405;
  const canvasHeight = aspectRatio === '16:9' ? 504 : 720;

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDraggingFile(true);
        }
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={handleDrop}
      className="flex-1 flex flex-col min-h-0 bg-ac-bg relative select-none"
    >
      {/* Sous-barre d'outils de la page Montage (style ArtCraft) */}
      <div className="h-10 px-4 bg-ac-topbar/70 border-b border-ac-line flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-ac-muted truncate max-w-[200px]">
            {videoSource ? videoSource.name : 'Aucun média sur cette page'}
          </span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-6 px-2 ac-btn text-[11px]"
          >
            {videoSource ? 'Remplacer' : 'Importer MP4/MOV'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mp4,.mov"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importUserVideo(f);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>

        {/* Segments joints Original / Stylisé */}
        <div className="flex items-center border border-ac-line-nav bg-ac-sunken rounded-[2px] h-7">
          <button
            type="button"
            disabled={!videoSource}
            onClick={() => setBeforeAfterOriginal(true)}
            className={`relative h-full px-3 text-[11px] border-r border-ac-line-nav transition disabled:opacity-40 ${
              beforeAfterOriginal
                ? 'bg-ac-selected text-ac-ink font-medium'
                : 'text-ac-muted hover:text-ac-ink'
            }`}
          >
            Original
            {beforeAfterOriginal && videoSource && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-ac-accent" />
            )}
          </button>
          <button
            type="button"
            disabled={!videoSource}
            onClick={() => setBeforeAfterOriginal(false)}
            className={`relative h-full px-3 text-[11px] transition disabled:opacity-40 ${
              !beforeAfterOriginal
                ? 'bg-ac-selected text-ac-ink font-medium'
                : 'text-ac-muted hover:text-ac-ink'
            }`}
          >
            Stylisé
            {!beforeAfterOriginal && videoSource && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-ac-accent" />
            )}
          </button>
        </div>

        {/* Format 16:9 / 9:16 + Exporter */}
        <div className="flex items-center gap-2">
          <div className="flex items-center border border-ac-line-nav bg-ac-sunken rounded-[2px] h-7">
            <button
              type="button"
              onClick={() => setAspectRatio('16:9')}
              className={`relative h-full flex items-center gap-1 px-2.5 text-[11px] border-r border-ac-line-nav transition ${
                aspectRatio === '16:9'
                  ? 'bg-ac-selected text-ac-ink font-medium'
                  : 'text-ac-muted hover:text-ac-ink'
              }`}
            >
              <Monitor className="w-3 h-3" />
              <span>16:9</span>
              {aspectRatio === '16:9' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-ac-accent" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setAspectRatio('9:16')}
              className={`relative h-full flex items-center gap-1 px-2.5 text-[11px] transition ${
                aspectRatio === '9:16'
                  ? 'bg-ac-selected text-ac-ink font-medium'
                  : 'text-ac-muted hover:text-ac-ink'
              }`}
            >
              <Smartphone className="w-3 h-3" />
              <span>9:16</span>
              {aspectRatio === '9:16' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-ac-accent" />
              )}
            </button>
          </div>

          <button
            type="button"
            disabled={!videoSource}
            onClick={() => setExportModalOpen(true)}
            className="h-7 px-3 ac-btn-primary disabled:opacity-40 text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter</span>
          </button>
        </div>
      </div>

      {/* Zone centrale */}
      <div className="flex-1 flex items-center justify-center p-6 min-h-0 relative">
        {videoSource ? (
          <div
            className={`relative rounded-[2px] overflow-hidden bg-black border border-ac-line shadow-2xl flex items-center justify-center ${
              aspectRatio === '16:9'
                ? 'w-full max-w-[720px] aspect-video max-h-full'
                : 'h-full max-h-[420px] aspect-[9/16]'
            }`}
          >
            <canvas
              id="craft-monitor-canvas"
              ref={canvasRef}
              width={canvasWidth}
              height={canvasHeight}
              onClick={togglePlay}
              className="w-full h-full object-contain cursor-pointer"
            />
          </div>
        ) : (
          <div className="w-full max-w-lg ac-card p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-ac-ink">
                Démarrer sur cette page
              </h3>
              <p className="text-xs text-ac-muted">
                Toutes vos avancées sont sauvegardées automatiquement lorsque vous passez d’une page ou d’un outil à un autre.
              </p>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-8 px-4 bg-ac-bg hover:bg-ac-sunken border border-dashed border-ac-line-strong hover:border-ac-accent rounded-[2px] flex flex-col items-center justify-center gap-2 transition"
            >
              <Upload className="w-5 h-5 text-ac-accent-ink" />
              <span className="text-xs font-medium text-ac-ink">
                Importer une vidéo (MP4, MOV)
              </span>
              <span className="text-[11px] text-ac-faint">
                Glissez-déposez un fichier ici ou cliquez pour parcourir
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setToolLauncherOpen(true)}
                className="h-9 px-3 ac-btn text-xs font-medium flex items-center justify-center gap-2"
              >
                <Grid className="w-3.5 h-3.5 text-ac-accent-ink" />
                <span>Ouvrir un outil Craft</span>
              </button>

              <button
                type="button"
                onClick={() => setAdvancesOpen(true)}
                className="h-9 px-3 ac-btn text-xs font-medium flex items-center justify-center gap-2"
              >
                <FolderClock className="w-3.5 h-3.5 text-ac-accent-ink" />
                <span>Charger une avancée ({advances.length})</span>
              </button>
            </div>
          </div>
        )}

        {isDraggingFile && (
          <div className="absolute inset-4 rounded-[2px] bg-ac-bg/95 border border-dashed border-ac-accent flex flex-col items-center justify-center gap-2 z-30">
            <Upload className="w-7 h-7 text-ac-accent-ink" />
            <p className="text-xs font-medium text-ac-ink">
              Déposez votre vidéo MP4 ou MOV sur cette page
            </p>
          </div>
        )}
      </div>

      {/* Contrôles de lecture */}
      {videoSource && (
        <div className="h-10 px-4 flex items-center justify-center gap-3 shrink-0 pb-2">
          <button
            type="button"
            onClick={() => setCurrentTime(0)}
            title="Revenir au début"
            className="h-7 w-7 ac-btn flex items-center justify-center"
          >
            <RotateCcw className="w-3.5 h-3.5 text-ac-muted" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Lecture'}
            className="h-7 px-4 ac-btn-primary flex items-center justify-center gap-1.5 text-xs font-medium"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-white" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-white" />
            )}
          </button>

          <span className="font-mono text-xs text-ac-muted w-24 text-center">
            {currentTime.toFixed(1)}s <span className="text-ac-faint">/</span>{' '}
            {videoSource.duration.toFixed(0)}s
          </span>
        </div>
      )}
    </div>
  );
};
