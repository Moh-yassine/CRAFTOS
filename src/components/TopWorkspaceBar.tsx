import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  FolderClock,
  Grid,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

export const TopWorkspaceBar: React.FC = () => {
  const workspaceView = useEditorStore((s) => s.workspaceView);
  const pages = useEditorStore((s) => s.pages);
  const activePageId = useEditorStore((s) => s.activePageId);
  const advances = useEditorStore((s) => s.advances);
  const lastSavedAt = useEditorStore((s) => s.lastSavedAt);
  const isAdvancesOpen = useEditorStore((s) => s.isAdvancesOpen);

  const setWorkspaceView = useEditorStore((s) => s.setWorkspaceView);
  const switchToPage = useEditorStore((s) => s.switchToPage);
  const renamePage = useEditorStore((s) => s.renamePage);
  const closePage = useEditorStore((s) => s.closePage);
  const setToolLauncherOpen = useEditorStore((s) => s.setToolLauncherOpen);
  const setAdvancesOpen = useEditorStore((s) => s.setAdvancesOpen);
  const saveCurrentPageAdvance = useEditorStore((s) => s.saveCurrentPageAdvance);

  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  // Raccourci global Cmd+K / Ctrl+K pour ouvrir n'importe quel outil instantanément
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setToolLauncherOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setToolLauncherOpen]);

  const commitRename = () => {
    if (editingPageId && draftTitle.trim()) {
      renamePage(editingPageId, draftTitle);
    }
    setEditingPageId(null);
  };

  return (
    <header className="h-12 px-3 bg-ac-topbar border-b border-[#292E37] flex items-center justify-between gap-3 shrink-0 select-none z-30">
      {/* Gauche : Identité officielle ARTCRAFT + Onglets joints Catalogue & Pages de travail */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => setWorkspaceView('catalog')}
          title="CraftOS Studio"
          className="flex items-center gap-2 px-1.5 py-1 shrink-0 hover:opacity-90 transition"
        >
          <img
            src="/CRAFTOS.png"
            alt="CRAFTOS"
            className="h-5 w-auto object-contain"
          />
        </button>

        {/* Barre d'onglets joints style ArtCraft (Shape::SQUARE + soulignement 2px #5468FF) */}
        <div className="flex items-center overflow-x-auto no-scrollbar border border-ac-line-nav bg-ac-sunken rounded-[2px] h-8">
          {/* Onglet Catalogue complet ArtCraft */}
          <button
            type="button"
            onClick={() => setWorkspaceView('catalog')}
            className={`relative h-full px-3 flex items-center gap-1.5 text-xs font-medium border-r border-ac-line-nav shrink-0 transition ${
              workspaceView === 'catalog'
                ? 'bg-ac-selected text-ac-ink'
                : 'text-ac-muted hover:text-ac-ink hover:bg-ac-control'
            }`}
          >
            <Grid className="w-3.5 h-3.5 text-ac-accent-ink" />
            <span>Applications</span>
            {workspaceView === 'catalog' && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-ac-accent" />
            )}
          </button>

          {/* Onglets des Pages de travail ouvertes */}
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
                title="Clic pour ouvrir • Double-clic pour renommer la page"
                className={`group relative h-full px-3 flex items-center gap-2 text-xs border-r border-ac-line-nav cursor-pointer shrink-0 transition ${
                  isActive
                    ? 'bg-ac-selected text-ac-ink font-medium'
                    : 'text-ac-muted hover:text-ac-ink hover:bg-ac-control'
                }`}
              >
                {page.kind === 'craft_app' && page.craftAppId ? (
                  <img
                    src={`/craft-launcher-resources/app-icons/${page.craftAppId}.png`}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src =
                        '/craft-launcher-resources/brand/artcraft-mark.svg';
                    }}
                    alt=""
                    className="w-3.5 h-3.5 rounded-[2px] object-cover shrink-0"
                  />
                ) : (
                  <span className="w-2 h-2 rounded-[1px] bg-ac-accent shrink-0" />
                )}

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
                  <span className="max-w-[150px] truncate">{page.title}</span>
                )}

                {pages.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closePage(page.id);
                    }}
                    title="Fermer cette page"
                    className="opacity-50 group-hover:opacity-100 hover:text-white p-0.5 rounded-[2px] hover:bg-white/10 transition"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}

                {isActive && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-ac-accent" />
                )}
              </div>
            );
          })}

          {/* Bouton + Nouvelle Page / Nouvel Outil */}
          <button
            type="button"
            onClick={() => setToolLauncherOpen(true)}
            title="Créer une nouvelle page ou ouvrir un outil Craft"
            className="h-full px-2.5 flex items-center gap-1 text-xs text-ac-muted hover:text-ac-ink hover:bg-ac-control shrink-0 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Nouvelle page</span>
          </button>
        </div>
      </div>

      {/* Centre-Droite : Lanceur rapide d'outils style barre de recherche ArtCraft */}
      <button
        type="button"
        onClick={() => setToolLauncherOpen(true)}
        className="hidden md:flex items-center justify-between gap-4 w-56 h-8 px-2.5 bg-ac-sunken hover:bg-ac-control border border-ac-line-nav hover:border-ac-line-hover rounded-[2px] text-xs text-ac-muted hover:text-ac-ink transition shrink-0"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="w-3.5 h-3.5 text-ac-faint shrink-0" />
          <span className="truncate">Ouvrir un outil...</span>
        </span>
        <kbd className="text-[10px] font-mono text-ac-faint">⌘K</kbd>
      </button>

      {/* Droite : Sauvegarde auto + Enregistrer l'avancée + Tiroir Avancées inter-pages */}
      <div className="flex items-center gap-2 shrink-0">
        {lastSavedAt && (
          <span
            title="Toutes vos pages sont enregistrées automatiquement"
            className="hidden xl:flex items-center gap-1 text-[11px] text-ac-faint mr-1"
          >
            <Check className="w-3 h-3 text-[#4CC38A]" />
            <span>Sauvegardé · {lastSavedAt}</span>
          </span>
        )}

        <button
          type="button"
          onClick={() => saveCurrentPageAdvance()}
          title="Enregistrer l'état de cette page pour l'utiliser sur une autre page"
          className="h-8 px-2.5 ac-btn flex items-center gap-1.5 text-xs font-medium"
        >
          <BookmarkPlus className="w-3.5 h-3.5 text-ac-accent-ink" />
          <span className="hidden sm:inline">Enregistrer l’avancée</span>
        </button>

        <button
          type="button"
          onClick={() => setAdvancesOpen(!isAdvancesOpen)}
          title="Voir et transférer les avancées d'une page à une autre"
          className={`h-8 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-xs font-medium transition ${
            isAdvancesOpen
              ? 'bg-ac-selected border-ac-accent text-ac-ink'
              : 'bg-ac-action border-ac-line-action text-ac-ink hover:bg-ac-hover hover:border-ac-line-hover'
          }`}
        >
          <FolderClock className="w-3.5 h-3.5 text-ac-accent-ink" />
          <span>Avancées</span>
          <span className="px-1.5 py-0.2 bg-ac-sunken border border-ac-line text-[10px] font-mono text-ac-accent-ink rounded-[2px]">
            {advances.length}
          </span>
        </button>
      </div>
    </header>
  );
};
