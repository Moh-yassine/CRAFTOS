export type WorkspaceView = 'page' | 'catalog';

export interface InstalledCraftApp {
  id: string;
  name: string;
  version: string;
  kind: 'web' | 'macos';
  entry?: string;
  appPath?: string;
}

export type AspectRatio = '16:9' | '9:16';

export type NicheCategory = 'rap' | 'food' | 'event';

export type ArtcraftCategory = 'all' | 'overlay' | 'transition' | 'texture' | 'motion';

export type VfxEngineType =
  | 'rgb_glitch'
  | 'strobe_flash'
  | 'punch_zoom'
  | 'vhs_tape'
  | 'film_burn'
  | 'film_grain'
  | 'motion_shutter'
  | 'neon_halide'
  | 'thermal_infra'
  | 'shake_impact'
  | 'whip_pan'
  | 'nano_bana_vfx';

export interface ColorGradeConfig {
  contrast: number;
  saturation: number;
  brightness: number;
  hueRotate: number;
  vignette: number;
  tintColor?: string;
}

export interface ArtcraftAsset {
  id: string;
  name: string;
  category: Exclude<ArtcraftCategory, 'all'>;
  engine: VfxEngineType;
  description: string;
  defaultDuration: number;
  defaultIntensity: number;
  accentColor: string;
  tag: string;
}

export interface VibePack {
  id: string;
  name: string;
  niche: NicheCategory;
  nicheLabel: string;
  tagline: string;
  bpmHint: string;
  accentColor: string;
  grade: ColorGradeConfig;
  speedRampEnabled: boolean;
  autoEffects: Array<{
    assetId: string;
    onBeatType: 'drop' | 'every_2nd' | 'every_4th' | 'intro_outro' | 'full';
    duration: number;
    intensity: number;
  }>;
}

export interface VideoSource {
  name: string;
  url: string;
  duration: number;
  blobKey?: string;
}

export interface TimelineVfxClip {
  id: string;
  assetId: string;
  name: string;
  engine: VfxEngineType;
  startTime: number;
  duration: number;
  intensity: number;
  color: string;
  source: 'artcraft' | 'vibe_pack' | 'nano_bana' | 'ai_assistant';
  prompt?: string;
  nanoStyle?: 'cyber_lightning' | 'fire_embers' | 'liquid_chrome' | 'neon_smoke';
}

export interface BeatMarker {
  id: string;
  time: number;
  strength: 'normal' | 'drop';
  section?: 'Intro' | 'Couplet' | 'Refrain' | 'Drop' | 'Outro';
}

export interface AudioTrackData {
  id: string;
  name: string;
  bpm: number;
  beats: BeatMarker[];
  waveform: number[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  appliedActions?: string[];
}

/**
 * Une Page de travail du projet.
 * Permet de travailler sur une étape (Montage vidéo ou Outil Craft intégré comme PhotoCraft / EffectCraft),
 * avec sauvegarde automatique complète lors du passage d'une page à une autre.
 */
export interface ProjectPage {
  id: string;
  title: string;
  kind: 'editor' | 'craft_app';
  craftAppId?: string;
  notes: string;
  updatedAt: string;

  // Données de montage persistées pour les pages de type 'editor'
  videoName?: string;
  videoDuration?: number;
  videoBlobKey?: string;
  audioTrack: AudioTrackData | null;
  vfxClips: TimelineVfxClip[];
  activeVibePackId: string | null;
  colorGrade: ColorGradeConfig;
  speedRampEnabled: boolean;
  aspectRatio: AspectRatio;
  chatMessages: ChatMessage[];
}

/**
 * Une Avancée enregistrée (Point d'étape / Rendu / Ressource partagée entre les pages).
 * Permet d'enregistrer le travail fait sur une page A et de le reprendre ou l'importer sur une page B.
 */
export interface ProjectAdvance {
  id: string;
  label: string;
  sourcePageId: string;
  sourcePageTitle: string;
  toolName: string;
  createdAt: string;
  thumbnailDataUrl?: string;
  notes?: string;

  // Contenu transférable d'une page à une autre
  mediaBlobKey?: string;
  mediaFileName?: string;
  mediaMimeType?: string;
  mediaDuration?: number;
  audioTrack?: AudioTrackData | null;
  vfxClips?: TimelineVfxClip[];
  activeVibePackId?: string | null;
  colorGrade?: ColorGradeConfig;
  speedRampEnabled?: boolean;
  aspectRatio?: AspectRatio;
}

export type TimelineCommandAction =
  | { type: 'APPLY_VIBE_PACK'; packId: string }
  | { type: 'ADD_VFX_ON_SECTION'; section: BeatMarker['section']; assetId: string; intensity?: number }
  | { type: 'ADD_VFX_ON_DROPS'; assetId: string; intensity?: number; duration?: number }
  | { type: 'ADD_VFX_AT_TIME'; assetId: string; startTime: number; duration: number; intensity?: number }
  | { type: 'SET_SPEED_RAMP'; enabled: boolean }
  | { type: 'SET_ASPECT_RATIO'; ratio: AspectRatio }
  | { type: 'BOOST_INTENSITY'; factor: number }
  | { type: 'CLEAR_VFX' };

export interface ChatGptResponse {
  reply: string;
  summaryBadges: string[];
  actions: TimelineCommandAction[];
  modelVersion: 'gpt-6-video-director-preview';
  latencyMs: number;
}

export interface NanoBanaGenerationRequest {
  prompt: string;
  startTime: number;
  duration: number;
  aspectRatio: AspectRatio;
}

export interface NanoBanaGenerationResult {
  clip: TimelineVfxClip;
  renderSeed: number;
  engineVersion: 'nano-bana-3-realtime';
  generationTimeMs: number;
}
