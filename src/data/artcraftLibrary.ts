import {
  ArtcraftAsset,
  ColorGradeConfig,
  LayerBlendMode,
  LayerDepthOrder,
  LayerProParams,
  LayerTransform,
  TimelineVfxClip,
  VfxEngineType,
  VibePack,
} from '../types/editor';

export const NEUTRAL_GRADE: ColorGradeConfig = {
  contrast: 1.0,
  saturation: 1.0,
  brightness: 1.0,
  hueRotate: 0,
  vignette: 0.12,
};

export const DEFAULT_LAYER_TRANSFORM: LayerTransform = {
  x: 0.5,
  y: 0.5,
  scale: 1.0,
  rotation: 0,
  opacity: 1.0,
};

export const DEFAULT_PRO_PARAMS: LayerProParams = {
  bloom: 0.45,
  lightWrap: 0.5,
  feather: 0.3,
  turbulence: 0.35,
  motionBlur: 0.35,
  colorMatch: 0.4,
  hueShift: 0,
  saturation: 1.0,
  temperature: 0,
};

export function createDefaultLayerFields(
  engine: VfxEngineType,
  overrides?: {
    depthOrder?: LayerDepthOrder;
    blendMode?: LayerBlendMode;
    transform?: Partial<LayerTransform>;
    proParams?: Partial<LayerProParams>;
  }
): Pick<TimelineVfxClip, 'visible' | 'depthOrder' | 'blendMode' | 'transform' | 'proParams'> {
  const additiveEngines: VfxEngineType[] = [
    'webgl_lightning',
    'webgl_fire_embers',
    'webgl_energy_aura',
    'webgl_godrays',
    'strobe_flash',
    'film_burn',
    'neon_halide',
  ];

  const defaultBlend: LayerBlendMode =
    engine === 'nano_bana_vfx' || engine === 'webgl_cinematic_title' || engine === 'webgl_neon_hud'
      ? 'normal'
      : additiveEngines.includes(engine)
        ? 'screen'
        : 'normal';

  return {
    visible: true,
    depthOrder: overrides?.depthOrder ?? 'in_front',
    blendMode: overrides?.blendMode ?? defaultBlend,
    transform: {
      ...DEFAULT_LAYER_TRANSFORM,
      ...(overrides?.transform || {}),
    },
    proParams: {
      ...DEFAULT_PRO_PARAMS,
      bloom: additiveEngines.includes(engine) ? 0.65 : 0.35,
      lightWrap: overrides?.depthOrder === 'behind_subject' ? 0.65 : 0.4,
      ...(overrides?.proParams || {}),
    },
  };
}

/**
 * Catalogue Studio VFX & Motion Graphics (WebGL2 + Procédural + Cinéma)
 */
export const ARTCRAFT_LIBRARY: ArtcraftAsset[] = [
  {
    id: 'pro-webgl-lightning',
    name: 'Arc Électrique Plasma',
    category: 'overlay',
    engine: 'webgl_lightning',
    description: 'Éclairs fractals haute tension animés entre deux ancres trackables avec halo HDR.',
    defaultDuration: 1.8,
    defaultIntensity: 0.9,
    accentColor: '#5EEAD4',
    tag: 'WEBGL PRO',
  },
  {
    id: 'pro-webgl-fire',
    name: 'Braises & Brasier Volumétrique',
    category: 'overlay',
    engine: 'webgl_fire_embers',
    description: 'Flux thermique ascendant, particules incandescentes et lueur chaude interactive.',
    defaultDuration: 3.0,
    defaultIntensity: 0.88,
    accentColor: '#F97316',
    tag: 'WEBGL PRO',
  },
  {
    id: 'pro-webgl-aura',
    name: 'Aura Énergétique & Rim Glow',
    category: 'overlay',
    engine: 'webgl_energy_aura',
    description: 'Onde plasma réactive autour d’un sujet suivi ou du masque de rotoscopie.',
    defaultDuration: 2.5,
    defaultIntensity: 0.85,
    accentColor: '#60A5FA',
    tag: 'ROTO FX',
  },
  {
    id: 'pro-webgl-shockwave',
    name: 'Onde de Choc Réfractive',
    category: 'transition',
    engine: 'webgl_shockwave',
    description: 'Déformation optique UV réelle des pixels de la vidéo avec aberration chromatique.',
    defaultDuration: 0.9,
    defaultIntensity: 0.9,
    accentColor: '#E2E8F0',
    tag: 'OPTICAL UV',
  },
  {
    id: 'pro-webgl-hud',
    name: 'Callout & Télémétrie Trackée',
    category: 'motion',
    engine: 'webgl_neon_hud',
    description: 'Réticule de verrouillage, ligne de renvoi dynamique et encart de données animé.',
    defaultDuration: 3.2,
    defaultIntensity: 0.92,
    accentColor: '#F59E0B',
    tag: 'TRACK HUD',
  },
  {
    id: 'pro-webgl-title',
    name: 'Titre Cinéma Profondeur',
    category: 'motion',
    engine: 'webgl_cinematic_title',
    description: 'Typographie grand format conçue pour glisser derrière le sujet détouré.',
    defaultDuration: 3.5,
    defaultIntensity: 0.95,
    accentColor: '#F8FAFC',
    tag: 'DEPTH TYPE',
  },
  {
    id: 'pro-webgl-godrays',
    name: 'Rayons Volumétriques Anamorphiques',
    category: 'overlay',
    engine: 'webgl_godrays',
    description: 'Faisceaux lumineux directionnels et flare cinéma anamorphique.',
    defaultDuration: 2.8,
    defaultIntensity: 0.78,
    accentColor: '#FDE68A',
    tag: 'OPTICAL',
  },
  {
    id: 'ac-rgb-glitch',
    name: 'Séparation Chromatique Prisme',
    category: 'motion',
    engine: 'rgb_glitch',
    description: 'Décalage optique R/G/B et micro-cisaillement synchronisé aux impacts.',
    defaultDuration: 0.65,
    defaultIntensity: 0.82,
    accentColor: '#818CF8',
    tag: 'OPTICAL',
  },
  {
    id: 'ac-strobe-flash',
    name: 'Impact Exposition Flash',
    category: 'overlay',
    engine: 'strobe_flash',
    description: 'Montée d’exposition exponentielle calée sur les temps forts.',
    defaultDuration: 0.35,
    defaultIntensity: 0.88,
    accentColor: '#FFFFFF',
    tag: 'BEAT SYNC',
  },
  {
    id: 'ac-punch-zoom',
    name: 'Impulsion Focale Cinétique',
    category: 'motion',
    engine: 'punch_zoom',
    description: 'Compression focale rapide avec amorti souple sur le sujet.',
    defaultDuration: 0.7,
    defaultIntensity: 0.85,
    accentColor: '#FB923C',
    tag: 'KINETIC',
  },
  {
    id: 'ac-film-burn',
    name: 'Brûlure Pellicule 16mm',
    category: 'transition',
    engine: 'film_burn',
    description: 'Voile halogène ambré organique pour lier deux plans.',
    defaultDuration: 0.9,
    defaultIntensity: 0.8,
    accentColor: '#F59E0B',
    tag: 'ANALOG',
  },
  {
    id: 'ac-film-grain',
    name: 'Grain Kodak Vision3 500T',
    category: 'texture',
    engine: 'film_grain',
    description: 'Texture argentique 35mm fine qui unifie la vidéo et les calques IA.',
    defaultDuration: 4.0,
    defaultIntensity: 0.55,
    accentColor: '#CBD5E1',
    tag: '35MM',
  },
  {
    id: 'ac-shake-impact',
    name: 'Impact Caméra Organique',
    category: 'motion',
    engine: 'shake_impact',
    description: 'Micro-secousse inertielle amortie sur les basses et impacts.',
    defaultDuration: 0.55,
    defaultIntensity: 0.85,
    accentColor: '#F43F5E',
    tag: 'IMPACT',
  },
  {
    id: 'ac-whip-pan',
    name: 'Filé Directionnel Whip-Pan',
    category: 'transition',
    engine: 'whip_pan',
    description: 'Balayage latéral rapide avec flou cinétique.',
    defaultDuration: 0.45,
    defaultIntensity: 0.9,
    accentColor: '#38BDF8',
    tag: 'TRANSITION',
  },
  {
    id: 'ac-vhs-tape',
    name: 'Trame Magnétique Analogique',
    category: 'texture',
    engine: 'vhs_tape',
    description: 'Lignes de balayage CRT subtiles et dérive magnétique.',
    defaultDuration: 2.2,
    defaultIntensity: 0.65,
    accentColor: '#22D3EE',
    tag: 'ANALOG',
  },
  {
    id: 'ac-neon-halide',
    name: 'Halo Halogénure Nocturne',
    category: 'overlay',
    engine: 'neon_halide',
    description: 'Diffusion lumineuse froide sur les hautes lumières nocturnes.',
    defaultDuration: 1.8,
    defaultIntensity: 0.75,
    accentColor: '#34D399',
    tag: 'NIGHT',
  },
  {
    id: 'ac-motion-shutter',
    name: 'Obturateur Lent Step-Print',
    category: 'motion',
    engine: 'motion_shutter',
    description: 'Rémanence cinématographique inspirée d’un obturateur à 90°.',
    defaultDuration: 1.5,
    defaultIntensity: 0.75,
    accentColor: '#A78BFA',
    tag: 'SHUTTER',
  },
  {
    id: 'ac-thermal-infra',
    name: 'Spectre Infrarouge Thermique',
    category: 'texture',
    engine: 'thermal_infra',
    description: ' Re-mappage spectral thermique haute précision.',
    defaultDuration: 2.0,
    defaultIntensity: 0.8,
    accentColor: '#FB7185',
    tag: 'SPECTRAL',
  },
];

export const ONE_CLICK_VIBE_PACKS: VibePack[] = [
  {
    id: 'vibe-sponge-rap',
    name: 'Nocturne Cinétique 35mm',
    niche: 'rap',
    nicheLabel: 'Clip & Musique',
    tagline: 'Grain Kodak 500T, impacts caméra sur les drops et aberration optique.',
    bpmHint: '120–155 BPM',
    accentColor: '#5E7CE2',
    grade: {
      contrast: 1.14,
      saturation: 0.94,
      brightness: 0.97,
      hueRotate: -4,
      vignette: 0.34,
      tintColor: 'rgba(18, 28, 48, 0.08)',
    },
    speedRampEnabled: true,
    autoEffects: [
      { assetId: 'ac-film-grain', onBeatType: 'full', duration: 99, intensity: 0.45 },
      { assetId: 'ac-shake-impact', onBeatType: 'drop', duration: 0.5, intensity: 0.85 },
      { assetId: 'pro-webgl-shockwave', onBeatType: 'drop', duration: 0.75, intensity: 0.75 },
      { assetId: 'ac-rgb-glitch', onBeatType: 'every_4th', duration: 0.45, intensity: 0.7 },
    ],
  },
  {
    id: 'vibe-tiktok-food',
    name: 'Studio Éditorial Chaud',
    niche: 'food',
    nicheLabel: 'Produit & Commercial',
    tagline: 'Étalonnage ambré lumineux, rayons doux et transitions fluides.',
    bpmHint: '95–125 BPM',
    accentColor: '#E5A93C',
    grade: {
      contrast: 1.08,
      saturation: 1.16,
      brightness: 1.03,
      hueRotate: 4,
      vignette: 0.18,
    },
    speedRampEnabled: true,
    autoEffects: [
      { assetId: 'pro-webgl-godrays', onBeatType: 'intro_outro', duration: 2.2, intensity: 0.65 },
      { assetId: 'ac-punch-zoom', onBeatType: 'drop', duration: 0.6, intensity: 0.75 },
      { assetId: 'ac-film-burn', onBeatType: 'every_4th', duration: 0.8, intensity: 0.7 },
    ],
  },
  {
    id: 'vibe-event-aftermovie',
    name: 'Scène Live Anamorphique',
    niche: 'event',
    nicheLabel: 'Événement & Sci-Fi',
    tagline: 'Bloom optique, arcs énergétiques sur les montées et contraste cinéma.',
    bpmHint: '124–140 BPM',
    accentColor: '#3CC98E',
    grade: {
      contrast: 1.16,
      saturation: 1.08,
      brightness: 0.99,
      hueRotate: -6,
      vignette: 0.28,
    },
    speedRampEnabled: true,
    autoEffects: [
      { assetId: 'ac-strobe-flash', onBeatType: 'drop', duration: 0.35, intensity: 0.82 },
      { assetId: 'pro-webgl-godrays', onBeatType: 'every_4th', duration: 1.4, intensity: 0.72 },
      { assetId: 'ac-motion-shutter', onBeatType: 'every_2nd', duration: 0.7, intensity: 0.65 },
    ],
  },
];

export function getArtcraftAssetById(id: string): ArtcraftAsset | undefined {
  return ARTCRAFT_LIBRARY.find((a) => a.id === id);
}
