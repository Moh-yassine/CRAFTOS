import { create } from 'zustand';
import {
  ARTCRAFT_LIBRARY,
  createDefaultLayerFields,
  DEFAULT_LAYER_TRANSFORM,
  DEFAULT_PRO_PARAMS,
  getArtcraftAssetById,
  NEUTRAL_GRADE,
  ONE_CLICK_VIBE_PACKS,
} from '../data/artcraftLibrary';
import { detectBeatsFromFile } from '../services/beatDetectorService';
import { sendDirectorPromptToChatGpt6 } from '../services/chatGptService';
import { uploadBase64ToKie } from '../services/kieAiClient';
import {
  generateAiVideoSegment,
  generateHeroLookFrame,
} from '../services/kieVideoService';
import { generateVfxWithNanoBana3 } from '../services/nanoBanaService';
import {
  loadMediaBlob,
  loadWorkspaceSnapshot,
  saveMediaBlob,
  saveWorkspaceSnapshot,
} from '../services/projectStorageService';
import {
  analyzeVideoWithAstraVision,
  extractServerFrame,
  generateSubjectMatteTrack,
  ingestVideoOnLocalEngine,
  runOpticalTracking,
} from '../services/videoIntelligenceService';
import { evaluateLayerTransformAtTime } from '../services/webglCompositor';
import {
  AiVideoBlendStyle,
  AiVideoMode,
  AiVideoSegmentClip,
  AspectRatio,
  AudioTrackData,
  ChatMessage,
  ColorGradeConfig,
  InstalledCraftApp,
  LayerDepthOrder,
  LayerKeyframe,
  LayerProParams,
  LayerTransform,
  MonitorToolMode,
  MonitorViewMode,
  ProjectAdvance,
  ProjectPage,
  SubjectMatteTrack,
  TimelineCommandAction,
  TimelineVfxClip,
  VideoSceneAnalysis,
  VideoSource,
  WorkspaceView,
} from '../types/editor';

function formatNowTime(): string {
  return new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface HistorySnapshot {
  vfxClips: TimelineVfxClip[];
  colorGrade: ColorGradeConfig;
  activeVibePackId: string | null;
  speedRampEnabled: boolean;
}

function cloneClips(clips: TimelineVfxClip[]): TimelineVfxClip[] {
  return JSON.parse(JSON.stringify(clips)) as TimelineVfxClip[];
}

function ensureClipDefaults(clip: TimelineVfxClip): TimelineVfxClip {
  const def = createDefaultLayerFields(clip.engine, {
    depthOrder: clip.depthOrder,
    blendMode: clip.blendMode,
    transform: clip.transform,
    proParams: clip.proParams,
  });
  return {
    ...clip,
    visible: clip.visible ?? true,
    depthOrder: clip.depthOrder ?? def.depthOrder,
    blendMode: clip.blendMode ?? def.blendMode,
    transform: {
      ...DEFAULT_LAYER_TRANSFORM,
      ...(def.transform || {}),
      ...(clip.transform || {}),
    },
    proParams: {
      ...DEFAULT_PRO_PARAMS,
      ...(def.proParams || {}),
      ...(clip.proParams || {}),
    },
  };
}

function createBlankEditorPage(index: number, title?: string): ProjectPage {
  return {
    id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: title || `Séquence ${index}`,
    kind: 'editor',
    notes: '',
    updatedAt: formatNowTime(),
    sceneAnalysis: null,
    subjectMatte: null,
    audioTrack: null,
    vfxClips: [],
    activeVibePackId: null,
    colorGrade: NEUTRAL_GRADE,
    speedRampEnabled: false,
    aspectRatio: '16:9',
    chatMessages: [
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        content:
          'Importez un rush **MP4 ou MOV**. J’analyserai automatiquement les plans, la lumière et les sujets avec **gpt-6-3-astra** pour préparer le tracking optique et le compositing **Nano Banana 3**.',
        timestamp: formatNowTime(),
      },
    ],
  };
}

const blobUrlCache = new Map<string, string>();

async function resolveBlobUrl(blobKey?: string): Promise<string | null> {
  if (!blobKey) return null;
  const cached = blobUrlCache.get(blobKey);
  if (cached) return cached;
  const blob = await loadMediaBlob(blobKey);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  blobUrlCache.set(blobKey, url);
  return url;
}

interface EditorState {
  workspaceView: WorkspaceView;
  pages: ProjectPage[];
  activePageId: string;
  advances: ProjectAdvance[];
  lastSavedAt: string | null;

  isToolLauncherOpen: boolean;
  isAdvancesOpen: boolean;
  installedCraftApps: Record<string, InstalledCraftApp>;

  // État actif de la séquence
  videoSource: VideoSource | null;
  sceneAnalysis: VideoSceneAnalysis | null;
  subjectMatte: SubjectMatteTrack | null;
  audioTrack: AudioTrackData | null;
  vfxClips: TimelineVfxClip[];
  aiVideoClips: AiVideoSegmentClip[];
  selectedClipId: string | null;
  selectedAiVideoId: string | null;
  selectedSegment: { start: number; duration: number };
  pageNotes: string;

  // Historique Undo / Redo
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];

  // Moniteur & Outils interactifs
  currentTime: number;
  isPlaying: boolean;
  beforeAfterOriginal: boolean;
  monitorViewMode: MonitorViewMode;
  splitAbPosition: number;
  monitorToolMode: MonitorToolMode;
  showGizmos: boolean;
  aspectRatio: AspectRatio;

  // Style & Colorimétrie
  activeVibePackId: string | null;
  colorGrade: ColorGradeConfig;
  speedRampEnabled: boolean;

  // Co-Director IA & Tâches CV
  chatMessages: ChatMessage[];
  pinnedChatLayerId: string | null;
  visionFeedbackEnabled: boolean;
  isChatLoading: boolean;
  isNanoGenerating: boolean;
  isAnalyzingBeats: boolean;
  isAnalyzingScene: boolean;
  isTrackingLayer: boolean;
  isGeneratingMatte: boolean;
  isGeneratingAiVideo: boolean;
  aiVideoStatusLabel: string | null;
  heroLookPreview: {
    url: string;
    prompt: string;
    time: number;
  } | null;
  isExportModalOpen: boolean;
  lastToast: string | null;

  // Initialisation & Persistance
  initWorkspace: () => Promise<void>;
  persistActivePage: () => Promise<void>;

  // Historique
  pushUndoSnapshot: () => void;
  undo: () => void;
  redo: () => void;

  // Navigation Pages & Outils Craft
  setWorkspaceView: (view: WorkspaceView) => void;
  setToolLauncherOpen: (open: boolean) => void;
  setAdvancesOpen: (open: boolean) => void;
  createNewEditorPage: (title?: string) => Promise<void>;
  switchToPage: (pageId: string) => Promise<void>;
  renamePage: (pageId: string, newTitle: string) => void;
  closePage: (pageId: string) => Promise<void>;
  setPageNotes: (notes: string) => void;
  openCraftApp: (appId: string, forceNewPage?: boolean) => Promise<void>;

  // Avancées
  saveCurrentPageAdvance: (customLabel?: string) => Promise<void>;
  importExternalFileAsAdvance: (file: File, customLabel?: string) => Promise<void>;
  applyAdvanceToPage: (advanceId: string, target: 'current' | 'new_page') => Promise<void>;
  deleteAdvance: (advanceId: string) => Promise<void>;

  // Contrôles Moniteur
  setCurrentTime: (time: number) => void;
  stepFrame: (deltaFrames: number) => void;
  togglePlay: () => void;
  setIsPlaying: (playing: boolean) => void;
  setBeforeAfterOriginal: (isOriginal: boolean) => void;
  setMonitorViewMode: (mode: MonitorViewMode) => void;
  setSplitAbPosition: (pos: number) => void;
  setMonitorToolMode: (mode: MonitorToolMode) => void;
  setShowGizmos: (show: boolean) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  toggleSpeedRamp: () => void;
  updateColorGrade: (patch: Partial<ColorGradeConfig>) => void;
  setSelectedClipId: (id: string | null) => void;
  setSelectedSegment: (start: number, duration: number) => void;
  setExportModalOpen: (open: boolean) => void;
  setPinnedChatLayerId: (id: string | null) => void;
  setVisionFeedbackEnabled: (enabled: boolean) => void;
  showToast: (msg: string) => void;

  // Montage, Calques VFX & Keyframes
  importUserVideo: (file: File) => Promise<void>;
  reanalyzeCurrentVideoScene: () => Promise<void>;
  applyVibePack: (packId: string) => void;
  addArtcraftAssetAtTime: (assetId: string, time?: number) => void;
  removeVfxClip: (clipId: string) => void;
  duplicateVfxClip: (clipId: string) => void;
  updateVfxClipIntensity: (clipId: string, intensity: number) => void;
  updateLayerTiming: (clipId: string, startTime: number, duration: number) => void;
  updateLayerMeta: (
    clipId: string,
    patch: Partial<Pick<TimelineVfxClip, 'name' | 'visible' | 'depthOrder' | 'blendMode' | 'color' | 'intensity' | 'secondaryAnchor'>>
  ) => void;
  updateLayerTransform: (clipId: string, patch: Partial<LayerTransform>, recordUndo?: boolean) => void;
  updateLayerProParams: (clipId: string, patch: Partial<LayerProParams>) => void;
  addOrUpdateKeyframeAtCurrentTime: (clipId: string) => void;
  removeLayerKeyframe: (clipId: string, keyframeId: string) => void;
  snapClipsToBeats: () => void;
  clearAllVfx: () => void;

  // Tracking Optique 60fps & Rotoscopie Sujet
  trackLayerAtPoint: (clipId: string, x: number, y: number, label?: string, anchorTime?: number) => Promise<void>;
  clearLayerTracking: (clipId: string) => void;
  generateRotoMatteForCurrentShot: (subjectPrompt?: string, subjectBox?: [number, number, number, number]) => Promise<void>;
  updateSubjectMatteParams: (patch: Partial<Pick<SubjectMatteTrack, 'feather' | 'lightWrapStrength'>>) => void;
  clearSubjectMatte: () => void;

  // Co-Director IA (gpt-6-3-astra + nano-banana-3 + Vidéo IA Kie.ai)
  sendChatPrompt: (prompt: string) => Promise<void>;
  generateNanoBanaOverlay: (prompt: string, depthOrder?: LayerDepthOrder) => Promise<void>;
  setSelectedAiVideoId: (id: string | null) => void;
  previewAiVideoHeroLook: (prompt: string, timeSec?: number) => Promise<void>;
  clearHeroLookPreview: () => void;
  generateAiVideoForSegment: (params: {
    prompt: string;
    mode: AiVideoMode;
    startTime: number;
    duration: number;
    blendStyle?: AiVideoBlendStyle;
    name?: string;
    useHeroFrameLook?: boolean;
    heroLookPrompt?: string;
  }) => Promise<void>;
  updateAiVideoClip: (id: string, patch: Partial<AiVideoSegmentClip>) => void;
  removeAiVideoClip: (id: string) => void;
  executeTimelineActions: (actions: TimelineCommandAction[]) => Promise<void>;
}

const initialFirstPage = createBlankEditorPage(1, 'Séquence 1 · Studio VFX');

export const useEditorStore = create<EditorState>((set, get) => ({
  workspaceView: 'page',
  pages: [initialFirstPage],
  activePageId: initialFirstPage.id,
  advances: [],
  lastSavedAt: null,

  isToolLauncherOpen: false,
  isAdvancesOpen: false,
  installedCraftApps: {},

  videoSource: null,
  sceneAnalysis: null,
  subjectMatte: null,
  audioTrack: null,
  vfxClips: [],
  aiVideoClips: [],
  selectedClipId: null,
  selectedAiVideoId: null,
  selectedSegment: { start: 0, duration: 2.5 },
  pageNotes: '',

  undoStack: [],
  redoStack: [],

  currentTime: 0,
  isPlaying: false,
  beforeAfterOriginal: false,
  monitorViewMode: 'composite',
  splitAbPosition: 0.5,
  monitorToolMode: 'transform',
  showGizmos: true,
  aspectRatio: '16:9',

  activeVibePackId: null,
  colorGrade: NEUTRAL_GRADE,
  speedRampEnabled: false,

  chatMessages: initialFirstPage.chatMessages,
  pinnedChatLayerId: null,
  visionFeedbackEnabled: true,
  isChatLoading: false,
  isNanoGenerating: false,
  isAnalyzingBeats: false,
  isAnalyzingScene: false,
  isTrackingLayer: false,
  isGeneratingMatte: false,
  isGeneratingAiVideo: false,
  aiVideoStatusLabel: null,
  heroLookPreview: null,
  isExportModalOpen: false,
  lastToast: null,

  pushUndoSnapshot: () => {
    const s = get();
    const snap: HistorySnapshot = {
      vfxClips: cloneClips(s.vfxClips),
      colorGrade: { ...s.colorGrade },
      activeVibePackId: s.activeVibePackId,
      speedRampEnabled: s.speedRampEnabled,
    };
    set({
      undoStack: [...s.undoStack.slice(-29), snap],
      redoStack: [],
    });
  },

  undo: () => {
    const { undoStack, redoStack, vfxClips, colorGrade, activeVibePackId, speedRampEnabled } = get();
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    const currentSnap: HistorySnapshot = {
      vfxClips: cloneClips(vfxClips),
      colorGrade: { ...colorGrade },
      activeVibePackId,
      speedRampEnabled,
    };
    set({
      vfxClips: prev.vfxClips,
      colorGrade: prev.colorGrade,
      activeVibePackId: prev.activeVibePackId,
      speedRampEnabled: prev.speedRampEnabled,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, currentSnap],
    });
    void get().persistActivePage();
    get().showToast('Action annulée');
  },

  redo: () => {
    const { undoStack, redoStack, vfxClips, colorGrade, activeVibePackId, speedRampEnabled } = get();
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const currentSnap: HistorySnapshot = {
      vfxClips: cloneClips(vfxClips),
      colorGrade: { ...colorGrade },
      activeVibePackId,
      speedRampEnabled,
    };
    set({
      vfxClips: next.vfxClips,
      colorGrade: next.colorGrade,
      activeVibePackId: next.activeVibePackId,
      speedRampEnabled: next.speedRampEnabled,
      undoStack: [...undoStack, currentSnap],
      redoStack: redoStack.slice(0, -1),
    });
    void get().persistActivePage();
    get().showToast('Action rétablie');
  },

  initWorkspace: async () => {
    try {
      const resp = await fetch('/craft-apps/manifest.json');
      if (resp.ok) {
        const apps = (await resp.json()) as Record<string, InstalledCraftApp>;
        set({ installedCraftApps: apps });
      }
    } catch {
      // Ignore
    }

    const saved = await loadWorkspaceSnapshot();
    if (saved && saved.pages.length > 0) {
      const targetId = saved.pages.some((p) => p.id === saved.activePageId)
        ? saved.activePageId
        : saved.pages[0].id;
      const activePage = saved.pages.find((p) => p.id === targetId) || saved.pages[0];

      let restoredVideo: VideoSource | null = null;
      if (activePage.kind === 'editor' && activePage.videoName) {
        const blobUrl = await resolveBlobUrl(activePage.videoBlobKey);
        const videoUrl = activePage.videoServerUrl || blobUrl;
        if (videoUrl) {
          restoredVideo = {
            name: activePage.videoName,
            url: blobUrl || videoUrl,
            serverVideoUrl: activePage.videoServerUrl,
            mediaId: activePage.videoMediaId,
            duration: activePage.videoDuration || 16,
            blobKey: activePage.videoBlobKey,
            width: activePage.videoWidth,
            height: activePage.videoHeight,
            fps: activePage.videoFps,
          };
        }
      }

      set({
        pages: saved.pages,
        activePageId: activePage.id,
        advances: saved.advances || [],
        lastSavedAt: saved.savedAt,
        videoSource: restoredVideo,
        sceneAnalysis: activePage.sceneAnalysis || null,
        subjectMatte: activePage.subjectMatte || null,
        audioTrack: activePage.audioTrack,
        vfxClips: (activePage.vfxClips || []).map(ensureClipDefaults),
        aiVideoClips: activePage.aiVideoClips || [],
        activeVibePackId: activePage.activeVibePackId,
        colorGrade: activePage.colorGrade || NEUTRAL_GRADE,
        speedRampEnabled: activePage.speedRampEnabled || false,
        aspectRatio: activePage.aspectRatio || '16:9',
        chatMessages: activePage.chatMessages || initialFirstPage.chatMessages,
        pageNotes: activePage.notes || '',
        currentTime: 0,
        isPlaying: false,
      });
    }
  },

  persistActivePage: async () => {
    const s = get();
    const now = formatNowTime();
    const updatedPages = s.pages.map((p) => {
      if (p.id !== s.activePageId) return p;
      if (p.kind === 'craft_app') {
        return { ...p, notes: s.pageNotes, updatedAt: now };
      }
      return {
        ...p,
        notes: s.pageNotes,
        updatedAt: now,
        videoName: s.videoSource?.name,
        videoDuration: s.videoSource?.duration,
        videoBlobKey: s.videoSource?.blobKey,
        videoMediaId: s.videoSource?.mediaId,
        videoServerUrl: s.videoSource?.serverVideoUrl,
        videoWidth: s.videoSource?.width,
        videoHeight: s.videoSource?.height,
        videoFps: s.videoSource?.fps,
        sceneAnalysis: s.sceneAnalysis,
        subjectMatte: s.subjectMatte,
        audioTrack: s.audioTrack,
        vfxClips: s.vfxClips,
        aiVideoClips: s.aiVideoClips,
        activeVibePackId: s.activeVibePackId,
        colorGrade: s.colorGrade,
        speedRampEnabled: s.speedRampEnabled,
        aspectRatio: s.aspectRatio,
        chatMessages: s.chatMessages,
      };
    });

    set({ pages: updatedPages, lastSavedAt: now });
    try {
      await saveWorkspaceSnapshot({
        pages: updatedPages,
        activePageId: s.activePageId,
        advances: s.advances,
        savedAt: now,
      });
    } catch {
      // Ignore quota errors
    }
  },

  setWorkspaceView: (view) => set({ workspaceView: view }),
  setToolLauncherOpen: (open) => set({ isToolLauncherOpen: open }),
  setAdvancesOpen: (open) => set({ isAdvancesOpen: open }),

  createNewEditorPage: async (title) => {
    await get().persistActivePage();
    const count = get().pages.length + 1;
    const newPage = createBlankEditorPage(count, title || `Séquence ${count}`);
    set((s) => ({
      workspaceView: 'page',
      isPlaying: false,
      pages: [...s.pages, newPage],
      activePageId: newPage.id,
      videoSource: null,
      sceneAnalysis: null,
      subjectMatte: null,
      audioTrack: null,
      vfxClips: [],
      undoStack: [],
      redoStack: [],
      selectedClipId: null,
      pinnedChatLayerId: null,
      activeVibePackId: null,
      colorGrade: NEUTRAL_GRADE,
      speedRampEnabled: false,
      aspectRatio: '16:9',
      chatMessages: newPage.chatMessages,
      pageNotes: '',
      currentTime: 0,
    }));
    await get().persistActivePage();
    get().showToast(`${newPage.title} créée`);
  },

  switchToPage: async (pageId) => {
    const currentId = get().activePageId;
    if (pageId === currentId && get().workspaceView === 'page') return;

    await get().persistActivePage();
    const target = get().pages.find((p) => p.id === pageId);
    if (!target) return;

    let nextVideo: VideoSource | null = null;
    if (target.kind === 'editor' && target.videoName) {
      const blobUrl = await resolveBlobUrl(target.videoBlobKey);
      const url = blobUrl || target.videoServerUrl;
      if (url) {
        nextVideo = {
          name: target.videoName,
          url,
          serverVideoUrl: target.videoServerUrl,
          mediaId: target.videoMediaId,
          duration: target.videoDuration || 16,
          blobKey: target.videoBlobKey,
          width: target.videoWidth,
          height: target.videoHeight,
          fps: target.videoFps,
        };
      }
    }

    set({
      workspaceView: 'page',
      activePageId: target.id,
      isPlaying: false,
      currentTime: 0,
      selectedClipId: null,
      pinnedChatLayerId: null,
      undoStack: [],
      redoStack: [],
      videoSource: nextVideo,
      sceneAnalysis: target.sceneAnalysis || null,
      subjectMatte: target.subjectMatte || null,
      audioTrack: target.audioTrack,
      vfxClips: (target.vfxClips || []).map(ensureClipDefaults),
      activeVibePackId: target.activeVibePackId,
      colorGrade: target.colorGrade || NEUTRAL_GRADE,
      speedRampEnabled: target.speedRampEnabled || false,
      aspectRatio: target.aspectRatio || '16:9',
      chatMessages: target.chatMessages || initialFirstPage.chatMessages,
      pageNotes: target.notes || '',
    });
  },

  renamePage: (pageId, newTitle) => {
    const clean = newTitle.trim();
    if (!clean) return;
    set((s) => ({
      pages: s.pages.map((p) => (p.id === pageId ? { ...p, title: clean } : p)),
    }));
    void get().persistActivePage();
  },

  closePage: async (pageId) => {
    const { pages, activePageId } = get();
    if (pages.length <= 1) {
      get().showToast('Au moins une séquence doit rester ouverte');
      return;
    }
    const remaining = pages.filter((p) => p.id !== pageId);
    set({ pages: remaining });
    if (activePageId === pageId) {
      await get().switchToPage(remaining[remaining.length - 1].id);
    }
    await get().persistActivePage();
  },

  setPageNotes: (notes) => {
    set({ pageNotes: notes });
    void get().persistActivePage();
  },

  openCraftApp: async (appId, forceNewPage = false) => {
    let apps = get().installedCraftApps;
    if (!apps[appId]) {
      try {
        const resp = await fetch('/craft-apps/manifest.json');
        if (resp.ok) {
          apps = (await resp.json()) as Record<string, InstalledCraftApp>;
          set({ installedCraftApps: apps });
        }
      } catch {
        // Ignore
      }
    }

    const target = apps[appId];
    if (!target) {
      get().showToast(`Outil non installé : ${appId}`);
      return;
    }

    set({ isToolLauncherOpen: false });

    if (target.kind === 'web' && target.entry) {
      await get().persistActivePage();
      const existingPage = !forceNewPage
        ? get().pages.find((p) => p.kind === 'craft_app' && p.craftAppId === appId)
        : undefined;

      if (existingPage) {
        await get().switchToPage(existingPage.id);
        return;
      }

      const count = get().pages.length + 1;
      const craftPage: ProjectPage = {
        id: `page-${appId}-${Date.now()}`,
        title: `Outil ${count} · ${target.name}`,
        kind: 'craft_app',
        craftAppId: appId,
        notes: '',
        updatedAt: formatNowTime(),
        audioTrack: null,
        vfxClips: [],
        activeVibePackId: null,
        colorGrade: NEUTRAL_GRADE,
        speedRampEnabled: false,
        aspectRatio: '16:9',
        chatMessages: [],
      };

      set((s) => ({
        workspaceView: 'page',
        isPlaying: false,
        pages: [...s.pages, craftPage],
        activePageId: craftPage.id,
        pageNotes: '',
      }));
      await get().persistActivePage();
      return;
    }

    if (target.kind === 'macos') {
      get().showToast(`Ouverture de ${target.name}...`);
      try {
        const resp = await fetch(`/api/craft/launch?app=${encodeURIComponent(appId)}`);
        const res = await resp.json();
        if (!res.ok) get().showToast(`Impossible d'ouvrir ${target.name}`);
      } catch {
        get().showToast(`Erreur de lancement pour ${target.name}`);
      }
    }
  },

  saveCurrentPageAdvance: async (customLabel) => {
    await get().persistActivePage();
    const s = get();
    const activePage = s.pages.find((p) => p.id === s.activePageId);
    if (!activePage) return;

    let thumb: string | undefined;
    if (activePage.kind === 'editor') {
      const canvas = document.getElementById('craft-monitor-canvas') as HTMLCanvasElement | null;
      if (canvas) {
        try {
          thumb = canvas.toDataURL('image/jpeg', 0.78);
        } catch {
          thumb = undefined;
        }
      }
    }

    const toolName =
      activePage.kind === 'craft_app' && activePage.craftAppId
        ? s.installedCraftApps[activePage.craftAppId]?.name || activePage.craftAppId
        : 'Studio VFX';

    const stepNum = s.advances.length + 1;
    const advance: ProjectAdvance = {
      id: `adv-${Date.now()}`,
      label: customLabel?.trim() || `Version #${stepNum} — ${activePage.title}`,
      sourcePageId: activePage.id,
      sourcePageTitle: activePage.title,
      toolName,
      createdAt: formatNowTime(),
      thumbnailDataUrl: thumb,
      notes: s.pageNotes,
      mediaBlobKey: s.videoSource?.blobKey,
      mediaFileName: s.videoSource?.name,
      mediaDuration: s.videoSource?.duration,
      audioTrack: s.audioTrack,
      vfxClips: cloneClips(s.vfxClips),
      activeVibePackId: s.activeVibePackId,
      colorGrade: { ...s.colorGrade },
      speedRampEnabled: s.speedRampEnabled,
      aspectRatio: s.aspectRatio,
    };

    set({ advances: [advance, ...s.advances], isAdvancesOpen: true });
    await get().persistActivePage();
    get().showToast('Version enregistrée dans les Avancées');
  },

  importExternalFileAsAdvance: async (file, customLabel) => {
    const s = get();
    const activePage = s.pages.find((p) => p.id === s.activePageId);
    const blobKey = `blob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await saveMediaBlob(blobKey, file);
    const objUrl = URL.createObjectURL(file);
    blobUrlCache.set(blobKey, objUrl);

    let thumb: string | undefined;
    let duration: number | undefined;
    if (file.type.startsWith('image/')) {
      thumb = objUrl;
    } else if (file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name)) {
      duration = await new Promise<number>((resolve) => {
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.onloadedmetadata = () =>
          resolve(Number.isFinite(v.duration) && v.duration > 0.5 ? v.duration : 16);
        v.onerror = () => resolve(16);
        v.src = objUrl;
      });
    }

    const advance: ProjectAdvance = {
      id: `adv-file-${Date.now()}`,
      label: customLabel?.trim() || file.name,
      sourcePageId: activePage?.id || 'external',
      sourcePageTitle: activePage?.title || 'Import',
      toolName: 'Média importé',
      createdAt: formatNowTime(),
      thumbnailDataUrl: thumb,
      mediaBlobKey: blobKey,
      mediaFileName: file.name,
      mediaMimeType: file.type,
      mediaDuration: duration,
    };

    set((st) => ({ advances: [advance, ...st.advances], isAdvancesOpen: true }));
    await get().persistActivePage();
    get().showToast(`Média "${file.name}" ajouté aux Avancées`);
  },

  applyAdvanceToPage: async (advanceId, target) => {
    const adv = get().advances.find((a) => a.id === advanceId);
    if (!adv) return;

    if (target === 'new_page') {
      await get().createNewEditorPage(`Suite · ${adv.label.slice(0, 22)}`);
    } else {
      const current = get().pages.find((p) => p.id === get().activePageId);
      if (current?.kind !== 'editor') {
        await get().createNewEditorPage(`Séquence · ${adv.label.slice(0, 20)}`);
      }
    }

    if (adv.mediaBlobKey && adv.mediaFileName) {
      const blob = await loadMediaBlob(adv.mediaBlobKey);
      if (blob && (blob.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(adv.mediaFileName))) {
        const fileObj = new File([blob], adv.mediaFileName, {
          type: blob.type || 'video/mp4',
        });
        await get().importUserVideo(fileObj);
      }
    }

    set((s) => ({
      workspaceView: 'page',
      vfxClips: adv.vfxClips ? adv.vfxClips.map(ensureClipDefaults) : s.vfxClips,
      activeVibePackId:
        adv.activeVibePackId !== undefined ? adv.activeVibePackId : s.activeVibePackId,
      colorGrade: adv.colorGrade ? { ...adv.colorGrade } : s.colorGrade,
      speedRampEnabled:
        adv.speedRampEnabled !== undefined ? adv.speedRampEnabled : s.speedRampEnabled,
      aspectRatio: adv.aspectRatio || s.aspectRatio,
      pageNotes: adv.notes || s.pageNotes,
      currentTime: 0,
    }));

    await get().persistActivePage();
    get().showToast(`Version "${adv.label}" restaurée`);
  },

  deleteAdvance: async (advanceId) => {
    set((s) => ({ advances: s.advances.filter((a) => a.id !== advanceId) }));
    await get().persistActivePage();
  },

  setCurrentTime: (time) => {
    const duration = get().videoSource?.duration ?? 0;
    if (duration <= 0) {
      set({ currentTime: 0 });
      return;
    }
    set({ currentTime: Math.max(0, Math.min(duration, time)) });
  },

  stepFrame: (deltaFrames) => {
    const vs = get().videoSource;
    if (!vs) return;
    const fps = vs.fps || 30;
    const next = Math.max(0, Math.min(vs.duration, get().currentTime + deltaFrames / fps));
    set({ isPlaying: false, currentTime: Number(next.toFixed(4)) });
  },

  togglePlay: () => {
    if (!get().videoSource) return;
    set((s) => ({ isPlaying: !s.isPlaying }));
  },

  setIsPlaying: (playing) => {
    if (!get().videoSource) return;
    set({ isPlaying: playing });
  },

  setBeforeAfterOriginal: (isOriginal) =>
    set({
      beforeAfterOriginal: isOriginal,
      monitorViewMode: isOriginal ? 'split_ab' : 'composite',
      splitAbPosition: isOriginal ? 1.0 : 0.5,
    }),

  setMonitorViewMode: (mode) =>
    set({
      monitorViewMode: mode,
      beforeAfterOriginal: false,
      splitAbPosition: mode === 'split_ab' ? 0.5 : get().splitAbPosition,
    }),

  setSplitAbPosition: (pos) => set({ splitAbPosition: Math.max(0.02, Math.min(0.98, pos)) }),
  setMonitorToolMode: (mode) => set({ monitorToolMode: mode }),
  setShowGizmos: (show) => set({ showGizmos: show }),

  setAspectRatio: (ratio) => {
    set({ aspectRatio: ratio });
    void get().persistActivePage();
  },

  toggleSpeedRamp: () => {
    get().pushUndoSnapshot();
    set((s) => ({ speedRampEnabled: !s.speedRampEnabled }));
    void get().persistActivePage();
  },

  updateColorGrade: (patch) => {
    set((s) => ({ colorGrade: { ...s.colorGrade, ...patch } }));
    void get().persistActivePage();
  },

  setSelectedClipId: (id) => set({ selectedClipId: id }),

  setSelectedSegment: (start, duration) => {
    const maxDur = get().videoSource?.duration ?? 10;
    const safeStart = Math.max(0, Math.min(Math.max(0, maxDur - 0.3), start));
    const safeDur = Math.max(0.3, Math.min(Math.max(0.3, maxDur - safeStart), duration));
    set({
      selectedSegment: {
        start: Number(safeStart.toFixed(2)),
        duration: Number(safeDur.toFixed(2)),
      },
    });
  },

  setExportModalOpen: (open) => set({ isExportModalOpen: open }),
  setPinnedChatLayerId: (id) => set({ pinnedChatLayerId: id }),
  setVisionFeedbackEnabled: (enabled) => set({ visionFeedbackEnabled: enabled }),

  showToast: (msg) => {
    set({ lastToast: msg });
    setTimeout(() => {
      if (get().lastToast === msg) {
        set({ lastToast: null });
      }
    }, 2800);
  },

  importUserVideo: async (file) => {
    const activePage = get().pages.find((p) => p.id === get().activePageId);
    if (!activePage || activePage.kind !== 'editor') {
      const existingEditor = get().pages.find((p) => p.kind === 'editor');
      if (existingEditor) {
        await get().switchToPage(existingEditor.id);
      } else {
        await get().createNewEditorPage();
      }
    }

    const blobKey = `video-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await saveMediaBlob(blobKey, file);
    const objectUrl = URL.createObjectURL(file);
    blobUrlCache.set(blobKey, objectUrl);

    const probeMeta = await new Promise<{ duration: number; width: number; height: number }>((resolve) => {
      const tempVideo = document.createElement('video');
      tempVideo.preload = 'metadata';
      tempVideo.onloadedmetadata = () => {
        const dur =
          Number.isFinite(tempVideo.duration) && tempVideo.duration > 0.3
            ? tempVideo.duration
            : 12;
        resolve({
          duration: dur,
          width: tempVideo.videoWidth || 1920,
          height: tempVideo.videoHeight || 1080,
        });
      };
      tempVideo.onerror = () => resolve({ duration: 12, width: 1920, height: 1080 });
      tempVideo.src = objectUrl;
    });

    const autoAspect: AspectRatio = probeMeta.height > probeMeta.width ? '9:16' : '16:9';

    set({
      workspaceView: 'page',
      isAnalyzingBeats: true,
      isAnalyzingScene: true,
      aspectRatio: autoAspect,
      sceneAnalysis: null,
      subjectMatte: null,
      undoStack: [],
      redoStack: [],
      videoSource: {
        name: file.name,
        url: objectUrl,
        duration: Number(probeMeta.duration.toFixed(2)),
        width: probeMeta.width,
        height: probeMeta.height,
        fps: 30,
        blobKey,
      },
      vfxClips: [],
      selectedClipId: null,
      pinnedChatLayerId: null,
      currentTime: 0,
      isPlaying: false,
    });

    // Run WebAudio beat detection AND Local Engine + Astra Vision analysis in parallel!
    const beatsPromise = detectBeatsFromFile(file, probeMeta.duration);
    const scenePromise = (async () => {
      const ingested = await ingestVideoOnLocalEngine(file);
      set((s) => ({
        videoSource: s.videoSource
          ? {
              ...s.videoSource,
              mediaId: ingested.mediaId,
              serverVideoUrl: ingested.videoUrl,
              duration: ingested.meta.duration || s.videoSource.duration,
              width: ingested.meta.width,
              height: ingested.meta.height,
              fps: ingested.meta.fps,
              frameCount: ingested.meta.frameCount,
              hasAudio: ingested.meta.hasAudio,
            }
          : null,
      }));
      const analysis = await analyzeVideoWithAstraVision(ingested);
      return analysis;
    })();

    const analyzedAudio = await beatsPromise;
    set({
      audioTrack: analyzedAudio,
      isAnalyzingBeats: false,
      selectedSegment: {
        start: 0,
        duration: Number(Math.min(3.0, probeMeta.duration).toFixed(2)),
      },
    });

    try {
      const analysis = await scenePromise;
      const entityNames = analysis.entities.slice(0, 4).map((e) => e.label);
      set((s) => ({
        sceneAnalysis: analysis,
        isAnalyzingScene: false,
        chatMessages: [
          ...s.chatMessages,
          {
            id: `scene-ai-${Date.now()}`,
            role: 'assistant',
            content: `**Analyse visuelle terminée** (${analysis.shots.length} plan${analysis.shots.length > 1 ? 's' : ''}, ${get().videoSource?.fps || 30} i/s).\n${analysis.summary}\n*Lumière :* ${analysis.lightingNotes}.`,
            timestamp: formatNowTime(),
            appliedActions: entityNames.map((n) => `Sujet : ${n}`),
          },
        ],
      }));
      get().showToast(`Scène analysée · ${analysis.entities.length} cibles prêtes pour le tracking`);
    } catch (err) {
      console.warn('[CraftOS] Erreur ingestion/vision :', err);
      set({ isAnalyzingScene: false });
      get().showToast(`Vidéo chargée (${analyzedAudio.bpm} BPM)`);
    }

    await get().persistActivePage();
  },

  reanalyzeCurrentVideoScene: async () => {
    const vs = get().videoSource;
    if (!vs?.blobKey) return;
    const blob = await loadMediaBlob(vs.blobKey);
    if (!blob) return;
    set({ isAnalyzingScene: true });
    try {
      const file = new File([blob], vs.name, { type: blob.type || 'video/mp4' });
      const ingested = await ingestVideoOnLocalEngine(file);
      const analysis = await analyzeVideoWithAstraVision(ingested);
      set((s) => ({
        sceneAnalysis: analysis,
        isAnalyzingScene: false,
        videoSource: s.videoSource
          ? {
              ...s.videoSource,
              mediaId: ingested.mediaId,
              serverVideoUrl: ingested.videoUrl,
              fps: ingested.meta.fps,
              width: ingested.meta.width,
              height: ingested.meta.height,
            }
          : null,
      }));
      await get().persistActivePage();
      get().showToast('Analyse visuelle mise à jour');
    } catch (err) {
      set({ isAnalyzingScene: false });
      get().showToast(`Échec ré-analyse : ${err instanceof Error ? err.message : 'erreur'}`);
    }
  },

  applyVibePack: (packId) => {
    const { videoSource, audioTrack, vfxClips } = get();
    if (!videoSource) {
      get().showToast('Importez d’abord une vidéo');
      return;
    }

    const pack = ONE_CLICK_VIBE_PACKS.find((p) => p.id === packId);
    if (!pack) return;

    get().pushUndoSnapshot();
    const beats = audioTrack?.beats ?? [];
    const preservedProClips = vfxClips.filter(
      (c) => c.source === 'nano_bana' || c.source === 'ai_assistant'
    );
    const generatedClips: TimelineVfxClip[] = [];

    pack.autoEffects.forEach((rule, ruleIdx) => {
      const asset = getArtcraftAssetById(rule.assetId);
      if (!asset) return;
      const def = createDefaultLayerFields(asset.engine);

      if (rule.onBeatType === 'full') {
        generatedClips.push({
          id: `pack-${pack.id}-${ruleIdx}-full`,
          assetId: asset.id,
          name: asset.name,
          engine: asset.engine,
          startTime: 0,
          duration: videoSource.duration,
          intensity: rule.intensity,
          color: asset.accentColor,
          source: 'vibe_pack',
          ...def,
        });
      } else if (rule.onBeatType === 'intro_outro') {
        generatedClips.push({
          id: `pack-${pack.id}-${ruleIdx}-intro`,
          assetId: asset.id,
          name: asset.name,
          engine: asset.engine,
          startTime: 0.2,
          duration: Math.min(rule.duration, videoSource.duration * 0.3),
          intensity: rule.intensity,
          color: asset.accentColor,
          source: 'vibe_pack',
          ...def,
        });
      } else {
        const candidateBeats = beats.filter((b, idx) => {
          if (rule.onBeatType === 'drop') return b.strength === 'drop' && idx % 2 === 0;
          if (rule.onBeatType === 'every_2nd') return idx % 5 === 2;
          if (rule.onBeatType === 'every_4th') return idx % 6 === 3;
          return false;
        });

        candidateBeats.slice(0, 5).forEach((beat, bIdx) => {
          generatedClips.push({
            id: `pack-${pack.id}-${ruleIdx}-${bIdx}`,
            assetId: asset.id,
            name: asset.name,
            engine: asset.engine,
            startTime: Math.max(0, Number((beat.time - 0.04).toFixed(2))),
            duration: rule.duration,
            intensity: rule.intensity,
            color: asset.accentColor,
            source: 'vibe_pack',
            ...def,
          });
        });
      }
    });

    set({
      activeVibePackId: pack.id,
      colorGrade: pack.grade,
      speedRampEnabled: pack.speedRampEnabled,
      vfxClips: [...generatedClips, ...preservedProClips],
    });
    void get().persistActivePage();
    get().showToast(`Look appliqué : ${pack.name}`);
  },

  addArtcraftAssetAtTime: (assetId, explicitTime) => {
    const { videoSource, currentTime, audioTrack } = get();
    if (!videoSource) {
      get().showToast('Importez d’abord une vidéo');
      return;
    }

    get().pushUndoSnapshot();
    const asset = getArtcraftAssetById(assetId) || ARTCRAFT_LIBRARY[0];
    const rawTime = explicitTime !== undefined ? explicitTime : currentTime;

    let snappedTime = rawTime;
    for (const beat of audioTrack?.beats ?? []) {
      if (Math.abs(beat.time - rawTime) < 0.18) {
        snappedTime = beat.time;
        break;
      }
    }

    const clampedStart = Math.max(0, Math.min(Math.max(0, videoSource.duration - 0.3), snappedTime));
    const def = createDefaultLayerFields(asset.engine);

    const newClip: TimelineVfxClip = {
      id: `vfx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      assetId: asset.id,
      name: asset.name,
      engine: asset.engine,
      startTime: Number(clampedStart.toFixed(2)),
      duration: Number(
        Math.min(asset.defaultDuration, Math.max(0.3, videoSource.duration - clampedStart)).toFixed(2)
      ),
      intensity: asset.defaultIntensity,
      color: asset.accentColor,
      source: 'artcraft',
      ...def,
    };

    set((s) => ({
      vfxClips: [...s.vfxClips, newClip],
      selectedClipId: newClip.id,
    }));
    void get().persistActivePage();
    get().showToast(`Calque "${asset.name}" ajouté`);
  },

  removeVfxClip: (clipId) => {
    get().pushUndoSnapshot();
    set((s) => ({
      vfxClips: s.vfxClips.filter((c) => c.id !== clipId),
      selectedClipId: s.selectedClipId === clipId ? null : s.selectedClipId,
      pinnedChatLayerId: s.pinnedChatLayerId === clipId ? null : s.pinnedChatLayerId,
    }));
    void get().persistActivePage();
  },

  duplicateVfxClip: (clipId) => {
    const target = get().vfxClips.find((c) => c.id === clipId);
    if (!target) return;
    get().pushUndoSnapshot();
    const copy: TimelineVfxClip = {
      ...JSON.parse(JSON.stringify(target)),
      id: `vfx-dup-${Date.now().toString(36)}`,
      name: `${target.name} (copie)`,
    };
    set((s) => ({
      vfxClips: [...s.vfxClips, copy],
      selectedClipId: copy.id,
    }));
    void get().persistActivePage();
  },

  updateVfxClipIntensity: (clipId, intensity) => {
    set((s) => ({
      vfxClips: s.vfxClips.map((c) => (c.id === clipId ? { ...c, intensity } : c)),
    }));
    void get().persistActivePage();
  },

  updateLayerTiming: (clipId, startTime, duration) => {
    const maxDur = get().videoSource?.duration ?? 60;
    const safeStart = Math.max(0, Math.min(maxDur - 0.2, Number(startTime.toFixed(3))));
    const safeDur = Math.max(0.2, Math.min(maxDur - safeStart, Number(duration.toFixed(3))));
    set((s) => ({
      vfxClips: s.vfxClips.map((c) =>
        c.id === clipId ? { ...c, startTime: safeStart, duration: safeDur } : c
      ),
    }));
    void get().persistActivePage();
  },

  updateLayerMeta: (clipId, patch) => {
    get().pushUndoSnapshot();
    set((s) => ({
      vfxClips: s.vfxClips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
    }));
    void get().persistActivePage();

    // Auto-suggest or trigger roto matte if user switches a layer to 'behind_subject' without an active matte
    if (patch.depthOrder === 'behind_subject' && !get().subjectMatte && !get().isGeneratingMatte) {
      void get().generateRotoMatteForCurrentShot();
    }
  },

  updateLayerTransform: (clipId, patch, recordUndo = false) => {
    if (recordUndo) get().pushUndoSnapshot();
    const t = get().currentTime;

    set((s) => ({
      vfxClips: s.vfxClips.map((c) => {
        if (c.id !== clipId) return c;

        // If layer has active optical tracking and x/y changed, update tracking offset so tracking stays locked!
        if (c.tracking && (patch.x !== undefined || patch.y !== undefined)) {
          const baseEval = evaluateLayerTransformAtTime(
            { ...c, tracking: { ...c.tracking, offsetX: 0, offsetY: 0 } },
            t
          );
          const nextOffsetX = patch.x !== undefined ? patch.x - baseEval.x : c.tracking.offsetX;
          const nextOffsetY = patch.y !== undefined ? patch.y - baseEval.y : c.tracking.offsetY;
          const restTransform: Partial<LayerTransform> = { ...patch };
          delete restTransform.x;
          delete restTransform.y;

          return {
            ...c,
            transform: { ...(c.transform || DEFAULT_LAYER_TRANSFORM), ...restTransform },
            tracking: {
              ...c.tracking,
              offsetX: Number(nextOffsetX.toFixed(4)),
              offsetY: Number(nextOffsetY.toFixed(4)),
            },
          };
        }

        const nextTransform: LayerTransform = {
          ...(c.transform || DEFAULT_LAYER_TRANSFORM),
          ...patch,
        };

        // If layer already uses keyframes, update existing keyframe near playhead
        if (c.keyframes && c.keyframes.length > 0) {
          const nearIdx = c.keyframes.findIndex((k) => Math.abs(k.time - t) < 0.08);
          if (nearIdx >= 0) {
            const nextKfs = [...c.keyframes];
            nextKfs[nearIdx] = { ...nextKfs[nearIdx], ...patch };
            return { ...c, transform: nextTransform, keyframes: nextKfs };
          }
        }

        return { ...c, transform: nextTransform };
      }),
    }));
    void get().persistActivePage();
  },

  updateLayerProParams: (clipId, patch) => {
    set((s) => ({
      vfxClips: s.vfxClips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              proParams: {
                ...(c.proParams || DEFAULT_PRO_PARAMS),
                ...patch,
              },
            }
          : c
      ),
    }));
    void get().persistActivePage();
  },

  addOrUpdateKeyframeAtCurrentTime: (clipId) => {
    const t = Number(get().currentTime.toFixed(3));
    const clip = get().vfxClips.find((c) => c.id === clipId);
    if (!clip) return;
    get().pushUndoSnapshot();

    const evaluated = evaluateLayerTransformAtTime(clip, t);
    const existing = clip.keyframes || [];
    const nearIdx = existing.findIndex((k) => Math.abs(k.time - t) < 0.06);
    let nextKfs: LayerKeyframe[];

    if (nearIdx >= 0) {
      nextKfs = [...existing];
      nextKfs[nearIdx] = {
        ...nextKfs[nearIdx],
        x: evaluated.x,
        y: evaluated.y,
        scale: evaluated.scale,
        rotation: evaluated.rotation,
        opacity: evaluated.opacity,
      };
    } else {
      nextKfs = [
        ...existing,
        {
          id: `kf-${Date.now().toString(36)}`,
          time: t,
          x: evaluated.x,
          y: evaluated.y,
          scale: evaluated.scale,
          rotation: evaluated.rotation,
          opacity: evaluated.opacity,
        },
      ].sort((a, b) => a.time - b.time);
    }

    set((s) => ({
      vfxClips: s.vfxClips.map((c) => (c.id === clipId ? { ...c, keyframes: nextKfs } : c)),
    }));
    void get().persistActivePage();
    get().showToast(`Image clé posée à ${t.toFixed(2)}s`);
  },

  removeLayerKeyframe: (clipId, keyframeId) => {
    get().pushUndoSnapshot();
    set((s) => ({
      vfxClips: s.vfxClips.map((c) =>
        c.id === clipId
          ? { ...c, keyframes: (c.keyframes || []).filter((k) => k.id !== keyframeId) }
          : c
      ),
    }));
    void get().persistActivePage();
  },

  snapClipsToBeats: () => {
    const { vfxClips, audioTrack, videoSource } = get();
    if (!videoSource || !audioTrack || audioTrack.beats.length === 0) return;
    get().pushUndoSnapshot();

    const snapped = vfxClips.map((clip) => {
      if (clip.duration >= videoSource.duration * 0.85) return clip;
      let closest = audioTrack.beats[0].time;
      let minDiff = Math.abs(clip.startTime - closest);
      for (const b of audioTrack.beats) {
        const diff = Math.abs(clip.startTime - b.time);
        if (diff < minDiff) {
          minDiff = diff;
          closest = b.time;
        }
      }
      return { ...clip, startTime: closest };
    });

    set({ vfxClips: snapped });
    void get().persistActivePage();
    get().showToast('Calques alignés sur les temps forts');
  },

  clearAllVfx: () => {
    get().pushUndoSnapshot();
    set({
      vfxClips: [],
      selectedClipId: null,
      pinnedChatLayerId: null,
      activeVibePackId: null,
      colorGrade: NEUTRAL_GRADE,
      speedRampEnabled: false,
    });
    void get().persistActivePage();
    get().showToast('Timeline VFX réinitialisée');
  },

  trackLayerAtPoint: async (clipId, x, y, label = 'Cible suivie', explicitAnchorTime) => {
    const vs = get().videoSource;
    const clip = get().vfxClips.find((c) => c.id === clipId);
    if (!vs?.mediaId || !clip) {
      get().showToast('Média local requis pour le suivi optique');
      return;
    }

    const anchorTime =
      explicitAnchorTime !== undefined
        ? explicitAnchorTime
        : Math.max(clip.startTime, Math.min(clip.startTime + clip.duration, get().currentTime));

    set({ isTrackingLayer: true, monitorToolMode: 'transform' });
    get().showToast(`Suivi optique 60fps en cours sur "${label}"...`);

    try {
      const res = await runOpticalTracking({
        mediaId: vs.mediaId,
        anchorTime,
        startTime: clip.startTime,
        endTime: Math.min(vs.duration, clip.startTime + clip.duration),
        x,
        y,
      });

      get().pushUndoSnapshot();
      set((s) => ({
        vfxClips: s.vfxClips.map((c) =>
          c.id === clipId
            ? {
                ...c,
                tracking: {
                  targetLabel: label,
                  anchorTime,
                  offsetX: 0,
                  offsetY: 0,
                  followScale: true,
                  followRotation: false,
                  averageConfidence: res.averageConfidence,
                  points: res.points,
                },
              }
            : c
        ),
      }));
      await get().persistActivePage();
      get().showToast(
        `Tracking verrouillé (${res.points.length} frames · confiance ${Math.round(res.averageConfidence * 100)}%)`
      );
    } catch (err) {
      get().showToast(`Erreur tracking : ${err instanceof Error ? err.message : 'échec'}`);
    } finally {
      set({ isTrackingLayer: false });
    }
  },

  clearLayerTracking: (clipId) => {
    get().pushUndoSnapshot();
    set((s) => ({
      vfxClips: s.vfxClips.map((c) => (c.id === clipId ? { ...c, tracking: undefined } : c)),
    }));
    void get().persistActivePage();
    get().showToast('Suivi optique détaché du calque');
  },

  generateRotoMatteForCurrentShot: async (subjectPrompt, explicitBox) => {
    const vs = get().videoSource;
    if (!vs?.mediaId) {
      get().showToast('Importez une vidéo pour activer la rotoscopie');
      return;
    }
    if (get().isGeneratingMatte) return;

    const t = get().currentTime;
    const analysis = get().sceneAnalysis;
    const currentShot =
      analysis?.shots.find((sh) => t >= sh.startTime && t <= sh.endTime) || analysis?.shots[0];
    const personEntity =
      analysis?.entities.find((e) => e.category === 'person') || analysis?.entities[0];

    const startTime = currentShot?.startTime ?? 0;
    const endTime = currentShot?.endTime ?? vs.duration;
    const box = explicitBox || personEntity?.box;
    const prompt = subjectPrompt || personEntity?.label || 'main foreground person or subject';

    set({ isGeneratingMatte: true });
    get().showToast('Rotoscopie IA en cours (détourage du sujet)...');

    try {
      const matte = await generateSubjectMatteTrack({
        mediaId: vs.mediaId,
        anchorTime: t,
        startTime,
        endTime,
        subjectPrompt: prompt,
        subjectBox: box,
        useKieSegmentation: true,
      });

      set({ subjectMatte: matte });
      await get().persistActivePage();
      get().showToast('Masque de rotoscopie prêt · Mode "Derrière le sujet" actif');
    } catch (err) {
      get().showToast(`Erreur rotoscopie : ${err instanceof Error ? err.message : 'échec'}`);
    } finally {
      set({ isGeneratingMatte: false });
    }
  },

  updateSubjectMatteParams: (patch) => {
    const m = get().subjectMatte;
    if (!m) return;
    set({ subjectMatte: { ...m, ...patch } });
    void get().persistActivePage();
  },

  clearSubjectMatte: () => {
    set({ subjectMatte: null, monitorViewMode: 'composite' });
    void get().persistActivePage();
  },

  executeTimelineActions: async (actions) => {
    const state = get();
    if (!state.videoSource) return;
    const duration = state.videoSource.duration;

    if (actions.length > 0) {
      get().pushUndoSnapshot();
    }

    for (const action of actions) {
      switch (action.type) {
        case 'ENABLE_SUBJECT_ROTO': {
          if (!get().subjectMatte) {
            await get().generateRotoMatteForCurrentShot(action.subjectPrompt, action.subjectBox);
          }
          break;
        }

        case 'CREATE_AI_VIDEO_SEGMENT': {
          await get().generateAiVideoForSegment({
            name: action.name,
            prompt: action.prompt,
            mode: action.mode,
            startTime: action.startTime,
            duration: action.duration,
            blendStyle: action.blendStyle,
            useHeroFrameLook: action.useHeroFrameLook,
            heroLookPrompt: action.heroLookPrompt,
          });
          break;
        }

        case 'CREATE_PRO_LAYER': {
          if (action.engine === 'nano_bana_vfx' && action.nanoPrompt) {
            let refUrls: string[] | undefined;
            if (state.videoSource.mediaId) {
              try {
                const frame = await extractServerFrame(state.videoSource.mediaId, action.startTime, true);
                if (frame.kieUrl) refUrls = [frame.kieUrl];
              } catch {
                // Proceed without frame conditioning if offline
              }
            }

            set({ isNanoGenerating: true });
            try {
              const nbRes = await generateVfxWithNanoBana3({
                prompt: action.nanoPrompt,
                startTime: action.startTime,
                duration: action.duration,
                aspectRatio: get().aspectRatio,
                referenceImageUrls: refUrls,
                lightingContext: get().sceneAnalysis?.lightingNotes,
                depthOrder: action.depthOrder,
                blendMode: action.blendMode,
                initialTransform: action.transform,
              });

              const finalClip: TimelineVfxClip = {
                ...nbRes.clip,
                name: action.name || nbRes.clip.name,
                intensity: action.intensity ?? nbRes.clip.intensity,
                color: action.color || nbRes.clip.color,
                secondaryAnchor: action.secondaryAnchor,
                proParams: {
                  ...(nbRes.clip.proParams || DEFAULT_PRO_PARAMS),
                  ...(action.proParams || {}),
                },
              };

              set((s) => ({
                vfxClips: [...s.vfxClips, finalClip],
                selectedClipId: finalClip.id,
              }));

              if (action.trackTarget && state.videoSource.mediaId) {
                await get().trackLayerAtPoint(
                  finalClip.id,
                  action.trackTarget.x,
                  action.trackTarget.y,
                  action.trackTarget.label,
                  action.trackTarget.anchorTime ?? action.startTime
                );
              }
            } finally {
              set({ isNanoGenerating: false });
            }
          } else {
            const def = createDefaultLayerFields(action.engine, {
              depthOrder: action.depthOrder,
              blendMode: action.blendMode,
              transform: action.transform,
              proParams: action.proParams,
            });

            const newClip: TimelineVfxClip = {
              id: `pro-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              assetId: `pro-${action.engine}`,
              name: action.name,
              engine: action.engine,
              startTime: Number(action.startTime.toFixed(2)),
              duration: Number(action.duration.toFixed(2)),
              intensity: action.intensity ?? 0.9,
              color: action.color || '#5EEAD4',
              source: 'ai_assistant',
              secondaryAnchor: action.secondaryAnchor,
              ...def,
            };

            set((s) => ({
              vfxClips: [...s.vfxClips, newClip],
              selectedClipId: newClip.id,
            }));

            if (action.depthOrder === 'behind_subject' && !get().subjectMatte) {
              await get().generateRotoMatteForCurrentShot();
            }

            if (action.trackTarget && state.videoSource.mediaId) {
              await get().trackLayerAtPoint(
                newClip.id,
                action.trackTarget.x,
                action.trackTarget.y,
                action.trackTarget.label,
                action.trackTarget.anchorTime ?? action.startTime
              );
            }
          }
          break;
        }

        case 'UPDATE_LAYER': {
          const target = get().vfxClips.find((c) => c.id === action.layerId);
          if (!target) break;

          let updatedOverlayUrl = target.overlayImageUrl;
          if (action.regenerateNanoPrompt) {
            set({ isNanoGenerating: true });
            try {
              const refs: string[] = [];
              if (target.overlayImageUrl) refs.push(target.overlayImageUrl);
              const regen = await generateVfxWithNanoBana3({
                prompt: action.regenerateNanoPrompt,
                startTime: action.startTime ?? target.startTime,
                duration: action.duration ?? target.duration,
                aspectRatio: get().aspectRatio,
                referenceImageUrls: refs.length > 0 ? refs : undefined,
                lightingContext: get().sceneAnalysis?.lightingNotes,
                depthOrder: action.depthOrder ?? target.depthOrder,
                blendMode: action.blendMode ?? target.blendMode,
              });
              if (regen.clip.overlayImageUrl) {
                updatedOverlayUrl = regen.clip.overlayImageUrl;
              }
            } finally {
              set({ isNanoGenerating: false });
            }
          }

          if (action.depthOrder === 'behind_subject' && !get().subjectMatte) {
            await get().generateRotoMatteForCurrentShot();
          }

          set((s) => ({
            vfxClips: s.vfxClips.map((c) => {
              if (c.id !== action.layerId) return c;
              return {
                ...c,
                name: action.name ?? c.name,
                startTime: action.startTime ?? c.startTime,
                duration: action.duration ?? c.duration,
                intensity: action.intensity ?? c.intensity,
                color: action.color ?? c.color,
                depthOrder: action.depthOrder ?? c.depthOrder,
                blendMode: action.blendMode ?? c.blendMode,
                overlayImageUrl: updatedOverlayUrl,
                prompt: action.regenerateNanoPrompt ?? c.prompt,
                secondaryAnchor: action.secondaryAnchor ?? c.secondaryAnchor,
                transform: {
                  ...(c.transform || DEFAULT_LAYER_TRANSFORM),
                  ...(action.transform || {}),
                },
                proParams: {
                  ...(c.proParams || DEFAULT_PRO_PARAMS),
                  ...(action.proParams || {}),
                },
              };
            }),
            selectedClipId: action.layerId,
          }));
          break;
        }

        case 'REMOVE_LAYER': {
          set((s) => ({
            vfxClips: s.vfxClips.filter((c) => c.id !== action.layerId),
            selectedClipId: s.selectedClipId === action.layerId ? null : s.selectedClipId,
          }));
          break;
        }

        case 'TRACK_LAYER_TO_POINT': {
          await get().trackLayerAtPoint(
            action.layerId,
            action.x,
            action.y,
            action.label,
            action.anchorTime
          );
          break;
        }

        case 'APPLY_VIBE_PACK':
          get().applyVibePack(action.packId);
          break;
        case 'SET_ASPECT_RATIO':
          set({ aspectRatio: action.ratio });
          break;
        case 'SET_SPEED_RAMP':
          set({ speedRampEnabled: action.enabled });
          break;
        case 'CLEAR_VFX':
          get().clearAllVfx();
          break;
        case 'BOOST_INTENSITY':
          set((s) => ({
            vfxClips: s.vfxClips.map((c) => ({
              ...c,
              intensity: Math.min(1, Number((c.intensity * action.factor).toFixed(2))),
            })),
          }));
          break;
        case 'ADD_VFX_AT_TIME': {
          const asset = getArtcraftAssetById(action.assetId);
          if (!asset) break;
          const def = createDefaultLayerFields(asset.engine);
          const clip: TimelineVfxClip = {
            id: `ai-vfx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            assetId: asset.id,
            name: asset.name,
            engine: asset.engine,
            startTime: Math.max(0, Math.min(Math.max(0, duration - 0.3), action.startTime)),
            duration: action.duration,
            intensity: action.intensity ?? asset.defaultIntensity,
            color: asset.accentColor,
            source: 'ai_assistant',
            ...def,
          };
          set((s) => ({ vfxClips: [...s.vfxClips, clip], selectedClipId: clip.id }));
          break;
        }
        case 'ADD_VFX_ON_SECTION': {
          const asset = getArtcraftAssetById(action.assetId);
          if (!asset) break;
          const def = createDefaultLayerFields(asset.engine);
          const beats = get().audioTrack?.beats ?? [];
          const sectionBeats = beats.filter((b) => b.section === action.section && b.strength === 'drop');
          const targets = sectionBeats.length > 0 ? sectionBeats : beats.slice(0, 4);
          const newClips: TimelineVfxClip[] = targets.slice(0, 4).map((beat, i) => ({
            id: `ai-sec-${Date.now()}-${i}`,
            assetId: asset.id,
            name: asset.name,
            engine: asset.engine,
            startTime: beat.time,
            duration: asset.defaultDuration,
            intensity: action.intensity ?? asset.defaultIntensity,
            color: asset.accentColor,
            source: 'ai_assistant',
            ...def,
          }));
          set((s) => ({ vfxClips: [...s.vfxClips, ...newClips] }));
          break;
        }
        case 'ADD_VFX_ON_DROPS': {
          const asset = getArtcraftAssetById(action.assetId);
          if (!asset) break;
          const def = createDefaultLayerFields(asset.engine);
          const drops = (get().audioTrack?.beats ?? [])
            .filter((b) => b.strength === 'drop')
            .filter((_, idx) => idx % 2 === 0)
            .slice(0, 5);
          const newClips: TimelineVfxClip[] = drops.map((beat, i) => ({
            id: `ai-drop-${asset.id}-${Date.now()}-${i}`,
            assetId: asset.id,
            name: asset.name,
            engine: asset.engine,
            startTime: beat.time,
            duration: action.duration ?? asset.defaultDuration,
            intensity: action.intensity ?? asset.defaultIntensity,
            color: asset.accentColor,
            source: 'ai_assistant',
            ...def,
          }));
          set((s) => ({ vfxClips: [...s.vfxClips, ...newClips] }));
          break;
        }
      }
    }

    set({ monitorViewMode: 'composite', beforeAfterOriginal: false });
    await get().persistActivePage();
  },

  sendChatPrompt: async (prompt) => {
    const trimmed = prompt.trim();
    if (!trimmed || get().isChatLoading) return;

    const targetId = get().pinnedChatLayerId || get().selectedClipId;
    const usedVision = get().visionFeedbackEnabled;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: formatNowTime(),
      targetLayerId: targetId || undefined,
      usedVisionFeedback: usedVision,
    };

    set((s) => ({
      chatMessages: [...s.chatMessages, userMsg],
      isChatLoading: true,
    }));

    const { videoSource, currentTime, audioTrack, vfxClips, aspectRatio, sceneAnalysis, subjectMatte } =
      get();

    if (!videoSource) {
      set((s) => ({
        chatMessages: [
          ...s.chatMessages,
          {
            id: `ai-${Date.now()}`,
            role: 'assistant',
            content: 'Importez d’abord une vidéo (MP4 ou MOV) sur la séquence pour commencer le compositing.',
            timestamp: formatNowTime(),
          },
        ],
        isChatLoading: false,
      }));
      void get().persistActivePage();
      return;
    }

    try {
      // Capture live WebGL2 composite canvas for Vision Feedback Loop!
      let compositeFrameImageUrl: string | undefined;
      if (usedVision) {
        const canvas = document.getElementById('craft-monitor-canvas') as HTMLCanvasElement | null;
        if (canvas) {
          try {
            const b64 = canvas.toDataURL('image/jpeg', 0.84);
            compositeFrameImageUrl = await uploadBase64ToKie(b64, `monitor_${Date.now()}.jpg`);
          } catch {
            // Fallback gracefully if upload fails
          }
        }
      }

      const response = await sendDirectorPromptToChatGpt6(trimmed, {
        currentTime,
        duration: videoSource.duration,
        bpm: audioTrack?.bpm ?? 128,
        activeVfxCount: vfxClips.length,
        aspectRatio,
        sceneAnalysis,
        hasSubjectMatte: Boolean(subjectMatte),
        layers: vfxClips,
        targetLayerId: targetId,
        compositeFrameImageUrl,
      });

      await get().executeTimelineActions(response.actions);

      const assistantMsg: ChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: response.reply,
        timestamp: formatNowTime(),
        appliedActions: response.summaryBadges,
        usedVisionFeedback: Boolean(compositeFrameImageUrl),
      };

      set((s) => ({
        chatMessages: [...s.chatMessages, assistantMsg],
      }));
    } catch (err) {
      set((s) => ({
        chatMessages: [
          ...s.chatMessages,
          {
            id: `ai-${Date.now()}`,
            role: 'assistant',
            content: `Erreur lors de l’appel Kie.ai : ${err instanceof Error ? err.message : 'inconnue'}.`,
            timestamp: formatNowTime(),
          },
        ],
      }));
    } finally {
      set({ isChatLoading: false });
      void get().persistActivePage();
    }
  },

  setSelectedAiVideoId: (id) => set({ selectedAiVideoId: id }),

  clearHeroLookPreview: () => set({ heroLookPreview: null }),

  previewAiVideoHeroLook: async (prompt, explicitTime) => {
    const trimmed = prompt.trim();
    const vs = get().videoSource;
    if (!trimmed || !vs?.mediaId || get().isNanoGenerating) {
      if (!vs?.mediaId) get().showToast('Importez d’abord un rush vidéo');
      return;
    }

    const t = explicitTime !== undefined ? explicitTime : get().currentTime;
    set({ isNanoGenerating: true });
    get().showToast('Aperçu Look photoréaliste en cours (Nano Banana 3)...');

    try {
      const frame = await extractServerFrame(vs.mediaId, t, true);
      if (!frame.kieUrl) throw new Error('Impossible d’uploader la frame vers Kie.ai');

      const res = await generateHeroLookFrame({
        sourceFrameKieUrl: frame.kieUrl,
        transformationPrompt: trimmed,
        aspectRatio: get().aspectRatio,
        lightingNotes: get().sceneAnalysis?.lightingNotes,
      });

      set({
        heroLookPreview: {
          url: res.heroFrameUrl,
          prompt: trimmed,
          time: t,
        },
      });
      get().showToast('Aperçu Look prêt ! Vous pouvez lancer la génération Vidéo IA');
    } catch (err) {
      get().showToast(`Erreur Aperçu Look : ${err instanceof Error ? err.message : 'échec'}`);
    } finally {
      set({ isNanoGenerating: false });
    }
  },

  generateAiVideoForSegment: async (params) => {
    const vs = get().videoSource;
    if (!vs?.mediaId) {
      get().showToast('Importez d’abord une vidéo pour générer un plan Vidéo IA');
      return;
    }
    if (get().isGeneratingAiVideo) return;

    set({
      isGeneratingAiVideo: true,
      aiVideoStatusLabel: 'Préparation du segment FFmpeg...',
    });

    try {
      const preview = get().heroLookPreview;
      const precomputedHeroFrameUrl =
        preview && preview.prompt.trim() === params.prompt.trim() ? preview.url : undefined;

      const clip = await generateAiVideoSegment({
        mediaId: vs.mediaId,
        name: params.name,
        prompt: params.prompt,
        mode: params.mode,
        startTime: params.startTime,
        duration: params.duration,
        aspectRatio: get().aspectRatio,
        blendStyle: params.blendStyle,
        lightingNotes: get().sceneAnalysis?.lightingNotes,
        precomputedHeroFrameUrl,
        useHeroFrameLook: params.useHeroFrameLook,
        heroLookPrompt: params.heroLookPrompt,
        onStatus: (label) => set({ aiVideoStatusLabel: label }),
      });

      set((s) => ({
        aiVideoClips: [...s.aiVideoClips, clip],
        selectedAiVideoId: clip.id,
        currentTime: clip.startTime,
        monitorViewMode: 'composite',
      }));

      if (
        (clip.blendStyle === 'roto_subject' || clip.blendStyle === 'roto_background') &&
        !get().subjectMatte
      ) {
        void get().generateRotoMatteForCurrentShot();
      }

      await get().persistActivePage();
      get().showToast(`Plan Vidéo IA "${clip.name}" inséré (${clip.modelUsed})`);
    } catch (err) {
      get().showToast(`Erreur Vidéo IA : ${err instanceof Error ? err.message : 'échec'}`);
    } finally {
      set({ isGeneratingAiVideo: false, aiVideoStatusLabel: null });
    }
  },

  updateAiVideoClip: (id, patch) => {
    set((s) => ({
      aiVideoClips: s.aiVideoClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
    void get().persistActivePage();
  },

  removeAiVideoClip: (id) => {
    set((s) => ({
      aiVideoClips: s.aiVideoClips.filter((c) => c.id !== id),
      selectedAiVideoId: s.selectedAiVideoId === id ? null : s.selectedAiVideoId,
    }));
    void get().persistActivePage();
  },

  generateNanoBanaOverlay: async (prompt, depthOrder = 'in_front') => {
    const trimmed = prompt.trim();
    if (!trimmed || get().isNanoGenerating) return;

    const vs = get().videoSource;
    if (!vs) {
      get().showToast('Importez d’abord une vidéo sur la séquence');
      return;
    }

    set({ isNanoGenerating: true });
    const { currentTime, aspectRatio, sceneAnalysis } = get();
    const duration = Math.min(3.0, Math.max(0.8, vs.duration - currentTime));

    try {
      let refUrls: string[] | undefined;
      if (vs.mediaId) {
        try {
          const frame = await extractServerFrame(vs.mediaId, currentTime, true);
          if (frame.kieUrl) refUrls = [frame.kieUrl];
        } catch {
          // Proceed without frame ref if offline
        }
      }

      if (depthOrder === 'behind_subject' && !get().subjectMatte) {
        await get().generateRotoMatteForCurrentShot();
      }

      get().pushUndoSnapshot();
      const result = await generateVfxWithNanoBana3({
        prompt: trimmed,
        startTime: currentTime,
        duration,
        aspectRatio,
        referenceImageUrls: refUrls,
        lightingContext: sceneAnalysis?.lightingNotes,
        depthOrder,
      });

      set((s) => ({
        vfxClips: [...s.vfxClips, result.clip],
        selectedClipId: result.clip.id,
        monitorViewMode: 'composite',
      }));

      await get().persistActivePage();
      get().showToast(
        result.usedFallback
          ? 'Calque procédural ajouté'
          : 'Calque RGBA Nano Banana 3 généré selon la lumière du plan'
      );
    } catch (err) {
      get().showToast(`Erreur Nano Banana 3 : ${err instanceof Error ? err.message : 'inconnue'}`);
    } finally {
      set({ isNanoGenerating: false });
    }
  },
}));
