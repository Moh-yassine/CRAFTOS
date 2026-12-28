import React, { useEffect, useState } from 'react';
import {
  Activity,
  BookmarkPlus,
  Check,
  Download,
  FolderClock,
  Loader2,
  Plus,
  Redo2,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

interface LiveLogItem {
  id: number;
  time: string;
  scope: string;
  level: 'info' | 'ok' | 'warn' | 'error';
  message: string;
}

export const TopWorkspaceBar: React.FC = () => {
  const workspaceView = useEditorStore((s) => s.workspaceView);
  const pages = useEditorStore((s) => s.pages);
  const activePageId = useEditorStore((s) => s.activePageId);
  const advances = useEditorStore((s) => s.advances);
  const lastSavedAt = useEditorStore((s) => s.lastSavedAt);
  const isAdvancesOpen = useEditorStore((s) => s.isAdvancesOpen);
  const videoSource = useEditorStore((s) => s.videoSource);
  const sceneAnalysis = useEditorStore((s) => s.sceneAnalysis);
  const isAnalyzingScene = useEditorStore((s) => s.isAnalyzingScene);
  const isChatLoading = useEditorStore((s) => s.isChatLoading);
  const isNanoGenerating = useEditorStore((s) => s.isNanoGenerating);
  const isTrackingLayer = useEditorStore((s) => s.isTrackingLayer);
  const isGeneratingMatte = useEditorStore((s) => s.isGeneratingMatte);
  const undoStack = useEditorStore((s) => s.undoStack);
  const redoStack = useEditorStore((s) => s.redoStack);

  const switchToPage = useEditorStore((s) => s.switchToPage);
  const createNewEditorPage = useEditorStore((s) => s.createNewEditorPage);
  const renamePage = useEditorStore((s) => s.renamePage);
  const closePage = useEditorStore((s) => s.closePage);
  const setToolLauncherOpen = useEditorStore((s) => s.setToolLauncherOpen);
  const setAdvancesOpen = useEditorStore((s) => s.setAdvancesOpen);
  const saveCurrentPageAdvance = useEditorStore((s) => s.saveCurrentPageAdvance);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [isLogsOpen, setIsLogsOpen] = useState(false);
  const [liveLogs, setLiveLogs] = useState<LiveLogItem[]>([]);

  const isAnyEngineBusy =
    isAnalyzingScene ||
    isChatLoading ||
    isNanoGenerating ||
    isTrackingLayer ||
    isGeneratingMatte;

  useEffect(() => {
    if (!isLogsOpen && !isAnyEngineBusy) return;
    let cancelled = false;
    const pullLogs = async () => {
      try {
        const resp = await fetch('/api/media/logs');
        if (!resp.ok) return;
        const data = (await resp.json()) as { logs?: LiveLogItem[] };
        if (!cancelled && Array.isArray(data.logs)) {
          setLiveLogs(data.logs);
        }
      } catch {
        // Ignore
      }
    };
    void pullLogs();
    const timer = setInterval(pullLogs, 1200);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isLogsOpen, isAnyEngineBusy]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setToolLauncherOpen(true);
        return;
      }

      if (!isInput && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setToolLauncherOpen, undo, redo]);

  const commitRename = () => {
    if (editingPageId && draftTitle.trim()) {
      renamePage(editingPageId, draftTitle);
    }
    setEditingPageId(null);
  };

  return (
    <header className="h-11 px-3 bg-ac-topbar border-b border-ac-line flex items-center justify-between gap-3 shrink-0 select-none z-30">
      {/* Gauche : Marque + Séquences de travail */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="flex items-center gap-2 px-1 shrink-0">
          <img src="/CRAFTOS.png" alt="CraftOS" className="h-4 w-auto object-contain" />
        </div>

        <div className="flex items-center overflow-x-auto no-scrollbar border border-ac-line-nav bg-ac-sunken rounded-[2px] h-7">
          {pages.map((page) => {
            const isActive = workspaceView === 'page' && page.id === activePageId;
            const isEditing = editingPageId === page.id;

            return (
              <div
                key={page.id}
                onClick={() => switchToPage(page.id)}
                onDoubleClick={() => {
                  setEditingPageId(page.id);
                  setDraftTitle(page.title);
                }}
                title="Double-clic pour renommer la séquence"
                className={`group relative h-full px-2.5 flex items-center gap-2 text-xs border-r border-ac-line-nav cursor-pointer shrink-0 transition ${
                  isActive
                    ? 'bg-ac-selected text-ac-ink font-medium'
                    : 'text-ac-muted hover:text-ac-ink hover:bg-ac-control'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-[1px] shrink-0 ${
                    isActive ? 'bg-[#5E7CE2]' : 'bg-ac-faint'
                  }`}
                />

                {isEditing ? (
                  <input
                    autoFocus
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename();
                      if (e.key === 'Escape') setEditingPageId(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-28 bg-ac-bg border border-ac-accent px-1 py-0.5 text-xs text-ac-ink focus:outline-none rounded-[2px]"
                  />
                ) : (
                  <span className="max-w-[140px] truncate">{page.title}</span>
                )}

                {pages.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closePage(page.id);
                    }}
                    title="Fermer cette séquence"
                    className="opacity-45 group-hover:opacity-100 hover:text-white p-0.5 rounded-[2px] hover:bg-white/10 transition"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}

                {isActive && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#5E7CE2]" />
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => createNewEditorPage()}
            title="Nouvelle séquence VFX"
            className="h-full px-2 flex items-center gap-1 text-xs text-ac-muted hover:text-ac-ink hover:bg-ac-control shrink-0 transition"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Historique Undo / Redo */}
        <div className="flex items-center border border-ac-line-nav bg-ac-sunken rounded-[2px] h-7 shrink-0">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={undo}
            title="Annuler (⌘Z)"
            className="h-full px-2 text-ac-muted hover:text-ac-ink disabled:opacity-30 border-r border-ac-line-nav transition"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={redo}
            title="Rétablir (⇧⌘Z)"
            className="h-full px-2 text-ac-muted hover:text-ac-ink disabled:opacity-30 transition"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Indicateur d'intelligence scène */}
        {videoSource && (
          <div className="hidden lg:flex items-center gap-2 px-2.5 h-7 bg-ac-sunken border border-ac-line rounded-[2px] text-[11px] font-mono text-ac-muted shrink-0">
            {isAnalyzingScene ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin text-[#5E7CE2]" />
                <span className="font-sans text-ac-ink">Analyse visuelle Astra...</span>
              </>
            ) : (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-[#3CC98E]" />
                <span>
                  {videoSource.width || 1920}×{videoSource.height || 1080}
                </span>
                <span className="text-ac-faint">·</span>
                <span>{videoSource.fps || 30} fps</span>
                {sceneAnalysis && (
                  <>
                    <span className="text-ac-faint">·</span>
                    <span className="font-sans text-ac-ink">
                      {sceneAnalysis.shots.length} plan{sceneAnalysis.shots.length > 1 ? 's' : ''} ·{' '}
                      {sceneAnalysis.entities.length} sujets
                    </span>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Droite : Logs Live + Outils Craft ⌘K + Versions + Export Master */}
      <div className="flex items-center gap-2 shrink-0 relative">
        <button
          type="button"
          onClick={() => setIsLogsOpen((v) => !v)}
          title="Surveiller en direct les appels FFmpeg, OpenCV et Kie.ai"
          className={`h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-xs transition ${
            isLogsOpen
              ? 'bg-ac-selected border-[#5E7CE2] text-ac-ink'
              : 'ac-btn text-ac-muted hover:text-ac-ink'
          }`}
        >
          <Activity
            className={`w-3.5 h-3.5 ${
              isAnyEngineBusy ? 'text-[#E5A93C] animate-pulse' : 'text-[#3CC98E]'
            }`}
          />
          <span className="hidden sm:inline">Moniteur</span>
        </button>

        {isLogsOpen && (
          <div className="absolute right-0 top-9 w-[440px] max-h-80 bg-ac-surface border border-ac-line-strong rounded-[2px] shadow-2xl z-50 flex flex-col overflow-hidden">
            <div className="px-3 py-2 bg-ac-topbar border-b border-ac-line flex items-center justify-between text-[11px]">
              <span className="font-semibold text-ac-ink">
                Activité en direct (FFmpeg · OpenCV · Kie.ai)
              </span>
              <button
                type="button"
                onClick={() => setIsLogsOpen(false)}
                className="text-ac-muted hover:text-ac-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 font-mono text-[10px] bg-[#0D0E10]">
              {liveLogs.length === 0 ? (
                <div className="text-ac-faint py-4 text-center font-sans text-xs">
                  Aucune activité enregistrée depuis le dernier démarrage serveur.
                </div>
              ) : (
                liveLogs.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-2 leading-relaxed border-b border-white/5 pb-1"
                  >
                    <span className="text-ac-faint shrink-0">{item.time}</span>
                    <span
                      className={`px-1 rounded-[1px] shrink-0 ${
                        item.level === 'error'
                          ? 'bg-[#E05A47]/20 text-[#F58F99]'
                          : item.level === 'ok'
                            ? 'bg-[#3CC98E]/20 text-[#3CC98E]'
                            : 'bg-[#5E7CE2]/20 text-[#8EA2FF]'
                      }`}
                    >
                      {item.scope}
                    </span>
                    <span className="text-ac-ink break-words">{item.message}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setToolLauncherOpen(true)}
          title="Ouvrir FilmCraft, EffectCraft, AniCraft ou SoundCraft (⌘K)"
          className="hidden md:flex items-center gap-2 h-7 px-2.5 bg-ac-sunken hover:bg-ac-control border border-ac-line-nav rounded-[2px] text-xs text-ac-muted hover:text-ac-ink transition"
        >
          <Search className="w-3 h-3 text-ac-faint" />
          <span>Suite Craft</span>
          <kbd className="text-[10px] font-mono text-ac-faint">⌘K</kbd>
        </button>

        {lastSavedAt && (
          <span className="hidden xl:flex items-center gap-1 text-[11px] text-ac-faint">
            <Check className="w-3 h-3 text-[#3CC98E]" />
            <span>{lastSavedAt}</span>
          </span>
        )}

        <button
          type="button"
          onClick={() => saveCurrentPageAdvance()}
          title="Enregistrer un point d'étape de cette séquence"
          className="h-7 px-2.5 ac-btn flex items-center gap-1.5 text-xs"
        >
          <BookmarkPlus className="w-3.5 h-3.5 text-ac-muted" />
          <span className="hidden xl:inline">Version</span>
        </button>

        <button
          type="button"
          onClick={() => setAdvancesOpen(!isAdvancesOpen)}
          className={`h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-xs transition ${
            isAdvancesOpen
              ? 'bg-ac-selected border-ac-accent text-ac-ink'
              : 'ac-btn'
          }`}
        >
          <FolderClock className="w-3.5 h-3.5 text-ac-muted" />
          <span className="font-mono text-[11px]">{advances.length}</span>
        </button>

        <button
          type="button"
          disabled={!videoSource}
          onClick={() => setExportModalOpen(true)}
          className="h-7 px-3 ac-btn-primary disabled:opacity-40 flex items-center gap-1.5 text-xs font-medium"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Exporter Master</span>
        </button>
      </div>
    </header>
  );
};
