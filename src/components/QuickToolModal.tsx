import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Film, Plus, Search, X } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

const TOOL_DESCRIPTIONS_FR: Record<string, { desc: string; group: 'video' | 'image' | 'audio3d' | 'docs' }> = {
  filmcraft: { desc: 'Montage vidéo multipiste, étalonnage et son', group: 'video' },
  effectcraft: { desc: 'Motion design, compositing et effets visuels', group: 'video' },
  anicraft: { desc: 'Animation vectorielle 2D image par image', group: 'video' },
  photocraft: { desc: 'Retouche photo, calques, masques et PSD', group: 'image' },
  lightcraft: { desc: 'Catalogue photo et développement RAW', group: 'image' },
  vectorcraft: { desc: 'Illustration vectorielle de précision', group: 'image' },
  figcraft: { desc: 'Design d’interfaces et prototypage UI', group: 'image' },
  designcraft: { desc: 'Mise en page éditoriale et publication', group: 'docs' },
  soundcraft: { desc: 'Enregistrement, mixage et édition audio', group: 'audio3d' },
  loopcraft: { desc: 'Création de rythmes, boucles et séquences', group: 'audio3d' },
  cadcraft: { desc: 'Conception et dessin assistés par ordinateur (CAO)', group: 'audio3d' },
  solidcraft: { desc: 'Modélisation 3D paramétrique', group: 'audio3d' },
  texturecraft: { desc: 'Peinture de textures 3D', group: 'audio3d' },
  materialcraft: { desc: 'Création de matériaux procéduraux PBR', group: 'audio3d' },
  boxcraft: { desc: 'Scènes et volumes 3D', group: 'audio3d' },
  stencilcraft: { desc: 'Découpe et création de pochoirs vectoriels', group: 'image' },
  wordcraft: { desc: 'Traitement de texte et rédaction', group: 'docs' },
  deckcraft: { desc: 'Présentations et diaporamas', group: 'docs' },
  gridcraft: { desc: 'Tableurs et analyse de données', group: 'docs' },
  pdfcraft: { desc: 'Lecture, organisation et annotation de PDF', group: 'docs' },
  mailcraft: { desc: 'Messagerie, calendrier et contacts', group: 'docs' },
  'craft-anything': { desc: 'Exploration et création logicielle modulaire', group: 'docs' },
};

type GroupFilter = 'all' | 'video' | 'image' | 'audio3d' | 'docs';

export const QuickToolModal: React.FC = () => {
  const isOpen = useEditorStore((s) => s.isToolLauncherOpen);
  const installedCraftApps = useEditorStore((s) => s.installedCraftApps);
  const setToolLauncherOpen = useEditorStore((s) => s.setToolLauncherOpen);
  const createNewEditorPage = useEditorStore((s) => s.createNewEditorPage);
  const openCraftApp = useEditorStore((s) => s.openCraftApp);
  const setWorkspaceView = useEditorStore((s) => s.setWorkspaceView);

  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<GroupFilter>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const sortedApps = useMemo(() => {
    const list = Object.values(installedCraftApps);
    // Met en avant les outils créatifs vidéo/image en premier
    const priority = [
      'filmcraft',
      'effectcraft',
      'anicraft',
      'photocraft',
      'lightcraft',
      'vectorcraft',
      'figcraft',
      'soundcraft',
      'loopcraft',
    ];
    return list.sort((a, b) => {
      const ia = priority.indexOf(a.id);
      const ib = priority.indexOf(b.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [installedCraftApps]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedApps.filter((app) => {
      const meta = TOOL_DESCRIPTIONS_FR[app.id];
      if (group !== 'all' && meta?.group !== group) return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.id.toLowerCase().includes(q) ||
        (meta?.desc.toLowerCase().includes(q) ?? false)
      );
    });
  }, [sortedApps, query, group]);

  if (!isOpen) return null;

  return (
    <div
      onClick={() => setToolLauncherOpen(false)}
      className="fixed inset-0 z-50 bg-black/75 flex items-start justify-center pt-16 p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-ac-surface border border-ac-line-strong rounded-[2px] shadow-2xl flex flex-col max-h-[80vh] overflow-hidden"
      >
        {/* Barre de recherche style ArtCraft */}
        <div className="p-3 bg-ac-topbar border-b border-ac-line flex items-center gap-2.5">
          <Search className="w-4 h-4 text-ac-faint shrink-0 ml-1" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setToolLauncherOpen(false);
              if (e.key === 'Enter' && filteredApps.length > 0) {
                openCraftApp(filteredApps[0].id);
              }
            }}
            placeholder="Rechercher un outil (AniCraft, PhotoCraft, EffectCraft, FilmCraft...)"
            className="flex-1 bg-transparent text-sm text-ac-ink placeholder:text-ac-faint focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setToolLauncherOpen(false)}
            className="p-1 text-ac-muted hover:text-ac-ink hover:bg-ac-hover rounded-[2px]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filtres joints style ArtCraft + Création rapide d'une Page Montage IA */}
        <div className="px-4 py-2.5 bg-ac-topbar/60 border-b border-ac-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center border border-ac-line-nav bg-ac-sunken rounded-[2px] h-7">
            {(
              [
                ['all', 'Tous les outils'],
                ['video', 'Vidéo & Animation'],
                ['image', 'Image & Design'],
                ['audio3d', 'Audio & 3D'],
                ['docs', 'Édition & Bureau'],
              ] as Array<[GroupFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setGroup(id)}
                className={`relative h-full px-2.5 text-[11px] border-r last:border-r-0 border-ac-line-nav transition ${
                  group === id
                    ? 'bg-ac-selected text-ac-ink font-medium'
                    : 'text-ac-muted hover:text-ac-ink'
                }`}
              >
                {label}
                {group === id && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-ac-accent" />
                )}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setToolLauncherOpen(false);
              createNewEditorPage();
            }}
            className="h-7 px-3 ac-btn-primary text-xs font-medium flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <Film className="w-3.5 h-3.5" />
            <span>Nouvelle page Montage & VFX IA</span>
          </button>
        </div>

        {/* Grille de cartes fidèle à ArtCraft Launcher */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-ac-bg">
          {filteredApps.map((app) => {
            const meta = TOOL_DESCRIPTIONS_FR[app.id];
            return (
              <div
                key={app.id}
                onClick={() => openCraftApp(app.id)}
                className="ac-card p-3.5 flex flex-col justify-between gap-3 cursor-pointer group"
              >
                <div className="flex items-start gap-3">
                  <img
                    src={`/craft-launcher-resources/app-icons/${app.id}.png`}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src =
                        '/craft-launcher-resources/brand/artcraft-mark.svg';
                    }}
                    alt={app.name}
                    className="w-11 h-11 rounded-[8px] object-cover shrink-0 border border-white/10"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <h4 className="text-sm font-semibold text-ac-ink truncate">
                        {app.name}
                      </h4>
                      <span className="text-[10px] font-mono text-ac-faint shrink-0">
                        v{app.version.split('-')[0]}
                      </span>
                    </div>
                    <p className="text-xs text-ac-muted mt-0.5 line-clamp-2 leading-snug">
                      {meta?.desc || 'Outil créatif ArtCraft pré-installé'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  className="w-full h-8 ac-btn text-xs font-medium flex items-center justify-center gap-1.5 group-hover:border-ac-line-hover group-hover:bg-ac-hover"
                >
                  <span>Ouvrir</span>
                  {app.kind === 'macos' && (
                    <ExternalLink className="w-3 h-3 text-ac-muted" />
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Pied de modale */}
        <div className="px-4 py-2 bg-ac-topbar border-t border-ac-line flex items-center justify-between text-[11px] text-ac-faint">
          <span>{sortedApps.length} outils vidéo ArtCraft installés localement</span>
          <button
            type="button"
            onClick={() => {
              setToolLauncherOpen(false);
              setWorkspaceView('catalog');
            }}
            className="text-ac-accent-ink hover:underline"
          >
            Ouvrir la vue complète ArtCraft Launcher →
          </button>
        </div>
      </div>
    </div>
  );
};
