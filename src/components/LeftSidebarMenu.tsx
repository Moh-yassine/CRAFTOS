import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Film,
  Grid,
  Layers,
  Loader2,
  PanelLeftClose,
  Plus,
  Sparkles,
  Upload,
  Wand2,
  Zap,
} from 'lucide-react';
import { ARTCRAFT_LIBRARY, ONE_CLICK_VIBE_PACKS } from '../data/artcraftLibrary';
import { useEditorStore } from '../store/useEditorStore';
import { ArtcraftCategory } from '../types/editor';

type NavSection = 'media' | 'vibes' | 'artcraft' | 'nanobana';

const EDITOR_NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'media', label: 'Médias', icon: Film },
  { id: 'vibes', label: 'Styles', icon: Zap },
  { id: 'artcraft', label: 'Effets', icon: Layers },
  { id: 'nanobana', label: 'IA VFX', icon: Wand2 },
];

const PINNED_CRAFT_TOOLS = [
  { id: 'anicraft', short: 'AniCraft' },
  { id: 'effectcraft', short: 'Effect' },
  { id: 'filmcraft', short: 'Film' },
  { id: 'photocraft', short: 'Photo' },
  { id: 'vectorcraft', short: 'Vector' },
];

const SIMPLE_CATEGORIES: Array<{ id: ArtcraftCategory; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'motion', label: 'Mouvement' },
  { id: 'overlay', label: 'Lumière' },
  { id: 'transition', label: 'Transitions' },
  { id: 'texture', label: 'Grain & VHS' },
];

const NANO_EXAMPLES = [
  'Éclairs lumineux autour du sujet',
  'Flammes et braises sur le refrain',
  'Ondes chrome liquide futuriste',
  'Fumée réactive aux basses',
];

export const LeftSidebarMenu: React.FC = () => {
  const [activeSection, setActiveSection] = useState<NavSection>('media');
  const [isDrawerOpen, setIsDrawerOpen] = useState(true);
  const [category, setCategory] = useState<ArtcraftCategory>('all');
  const [nanoPrompt, setNanoPrompt] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const workspaceView = useEditorStore((s) => s.workspaceView);
  const pages = useEditorStore((s) => s.pages);
  const activePageId = useEditorStore((s) => s.activePageId);
  const advances = useEditorStore((s) => s.advances);
  const videoSource = useEditorStore((s) => s.videoSource);
  const activeVibePackId = useEditorStore((s) => s.activeVibePackId);
  const currentTime = useEditorStore((s) => s.currentTime);
  const selectedSegment = useEditorStore((s) => s.selectedSegment);
  const isNanoGenerating = useEditorStore((s) => s.isNanoGenerating);

  const setToolLauncherOpen = useEditorStore((s) => s.setToolLauncherOpen);
  const openCraftApp = useEditorStore((s) => s.openCraftApp);
  const switchToPage = useEditorStore((s) => s.switchToPage);
  const createNewEditorPage = useEditorStore((s) => s.createNewEditorPage);
  const importUserVideo = useEditorStore((s) => s.importUserVideo);
  const applyVibePack = useEditorStore((s) => s.applyVibePack);
  const addArtcraftAssetAtTime = useEditorStore((s) => s.addArtcraftAssetAtTime);
  const setSelectedSegment = useEditorStore((s) => s.setSelectedSegment);
  const generateNanoBanaOverlay = useEditorStore((s) => s.generateNanoBanaOverlay);
  const applyAdvanceToPage = useEditorStore((s) => s.applyAdvanceToPage);

  const activePage = pages.find((p) => p.id === activePageId);
  const isOnEditorPage = workspaceView === 'page' && activePage?.kind === 'editor';

  const handleEditorNavClick = async (id: NavSection) => {
    if (!isOnEditorPage) {
      const existingEditor = pages.find((p) => p.kind === 'editor');
      if (existingEditor) {
        await switchToPage(existingEditor.id);
      } else {
        await createNewEditorPage();
      }
      setActiveSection(id);
      setIsDrawerOpen(true);
      return;
    }

    if (activeSection === id) {
      setIsDrawerOpen((prev) => !prev);
    } else {
      setActiveSection(id);
      setIsDrawerOpen(true);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      importUserVideo(file);
      e.target.value = '';
    }
  };

  const filteredAssets =
    category === 'all'
      ? ARTCRAFT_LIBRARY
      : ARTCRAFT_LIBRARY.filter((a) => a.category === category);

  return (
    <aside className="flex h-full shrink-0 select-none">
      {/* Rail vertical d'outils style ArtCraft */}
      <nav className="w-16 bg-ac-topbar border-r border-ac-line flex flex-col items-center py-2.5 justify-between z-20 overflow-y-auto">
        <div className="flex flex-col items-center gap-1.5 w-full px-1.5">
          {/* Outils Montage de la page */}
          {EDITOR_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isSelected =
              isOnEditorPage && activeSection === item.id && isDrawerOpen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleEditorNavClick(item.id)}
                className={`relative w-full py-2 rounded-[2px] flex flex-col items-center justify-center gap-1 border transition ${
                  isSelected
                    ? 'bg-ac-selected border-ac-line-action text-ac-ink'
                    : 'border-transparent text-ac-muted hover:text-ac-ink hover:bg-ac-control'
                }`}
              >
                {isSelected && (
                  <span className="absolute left-0 top-1 bottom-1 w-[2px] bg-ac-accent" />
                )}
                <Icon className="w-4 h-4" />
                <span className="text-[9px] font-medium">{item.label}</span>
              </button>
            );
          })}

          <div className="w-8 h-px bg-ac-line my-1.5" />

          {/* Raccourcis directs vers les outils Craft populaires */}
          <span className="text-[8px] uppercase tracking-wider text-ac-faint font-semibold">
            Outils
          </span>

          {PINNED_CRAFT_TOOLS.map((tool) => {
            const isCurrentTool =
              workspaceView === 'page' &&
              activePage?.kind === 'craft_app' &&
              activePage?.craftAppId === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => openCraftApp(tool.id)}
                title={`Ouvrir ${tool.short} directement`}
                className={`relative w-full py-1.5 rounded-[2px] flex flex-col items-center justify-center gap-1 border transition ${
                  isCurrentTool
                    ? 'bg-ac-selected border-ac-accent text-ac-ink'
                    : 'border-transparent text-ac-muted hover:text-ac-ink hover:bg-ac-control'
                }`}
              >
                <img
                  src={`/craft-launcher-resources/app-icons/${tool.id}.png`}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src =
                      '/craft-launcher-resources/brand/artcraft-mark.svg';
                  }}
                  alt={tool.short}
                  className="w-5 h-5 rounded-[4px] object-cover"
                />
                <span className="text-[8px] truncate max-w-full px-0.5">
                  {tool.short}
                </span>
              </button>
            );
          })}

          {/* Bouton Tous les outils (22) */}
          <button
            type="button"
            onClick={() => setToolLauncherOpen(true)}
            title="Voir et ouvrir tous les outils (⌘K)"
            className="w-full py-2 rounded-[2px] ac-btn flex flex-col items-center justify-center gap-0.5 mt-0.5"
          >
            <Grid className="w-3.5 h-3.5 text-ac-accent-ink" />
            <span className="text-[8px] font-medium">Tous (22)</span>
          </button>
        </div>

        {/* Import rapide MP4/MOV */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Importer une vidéo (MP4, MOV)"
          className="w-10 h-9 mt-2 shrink-0 ac-btn flex items-center justify-center"
        >
          <Upload className="w-4 h-4 text-ac-muted" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov"
          onChange={handleFileChange}
          className="hidden"
        />
      </nav>

      {/* Tiroir latéral gauche style ArtCraft (uniquement sur une page Montage) */}
      {isOnEditorPage && isDrawerOpen && (
        <div className="w-64 bg-ac-surface border-r border-ac-line flex flex-col h-full">
          <div className="h-10 px-3.5 bg-ac-topbar border-b border-ac-line flex items-center justify-between shrink-0">
            <span className="text-xs font-semibold text-ac-ink">
              {activeSection === 'media' && 'Médias & Avancées'}
              {activeSection === 'vibes' && 'Styles automatiques'}
              {activeSection === 'artcraft' && 'Effets visuels'}
              {activeSection === 'nanobana' && 'Générateur VFX IA'}
            </span>
            <button
              type="button"
              onClick={() => setIsDrawerOpen(false)}
              className="text-ac-faint hover:text-ac-ink p-1 rounded-[2px] hover:bg-ac-hover"
              title="Réduire le panneau"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {/* 1. MÉDIAS & REPRISE D'AVANCÉES */}
            {activeSection === 'media' && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-5 px-3 bg-ac-bg hover:bg-ac-sunken border border-dashed border-ac-line-strong hover:border-ac-accent rounded-[2px] flex flex-col items-center justify-center gap-1.5 text-center transition"
                >
                  <Upload className="w-4 h-4 text-ac-accent-ink" />
                  <span className="text-xs font-medium text-ac-ink">
                    Importer MP4 / MOV
                  </span>
                  <span className="text-[10px] text-ac-faint">
                    Sauvegardé automatiquement sur cette page
                  </span>
                </button>

                {videoSource && (
                  <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px]">
                    <div className="text-[10px] text-ac-faint">Vidéo de la page</div>
                    <div className="text-xs text-ac-ink font-medium truncate mt-0.5">
                      {videoSource.name}
                    </div>
                    <div className="text-[10px] text-ac-muted font-mono mt-0.5">
                      {videoSource.duration.toFixed(2)}s
                    </div>
                  </div>
                )}

                {advances.length > 0 && (
                  <div className="pt-2 border-t border-ac-line space-y-1.5">
                    <span className="text-[10px] font-medium text-ac-muted block">
                      Reprendre une avancée enregistrée
                    </span>
                    {advances.slice(0, 4).map((adv) => (
                      <button
                        key={adv.id}
                        type="button"
                        onClick={() => applyAdvanceToPage(adv.id, 'current')}
                        className="w-full p-2 ac-card text-left flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-ac-ink font-medium truncate">
                            {adv.label}
                          </div>
                          <div className="text-[10px] text-ac-faint truncate">
                            {adv.sourcePageTitle}
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-ac-accent-ink shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 2. STYLES EN 1 CLIC */}
            {activeSection === 'vibes' && (
              <div className="space-y-2">
                <p className="text-[11px] text-ac-muted leading-relaxed">
                  Stylisez la vidéo de cette page en un clic sur les temps forts.
                </p>
                {ONE_CLICK_VIBE_PACKS.map((pack) => {
                  const isActive = activeVibePackId === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => applyVibePack(pack.id)}
                      className={`w-full text-left p-3 rounded-[2px] border transition ${
                        isActive
                          ? 'bg-ac-selected border-ac-accent'
                          : 'bg-ac-bg hover:bg-ac-sunken border-ac-line hover:border-ac-line-strong'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-medium text-ac-accent-ink">
                          {pack.nicheLabel}
                        </span>
                        {isActive && <Check className="w-3.5 h-3.5 text-ac-accent-ink" />}
                      </div>
                      <div className="text-xs font-semibold text-ac-ink">
                        {pack.name}
                      </div>
                      <p className="text-[11px] text-ac-muted mt-1 line-clamp-2 leading-snug">
                        {pack.tagline}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 3. BIBLIOTHÈQUE D'EFFETS */}
            {activeSection === 'artcraft' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1">
                  {SIMPLE_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`px-2 py-1 rounded-[2px] text-[11px] border transition ${
                        category === cat.id
                          ? 'bg-ac-selected border-ac-accent text-ac-ink font-medium'
                          : 'bg-ac-action border-ac-line text-ac-muted hover:text-ac-ink'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1">
                  {filteredAssets.map((asset) => (
                    <div
                      key={asset.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-artcraft-id', asset.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => addArtcraftAssetAtTime(asset.id)}
                      className="group flex items-center justify-between px-2.5 py-2 bg-ac-bg hover:bg-ac-hover border border-ac-line hover:border-ac-line-strong rounded-[2px] cursor-pointer transition"
                      title="Cliquer ou glisser sur la timeline"
                    >
                      <div className="min-w-0">
                        <div className="text-xs text-ac-ink font-medium truncate">
                          {asset.name}
                        </div>
                        <div className="text-[10px] text-ac-faint truncate">
                          {asset.description}
                        </div>
                      </div>
                      <Plus className="w-3.5 h-3.5 text-ac-muted group-hover:text-ac-accent-ink shrink-0 ml-2" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. GÉNÉRATEUR IA NANO BANA 3 */}
            {activeSection === 'nanobana' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  generateNanoBanaOverlay(nanoPrompt);
                }}
                className="space-y-3"
              >
                <p className="text-[11px] text-ac-muted leading-relaxed">
                  Générez un calque VFX au curseur ({currentTime.toFixed(1)}s).
                </p>

                <textarea
                  rows={3}
                  value={nanoPrompt}
                  onChange={(e) => setNanoPrompt(e.target.value)}
                  placeholder="Décrivez l'effet visuel..."
                  className="w-full ac-input p-2.5 text-xs resize-none"
                />

                <div className="flex items-center justify-between text-[11px] text-ac-muted">
                  <span>Durée</span>
                  <span className="font-mono text-ac-ink">
                    {selectedSegment.duration.toFixed(1)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={5}
                  step={0.2}
                  value={selectedSegment.duration}
                  onChange={(e) =>
                    setSelectedSegment(currentTime, Number(e.target.value))
                  }
                  className="w-full accent-[#5468FF]"
                />

                <button
                  type="submit"
                  disabled={isNanoGenerating || !nanoPrompt.trim()}
                  onClick={() =>
                    setSelectedSegment(currentTime, selectedSegment.duration)
                  }
                  className="w-full h-8 ac-btn-primary disabled:opacity-50 text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  {isNanoGenerating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Génération...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Générer sur la timeline</span>
                    </>
                  )}
                </button>

                <div className="pt-2 border-t border-ac-line space-y-1">
                  <span className="text-[10px] text-ac-faint">Exemples</span>
                  {NANO_EXAMPLES.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => setNanoPrompt(ex)}
                      className="w-full text-left text-[11px] text-ac-muted hover:text-ac-ink py-1 px-2 rounded-[2px] hover:bg-ac-hover truncate transition"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
