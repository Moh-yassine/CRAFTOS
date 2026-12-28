import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderOpen,
  Loader2,
  Monitor,
  Smartphone,
  X,
} from 'lucide-react';
import { preloadLayerImage, WebGL2StudioCompositor } from '../services/webglCompositor';
import { useEditorStore } from '../store/useEditorStore';

type ExportFormat = 'mp4_master' | 'prores_422' | 'prores_4444_alpha';

const FORMAT_OPTIONS: Array<{
  id: ExportFormat;
  label: string;
  sub: string;
}> = [
  {
    id: 'mp4_master',
    label: 'MP4 Master (H.264 High CRF 16)',
    sub: 'Qualité studio universelle + Audio AAC 256 kbps',
  },
  {
    id: 'prores_422',
    label: 'MOV Apple ProRes 422 HQ (10-bit)',
    sub: 'Master d’étalonnage post-production + Audio PCM',
  },
  {
    id: 'prores_4444_alpha',
    label: 'MOV Apple ProRes 4444 (Calques VFX Alpha)',
    sub: 'Exporte uniquement les effets sur fond transparent RGBA',
  },
];

function seekVideoToExactTime(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const clamped = Math.max(0, Math.min(Math.max(0, (video.duration || timeSec) - 0.001), timeSec));
    if (Math.abs(video.currentTime - clamped) < 0.002 && video.readyState >= 2) {
      resolve();
      return;
    }
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked);
    video.currentTime = clamped;
  });
}

function canvasToPngBuffer(canvas: HTMLCanvasElement): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Échec capture frame WebGL2'));
        return;
      }
      blob.arrayBuffer().then(resolve).catch(reject);
    }, 'image/png');
  });
}

export const ExportModal: React.FC = () => {
  const isOpen = useEditorStore((s) => s.isExportModalOpen);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const videoSource = useEditorStore((s) => s.videoSource);
  const subjectMatte = useEditorStore((s) => s.subjectMatte);
  const vfxClips = useEditorStore((s) => s.vfxClips);
  const aiVideoClips = useEditorStore((s) => s.aiVideoClips);
  const colorGrade = useEditorStore((s) => s.colorGrade);
  const speedRampEnabled = useEditorStore((s) => s.speedRampEnabled);

  const [format, setFormat] = useState<ExportFormat>('mp4_master');
  const [resolutionTier, setResolutionTier] = useState<'1080p' | '720p'>('1080p');
  const [isExporting, setIsExporting] = useState(false);
  const [frameProgress, setFrameProgress] = useState<{ current: number; total: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<{
    fileName: string;
    downloadUrl: string;
    sizeBytes: number;
  } | null>(null);

  const abortRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      abortRef.current = true;
      setIsExporting(false);
      setFrameProgress(null);
      setErrorMsg(null);
      setExportResult(null);
    }
  }, [isOpen]);

  if (!isOpen || !videoSource) return null;

  const runRealMasterExport = async () => {
    abortRef.current = false;
    setIsExporting(true);
    setErrorMsg(null);
    setExportResult(null);

    const fps = Math.min(60, Math.max(24, Math.round(videoSource.fps || 30)));
    const totalFrames = Math.max(1, Math.round(videoSource.duration * fps));

    const longSide = resolutionTier === '1080p' ? 1920 : 1280;
    const shortSide = resolutionTier === '1080p' ? 1080 : 720;
    const outW = aspectRatio === '9:16' ? shortSide : longSide;
    const outH = aspectRatio === '9:16' ? longSide : shortSide;

    const offCanvas = document.createElement('canvas');
    offCanvas.width = outW;
    offCanvas.height = outH;
    const compositor = new WebGL2StudioCompositor(offCanvas);

    const offVideo = document.createElement('video');
    offVideo.muted = true;
    offVideo.playsInline = true;
    offVideo.preload = 'auto';
    offVideo.crossOrigin = 'anonymous';
    offVideo.src = videoSource.url;

    let offMatte: HTMLVideoElement | null = null;
    if (subjectMatte?.matteUrl) {
      offMatte = document.createElement('video');
      offMatte.muted = true;
      offMatte.playsInline = true;
      offMatte.preload = 'auto';
      offMatte.crossOrigin = 'anonymous';
      offMatte.src = subjectMatte.matteUrl;
    }

    try {
      // Preload video metadata & any Nano Banana 3 RGBA overlay images
      await new Promise<void>((resolve, reject) => {
        offVideo.onloadeddata = () => resolve();
        offVideo.onerror = () => reject(new Error('Impossible de charger la vidéo source pour le rendu'));
        offVideo.load();
      });

      if (offMatte) {
        await new Promise<void>((resolve) => {
          offMatte!.onloadeddata = () => resolve();
          offMatte!.onerror = () => resolve();
          offMatte!.load();
        });
      }

      for (const clip of vfxClips) {
        if (clip.overlayImageUrl) {
          await preloadLayerImage(clip.overlayImageUrl).catch(() => {});
        }
      }

      // Preload all visible AI Video Segment <video> elements for deterministic frame export
      const aiVideoMap = new Map<string, HTMLVideoElement>();
      for (const ac of aiVideoClips) {
        if (!ac.visible) continue;
        const av = document.createElement('video');
        av.muted = true;
        av.playsInline = true;
        av.preload = 'auto';
        av.crossOrigin = 'anonymous';
        av.src = ac.localVideoUrl;
        await new Promise<void>((resolve) => {
          av.onloadeddata = () => resolve();
          av.onerror = () => resolve();
          av.load();
        });
        aiVideoMap.set(ac.id, av);
      }

      // 1. Start FFmpeg pipe session on local Mac engine
      const baseName = videoSource.name.replace(/\.[^.]+$/, '');
      const startResp = await fetch('/api/media/export/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaId: videoSource.mediaId,
          fps,
          width: outW,
          height: outH,
          format,
          baseName,
        }),
      });
      const startData = (await startResp.json()) as {
        ok?: boolean;
        sessionId?: string;
        error?: string;
      };
      if (!startResp.ok || !startData.sessionId) {
        throw new Error(startData.error || 'Impossible de démarrer FFmpeg');
      }

      const sessionId = startData.sessionId;
      setFrameProgress({ current: 0, total: totalFrames });

      // 2. Deterministic Frame-by-Frame GPU Render -> FFmpeg Pipe
      for (let f = 0; f < totalFrames; f++) {
        if (abortRef.current) {
          throw new Error('Export annulé');
        }

        const t = f / fps;
        await seekVideoToExactTime(offVideo, t);
        if (offMatte && offMatte.readyState >= 2) {
          await seekVideoToExactTime(offMatte, t);
        }

        const activeClips = vfxClips.filter(
          (c) => c.visible !== false && t >= c.startTime && t <= c.startTime + c.duration
        );
        const activeAiClip =
          aiVideoClips.find(
            (ac) => ac.visible && t >= ac.startTime && t <= ac.startTime + ac.duration
          ) || null;
        const activeAiVid = activeAiClip ? aiVideoMap.get(activeAiClip.id) || null : null;
        if (activeAiClip && activeAiVid && activeAiVid.readyState >= 2) {
          const localT = Math.max(0, t - activeAiClip.startTime);
          const aiDur =
            Number.isFinite(activeAiVid.duration) && activeAiVid.duration > 0.1
              ? activeAiVid.duration
              : activeAiClip.duration;
          const mappedT = (localT / Math.max(0.1, activeAiClip.duration)) * aiDur;
          await seekVideoToExactTime(activeAiVid, mappedT);
        }

        compositor.renderFrame({
          videoEl: offVideo,
          matteVideoEl: offMatte,
          aiVideoEl: activeAiVid,
          activeAiVideoClip: activeAiClip,
          hasMatte: Boolean(subjectMatte && offMatte),
          matteFeather: subjectMatte?.feather ?? 0.35,
          lightWrapStrength: subjectMatte?.lightWrapStrength ?? 0.55,
          activeClips,
          currentTime: t,
          colorGrade,
          speedRampEnabled,
          viewMode: 'composite',
          splitAbPosition: 0.5,
          exportAlphaOnly: format === 'prores_4444_alpha',
        });

        const pngBuf = await canvasToPngBuffer(offCanvas);
        const frameResp = await fetch('/api/media/export/frame', {
          method: 'POST',
          headers: {
            'Content-Type': 'image/png',
            'x-export-session': sessionId,
          },
          body: pngBuf,
        });
        if (!frameResp.ok) {
          const errJson = (await frameResp.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `Erreur écriture frame ${f}`);
        }

        setFrameProgress({ current: f + 1, total: totalFrames });
      }

      // 3. Finalize FFmpeg muxing
      const finResp = await fetch('/api/media/export/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      const finData = (await finResp.json()) as {
        ok?: boolean;
        fileName?: string;
        downloadUrl?: string;
        sizeBytes?: number;
        error?: string;
      };
      if (!finResp.ok || !finData.ok || !finData.downloadUrl || !finData.fileName) {
        throw new Error(finData.error || 'Échec finalisation FFmpeg');
      }

      setExportResult({
        fileName: finData.fileName,
        downloadUrl: finData.downloadUrl,
        sizeBytes: finData.sizeBytes || 0,
      });
    } catch (err) {
      if (!abortRef.current) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      compositor.dispose();
      setIsExporting(false);
    }
  };

  const revealInFinder = async () => {
    if (!exportResult) return;
    await fetch('/api/media/export/reveal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: exportResult.fileName }),
    });
  };

  const percent = frameProgress
    ? Math.round((frameProgress.current / Math.max(1, frameProgress.total)) * 100)
    : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 select-none">
      <div className="w-full max-w-lg bg-ac-surface border border-ac-line-strong rounded-[2px] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 bg-ac-topbar border-b border-ac-line flex items-center justify-between">
          <h3 className="text-xs font-semibold text-ac-ink">
            Export Master Frame-Accurate (WebGL2 + FFmpeg)
          </h3>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => setExportModalOpen(false)}
            className="text-ac-muted hover:text-ac-ink p-1 rounded-[2px] hover:bg-ac-hover disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Format & Résolution */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => setAspectRatio('16:9')}
              className={`p-2.5 rounded-[2px] border text-left transition ${
                aspectRatio === '16:9'
                  ? 'bg-ac-selected border-[#5E7CE2] text-ac-ink'
                  : 'bg-ac-bg border-ac-line text-ac-muted'
              }`}
            >
              <Monitor className="w-4 h-4 text-[#5E7CE2] mb-1" />
              <div className="font-semibold">16:9 Master</div>
              <div className="text-[10px] text-ac-faint font-mono">
                {resolutionTier === '1080p' ? '1920×1080' : '1280×720'}
              </div>
            </button>

            <button
              type="button"
              disabled={isExporting}
              onClick={() => setAspectRatio('9:16')}
              className={`p-2.5 rounded-[2px] border text-left transition ${
                aspectRatio === '9:16'
                  ? 'bg-ac-selected border-[#5E7CE2] text-ac-ink'
                  : 'bg-ac-bg border-ac-line text-ac-muted'
              }`}
            >
              <Smartphone className="w-4 h-4 text-[#5E7CE2] mb-1" />
              <div className="font-semibold">9:16 Vertical</div>
              <div className="text-[10px] text-ac-faint font-mono">
                {resolutionTier === '1080p' ? '1080×1920' : '720×1280'}
              </div>
            </button>
          </div>

          {/* Codec Master */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-ac-muted">
              <span>Codec d’encodage FFmpeg</span>
              <div className="flex items-center gap-1 font-mono text-[10px]">
                {(['1080p', '720p'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setResolutionTier(tier)}
                    className={`px-1.5 py-0.5 rounded-[2px] border ${
                      resolutionTier === tier
                        ? 'bg-ac-selected border-[#5E7CE2] text-ac-ink'
                        : 'bg-ac-bg border-ac-line text-ac-faint'
                    }`}
                  >
                    {tier}
                  </button>
                ))}
              </div>
            </div>

            {FORMAT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={isExporting}
                onClick={() => setFormat(opt.id)}
                className={`w-full p-2.5 rounded-[2px] border text-left transition ${
                  format === opt.id
                    ? 'bg-ac-selected border-[#5E7CE2]'
                    : 'bg-ac-bg border-ac-line hover:border-ac-line-strong'
                }`}
              >
                <div className="font-medium text-ac-ink">{opt.label}</div>
                <div className="text-[10px] text-ac-muted mt-0.5">{opt.sub}</div>
              </button>
            ))}
          </div>

          {/* Récapitulatif technique */}
          <div className="bg-ac-bg border border-ac-line rounded-[2px] p-3 space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-ac-faint">Source</span>
              <span className="font-mono text-ac-ink truncate max-w-[260px]">
                {videoSource.name}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ac-faint">Cadence & Durée</span>
              <span className="font-mono text-ac-ink">
                {Math.round(videoSource.fps || 30)} fps · {videoSource.duration.toFixed(2)}s
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ac-faint">Calques VFX / Rotoscopie</span>
              <span className="font-mono text-ac-ink">
                {vfxClips.filter((c) => c.visible !== false).length} calques ·{' '}
                {subjectMatte ? 'Roto ON' : 'Roto OFF'}
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 bg-[#E05A47]/15 border border-[#E05A47] rounded-[2px] text-[11px] text-[#F58F99]">
              {errorMsg}
            </div>
          )}

          {/* Progression réelle image par image */}
          {isExporting && frameProgress && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-ac-ink font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#5E7CE2]" />
                  <span>
                    Rendu GPU & encodage FFmpeg ({frameProgress.current}/{frameProgress.total} frames)
                  </span>
                </span>
                <span className="font-mono text-[#5E7CE2]">{percent}%</span>
              </div>
              <div className="w-full h-1.5 bg-ac-bg border border-ac-line rounded-[1px] overflow-hidden">
                <div
                  className="h-full bg-[#5E7CE2] transition-all duration-75"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Résultat exporté */}
          {exportResult && !isExporting && (
            <div className="p-3 bg-[#3CC98E]/10 border border-[#3CC98E]/50 rounded-[2px] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[#3CC98E] font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Master encodé avec succès</span>
                </span>
                <span className="font-mono text-[11px] text-ac-ink">
                  {(exportResult.sizeBytes / (1024 * 1024)).toFixed(2)} Mo
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={exportResult.downloadUrl}
                  download={exportResult.fileName}
                  className="h-8 ac-btn-primary text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger</span>
                </a>
                <button
                  type="button"
                  onClick={revealInFinder}
                  className="h-8 ac-btn text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Afficher dans Finder</span>
                </button>
              </div>
            </div>
          )}

          {!isExporting && (
            <button
              type="button"
              onClick={runRealMasterExport}
              className="w-full h-9 ac-btn-primary text-xs font-medium flex items-center justify-center gap-2"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportResult ? 'Relancer un export' : 'Lancer le rendu Master FFmpeg'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
