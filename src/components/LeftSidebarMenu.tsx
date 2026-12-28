import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clapperboard,
  Copy,
  Crosshair,
  Diamond,
  Eye,
  EyeOff,
  Film,
  Layers,
  Loader2,
  PanelLeftClose,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
  UserCheck,
  Wand2,
} from 'lucide-react';
import {
  ARTCRAFT_LIBRARY,
  DEFAULT_LAYER_TRANSFORM,
  DEFAULT_PRO_PARAMS,
  ONE_CLICK_VIBE_PACKS,
} from '../data/artcraftLibrary';
import { evaluateLayerTransformAtTime } from '../services/webglCompositor';
import { useEditorStore } from '../store/useEditorStore';
import {
  AiVideoBlendStyle,
  AiVideoMode,
  ArtcraftCategory,
  LayerBlendMode,
  LayerDepthOrder,
} from '../types/editor';

type NavSection = 'aivideo' | 'inspector' | 'media' | 'nanobana' | 'artcraft' | 'grade';

const EDITOR_NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'aivideo', label: 'Vidéo IA', icon: Clapperboard },
  { id: 'inspector', label: 'Calque', icon: Sliders },
  { id: 'media', label: 'Scène', icon: Film },
  { id: 'nanobana', label: 'NB3 IA', icon: Wand2 },
  { id: 'artcraft', label: 'WebGL', icon: Layers },
  { id: 'grade', label: 'Couleur', icon: Sparkles },
];

const SIMPLE_CATEGORIES: Array<{ id: ArtcraftCategory; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'overlay', label: 'Lumière & VFX' },
  { id: 'motion', label: 'Cinétique & HUD' },
  { id: 'transition', label: 'Optique' },
  { id: 'texture', label: '35mm' },
];

const NANO_EXAMPLES = [
  'Portail énergétique bleu électrique tourbillonnant avec étincelles',
  'Fumée volumétrique dense éclairée en contre-jour ambré',
  'Ailes mécaniques cybernétiques en chrome brossé',
  'Éclats de verre flottants en ralenti avec reflets cinéma',
];

const BLEND_MODES: Array<{ id: LayerBlendMode; label: string }> = [
  { id: 'normal', label: 'Normal (Alpha)' },
  { id: 'screen', label: 'Screen (Lumière)' },
  { id: 'add', label: 'Add (HDR Glow)' },
  { id: 'overlay', label: 'Overlay (Contraste)' },
  { id: 'multiply', label: 'Multiply (Ombre)' },
];

export const LeftSidebarMenu: React.FC = () => {
  const [activeSection, setActiveSection] = useState<NavSection>('media');
  const [isDrawerOpen, setIsDrawerOpen] = useState(true);
  const [category, setCategory] = useState<ArtcraftCategory>('all');
  const [nanoPrompt, setNanoPrompt] = useState('');
  const [nanoDepth, setNanoDepth] = useState<LayerDepthOrder>('in_front');
  const [aiVidPrompt, setAiVidPrompt] = useState(
    'Transform the pink portable fan into gleaming 24k solid polished gold with realistic studio specular reflections, keeping hands and environment identical'
  );
  const [aiVidMode, setAiVidMode] = useState<AiVideoMode>('video_edit_v2v');
  const [aiVidBlend, setAiVidBlend] = useState<AiVideoBlendStyle>('wave_wipe');
  const [aiVidDuration, setAiVidDuration] = useState(4);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const workspaceView = useEditorStore((s) => s.workspaceView);
  const pages = useEditorStore((s) => s.pages);
  const activePageId = useEditorStore((s) => s.activePageId);
  const videoSource = useEditorStore((s) => s.videoSource);
  const sceneAnalysis = useEditorStore((s) => s.sceneAnalysis);
  const isAnalyzingScene = useEditorStore((s) => s.isAnalyzingScene);
  const subjectMatte = useEditorStore((s) => s.subjectMatte);
  const isGeneratingMatte = useEditorStore((s) => s.isGeneratingMatte);
  const vfxClips = useEditorStore((s) => s.vfxClips);
  const aiVideoClips = useEditorStore((s) => s.aiVideoClips);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectedAiVideoId = useEditorStore((s) => s.selectedAiVideoId);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isNanoGenerating = useEditorStore((s) => s.isNanoGenerating);
  const isGeneratingAiVideo = useEditorStore((s) => s.isGeneratingAiVideo);
  const aiVideoStatusLabel = useEditorStore((s) => s.aiVideoStatusLabel);
  const heroLookPreview = useEditorStore((s) => s.heroLookPreview);
  const isTrackingLayer = useEditorStore((s) => s.isTrackingLayer);
  const monitorToolMode = useEditorStore((s) => s.monitorToolMode);
  const monitorViewMode = useEditorStore((s) => s.monitorViewMode);
  const activeVibePackId = useEditorStore((s) => s.activeVibePackId);
  const colorGrade = useEditorStore((s) => s.colorGrade);

  const switchToPage = useEditorStore((s) => s.switchToPage);
  const createNewEditorPage = useEditorStore((s) => s.createNewEditorPage);
  const importUserVideo = useEditorStore((s) => s.importUserVideo);
  const reanalyzeCurrentVideoScene = useEditorStore((s) => s.reanalyzeCurrentVideoScene);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setSelectedClipId = useEditorStore((s) => s.setSelectedClipId);
  const setSelectedAiVideoId = useEditorStore((s) => s.setSelectedAiVideoId);
  const previewAiVideoHeroLook = useEditorStore((s) => s.previewAiVideoHeroLook);
  const clearHeroLookPreview = useEditorStore((s) => s.clearHeroLookPreview);
  const generateAiVideoForSegment = useEditorStore((s) => s.generateAiVideoForSegment);
  const updateAiVideoClip = useEditorStore((s) => s.updateAiVideoClip);
  const removeAiVideoClip = useEditorStore((s) => s.removeAiVideoClip);
  const applyVibePack = useEditorStore((s) => s.applyVibePack);
  const updateColorGrade = useEditorStore((s) => s.updateColorGrade);
  const addArtcraftAssetAtTime = useEditorStore((s) => s.addArtcraftAssetAtTime);
  const generateNanoBanaOverlay = useEditorStore((s) => s.generateNanoBanaOverlay);
  const updateLayerMeta = useEditorStore((s) => s.updateLayerMeta);
  const updateLayerTransform = useEditorStore((s) => s.updateLayerTransform);
  const updateLayerProParams = useEditorStore((s) => s.updateLayerProParams);
  const addOrUpdateKeyframeAtCurrentTime = useEditorStore((s) => s.addOrUpdateKeyframeAtCurrentTime);
  const removeLayerKeyframe = useEditorStore((s) => s.removeLayerKeyframe);
  const duplicateVfxClip = useEditorStore((s) => s.duplicateVfxClip);
  const removeVfxClip = useEditorStore((s) => s.removeVfxClip);
  const setMonitorToolMode = useEditorStore((s) => s.setMonitorToolMode);
  const setMonitorViewMode = useEditorStore((s) => s.setMonitorViewMode);
  const trackLayerAtPoint = useEditorStore((s) => s.trackLayerAtPoint);
  const clearLayerTracking = useEditorStore((s) => s.clearLayerTracking);
  const generateRotoMatteForCurrentShot = useEditorStore((s) => s.generateRotoMatteForCurrentShot);
  const updateSubjectMatteParams = useEditorStore((s) => s.updateSubjectMatteParams);
  const clearSubjectMatte = useEditorStore((s) => s.clearSubjectMatte);

  const activePage = pages.find((p) => p.id === activePageId);
  const isOnEditorPage = workspaceView === 'page' && activePage?.kind === 'editor';
  const selectedClip = vfxClips.find((c) => c.id === selectedClipId) || null;

  // Bascule automatiquement sur l'Inspecteur lorsqu'un calque est sélectionné
  useEffect(() => {
    if (selectedClipId) {
      setActiveSection('inspector');
      setIsDrawerOpen(true);
    }
  }, [selectedClipId]);

  const handleEditorNavClick = async (id: NavSection) => {
    if (!isOnEditorPage) {
      const existingEditor = pages.find((p) => p.kind === 'editor');
      if (existingEditor) await switchToPage(existingEditor.id);
      else await createNewEditorPage();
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

  const evaluatedTransform = selectedClip
    ? evaluateLayerTransformAtTime(selectedClip, currentTime)
    : DEFAULT_LAYER_TRANSFORM;
  const selectedPro = selectedClip
    ? { ...DEFAULT_PRO_PARAMS, ...(selectedClip.proParams || {}) }
    : DEFAULT_PRO_PARAMS;

  return (
    <aside className="flex h-full shrink-0 select-none">
      {/* Rail vertical Studio */}
      <nav className="w-14 bg-ac-topbar border-r border-ac-line flex flex-col items-center py-2.5 justify-between z-20">
        <div className="flex flex-col items-center gap-1.5 w-full px-1">
          {EDITOR_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isSelected = isOnEditorPage && activeSection === item.id && isDrawerOpen;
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
                  <span className="absolute left-0 top-1 bottom-1 w-[2px] bg-[#5E7CE2]" />
                )}
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-medium">{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Importer un rush vidéo (MP4, MOV)"
          className="w-10 h-9 shrink-0 ac-btn flex items-center justify-center"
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

      {/* Panneau latéral Studio */}
      {isOnEditorPage && isDrawerOpen && (
        <div className="w-72 bg-ac-surface border-r border-ac-line flex flex-col h-full">
          <div className="h-9 px-3 bg-ac-topbar border-b border-ac-line flex items-center justify-between shrink-0">
            <span className="text-xs font-semibold text-ac-ink">
              {activeSection === 'aivideo' && 'Moteur Vidéo IA (Kie.ai)'}
              {activeSection === 'inspector' && 'Inspecteur & Rotoscopie'}
              {activeSection === 'media' && 'Intelligence Scène & Plans'}
              {activeSection === 'nanobana' && 'Compositing Nano Banana 3'}
              {activeSection === 'artcraft' && 'Shaders & Calques WebGL2'}
              {activeSection === 'grade' && 'Étalonnage & Looks 35mm'}
            </span>
            <button
              type="button"
              onClick={() => setIsDrawerOpen(false)}
              className="text-ac-faint hover:text-ac-ink p-1 rounded-[2px] hover:bg-ac-hover"
              title="Masquer le panneau"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3.5 text-xs">
            {/* 0. MOTEUR VIDÉO IA KIE.AI (V2V / MORPH ALLER-RETOUR / B-ROLL) */}
            {activeSection === 'aivideo' && (
              <div className="space-y-3">
                <p className="text-[11px] text-ac-muted leading-relaxed">
                  Transforme un vrai segment de ta vidéo (matière d’un objet, or massif, décor studio, morphing aller-retour) via <strong>Wan 2.7 Video Edit</strong>, <strong>Kling 4.0</strong> ou <strong>Veo 3.1</strong>.
                </p>

                {/* Choix du mode vidéo IA */}
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['video_edit_v2v', 'V2V Fidèle'],
                      ['keyframe_morph', 'Morph A/R'],
                      ['broll_insert', 'B-Roll Pub'],
                    ] as Array<[AiVideoMode, string]>
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setAiVidMode(m)}
                      className={`h-7 rounded-[2px] border text-[10px] font-medium transition ${
                        aiVidMode === m
                          ? 'bg-ac-selected border-[#E5A93C] text-[#E5A93C]'
                          : 'bg-ac-bg border-ac-line text-ac-muted hover:text-ac-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Prompt de transformation */}
                <textarea
                  rows={3}
                  value={aiVidPrompt}
                  onChange={(e) => setAiVidPrompt(e.target.value)}
                  placeholder="Décris la transformation photoréaliste (ex: transforme le ventilateur en or massif 24 carats...)"
                  className="w-full ac-input p-2.5 text-xs resize-none"
                />

                {/* Plage temporelle & Fusion */}
                <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] space-y-2">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-ac-muted">Segment ciblé</span>
                    <span className="font-mono text-ac-ink">
                      {currentTime.toFixed(1)}s →{' '}
                      {Math.min(videoSource?.duration ?? 10, currentTime + aiVidDuration).toFixed(1)}s ({aiVidDuration}s)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={8}
                    step={1}
                    value={aiVidDuration}
                    onChange={(e) => setAiVidDuration(Number(e.target.value))}
                    className="w-full accent-[#E5A93C]"
                  />

                  <div className="pt-1">
                    <span className="block text-[10px] text-ac-muted mb-1">
                      Intégration WebGL2 sur le rush original
                    </span>
                    <select
                      value={aiVidBlend}
                      onChange={(e) => setAiVidBlend(e.target.value as AiVideoBlendStyle)}
                      className="w-full ac-input h-7 px-2 text-[11px]"
                    >
                      <option value="wave_wipe">Onde lumineuse (Aller-Retour fluide)</option>
                      <option value="dissolve">Fondu cinématique doux</option>
                      <option value="roto_subject">Isolé au Sujet (Roto · fond 8K intact)</option>
                      <option value="roto_background">Isolé au Décor (Roto · mains intactes)</option>
                      <option value="cut">Remplacement complet (Cut)</option>
                    </select>
                  </div>
                </div>

                {/* Aperçu Hero Look 5 secondes via Nano Banana 3 */}
                {heroLookPreview && (
                  <div className="p-2 bg-ac-bg border border-[#E5A93C]/50 rounded-[2px] space-y-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#E5A93C] font-medium">
                        Aperçu Look verrouillé (t={heroLookPreview.time.toFixed(1)}s)
                      </span>
                      <button
                        type="button"
                        onClick={clearHeroLookPreview}
                        className="text-ac-faint hover:text-ac-ink"
                      >
                        Effacer
                      </button>
                    </div>
                    <img
                      src={heroLookPreview.url}
                      alt="Aperçu Look NB3"
                      className="w-full max-h-44 object-contain bg-black rounded-[2px] border border-ac-line"
                    />
                  </div>
                )}

                {/* Boutons d'action : Aperçu 5s + Lancement Vidéo IA */}
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={!videoSource || isNanoGenerating || isGeneratingAiVideo || !aiVidPrompt.trim()}
                    onClick={() => void previewAiVideoHeroLook(aiVidPrompt, currentTime + aiVidDuration * 0.5)}
                    className="w-full h-7 ac-btn disabled:opacity-40 text-[11px] font-medium flex items-center justify-center gap-1.5"
                  >
                    {isNanoGenerating ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin text-[#E5A93C]" />
                        <span>Rendu Aperçu 5s...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3 h-3 text-[#E5A93C]" />
                        <span>1. Prévisualiser le Look (5s · NB3)</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!videoSource || isGeneratingAiVideo || !aiVidPrompt.trim()}
                    onClick={() =>
                      void generateAiVideoForSegment({
                        prompt: aiVidPrompt,
                        mode: aiVidMode,
                        startTime: currentTime,
                        duration: aiVidDuration,
                        blendStyle: aiVidBlend,
                        useHeroFrameLook: true,
                      })
                    }
                    className="w-full h-8 ac-btn-primary disabled:opacity-40 text-xs font-medium flex items-center justify-center gap-1.5"
                  >
                    {isGeneratingAiVideo ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span className="truncate">{aiVideoStatusLabel || 'Génération Vidéo IA...'}</span>
                      </>
                    ) : (
                      <>
                        <Clapperboard className="w-3.5 h-3.5" />
                        <span>2. Générer le Plan Vidéo IA</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Liste des plans Vidéo IA générés */}
                {aiVideoClips.length > 0 && (
                  <div className="pt-2 border-t border-ac-line space-y-2">
                    <span className="text-[11px] font-medium text-ac-muted">
                      Plans Vidéo IA générés ({aiVideoClips.length})
                    </span>
                    {aiVideoClips.map((ac) => (
                      <div
                        key={ac.id}
                        onClick={() => {
                          setSelectedAiVideoId(ac.id);
                          setCurrentTime(ac.startTime);
                        }}
                        className={`p-2 bg-ac-bg border rounded-[2px] space-y-1.5 cursor-pointer ${
                          selectedAiVideoId === ac.id ? 'border-[#E5A93C]' : 'border-ac-line'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="min-w-0">
                            <div className="text-xs text-ac-ink font-medium truncate">
                              {ac.name}
                            </div>
                            <div className="text-[10px] font-mono text-ac-faint">
                              {ac.modelUsed} · {ac.startTime.toFixed(1)}s–{(ac.startTime + ac.duration).toFixed(1)}s
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateAiVideoClip(ac.id, { visible: !ac.visible });
                              }}
                              className="p-1 text-ac-muted hover:text-ac-ink"
                            >
                              {ac.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeAiVideoClip(ac.id);
                              }}
                              className="p-1 text-ac-muted hover:text-[#E05A47]"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <select
                          value={ac.blendStyle}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            updateAiVideoClip(ac.id, {
                              blendStyle: e.target.value as AiVideoBlendStyle,
                            })
                          }
                          className="w-full ac-input h-6 px-1.5 text-[10px]"
                        >
                          <option value="wave_wipe">Onde lumineuse A/R</option>
                          <option value="dissolve">Fondu cinématique</option>
                          <option value="roto_subject">Isolé Sujet (Roto)</option>
                          <option value="roto_background">Isolé Décor (Roto)</option>
                          <option value="cut">Cut complet</option>
                        </select>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 1. INSPECTEUR DE CALQUE & ROTOSCOPIE */}
            {activeSection === 'inspector' && (
              <>
                {/* Bloc Rotoscopie Globale Sujet */}
                <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-ac-ink flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#3CC98E]" />
                      <span>Rotoscopie Sujet</span>
                    </span>
                    {subjectMatte ? (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 bg-[#3CC98E]/15 text-[#3CC98E] rounded-[2px]">
                        Actif
                      </span>
                    ) : (
                      <span className="text-[10px] text-ac-faint">Inactif</span>
                    )}
                  </div>

                  <p className="text-[11px] text-ac-muted leading-snug">
                    Détoure le sujet principal (Nano Banana 3 Segment + flux optique) pour glisser des effets derrière lui.
                  </p>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!videoSource || isGeneratingMatte}
                      onClick={() => generateRotoMatteForCurrentShot()}
                      className="flex-1 h-7 ac-btn text-[11px] font-medium flex items-center justify-center gap-1.5 disabled:opacity-40"
                    >
                      {isGeneratingMatte ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin text-[#3CC98E]" />
                          <span>Détourage...</span>
                        </>
                      ) : (
                        <span>{subjectMatte ? 'Recalculer ce plan' : 'Détourer le sujet'}</span>
                      )}
                    </button>

                    {subjectMatte && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setMonitorViewMode(
                              monitorViewMode === 'matte_xray' ? 'composite' : 'matte_xray'
                            )
                          }
                          title="Inspecter le masque Alpha en Rayons-X"
                          className={`h-7 px-2 rounded-[2px] border text-[11px] font-mono transition ${
                            monitorViewMode === 'matte_xray'
                              ? 'bg-[#3CC98E]/20 border-[#3CC98E] text-[#3CC98E]'
                              : 'ac-btn'
                          }`}
                        >
                          Alpha
                        </button>
                        <button
                          type="button"
                          onClick={clearSubjectMatte}
                          title="Désactiver la rotoscopie"
                          className="h-7 px-1.5 ac-btn text-ac-faint hover:text-[#E05A47]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>

                  {subjectMatte && (
                    <div className="pt-1.5 border-t border-ac-line/60 space-y-2">
                      <div>
                        <div className="flex justify-between text-[11px] text-ac-muted mb-0.5">
                          <span>Adoucissement bord (Feather)</span>
                          <span className="font-mono text-ac-ink">
                            {Math.round(subjectMatte.feather * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={subjectMatte.feather}
                          onChange={(e) =>
                            updateSubjectMatteParams({ feather: Number(e.target.value) })
                          }
                          className="w-full accent-[#3CC98E]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] text-ac-muted mb-0.5">
                          <span>Light Wrap (débord lumineux)</span>
                          <span className="font-mono text-ac-ink">
                            {Math.round(subjectMatte.lightWrapStrength * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={subjectMatte.lightWrapStrength}
                          onChange={(e) =>
                            updateSubjectMatteParams({
                              lightWrapStrength: Number(e.target.value),
                            })
                          }
                          className="w-full accent-[#3CC98E]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Pile des calques si aucun sélectionné, ou réglages complets du calque actif */}
                {!selectedClip ? (
                  <div className="space-y-2">
                    <div className="text-[11px] font-medium text-ac-muted">
                      Pile de compositing ({vfxClips.length})
                    </div>
                    {vfxClips.length === 0 ? (
                      <div className="p-3 bg-ac-bg border border-ac-line rounded-[2px] text-[11px] text-ac-faint leading-relaxed">
                        Sélectionnez un calque sur la timeline ou demandez un effet au superviseur IA à droite.
                      </div>
                    ) : (
                      vfxClips.map((clip) => (
                        <div
                          key={clip.id}
                          onClick={() => setSelectedClipId(clip.id)}
                          className="p-2 bg-ac-bg hover:bg-ac-hover border border-ac-line rounded-[2px] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-[1px] shrink-0"
                              style={{ backgroundColor: clip.color }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs text-ac-ink truncate">{clip.name}</div>
                              <div className="text-[10px] text-ac-faint font-mono">
                                {clip.depthOrder === 'behind_subject' ? 'Derrière sujet' : 'Avant-plan'} ·{' '}
                                {clip.startTime.toFixed(1)}s
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateLayerMeta(clip.id, { visible: clip.visible === false });
                            }}
                            className="text-ac-muted hover:text-ac-ink p-1"
                          >
                            {clip.visible === false ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* En-tête du calque actif */}
                    <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] space-y-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <input
                          type="text"
                          value={selectedClip.name}
                          onChange={(e) =>
                            updateLayerMeta(selectedClip.id, { name: e.target.value })
                          }
                          className="flex-1 bg-transparent text-xs font-semibold text-ac-ink focus:outline-none border-b border-transparent focus:border-ac-accent"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateLayerMeta(selectedClip.id, {
                              visible: selectedClip.visible === false,
                            })
                          }
                          title="Afficher / Masquer"
                          className="p-1 text-ac-muted hover:text-ac-ink"
                        >
                          {selectedClip.visible === false ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateVfxClip(selectedClip.id)}
                          title="Dupliquer le calque"
                          className="p-1 text-ac-muted hover:text-ac-ink"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeVfxClip(selectedClip.id)}
                          title="Supprimer le calque"
                          className="p-1 text-ac-muted hover:text-[#E05A47]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Plan de profondeur : Devant vs Derrière le sujet */}
                      <div className="grid grid-cols-2 gap-1 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateLayerMeta(selectedClip.id, { depthOrder: 'in_front' })
                          }
                          className={`h-7 rounded-[2px] border text-[11px] transition ${
                            selectedClip.depthOrder !== 'behind_subject'
                              ? 'bg-ac-selected border-[#5E7CE2] text-ac-ink font-medium'
                              : 'bg-ac-sunken border-ac-line text-ac-muted hover:text-ac-ink'
                          }`}
                        >
                          Devant le sujet
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateLayerMeta(selectedClip.id, { depthOrder: 'behind_subject' })
                          }
                          className={`h-7 rounded-[2px] border text-[11px] transition ${
                            selectedClip.depthOrder === 'behind_subject'
                              ? 'bg-[#3CC98E]/15 border-[#3CC98E] text-[#3CC98E] font-medium'
                              : 'bg-ac-sunken border-ac-line text-ac-muted hover:text-ac-ink'
                          }`}
                        >
                          Derrière le sujet
                        </button>
                      </div>
                    </div>

                    {/* Suivi Optique 60fps OpenCV */}
                    <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-ac-ink flex items-center gap-1.5">
                          <Crosshair className="w-3.5 h-3.5 text-[#E5A93C]" />
                          <span>Suivi Optique 60 fps</span>
                        </span>
                        {selectedClip.tracking && (
                          <span className="text-[10px] font-mono text-[#E5A93C]">
                            {Math.round(selectedClip.tracking.averageConfidence * 100)}% fiable
                          </span>
                        )}
                      </div>

                      {selectedClip.tracking ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between bg-ac-sunken px-2 py-1.5 rounded-[2px] border border-ac-line">
                            <span className="text-[11px] text-ac-ink truncate">
                              Verrouillé : <strong>{selectedClip.tracking.targetLabel}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => clearLayerTracking(selectedClip.id)}
                              title="Détacher le suivi"
                              className="text-ac-muted hover:text-[#E05A47] p-0.5"
                            >
                              <Unlink className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : null}

                      <button
                        type="button"
                        disabled={isTrackingLayer}
                        onClick={() =>
                          setMonitorToolMode(
                            monitorToolMode === 'pick_track' ? 'transform' : 'pick_track'
                          )
                        }
                        className={`w-full h-7 rounded-[2px] border text-[11px] font-medium flex items-center justify-center gap-1.5 transition ${
                          monitorToolMode === 'pick_track'
                            ? 'bg-[#E5A93C]/20 border-[#E5A93C] text-[#E5A93C]'
                            : 'ac-btn'
                        }`}
                      >
                        {isTrackingLayer ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin text-[#E5A93C]" />
                            <span>Calcul optique OpenCV...</span>
                          </>
                        ) : monitorToolMode === 'pick_track' ? (
                          <span>Cliquez une cible sur la vidéo...</span>
                        ) : (
                          <>
                            <Crosshair className="w-3 h-3 text-[#E5A93C]" />
                            <span>Pointer une cible sur la vidéo</span>
                          </>
                        )}
                      </button>

                      {/* Sujets détectés par Astra en 1 clic */}
                      {sceneAnalysis && sceneAnalysis.entities.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {sceneAnalysis.entities.slice(0, 4).map((ent) => (
                            <button
                              key={ent.id}
                              type="button"
                              disabled={isTrackingLayer}
                              onClick={() =>
                                trackLayerAtPoint(
                                  selectedClip.id,
                                  ent.anchor.x,
                                  ent.anchor.y,
                                  ent.label,
                                  ent.sampleTime
                                )
                              }
                              title={`Suivre "${ent.label}" détecté par Astra`}
                              className="px-1.5 py-0.5 bg-ac-sunken hover:bg-ac-hover border border-ac-line rounded-[2px] text-[10px] text-ac-muted hover:text-ac-ink transition"
                            >
                              + {ent.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Texte éditable pour Titres & HUDs */}
                    {(selectedClip.engine === 'webgl_cinematic_title' ||
                      selectedClip.engine === 'webgl_neon_hud') && (
                      <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] space-y-2">
                        <div className="font-medium text-ac-ink">Texte & Télémétrie</div>
                        <input
                          type="text"
                          value={selectedPro.titleText ?? ''}
                          onChange={(e) =>
                            updateLayerProParams(selectedClip.id, { titleText: e.target.value })
                          }
                          placeholder="Titre principal"
                          className="w-full ac-input px-2 py-1 text-xs"
                        />
                        <input
                          type="text"
                          value={selectedPro.subtitleText ?? ''}
                          onChange={(e) =>
                            updateLayerProParams(selectedClip.id, {
                              subtitleText: e.target.value,
                            })
                          }
                          placeholder="Sous-titre / Données HUD"
                          className="w-full ac-input px-2 py-1 text-xs font-mono"
                        />
                      </div>
                    )}

                    {/* Transformation & Images clés */}
                    <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-ac-ink">Transformation</span>
                        <button
                          type="button"
                          onClick={() => addOrUpdateKeyframeAtCurrentTime(selectedClip.id)}
                          title="Poser une image clé d'animation au curseur"
                          className="px-2 py-0.5 ac-btn text-[10px] flex items-center gap-1 text-[#E5A93C]"
                        >
                          <Diamond className="w-2.5 h-2.5 fill-current" />
                          <span>Image clé</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="flex justify-between text-[10px] text-ac-muted">
                            <span>Pos X</span>
                            <span className="font-mono">
                              {Math.round(evaluatedTransform.x * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.02}
                            max={0.98}
                            step={0.01}
                            value={evaluatedTransform.x}
                            onChange={(e) =>
                              updateLayerTransform(selectedClip.id, { x: Number(e.target.value) })
                            }
                            className="w-full accent-[#5E7CE2]"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] text-ac-muted">
                            <span>Pos Y</span>
                            <span className="font-mono">
                              {Math.round(evaluatedTransform.y * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.02}
                            max={0.98}
                            step={0.01}
                            value={evaluatedTransform.y}
                            onChange={(e) =>
                              updateLayerTransform(selectedClip.id, { y: Number(e.target.value) })
                            }
                            className="w-full accent-[#5E7CE2]"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-[10px] text-ac-muted">
                          <span>Échelle</span>
                          <span className="font-mono">
                            {Math.round(evaluatedTransform.scale * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={2.8}
                          step={0.02}
                          value={evaluatedTransform.scale}
                          onChange={(e) =>
                            updateLayerTransform(selectedClip.id, {
                              scale: Number(e.target.value),
                            })
                          }
                          className="w-full accent-[#5E7CE2]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="flex justify-between text-[10px] text-ac-muted">
                            <span>Rotation</span>
                            <span className="font-mono">
                              {Math.round(evaluatedTransform.rotation)}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            step={1}
                            value={evaluatedTransform.rotation}
                            onChange={(e) =>
                              updateLayerTransform(selectedClip.id, {
                                rotation: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#5E7CE2]"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] text-ac-muted">
                            <span>Opacité</span>
                            <span className="font-mono">
                              {Math.round(evaluatedTransform.opacity * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.05}
                            max={1}
                            step={0.02}
                            value={evaluatedTransform.opacity}
                            onChange={(e) =>
                              updateLayerTransform(selectedClip.id, {
                                opacity: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#5E7CE2]"
                          />
                        </div>
                      </div>

                      {selectedClip.keyframes && selectedClip.keyframes.length > 0 && (
                        <div className="pt-1.5 border-t border-ac-line/60 flex flex-wrap gap-1">
                          {selectedClip.keyframes.map((kf) => (
                            <span
                              key={kf.id}
                              onClick={() => setCurrentTime(kf.time)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-ac-sunken border border-ac-line rounded-[2px] text-[10px] font-mono text-[#E5A93C] cursor-pointer"
                            >
                              ◆ {kf.time.toFixed(2)}s
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeLayerKeyframe(selectedClip.id, kf.id);
                                }}
                                className="hover:text-white ml-0.5"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Fusion, Lumière & Shaders */}
                    <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] space-y-2">
                      <div className="font-medium text-ac-ink">Fusion & Intégration Lumineuse</div>

                      <div className="flex items-center gap-2">
                        <select
                          value={selectedClip.blendMode || 'normal'}
                          onChange={(e) =>
                            updateLayerMeta(selectedClip.id, {
                              blendMode: e.target.value as LayerBlendMode,
                            })
                          }
                          className="flex-1 ac-input h-7 px-2 text-[11px]"
                        >
                          {BLEND_MODES.map((bm) => (
                            <option key={bm.id} value={bm.id}>
                              {bm.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="color"
                          value={selectedClip.color || '#5EEAD4'}
                          onChange={(e) =>
                            updateLayerMeta(selectedClip.id, { color: e.target.value })
                          }
                          title="Teinte d'émission du calque"
                          className="w-7 h-7 bg-transparent border border-ac-line rounded-[2px] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[10px] text-ac-muted">
                          <span>Puissance / Intensité</span>
                          <span className="font-mono">
                            {Math.round(selectedClip.intensity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.02}
                          value={selectedClip.intensity}
                          onChange={(e) =>
                            updateLayerMeta(selectedClip.id, {
                              intensity: Number(e.target.value),
                            })
                          }
                          className="w-full accent-[#5E7CE2]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="flex justify-between text-[10px] text-ac-muted">
                            <span>Optical Bloom</span>
                            <span className="font-mono">
                              {Math.round(selectedPro.bloom * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={selectedPro.bloom}
                            onChange={(e) =>
                              updateLayerProParams(selectedClip.id, {
                                bloom: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#5E7CE2]"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] text-ac-muted">
                            <span>Turbulence</span>
                            <span className="font-mono">
                              {Math.round(selectedPro.turbulence * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={selectedPro.turbulence}
                            onChange={(e) =>
                              updateLayerProParams(selectedClip.id, {
                                turbulence: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#5E7CE2]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="flex justify-between text-[10px] text-ac-muted">
                            <span>Flou cinétique</span>
                            <span className="font-mono">
                              {Math.round(selectedPro.motionBlur * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={selectedPro.motionBlur}
                            onChange={(e) =>
                              updateLayerProParams(selectedClip.id, {
                                motionBlur: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#5E7CE2]"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] text-ac-muted">
                            <span>Décalage Teinte</span>
                            <span className="font-mono">{Math.round(selectedPro.hueShift)}°</span>
                          </div>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            step={2}
                            value={selectedPro.hueShift}
                            onChange={(e) =>
                              updateLayerProParams(selectedClip.id, {
                                hueShift: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#5E7CE2]"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* 2. INTELLIGENCE SCÈNE & PLANS */}
            {activeSection === 'media' && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-4 px-3 bg-ac-bg hover:bg-ac-sunken border border-dashed border-ac-line-strong hover:border-[#5E7CE2] rounded-[2px] flex flex-col items-center justify-center gap-1 text-center transition"
                >
                  <Upload className="w-4 h-4 text-[#5E7CE2]" />
                  <span className="text-xs font-medium text-ac-ink">
                    Importer un rush MP4 / MOV
                  </span>
                  <span className="text-[10px] text-ac-faint">
                    Détection des plans + Vision Astra automatique
                  </span>
                </button>

                {videoSource && (
                  <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-ac-faint">Rush actif</span>
                      <button
                        type="button"
                        disabled={isAnalyzingScene}
                        onClick={reanalyzeCurrentVideoScene}
                        title="Relancer l'analyse visuelle Astra"
                        className="text-ac-muted hover:text-ac-ink p-0.5"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${isAnalyzingScene ? 'animate-spin' : ''}`}
                        />
                      </button>
                    </div>
                    <div className="text-xs text-ac-ink font-medium truncate">
                      {videoSource.name}
                    </div>
                    <div className="text-[11px] text-ac-muted font-mono">
                      {videoSource.width || 1920}×{videoSource.height || 1080} ·{' '}
                      {videoSource.fps || 30} fps · {videoSource.duration.toFixed(2)}s
                    </div>
                  </div>
                )}

                {sceneAnalysis && (
                  <>
                    <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-ac-ink">Lecture Visuelle IA</span>
                        <div className="flex items-center gap-1">
                          {sceneAnalysis.dominantPalette.slice(0, 4).map((hex, i) => (
                            <span
                              key={i}
                              className="w-3 h-3 rounded-[1px] border border-white/15"
                              style={{ backgroundColor: hex }}
                              title={hex}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-[11px] text-ac-muted leading-relaxed">
                        {sceneAnalysis.summary}
                      </p>
                      <div className="text-[10px] text-ac-faint border-t border-ac-line/60 pt-1.5">
                        Lumière : <span className="text-ac-ink">{sceneAnalysis.lightingNotes}</span>
                      </div>
                    </div>

                    {/* Plans détectés */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-medium text-ac-muted">
                        Découpage des plans ({sceneAnalysis.shots.length})
                      </span>
                      {sceneAnalysis.shots.map((shot) => (
                        <button
                          key={shot.id}
                          type="button"
                          onClick={() => setCurrentTime(shot.startTime)}
                          className="w-full text-left p-2 bg-ac-bg hover:bg-ac-hover border border-ac-line rounded-[2px] transition"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-ac-ink">Plan {shot.index}</span>
                            <span className="font-mono text-[10px] text-ac-faint">
                              {shot.startTime.toFixed(1)}s – {shot.endTime.toFixed(1)}s
                            </span>
                          </div>
                          <div className="text-[11px] text-ac-muted truncate mt-0.5">
                            {shot.description}
                          </div>
                        </button>
                      ))}
                    </div>

                    {/* Entités & Ancres détectées */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-medium text-ac-muted">
                        Sujets & Ancres repérés ({sceneAnalysis.entities.length})
                      </span>
                      {sceneAnalysis.entities.map((ent) => (
                        <div
                          key={ent.id}
                          onClick={() => setCurrentTime(ent.sampleTime)}
                          className="p-2 bg-ac-bg hover:bg-ac-hover border border-ac-line rounded-[2px] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs text-ac-ink font-medium truncate">
                              {ent.label}
                            </div>
                            <div className="text-[10px] font-mono text-ac-faint">
                              t={ent.sampleTime.toFixed(2)}s · ({Math.round(ent.anchor.x * 100)}%,{' '}
                              {Math.round(ent.anchor.y * 100)}%)
                            </div>
                          </div>
                          {selectedClip && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void trackLayerAtPoint(
                                  selectedClip.id,
                                  ent.anchor.x,
                                  ent.anchor.y,
                                  ent.label,
                                  ent.sampleTime
                                );
                              }}
                              className="px-2 py-1 ac-btn text-[10px] text-[#E5A93C] shrink-0"
                            >
                              Suivre
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* 3. COMPOSITING NANO BANANA 3 CONDITIONNÉ PAR LA FRAME */}
            {activeSection === 'nanobana' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void generateNanoBanaOverlay(nanoPrompt, nanoDepth);
                }}
                className="space-y-3"
              >
                <p className="text-[11px] text-ac-muted leading-relaxed">
                  Génère un élément RGBA détouré via <strong>Nano Banana 3</strong> en utilisant la frame actuelle ({currentTime.toFixed(2)}s) comme référence d’angle et de lumière.
                </p>

                <textarea
                  rows={3}
                  value={nanoPrompt}
                  onChange={(e) => setNanoPrompt(e.target.value)}
                  placeholder="Ex: Portail énergétique cyan avec étincelles..."
                  className="w-full ac-input p-2.5 text-xs resize-none"
                />

                <div>
                  <span className="block text-[11px] text-ac-muted mb-1.5">
                    Plan d’insertion dans la scène
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNanoDepth('in_front')}
                      className={`h-7 rounded-[2px] border text-[11px] transition ${
                        nanoDepth === 'in_front'
                          ? 'bg-ac-selected border-[#5E7CE2] text-ac-ink font-medium'
                          : 'bg-ac-bg border-ac-line text-ac-muted'
                      }`}
                    >
                      Devant le sujet
                    </button>
                    <button
                      type="button"
                      onClick={() => setNanoDepth('behind_subject')}
                      className={`h-7 rounded-[2px] border text-[11px] transition ${
                        nanoDepth === 'behind_subject'
                          ? 'bg-[#3CC98E]/15 border-[#3CC98E] text-[#3CC98E] font-medium'
                          : 'bg-ac-bg border-ac-line text-ac-muted'
                      }`}
                    >
                      Derrière le sujet
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isNanoGenerating || !nanoPrompt.trim()}
                  className="w-full h-8 ac-btn-primary disabled:opacity-45 text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  {isNanoGenerating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Rendu RGBA Kie.ai...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Générer le calque RGBA</span>
                    </>
                  )}
                </button>

                <div className="pt-2 border-t border-ac-line space-y-1">
                  <span className="text-[10px] text-ac-faint">Idées de compositing</span>
                  {NANO_EXAMPLES.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => setNanoPrompt(ex)}
                      className="w-full text-left text-[11px] text-ac-muted hover:text-ac-ink py-1 px-2 rounded-[2px] hover:bg-ac-hover line-clamp-1 transition"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              </form>
            )}

            {/* 4. BIBLIOTHÈQUE SHADERS & CALQUES WEBGL2 */}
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
                          ? 'bg-ac-selected border-[#5E7CE2] text-ac-ink font-medium'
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
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-1.5 h-1.5 rounded-[1px] shrink-0"
                            style={{ backgroundColor: asset.accentColor }}
                          />
                          <span className="text-xs text-ac-ink font-medium truncate">
                            {asset.name}
                          </span>
                        </div>
                        <div className="text-[10px] text-ac-faint truncate mt-0.5">
                          {asset.description}
                        </div>
                      </div>
                      <Plus className="w-3.5 h-3.5 text-ac-muted group-hover:text-ac-ink shrink-0 ml-2" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 5. ÉTALONNAGE & LOOKS */}
            {activeSection === 'grade' && (
              <div className="space-y-3">
                <div className="p-2.5 bg-ac-bg border border-ac-line rounded-[2px] space-y-2">
                  <div className="font-medium text-ac-ink">Étalonnage Primaire</div>
                  {(
                    [
                      ['contrast', 'Contraste', 0.7, 1.4, 0.02],
                      ['saturation', 'Saturation', 0.2, 1.8, 0.02],
                      ['brightness', 'Exposition', 0.7, 1.3, 0.02],
                      ['vignette', 'Vignette optique', 0, 0.7, 0.02],
                    ] as Array<[keyof typeof colorGrade, string, number, number, number]>
                  ).map(([key, label, min, max, step]) => (
                    <div key={key}>
                      <div className="flex justify-between text-[10px] text-ac-muted">
                        <span>{label}</span>
                        <span className="font-mono">
                          {Number(colorGrade[key] ?? 1).toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={Number(colorGrade[key] ?? 1)}
                        onChange={(e) =>
                          updateColorGrade({ [key]: Number(e.target.value) })
                        }
                        className="w-full accent-[#5E7CE2]"
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-ac-muted">
                    Looks automatiques synchronisés au rythme
                  </span>
                  {ONE_CLICK_VIBE_PACKS.map((pack) => {
                    const isActive = activeVibePackId === pack.id;
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => applyVibePack(pack.id)}
                        className={`w-full text-left p-2.5 rounded-[2px] border transition ${
                          isActive
                            ? 'bg-ac-selected border-[#5E7CE2]'
                            : 'bg-ac-bg hover:bg-ac-sunken border-ac-line'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-ac-ink">
                            {pack.name}
                          </span>
                          {isActive && <Check className="w-3.5 h-3.5 text-[#5E7CE2]" />}
                        </div>
                        <p className="text-[10px] text-ac-muted mt-0.5 line-clamp-2">
                          {pack.tagline}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
