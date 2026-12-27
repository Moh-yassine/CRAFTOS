import { create } from 'zustand';
import {
  ARTCRAFT_LIBRARY,
  getArtcraftAssetById,
  NEUTRAL_GRADE,
  ONE_CLICK_VIBE_PACKS,
} from '../data/artcraftLibrary';
import { detectBeatsFromFile } from '../services/beatDetectorService';
import { sendDirectorPromptToChatGpt6 } from '../services/chatGptService';
import { generateVfxWithNanoBana3 } from '../services/nanoBanaService';
import {
  loadMediaBlob,
  loadWorkspaceSnapshot,
  saveMediaBlob,
  saveWorkspaceSnapshot,
} from '../services/projectStorageService';
import {
  AspectRatio,
  AudioTrackData,
  ChatMessage,
  ColorGradeConfig,
  InstalledCraftApp,
  ProjectAdvance,
  ProjectPage,
  TimelineCommandAction,
  TimelineVfxClip,
  VideoSource,
  WorkspaceView,
} from '../types/editor';

function formatNowTime(): string {
  return new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function createBlankEditorPage(index: number, title?: string): ProjectPage {
  return {
    id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: title || `Page ${index} · Montage`,
    kind: 'editor',
    notes: '',
    updatedAt: formatNowTime(),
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
          'Importez une vidéo MP4 ou MOV sur cette page, ou chargez une **Avancée** enregistrée depuis une autre page.',
        timestamp: formatNowTime(),
      },
    ],
  };
}

// Cache mémoire des ObjectURLs par blobKey pour éviter de recréer les flux vidéo entre les pages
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
  // Navigation globale & Pages de travail
  workspaceView: WorkspaceView;
  pages: ProjectPage[];
  activePageId: string;
  advances: ProjectAdvance[];
  lastSavedAt: string | null;

  // Modales & Tiroirs intuitifs
  isToolLauncherOpen: boolean;
  isAdvancesOpen: boolean;
  installedCraftApps: Record<string, InstalledCraftApp>;

  // État actif de l'éditeur (synchronisé avec la Page active)
  videoSource: VideoSource | null;
  audioTrack: AudioTrackData | null;
  vfxClips: TimelineVfxClip[];
  selectedClipId: string | null;
  selectedSegment: { start: number; duration: number };
  pageNotes: string;

  // Lecture & Moniteur
  currentTime: number;
  isPlaying: boolean;
  beforeAfterOriginal: boolean;
  aspectRatio: AspectRatio;

  // Style & Colorimétrie
  activeVibePackId: string | null;
  colorGrade: ColorGradeConfig;
  speedRampEnabled: boolean;

  // IA
  chatMessages: ChatMessage[];
  isChatLoading: boolean;
  isNanoGenerating: boolean;
  isAnalyzingBeats: boolean;
  isExportModalOpen: boolean;
  lastToast: string | null;

  // Initialisation & Persistance
  initWorkspace: () => Promise<void>;
  persistActivePage: () => Promise<void>;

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

  // Gestion des Avancées inter-pages
  saveCurrentPageAdvance: (customLabel?: string) => Promise<void>;
  importExternalFileAsAdvance: (file: File, customLabel?: string) => Promise<void>;
  applyAdvanceToPage: (advanceId: string, target: 'current' | 'new_page') => Promise<void>;
  deleteAdvance: (advanceId: string) => Promise<void>;

  // Contrôles Éditeur
  setCurrentTime: (time: number) => void;
  togglePlay: () => void;
  setIsPlaying: (playing: boolean) => void;
  setBeforeAfterOriginal: (isOriginal: boolean) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  toggleSpeedRamp: () => void;
  setSelectedClipId: (id: string | null) => void;
  setSelectedSegment: (start: number, duration: number) => void;
  setExportModalOpen: (open: boolean) => void;
  showToast: (msg: string) => void;

  // Montage & VFX
  importUserVideo: (file: File) => Promise<void>;
  applyVibePack: (packId: string) => void;
  addArtcraftAssetAtTime: (assetId: string, time?: number) => void;
  removeVfxClip: (clipId: string) => void;
  updateVfxClipIntensity: (clipId: string, intensity: number) => void;
  snapClipsToBeats: () => void;
  clearAllVfx: () => void;

  // IA ChatGPT 6 & Nano Bana 3
  sendChatPrompt: (prompt: string) => Promise<void>;
  generateNanoBanaOverlay: (prompt: string) => Promise<void>;
  executeTimelineActions: (actions: TimelineCommandAction[]) => void;
}

const initialFirstPage = createBlankEditorPage(1, 'Page 1 · Montage');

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
  audioTrack: null,
  vfxClips: [],
  selectedClipId: null,
  selectedSegment: { start: 0, duration: 2.0 },
  pageNotes: '',

  currentTime: 0,
  isPlaying: false,
  beforeAfterOriginal: false,
  aspectRatio: '16:9',

  activeVibePackId: null,
  colorGrade: NEUTRAL_GRADE,
  speedRampEnabled: false,

  chatMessages: initialFirstPage.chatMessages,
  isChatLoading: false,
  isNanoGenerating: false,
  isAnalyzingBeats: false,
  isExportModalOpen: false,
  lastToast: null,

  initWorkspace: async () => {
    // 1. Chargement du manifeste des 22 outils Craft pré-installés
    try {
      const resp = await fetch('/craft-apps/manifest.json');
      if (resp.ok) {
        const apps = (await resp.json()) as Record<string, InstalledCraftApp>;
        set({ installedCraftApps: apps });
      }
    } catch {
      // Ignore
    }

    // 2. Restauration automatique des pages et avancées enregistrées dans IndexedDB
    const saved = await loadWorkspaceSnapshot();
    if (saved && saved.pages.length > 0) {
      const targetId = saved.pages.some((p) => p.id === saved.activePageId)
        ? saved.activePageId
        : saved.pages[0].id;
      const activePage = saved.pages.find((p) => p.id === targetId) || saved.pages[0];

      let restoredVideo: VideoSource | null = null;
      if (activePage.kind === 'editor' && activePage.videoBlobKey && activePage.videoName) {
        const url = await resolveBlobUrl(activePage.videoBlobKey);
        if (url) {
          restoredVideo = {
            name: activePage.videoName,
            url,
            duration: activePage.videoDuration || 16,
            blobKey: activePage.videoBlobKey,
          };
        }
      }

      set({
        pages: saved.pages,
        activePageId: activePage.id,
        advances: saved.advances || [],
        lastSavedAt: saved.savedAt,
        videoSource: restoredVideo,
        audioTrack: activePage.audioTrack,
        vfxClips: activePage.vfxClips || [],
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
        return {
          ...p,
          notes: s.pageNotes,
          updatedAt: now,
        };
      }
      return {
        ...p,
        notes: s.pageNotes,
        updatedAt: now,
        videoName: s.videoSource?.name,
        videoDuration: s.videoSource?.duration,
        videoBlobKey: s.videoSource?.blobKey,
        audioTrack: s.audioTrack,
        vfxClips: s.vfxClips,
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
    const newPage = createBlankEditorPage(count, title || `Page ${count} · Montage`);
    set((s) => ({
      workspaceView: 'page',
      isPlaying: false,
      pages: [...s.pages, newPage],
      activePageId: newPage.id,
      videoSource: null,
      audioTrack: null,
      vfxClips: [],
      selectedClipId: null,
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

    // Sauvegarde automatique de la page que l'on quitte avant de basculer
    await get().persistActivePage();

    const target = get().pages.find((p) => p.id === pageId);
    if (!target) return;

    let nextVideo: VideoSource | null = null;
    if (target.kind === 'editor' && target.videoBlobKey && target.videoName) {
      const url = await resolveBlobUrl(target.videoBlobKey);
      if (url) {
        nextVideo = {
          name: target.videoName,
          url,
          duration: target.videoDuration || 16,
          blobKey: target.videoBlobKey,
        };
      }
    }

    set({
      workspaceView: 'page',
      activePageId: target.id,
      isPlaying: false,
      currentTime: 0,
      selectedClipId: null,
      videoSource: nextVideo,
      audioTrack: target.audioTrack,
      vfxClips: target.vfxClips || [],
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
      get().showToast('Au moins une page de travail doit rester ouverte');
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
      get().showToast(`Outil introuvable : ${appId}`);
      return;
    }

    set({ isToolLauncherOpen: false });

    // Outil WebAssembly : s'ouvre directement dans une Page dédiée de l'espace de travail
    if (target.kind === 'web' && target.entry) {
      await get().persistActivePage();
      const existingPage = !forceNewPage
        ? get().pages.find((p) => p.kind === 'craft_app' && p.craftAppId === appId)
        : undefined;

      if (existingPage) {
        await get().switchToPage(existingPage.id);
        get().showToast(`Page ${target.name} active`);
        return;
      }

      const count = get().pages.length + 1;
      const craftPage: ProjectPage = {
        id: `page-${appId}-${Date.now()}`,
        title: `Page ${count} · ${target.name}`,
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
      get().showToast(`${target.name} ouvert dans une nouvelle page`);
      return;
    }

    // Outil natif macOS pré-installé (AniCraft, StencilCraft, LoopCraft, BoxCraft)
    if (target.kind === 'macos') {
      get().showToast(`Ouverture de ${target.name}...`);
      try {
        const resp = await fetch(`/api/craft/launch?app=${encodeURIComponent(appId)}`);
        const res = await resp.json();
        if (!res.ok) {
          get().showToast(`Impossible d'ouvrir ${target.name}`);
        }
      } catch {
        get().showToast(`Erreur de lancement local pour ${target.name}`);
      }
    }
  },

  saveCurrentPageAdvance: async (customLabel) => {
    await get().persistActivePage();
    const s = get();
    const activePage = s.pages.find((p) => p.id === s.activePageId);
    if (!activePage) return;

    // Capture miniature du canvas vidéo si disponible
    let thumb: string | undefined;
    if (activePage.kind === 'editor') {
      const canvas = document.getElementById('craft-monitor-canvas') as HTMLCanvasElement | null;
      if (canvas) {
        try {
          thumb = canvas.toDataURL('image/jpeg', 0.72);
        } catch {
          thumb = undefined;
        }
      }
    }

    const toolName =
      activePage.kind === 'craft_app' && activePage.craftAppId
        ? s.installedCraftApps[activePage.craftAppId]?.name || activePage.craftAppId
        : 'Éditeur Montage';

    const stepNum = s.advances.length + 1;
    const advance: ProjectAdvance = {
      id: `adv-${Date.now()}`,
      label: customLabel?.trim() || `Avancée #${stepNum} — ${activePage.title}`,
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
      vfxClips: s.vfxClips.map((c) => ({ ...c })),
      activeVibePackId: s.activeVibePackId,
      colorGrade: { ...s.colorGrade },
      speedRampEnabled: s.speedRampEnabled,
      aspectRatio: s.aspectRatio,
    };

    const nextAdvances = [advance, ...s.advances];
    set({ advances: nextAdvances, isAdvancesOpen: true });
    await get().persistActivePage();
    get().showToast('Avancée enregistrée et disponible sur toutes vos pages');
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

    const toolName =
      activePage?.kind === 'craft_app' && activePage.craftAppId
        ? s.installedCraftApps[activePage.craftAppId]?.name || 'Outil Craft'
        : 'Fichier importé';

    const advance: ProjectAdvance = {
      id: `adv-file-${Date.now()}`,
      label: customLabel?.trim() || file.name,
      sourcePageId: activePage?.id || 'external',
      sourcePageTitle: activePage?.title || 'Import',
      toolName,
      createdAt: formatNowTime(),
      thumbnailDataUrl: thumb,
      mediaBlobKey: blobKey,
      mediaFileName: file.name,
      mediaMimeType: file.type,
      mediaDuration: duration,
    };

    set((st) => ({ advances: [advance, ...st.advances], isAdvancesOpen: true }));
    await get().persistActivePage();
    get().showToast(`Ressource "${file.name}" enregistrée dans les avancées`);
  },

  applyAdvanceToPage: async (advanceId, target) => {
    const adv = get().advances.find((a) => a.id === advanceId);
    if (!adv) return;

    if (target === 'new_page') {
      await get().createNewEditorPage(`Suite · ${adv.label.slice(0, 22)}`);
    } else {
      const current = get().pages.find((p) => p.id === get().activePageId);
      if (current?.kind !== 'editor') {
        await get().createNewEditorPage(`Montage · ${adv.label.slice(0, 20)}`);
      }
    }

    let loadedVideo = get().videoSource;
    let loadedAudio = adv.audioTrack ?? get().audioTrack;

    if (adv.mediaBlobKey && adv.mediaFileName) {
      const blob = await loadMediaBlob(adv.mediaBlobKey);
      if (blob && (blob.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(adv.mediaFileName))) {
        const url = await resolveBlobUrl(adv.mediaBlobKey);
        if (url) {
          const dur = adv.mediaDuration || 16;
          loadedVideo = {
            name: adv.mediaFileName,
            url,
            duration: dur,
            blobKey: adv.mediaBlobKey,
          };
          if (!adv.audioTrack) {
            const fileObj = new File([blob], adv.mediaFileName, {
              type: blob.type || 'video/mp4',
            });
            loadedAudio = await detectBeatsFromFile(fileObj, dur);
          }
        }
      }
    }

    set((s) => ({
      workspaceView: 'page',
      videoSource: loadedVideo,
      audioTrack: loadedAudio,
      vfxClips: adv.vfxClips ? adv.vfxClips.map((c) => ({ ...c })) : s.vfxClips,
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
    get().showToast(`Avancée "${adv.label}" chargée sur la page`);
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

  togglePlay: () => {
    if (!get().videoSource) return;
    set((s) => ({ isPlaying: !s.isPlaying }));
  },
  setIsPlaying: (playing) => {
    if (!get().videoSource) return;
    set({ isPlaying: playing });
  },
  setBeforeAfterOriginal: (isOriginal) => set({ beforeAfterOriginal: isOriginal }),
  setAspectRatio: (ratio) => {
    set({ aspectRatio: ratio });
    void get().persistActivePage();
    get().showToast(`Format ${ratio}`);
  },
  toggleSpeedRamp: () => {
    set((s) => ({ speedRampEnabled: !s.speedRampEnabled }));
    void get().persistActivePage();
  },
  setSelectedClipId: (id) => set({ selectedClipId: id }),
  setSelectedSegment: (start, duration) => {
    const maxDur = get().videoSource?.duration ?? 10;
    const safeStart = Math.max(0, Math.min(Math.max(0, maxDur - 0.5), start));
    const safeDur = Math.max(0.5, Math.min(Math.max(0.5, maxDur - safeStart), duration));
    set({
      selectedSegment: {
        start: Number(safeStart.toFixed(2)),
        duration: Number(safeDur.toFixed(2)),
      },
    });
  },
  setExportModalOpen: (open) => set({ isExportModalOpen: open }),

  showToast: (msg) => {
    set({ lastToast: msg });
    setTimeout(() => {
      if (get().lastToast === msg) {
        set({ lastToast: null });
      }
    }, 2600);
  },

  importUserVideo: async (file) => {
    // Si la page active est un outil Craft, on bascule ou crée une page Montage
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

    const probeDuration = await new Promise<number>((resolve) => {
      const tempVideo = document.createElement('video');
      tempVideo.preload = 'metadata';
      tempVideo.onloadedmetadata = () => {
        const dur =
          Number.isFinite(tempVideo.duration) && tempVideo.duration > 0.5
            ? tempVideo.duration
            : 16;
        resolve(dur);
      };
      tempVideo.onerror = () => resolve(16);
      tempVideo.src = objectUrl;
    });

    set({
      workspaceView: 'page',
      isAnalyzingBeats: true,
      videoSource: {
        name: file.name,
        url: objectUrl,
        duration: Number(probeDuration.toFixed(2)),
        blobKey,
      },
      vfxClips: [],
      selectedClipId: null,
      currentTime: 0,
      isPlaying: true,
    });

    const analyzedAudio = await detectBeatsFromFile(file, probeDuration);
    set({
      audioTrack: analyzedAudio,
      isAnalyzingBeats: false,
      selectedSegment: {
        start: 0,
        duration: Number(Math.min(2.5, probeDuration).toFixed(2)),
      },
    });

    await get().persistActivePage();
    get().showToast(
      `Vidéo enregistrée sur la page • ${analyzedAudio.beats.length} temps forts (${analyzedAudio.bpm} BPM)`
    );
  },

  applyVibePack: (packId) => {
    const { videoSource, audioTrack, vfxClips } = get();
    if (!videoSource) {
      get().showToast('Importez d’abord une vidéo sur cette page');
      return;
    }

    const pack = ONE_CLICK_VIBE_PACKS.find((p) => p.id === packId);
    if (!pack) return;

    const beats = audioTrack?.beats ?? [];
    const preservedNanoClips = vfxClips.filter((c) => c.source === 'nano_bana');
    const generatedClips: TimelineVfxClip[] = [];

    pack.autoEffects.forEach((rule, ruleIdx) => {
      const asset = getArtcraftAssetById(rule.assetId);
      if (!asset) return;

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
        });
      } else if (rule.onBeatType === 'intro_outro') {
        generatedClips.push({
          id: `pack-${pack.id}-${ruleIdx}-intro`,
          assetId: asset.id,
          name: asset.name,
          engine: asset.engine,
          startTime: 0.2,
          duration: Math.min(rule.duration, videoSource.duration * 0.25),
          intensity: rule.intensity,
          color: asset.accentColor,
          source: 'vibe_pack',
        });
      } else {
        const candidateBeats = beats.filter((b, idx) => {
          if (rule.onBeatType === 'drop') return b.strength === 'drop' && idx % 2 === 0;
          if (rule.onBeatType === 'every_2nd') return idx % 5 === 2;
          if (rule.onBeatType === 'every_4th') return idx % 6 === 3;
          return false;
        });

        candidateBeats.slice(0, 6).forEach((beat, bIdx) => {
          generatedClips.push({
            id: `pack-${pack.id}-${ruleIdx}-${bIdx}`,
            assetId: asset.id,
            name: asset.name,
            engine: asset.engine,
            startTime: Math.max(0, Number((beat.time - 0.05).toFixed(2))),
            duration: rule.duration,
            intensity: rule.intensity,
            color: asset.accentColor,
            source: 'vibe_pack',
          });
        });
      }
    });

    set({
      activeVibePackId: pack.id,
      colorGrade: pack.grade,
      speedRampEnabled: pack.speedRampEnabled,
      beforeAfterOriginal: false,
      vfxClips: [...generatedClips, ...preservedNanoClips],
    });
    void get().persistActivePage();
    get().showToast(`Style appliqué : ${pack.name}`);
  },

  addArtcraftAssetAtTime: (assetId, explicitTime) => {
    const { videoSource, currentTime, audioTrack } = get();
    if (!videoSource) {
      get().showToast('Importez d’abord une vidéo sur cette page');
      return;
    }

    const asset = getArtcraftAssetById(assetId) || ARTCRAFT_LIBRARY[0];
    const rawTime = explicitTime !== undefined ? explicitTime : currentTime;

    let snappedTime = rawTime;
    for (const beat of audioTrack?.beats ?? []) {
      if (Math.abs(beat.time - rawTime) < 0.22) {
        snappedTime = beat.time;
        break;
      }
    }

    const clampedStart = Math.max(
      0,
      Math.min(Math.max(0, videoSource.duration - 0.3), snappedTime)
    );
    const newClip: TimelineVfxClip = {
      id: `vfx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      assetId: asset.id,
      name: asset.name,
      engine: asset.engine,
      startTime: Number(clampedStart.toFixed(2)),
      duration: Math.min(asset.defaultDuration, Math.max(0.3, videoSource.duration - clampedStart)),
      intensity: asset.defaultIntensity,
      color: asset.accentColor,
      source: 'artcraft',
    };

    set((s) => ({
      vfxClips: [...s.vfxClips, newClip],
      selectedClipId: newClip.id,
      beforeAfterOriginal: false,
    }));
    void get().persistActivePage();
    get().showToast(`${asset.name} ajouté`);
  },

  removeVfxClip: (clipId) => {
    set((s) => ({
      vfxClips: s.vfxClips.filter((c) => c.id !== clipId),
      selectedClipId: s.selectedClipId === clipId ? null : s.selectedClipId,
    }));
    void get().persistActivePage();
  },

  updateVfxClipIntensity: (clipId, intensity) => {
    set((s) => ({
      vfxClips: s.vfxClips.map((c) => (c.id === clipId ? { ...c, intensity } : c)),
    }));
    void get().persistActivePage();
  },

  snapClipsToBeats: () => {
    const { vfxClips, audioTrack, videoSource } = get();
    if (!videoSource || !audioTrack || audioTrack.beats.length === 0) return;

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
    get().showToast('Effets alignés sur le rythme');
  },

  clearAllVfx: () => {
    set({
      vfxClips: [],
      selectedClipId: null,
      activeVibePackId: null,
      colorGrade: NEUTRAL_GRADE,
      speedRampEnabled: false,
    });
    void get().persistActivePage();
    get().showToast('Effets réinitialisés');
  },

  executeTimelineActions: (actions) => {
    const state = get();
    if (!state.videoSource) return;
    const duration = state.videoSource.duration;

    actions.forEach((action) => {
      switch (action.type) {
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
          const clip: TimelineVfxClip = {
            id: `ai-vfx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            assetId: asset.id,
            name: asset.name,
            engine: asset.engine,
            startTime: Math.max(0, Math.min(Math.max(0, duration - 0.4), action.startTime)),
            duration: action.duration,
            intensity: action.intensity ?? asset.defaultIntensity,
            color: asset.accentColor,
            source: 'ai_assistant',
          };
          set((s) => ({ vfxClips: [...s.vfxClips, clip], selectedClipId: clip.id }));
          break;
        }
        case 'ADD_VFX_ON_SECTION': {
          const asset = getArtcraftAssetById(action.assetId);
          if (!asset) break;
          const beats = get().audioTrack?.beats ?? [];
          const sectionBeats = beats.filter(
            (b) => b.section === action.section && b.strength === 'drop'
          );
          const targets = sectionBeats.length > 0 ? sectionBeats : beats.slice(0, 5);
          const newClips: TimelineVfxClip[] = targets.slice(0, 5).map((beat, i) => ({
            id: `ai-sec-${Date.now()}-${i}`,
            assetId: asset.id,
            name: asset.name,
            engine: asset.engine,
            startTime: beat.time,
            duration: asset.defaultDuration,
            intensity: action.intensity ?? asset.defaultIntensity,
            color: asset.accentColor,
            source: 'ai_assistant',
          }));
          set((s) => ({ vfxClips: [...s.vfxClips, ...newClips] }));
          break;
        }
        case 'ADD_VFX_ON_DROPS': {
          const asset = getArtcraftAssetById(action.assetId);
          if (!asset) break;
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
          }));
          set((s) => ({ vfxClips: [...s.vfxClips, ...newClips] }));
          break;
        }
      }
    });
    set({ beforeAfterOriginal: false });
    void get().persistActivePage();
  },

  sendChatPrompt: async (prompt) => {
    const trimmed = prompt.trim();
    if (!trimmed || get().isChatLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: formatNowTime(),
    };

    set((s) => ({
      chatMessages: [...s.chatMessages, userMsg],
      isChatLoading: true,
    }));

    const { videoSource, currentTime, audioTrack, vfxClips, aspectRatio } = get();

    if (!videoSource) {
      await new Promise((r) => setTimeout(r, 250));
      set((s) => ({
        chatMessages: [
          ...s.chatMessages,
          {
            id: `ai-${Date.now()}`,
            role: 'assistant',
            content:
              'Importez une vidéo (MP4 ou MOV) sur cette page ou chargez une **Avancée** pour appliquer des effets.',
            timestamp: formatNowTime(),
          },
        ],
        isChatLoading: false,
      }));
      void get().persistActivePage();
      return;
    }

    const response = await sendDirectorPromptToChatGpt6(trimmed, {
      currentTime,
      duration: videoSource.duration,
      bpm: audioTrack?.bpm ?? 128,
      activeVfxCount: vfxClips.length,
      aspectRatio,
    });

    get().executeTimelineActions(response.actions);

    const assistantMsg: ChatMessage = {
      id: `ai-${Date.now()}`,
      role: 'assistant',
      content: response.reply,
      timestamp: formatNowTime(),
      appliedActions: response.summaryBadges,
    };

    set((s) => ({
      chatMessages: [...s.chatMessages, assistantMsg],
      isChatLoading: false,
    }));
    void get().persistActivePage();
  },

  generateNanoBanaOverlay: async (prompt) => {
    const trimmed = prompt.trim();
    if (!trimmed || get().isNanoGenerating) return;

    if (!get().videoSource) {
      get().showToast('Importez d’abord une vidéo sur cette page');
      return;
    }

    set({ isNanoGenerating: true });
    const { selectedSegment, aspectRatio } = get();

    const result = await generateVfxWithNanoBana3({
      prompt: trimmed,
      startTime: selectedSegment.start,
      duration: selectedSegment.duration,
      aspectRatio,
    });

    set((s) => ({
      vfxClips: [...s.vfxClips, result.clip],
      selectedClipId: result.clip.id,
      currentTime: result.clip.startTime,
      beforeAfterOriginal: false,
      isNanoGenerating: false,
    }));

    void get().persistActivePage();
    get().showToast(`Effet Nano Bana 3 enregistré sur la page`);
  },
}));
