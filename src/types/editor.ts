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
  | 'nano_bana_vfx'
  | 'webgl_lightning'
  | 'webgl_fire_embers'
  | 'webgl_energy_aura'
  | 'webgl_shockwave'
  | 'webgl_neon_hud'
  | 'webgl_cinematic_title'
  | 'webgl_godrays'
  | 'webgl_wind_vortex'
  | 'webgl_custom_glsl';

export type LayerDepthOrder = 'in_front' | 'behind_subject';

export type LayerBlendMode = 'normal' | 'screen' | 'add' | 'overlay' | 'multiply';

export type MonitorViewMode = 'composite' | 'split_ab' | 'matte_xray';

export type MonitorToolMode = 'transform' | 'pick_track';

export type AiVideoMode = 'video_edit_v2v' | 'keyframe_morph' | 'broll_insert';

export type AiVideoBlendStyle =
  | 'wave_wipe'
  | 'dissolve'
  | 'roto_subject'
  | 'roto_background'
  | 'cut';

export interface AiVideoSegmentClip {
  id: string;
  name: string;
  prompt: string;
  mode: AiVideoMode;
  modelUsed: string;
  startTime: number;
  duration: number;
  localVideoUrl: string;
  remoteVideoUrl?: string;
  heroFrameUrl?: string;
  blendStyle: AiVideoBlendStyle;
  transitionIn: number;
  transitionOut: number;
  opacity: number;
  visible: boolean;
  kieTaskId?: string;
}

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
  mediaId?: string;
  serverVideoUrl?: string;
  width?: number;
  height?: number;
  fps?: number;
  frameCount?: number;
  hasAudio?: boolean;
}

export interface DetectedShot {
  id: string;
  index: number;
  startTime: number;
  endTime: number;
  description: string;
  cameraMotion: string;
  lightingDirection: string;
  lightingColorHex: string;
  mood: string;
}

export interface DetectedEntity {
  id: string;
  label: string;
  category: 'person' | 'object' | 'body_part' | 'background';
  shotIndex: number;
  sampleTime: number;
  /** Coordonnées normalisées [0..1] du point d'ancrage */
  anchor: { x: number; y: number };
  /** Boîte englobante normalisée [x, y, width, height] dans [0..1] */
  box: [number, number, number, number];
}

export interface KeyframeSampleInfo {
  index: number;
  time: number;
  shotIndex: number;
  url: string;
  avgHex: string;
  luminance: number;
}

export interface VideoSceneAnalysis {
  summary: string;
  dominantPalette: string[];
  lightingNotes: string;
  shots: DetectedShot[];
  entities: DetectedEntity[];
  keyframes: KeyframeSampleInfo[];
  contactSheetUrl?: string;
  analyzedAt: string;
  modelUsed: string;
}

export interface SubjectMatteTrack {
  id: string;
  mediaId: string;
  matteUrl: string;
  previewUrl?: string;
  subjectLabel: string;
  startTime: number;
  endTime: number;
  feather: number;
  lightWrapStrength: number;
  method: string;
}

export interface OpticalTrackPoint {
  time: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  confidence: number;
}

export interface LayerTrackBinding {
  targetLabel: string;
  anchorTime: number;
  offsetX: number;
  offsetY: number;
  followScale: boolean;
  followRotation: boolean;
  averageConfidence: number;
  points: OpticalTrackPoint[];
}

export interface LayerTransform {
  /** Position horizontale normalisée (0 = gauche, 0.5 = centre, 1 = droite) */
  x: number;
  /** Position verticale normalisée (0 = haut, 0.5 = centre, 1 = bas) */
  y: number;
  /** Échelle relative (1 = 100%) */
  scale: number;
  /** Rotation en degrés */
  rotation: number;
  /** Opacité [0..1] */
  opacity: number;
}

export interface LayerKeyframe extends LayerTransform {
  id: string;
  time: number;
}

export interface LayerProParams {
  bloom: number;
  lightWrap: number;
  feather: number;
  turbulence: number;
  motionBlur: number;
  colorMatch: number;
  hueShift: number;
  saturation: number;
  temperature: number;
  titleText?: string;
  subtitleText?: string;
  customGlsl?: string;
  animationStyle?: 'flow_stream' | 'vortex_spin' | 'float_pulse' | 'flicker';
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
  overlayImageUrl?: string;
  kieTaskId?: string;

  // Compositing Studio Pro
  visible?: boolean;
  depthOrder?: LayerDepthOrder;
  blendMode?: LayerBlendMode;
  transform?: LayerTransform;
  secondaryAnchor?: { x: number; y: number };
  keyframes?: LayerKeyframe[];
  tracking?: LayerTrackBinding;
  proParams?: LayerProParams;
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
  targetLayerId?: string;
  usedVisionFeedback?: boolean;
}

export interface ProjectPage {
  id: string;
  title: string;
  kind: 'editor' | 'craft_app';
  craftAppId?: string;
  notes: string;
  updatedAt: string;

  videoName?: string;
  videoDuration?: number;
  videoBlobKey?: string;
  videoMediaId?: string;
  videoServerUrl?: string;
  videoWidth?: number;
  videoHeight?: number;
  videoFps?: number;
  sceneAnalysis?: VideoSceneAnalysis | null;
  subjectMatte?: SubjectMatteTrack | null;

  audioTrack: AudioTrackData | null;
  vfxClips: TimelineVfxClip[];
  aiVideoClips?: AiVideoSegmentClip[];
  activeVibePackId: string | null;
  colorGrade: ColorGradeConfig;
  speedRampEnabled: boolean;
  aspectRatio: AspectRatio;
  chatMessages: ChatMessage[];
}

export interface ProjectAdvance {
  id: string;
  label: string;
  sourcePageId: string;
  sourcePageTitle: string;
  toolName: string;
  createdAt: string;
  thumbnailDataUrl?: string;
  notes?: string;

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
  | { type: 'CLEAR_VFX' }
  | {
      type: 'CREATE_PRO_LAYER';
      name: string;
      engine: VfxEngineType;
      startTime: number;
      duration: number;
      intensity?: number;
      color?: string;
      depthOrder?: LayerDepthOrder;
      blendMode?: LayerBlendMode;
      transform?: Partial<LayerTransform>;
      secondaryAnchor?: { x: number; y: number };
      proParams?: Partial<LayerProParams>;
      nanoPrompt?: string;
      trackTarget?: {
        label: string;
        x: number;
        y: number;
        anchorTime?: number;
      };
    }
  | {
      type: 'UPDATE_LAYER';
      layerId: string;
      name?: string;
      startTime?: number;
      duration?: number;
      intensity?: number;
      color?: string;
      depthOrder?: LayerDepthOrder;
      blendMode?: LayerBlendMode;
      transform?: Partial<LayerTransform>;
      secondaryAnchor?: { x: number; y: number };
      proParams?: Partial<LayerProParams>;
      regenerateNanoPrompt?: string;
    }
  | { type: 'REMOVE_LAYER'; layerId: string }
  | {
      type: 'TRACK_LAYER_TO_POINT';
      layerId: string;
      label: string;
      x: number;
      y: number;
      anchorTime?: number;
    }
  | {
      type: 'ENABLE_SUBJECT_ROTO';
      subjectPrompt?: string;
      subjectBox?: [number, number, number, number];
    }
  | {
      type: 'CREATE_AI_VIDEO_SEGMENT';
      name: string;
      prompt: string;
      startTime: number;
      duration: number;
      mode: AiVideoMode;
      blendStyle?: AiVideoBlendStyle;
      useHeroFrameLook?: boolean;
      heroLookPrompt?: string;
    };

export interface ChatGptResponse {
  reply: string;
  summaryBadges: string[];
  actions: TimelineCommandAction[];
  modelVersion: string;
  latencyMs: number;
  usedFallback?: boolean;
}

export interface NanoBanaGenerationRequest {
  prompt: string;
  startTime: number;
  duration: number;
  aspectRatio: AspectRatio;
  referenceImageUrls?: string[];
  lightingContext?: string;
  depthOrder?: LayerDepthOrder;
  blendMode?: LayerBlendMode;
  initialTransform?: Partial<LayerTransform>;
}

export interface NanoBanaGenerationResult {
  clip: TimelineVfxClip;
  renderSeed: number;
  engineVersion: string;
  generationTimeMs: number;
  taskId?: string;
  usedFallback?: boolean;
}
