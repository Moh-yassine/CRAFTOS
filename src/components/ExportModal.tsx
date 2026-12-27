import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Monitor, Smartphone, X } from 'lucide-react';
import { ONE_CLICK_VIBE_PACKS } from '../data/artcraftLibrary';
import { useEditorStore } from '../store/useEditorStore';

export const ExportModal: React.FC = () => {
  const isOpen = useEditorStore((s) => s.isExportModalOpen);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const videoSource = useEditorStore((s) => s.videoSource);
  const vfxClips = useEditorStore((s) => s.vfxClips);
  const activeVibePackId = useEditorStore((s) => s.activeVibePackId);
  const audioTrack = useEditorStore((s) => s.audioTrack);

  const [progress, setProgress] = useState<number | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setProgress(null);
      setDone(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (progress === null || progress >= 100) return;
    const timer = setTimeout(() => {
      const next = Math.min(100, progress + 14);
      setProgress(next);
      if (next >= 100) setDone(true);
    }, 160);
    return () => clearTimeout(timer);
  }, [progress]);

  if (!isOpen || !videoSource) return null;

  const activePack = ONE_CLICK_VIBE_PACKS.find((p) => p.id === activeVibePackId);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-ac-surface border border-ac-line-strong rounded-[2px] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 bg-ac-topbar border-b border-ac-line flex items-center justify-between">
          <h3 className="text-xs font-semibold text-ac-ink">
            Exporter la vidéo de cette page
          </h3>
          <button
            type="button"
            onClick={() => setExportModalOpen(false)}
            className="text-ac-muted hover:text-ac-ink p-1 rounded-[2px] hover:bg-ac-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-[11px] text-ac-muted mb-2">
              Format & recadrage centré
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setAspectRatio('9:16')}
                className={`p-3 rounded-[2px] border text-left transition ${
                  aspectRatio === '9:16'
                    ? 'bg-ac-selected border-ac-accent text-ac-ink'
                    : 'bg-ac-bg border-ac-line text-ac-muted hover:text-ac-ink'
                }`}
              >
                <Smartphone className="w-4 h-4 text-ac-accent-ink mb-1.5" />
                <div className="text-xs font-semibold">9:16 Vertical</div>
                <div className="text-[10px] text-ac-faint">
                  TikTok · Reels · Shorts
                </div>
              </button>

              <button
                type="button"
                onClick={() => setAspectRatio('16:9')}
                className={`p-3 rounded-[2px] border text-left transition ${
                  aspectRatio === '16:9'
                    ? 'bg-ac-selected border-ac-accent text-ac-ink'
                    : 'bg-ac-bg border-ac-line text-ac-muted hover:text-ac-ink'
                }`}
              >
                <Monitor className="w-4 h-4 text-ac-accent-ink mb-1.5" />
                <div className="text-xs font-semibold">16:9 Master</div>
                <div className="text-[10px] text-ac-faint">
                  YouTube · Événementiel
                </div>
              </button>
            </div>
          </div>

          <div className="bg-ac-bg border border-ac-line rounded-[2px] p-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-ac-faint">Fichier source</span>
              <span className="font-mono text-ac-ink truncate max-w-[220px]">
                {videoSource.name}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ac-faint">Style actif</span>
              <span className="text-ac-accent-ink">
                {activePack ? activePack.name : 'Personnalisé'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ac-faint">Effets appliqués</span>
              <span className="font-mono text-ac-ink">
                {vfxClips.length} {audioTrack ? `(${audioTrack.bpm} BPM)` : ''}
              </span>
            </div>
          </div>

          {progress !== null ? (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ac-ink font-medium flex items-center gap-1.5">
                  {done ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[#4CC38A]" />
                      <span>Rendu terminé</span>
                    </>
                  ) : (
                    <span>Encodage vidéo en cours...</span>
                  )}
                </span>
                <span className="font-mono text-ac-accent-ink">{progress}%</span>
              </div>
              <div className="w-full h-1.5 bg-ac-bg overflow-hidden border border-ac-line rounded-[1px]">
                <div
                  className="h-full bg-ac-accent transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
              {done && (
                <button
                  type="button"
                  onClick={() => setExportModalOpen(false)}
                  className="w-full mt-2 h-8 ac-btn text-xs font-medium"
                >
                  Fermer
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDone(false);
                setProgress(10);
              }}
              className="w-full h-9 ac-btn-primary text-xs font-medium flex items-center justify-center gap-2"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exporter ({aspectRatio})</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
