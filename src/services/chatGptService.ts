import { ARTCRAFT_LIBRARY, ONE_CLICK_VIBE_PACKS } from '../data/artcraftLibrary';
import {
  AiVideoBlendStyle,
  AiVideoMode,
  ChatGptResponse,
  LayerBlendMode,
  LayerDepthOrder,
  TimelineCommandAction,
  TimelineVfxClip,
  VfxEngineType,
  VideoSceneAnalysis,
} from '../types/editor';
import { callGpt63Astra, KIE_AI_CONFIG, KieMultimodalPart } from './kieAiClient';

export const CHATGPT_6_CONFIG = {
  provider: 'kie.ai' as const,
  model: KIE_AI_CONFIG.chatModel,
  endpoint: `${KIE_AI_CONFIG.proxyBase}/codex/v1/responses`,
  useMock: KIE_AI_CONFIG.useMock,
};

export interface DirectorContextSnapshot {
  currentTime: number;
  duration: number;
  bpm: number;
  activeVfxCount: number;
  aspectRatio: '16:9' | '9:16';
  sceneAnalysis?: VideoSceneAnalysis | null;
  hasSubjectMatte?: boolean;
  layers?: TimelineVfxClip[];
  targetLayerId?: string | null;
  compositeFrameImageUrl?: string;
  rawFrameImageUrl?: string;
}

const VALID_ASSET_IDS = new Set(ARTCRAFT_LIBRARY.map((a) => a.id));
const VALID_PACK_IDS = new Set(ONE_CLICK_VIBE_PACKS.map((p) => p.id));
const VALID_ENGINES = new Set<VfxEngineType>([
  'webgl_lightning',
  'webgl_fire_embers',
  'webgl_energy_aura',
  'webgl_shockwave',
  'webgl_neon_hud',
  'webgl_cinematic_title',
  'webgl_godrays',
  'webgl_wind_vortex',
  'webgl_custom_glsl',
  'nano_bana_vfx',
  'rgb_glitch',
  'strobe_flash',
  'punch_zoom',
  'vhs_tape',
  'film_burn',
  'film_grain',
  'motion_shutter',
  'neon_halide',
  'thermal_infra',
  'shake_impact',
  'whip_pan',
]);

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function normalizeCoord01(v: unknown, fallback = 0.5): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return fallback;
  const val = v > 1.5 ? v / 1000 : v;
  return Math.max(0.02, Math.min(0.98, Number(val.toFixed(4))));
}

function buildDirectorInstructions(context: DirectorContextSnapshot): string {
  const assetsList = ARTCRAFT_LIBRARY.map((a) => `- ${a.id} [engine=${a.engine}]: ${a.description}`).join('\n');
  const packsList = ONE_CLICK_VIBE_PACKS.map((p) => `- ${p.id} (${p.name}): ${p.tagline}`).join('\n');

  const sceneSummary = context.sceneAnalysis
    ? [
        `Analyse visuelle du rush (${context.sceneAnalysis.modelUsed}) :`,
        `- Résumé : ${context.sceneAnalysis.summary}`,
        `- Lumière : ${context.sceneAnalysis.lightingNotes}`,
        `- Plans : ${context.sceneAnalysis.shots.map((s) => `Plan ${s.index} [${s.startTime.toFixed(1)}s-${s.endTime.toFixed(1)}s]: ${s.description} (${s.cameraMotion})`).join(' | ')}`,
        `- Sujets / Entités localisées (coordonnées normalisées 0..1) :`,
        ...context.sceneAnalysis.entities.map(
          (e) =>
            `  * "${e.label}" (${e.category}, plan ${e.shotIndex}, t=${e.sampleTime.toFixed(2)}s) -> anchor x=${e.anchor.x.toFixed(3)}, y=${e.anchor.y.toFixed(3)}, box=[${e.box.map((n) => n.toFixed(2)).join(',')}]`
        ),
      ].join('\n')
    : 'Analyse visuelle en cours ou non disponible.';

  const layersDump =
    context.layers && context.layers.length > 0
      ? context.layers
          .map(
            (l) =>
              `- id="${l.id}" | nom="${l.name}" | engine=${l.engine} | t=[${l.startTime.toFixed(2)}s..${(l.startTime + l.duration).toFixed(2)}s] | depth=${l.depthOrder || 'in_front'} | blend=${l.blendMode || 'normal'} | intensity=${l.intensity} | color=${l.color} | pos=(${(l.transform?.x ?? 0.5).toFixed(2)}, ${(l.transform?.y ?? 0.5).toFixed(2)}, scale=${(l.transform?.scale ?? 1).toFixed(2)}, rot=${(l.transform?.rotation ?? 0).toFixed(0)}°) | tracked=${l.tracking ? l.tracking.targetLabel : 'non'}${l.prompt ? ` | prompt="${l.prompt}"` : ''}`
          )
          .join('\n')
      : '(Aucun calque VFX actif pour l’instant)';

  return [
    'Tu es le Superviseur VFX & Co-Directeur IA de CraftOS Studio Pro (propulsé par gpt-6-3-astra + nano-banana-3 + moteur WebGL2 + tracking optique OpenCV 60fps + rotoscopie).',
    'Tu conçois, places, trackes et corriges des effets visuels, compositings RGBA et motion graphics de qualité studio.',
    '',
    `État de la timeline :`,
    `- Timecode tête de lecture : ${context.currentTime.toFixed(2)}s / ${context.duration.toFixed(2)}s`,
    `- BPM audio : ${context.bpm} | Format : ${context.aspectRatio}`,
    `- Piste Rotoscopie Sujet active : ${context.hasSubjectMatte ? 'OUI (tu peux placer des calques behind_subject directement)' : 'NON (si tu crées/passes un calque en behind_subject, émets aussi ENABLE_SUBJECT_ROTO !)'}`,
    context.targetLayerId ? `- CALQUE CIBLÉ PAR L’UTILISATEUR (@Calque) : "${context.targetLayerId}" -> Privilégie UPDATE_LAYER ou TRACK_LAYER_TO_POINT sur cet id !` : '',
    '',
    sceneSummary,
    '',
    'Calques VFX actuellement présents sur la timeline :',
    layersDump,
    '',
    'Moteurs WebGL2 / IA disponibles pour CREATE_PRO_LAYER (champ "engine") :',
    '- "webgl_wind_vortex" : Flux d’air / tourbillon aérodynamique / fumée / givre VRAIMENT ANIMÉ à 60fps avec filets courbes qui jaillissent de transform (x,y) vers secondaryAnchor (x,y) + particules vivantes ! (PRÉFÉRÉ pour tout effet de vent, souffle, air frais, vapeur, magie fluide).',
    '- "webgl_custom_glsl" : Shader GLSL ES 3.00 60fps SUR-MESURE que tu écris toi-même dans proParams.customGlsl (`void main() { ... outColor = vec4(rgb, alpha); }` avec les uniforms déjà déclarés : v_uv, u_time, u_resolution, u_anchor, u_target, u_color, u_intensity, u_scale, u_turbulence et les helpers hash21/noise2d/fbm) — idéal pour tout effet animé unique (portail qui tourne, scan laser, onde de givre, hologramme, plasma) !',
    '- "nano_bana_vfx" : Génère un élément photoréaliste RGBA détouré avec Nano Banana 3 (animé par advection fluide + particules), à utiliser pour des objets/éléments complexes photoréalistes (renseigne "nanoPrompt" en anglais).',
    '- "webgl_lightning" : Arcs électriques plasma animés entre transform (x,y) et secondaryAnchor (x,y).',
    '- "webgl_fire_embers" : Brasier volumétrique + particules incandescentes animées 60fps.',
    '- "webgl_energy_aura" : Aura énergétique / bouclier plasma animé autour d’une cible.',
    '- "webgl_shockwave" : Onde de choc optique qui réfracte réellement les pixels de la vidéo.',
    '- "webgl_neon_hud" : Callout & réticule de tracking avec animation d’entrée progressive (proParams.titleText & subtitleText).',
    '- "webgl_cinematic_title" : Grand titre cinéma animé (idéal avec depthOrder="behind_subject" derrière l’acteur !).',
    '- "webgl_godrays" : Rayons volumétriques anamorphiques.',
    '',
    'Assets rapides disponibles :',
    assetsList,
    'Vibe Packs :',
    packsList,
    '',
    'Schéma JSON exact des actions autorisées dans "actions" :',
    '1. Créer un calque VFX Pro / Nano Banana 3 / Motion :',
    '   { "type": "CREATE_PRO_LAYER", "name": "Nom court FR", "engine": "<engine>", "startTime": number, "duration": number, "intensity": 0.1..1.0, "color": "#HEX", "depthOrder": "in_front" | "behind_subject", "blendMode": "normal" | "screen" | "add" | "overlay" | "multiply", "transform": { "x": 0..1, "y": 0..1, "scale": 0.2..3.0, "rotation": -180..180, "opacity": 0..1 }, "secondaryAnchor": { "x": 0..1, "y": 0..1 }, "proParams": { "bloom": 0..1, "lightWrap": 0..1, "turbulence": 0..1, "motionBlur": 0..1, "hueShift": -180..180, "saturation": 0..2, "titleText": "...", "subtitleText": "..." }, "nanoPrompt": "English VFX prompt if engine=nano_bana_vfx", "trackTarget": { "label": "Cible", "x": 0..1, "y": 0..1, "anchorTime": number } }',
    '2. Corriger / Affiner un calque existant (taille, position, profondeur, intensité, glow, régénération IA) :',
    '   { "type": "UPDATE_LAYER", "layerId": "<id>", "name"?: "...", "startTime"?: number, "duration"?: number, "intensity"?: number, "color"?: "#HEX", "depthOrder"?: "in_front" | "behind_subject", "blendMode"?: "...", "transform"?: { "x"?: 0..1, "y"?: 0..1, "scale"?: number, "rotation"?: number, "opacity"?: number }, "secondaryAnchor"?: { "x": 0..1, "y": 0..1 }, "proParams"?: { ... }, "regenerateNanoPrompt"?: "Updated English prompt if regenerating visual" }',
    '3. Accrocher un suivi optique 60fps OpenCV à un calque existant :',
    '   { "type": "TRACK_LAYER_TO_POINT", "layerId": "<id>", "label": "Nom cible", "x": 0..1, "y": 0..1, "anchorTime": number }',
    '4. Activer la rotoscopie sujet (pour passer des effets derrière la personne/objet principal avec Light Wrap) :',
    '   { "type": "ENABLE_SUBJECT_ROTO", "subjectPrompt": "English description of main foreground subject (e.g. main person)" }',
    '5. Générer un vrai PLAN VIDÉO IA PHOTORÉALISTE (transformation matière d’un objet ex: or massif, liquide, changement de décor studio, morphing aller-retour, B-roll pub) :',
    '   { "type": "CREATE_AI_VIDEO_SEGMENT", "name": "Nom court FR", "prompt": "Detailed English commercial video transformation prompt", "startTime": number, "duration": 2..8, "mode": "video_edit_v2v" | "keyframe_morph" | "broll_insert", "blendStyle": "wave_wipe" | "dissolve" | "roto_subject" | "roto_background" | "cut", "useHeroFrameLook": true, "heroLookPrompt": "English description of the target photorealistic edited frame" }',
    '   - Utilise "video_edit_v2v" (Wan 2.7 Video Edit) pour transformer un objet ou le décor en gardant 100% du mouvement exact des mains/caméra.',
    '   - Utilise "keyframe_morph" (Kling 4.0 First→Mid→Last) quand l’utilisateur veut une transformation qui vient puis repart sans coupure (ex: normal -> or massif -> normal).',
    '   - Utilise "broll_insert" (Veo 3.1) pour générer un plan pub macro B-roll à partir du produit.',
    '6. Supprimer un calque : { "type": "REMOVE_LAYER", "layerId": "<id>" }',
    '7. Actions rapides : APPLY_VIBE_PACK, ADD_VFX_ON_SECTION, ADD_VFX_ON_DROPS, ADD_VFX_AT_TIME, SET_SPEED_RAMP, SET_ASPECT_RATIO, BOOST_INTENSITY, CLEAR_VFX.',
    '',
    'Règles de qualité Studio :',
    '- Si une image du rendu actuel t’est fournie, observe attentivement la position réelle du sujet, l’échelle de l’effet, son intégration lumineuse et corrige précisément les coordonnées (0..1) et paramètres.',
    '- Si l’utilisateur demande un effet "derrière" une personne/voiture/sujet et que la rotoscopie n’est pas encore active, inclus TOUJOURS {"type":"ENABLE_SUBJECT_ROTO", ...} en plus de depthOrder="behind_subject" et lightWrap=0.65.',
    '- Si l’effet doit suivre un mouvement (main, visage, voiture, personne), renseigne "trackTarget" (sur CREATE_PRO_LAYER) ou "TRACK_LAYER_TO_POINT" en t’aidant des coordonnées des entités détectées !',
    '',
    'Réponds UNIQUEMENT avec un objet JSON valide :',
    '{',
    '  "reply": "Explication claire et concise en français de tes choix VFX / corrections (**gras** autorisé)",',
    '  "summaryBadges": ["Badge 1", "Badge 2"],',
    '  "actions": [ ... ]',
    '}',
  ]
    .filter(Boolean)
    .join('\n');
}

function parseJsonObjectFromText(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function sanitizeDepth(v: unknown): LayerDepthOrder | undefined {
  return v === 'behind_subject' || v === 'in_front' ? v : undefined;
}

function sanitizeBlend(v: unknown): LayerBlendMode | undefined {
  return v === 'normal' || v === 'screen' || v === 'add' || v === 'overlay' || v === 'multiply'
    ? v
    : undefined;
}

function sanitizeTransformPartial(raw: unknown) {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: Record<string, number> = {};
  if (typeof r.x === 'number') out.x = normalizeCoord01(r.x, 0.5);
  if (typeof r.y === 'number') out.y = normalizeCoord01(r.y, 0.5);
  if (typeof r.scale === 'number') out.scale = clampNum(r.scale, 0.1, 4.5, 1.0);
  if (typeof r.rotation === 'number') out.rotation = clampNum(r.rotation, -360, 360, 0);
  if (typeof r.opacity === 'number') out.opacity = clampNum(r.opacity, 0.05, 1.0, 1.0);
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeProParamsPartial(raw: unknown) {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of ['bloom', 'lightWrap', 'feather', 'turbulence', 'motionBlur', 'colorMatch']) {
    if (typeof r[key] === 'number') out[key] = clampNum(r[key], 0, 1, 0.45);
  }
  if (typeof r.hueShift === 'number') out.hueShift = clampNum(r.hueShift, -180, 180, 0);
  if (typeof r.saturation === 'number') out.saturation = clampNum(r.saturation, 0, 2.5, 1);
  if (typeof r.temperature === 'number') out.temperature = clampNum(r.temperature, -1, 1, 0);
  if (typeof r.titleText === 'string') out.titleText = r.titleText.slice(0, 80);
  if (typeof r.subtitleText === 'string') out.subtitleText = r.subtitleText.slice(0, 100);
  if (typeof r.customGlsl === 'string' && r.customGlsl.includes('main')) {
    out.customGlsl = r.customGlsl.slice(0, 6000);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeActions(rawActions: unknown, context: DirectorContextSnapshot): TimelineCommandAction[] {
  if (!Array.isArray(rawActions)) return [];
  const valid: TimelineCommandAction[] = [];

  for (const item of rawActions) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;

    switch (a.type) {
      case 'CREATE_PRO_LAYER': {
        const engine: VfxEngineType =
          typeof a.engine === 'string' && VALID_ENGINES.has(a.engine as VfxEngineType)
            ? (a.engine as VfxEngineType)
            : typeof a.nanoPrompt === 'string' && a.nanoPrompt.trim()
              ? 'nano_bana_vfx'
              : 'webgl_lightning';

        const startTime = clampNum(a.startTime, 0, Math.max(0, context.duration - 0.2), context.currentTime);
        const duration = clampNum(a.duration, 0.3, context.duration, Math.min(3.0, context.duration - startTime));
        let trackTarget:
          | { label: string; x: number; y: number; anchorTime?: number }
          | undefined;
        if (a.trackTarget && typeof a.trackTarget === 'object') {
          const tt = a.trackTarget as Record<string, unknown>;
          if (typeof tt.x === 'number' && typeof tt.y === 'number') {
            trackTarget = {
              label: typeof tt.label === 'string' ? tt.label : 'Cible suivie',
              x: normalizeCoord01(tt.x, 0.5),
              y: normalizeCoord01(tt.y, 0.5),
              anchorTime: typeof tt.anchorTime === 'number' ? clampNum(tt.anchorTime, 0, context.duration, startTime) : undefined,
            };
          }
        }

        let secondaryAnchor: { x: number; y: number } | undefined;
        if (a.secondaryAnchor && typeof a.secondaryAnchor === 'object') {
          const sa = a.secondaryAnchor as Record<string, unknown>;
          if (typeof sa.x === 'number' && typeof sa.y === 'number') {
            secondaryAnchor = {
              x: normalizeCoord01(sa.x, 0.7),
              y: normalizeCoord01(sa.y, 0.3),
            };
          }
        }

        valid.push({
          type: 'CREATE_PRO_LAYER',
          name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : 'Calque VFX IA',
          engine,
          startTime,
          duration,
          intensity: clampNum(a.intensity, 0.1, 1.0, 0.9),
          color: typeof a.color === 'string' && a.color.startsWith('#') ? a.color : '#5EEAD4',
          depthOrder: sanitizeDepth(a.depthOrder),
          blendMode: sanitizeBlend(a.blendMode),
          transform: sanitizeTransformPartial(a.transform),
          secondaryAnchor,
          proParams: sanitizeProParamsPartial(a.proParams),
          nanoPrompt: typeof a.nanoPrompt === 'string' && a.nanoPrompt.trim() ? a.nanoPrompt.trim() : undefined,
          trackTarget,
        });
        break;
      }

      case 'UPDATE_LAYER': {
        const layerId =
          typeof a.layerId === 'string' && a.layerId.trim()
            ? a.layerId.trim()
            : context.targetLayerId || context.layers?.[context.layers.length - 1]?.id;
        if (!layerId) break;

        let secondaryAnchor: { x: number; y: number } | undefined;
        if (a.secondaryAnchor && typeof a.secondaryAnchor === 'object') {
          const sa = a.secondaryAnchor as Record<string, unknown>;
          if (typeof sa.x === 'number' && typeof sa.y === 'number') {
            secondaryAnchor = { x: normalizeCoord01(sa.x), y: normalizeCoord01(sa.y) };
          }
        }

        valid.push({
          type: 'UPDATE_LAYER',
          layerId,
          name: typeof a.name === 'string' ? a.name.trim() : undefined,
          startTime: typeof a.startTime === 'number' ? clampNum(a.startTime, 0, context.duration, 0) : undefined,
          duration: typeof a.duration === 'number' ? clampNum(a.duration, 0.2, context.duration, 2) : undefined,
          intensity: typeof a.intensity === 'number' ? clampNum(a.intensity, 0.05, 1, 0.85) : undefined,
          color: typeof a.color === 'string' && a.color.startsWith('#') ? a.color : undefined,
          depthOrder: sanitizeDepth(a.depthOrder),
          blendMode: sanitizeBlend(a.blendMode),
          transform: sanitizeTransformPartial(a.transform),
          secondaryAnchor,
          proParams: sanitizeProParamsPartial(a.proParams),
          regenerateNanoPrompt:
            typeof a.regenerateNanoPrompt === 'string' && a.regenerateNanoPrompt.trim()
              ? a.regenerateNanoPrompt.trim()
              : undefined,
        });
        break;
      }

      case 'REMOVE_LAYER':
        if (typeof a.layerId === 'string' && a.layerId.trim()) {
          valid.push({ type: 'REMOVE_LAYER', layerId: a.layerId.trim() });
        }
        break;

      case 'TRACK_LAYER_TO_POINT': {
        const layerId =
          typeof a.layerId === 'string' && a.layerId.trim()
            ? a.layerId.trim()
            : context.targetLayerId || context.layers?.[context.layers.length - 1]?.id;
        if (layerId && typeof a.x === 'number' && typeof a.y === 'number') {
          valid.push({
            type: 'TRACK_LAYER_TO_POINT',
            layerId,
            label: typeof a.label === 'string' ? a.label : 'Point suivi',
            x: normalizeCoord01(a.x),
            y: normalizeCoord01(a.y),
            anchorTime:
              typeof a.anchorTime === 'number'
                ? clampNum(a.anchorTime, 0, context.duration, context.currentTime)
                : context.currentTime,
          });
        }
        break;
      }

      case 'ENABLE_SUBJECT_ROTO': {
        valid.push({
          type: 'ENABLE_SUBJECT_ROTO',
          subjectPrompt:
            typeof a.subjectPrompt === 'string' && a.subjectPrompt.trim()
              ? a.subjectPrompt.trim()
              : 'main foreground person or subject',
        });
        break;
      }

      case 'CREATE_AI_VIDEO_SEGMENT': {
        const mode: AiVideoMode =
          a.mode === 'keyframe_morph' || a.mode === 'broll_insert' ? a.mode : 'video_edit_v2v';
        const blendStyle: AiVideoBlendStyle | undefined =
          a.blendStyle === 'wave_wipe' ||
          a.blendStyle === 'dissolve' ||
          a.blendStyle === 'roto_subject' ||
          a.blendStyle === 'roto_background' ||
          a.blendStyle === 'cut'
            ? a.blendStyle
            : undefined;
        const startTime = clampNum(a.startTime, 0, Math.max(0, context.duration - 1.5), context.currentTime);
        const duration = clampNum(a.duration, 2, Math.min(8, context.duration - startTime), 4);
        if (typeof a.prompt === 'string' && a.prompt.trim()) {
          valid.push({
            type: 'CREATE_AI_VIDEO_SEGMENT',
            name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : 'Plan Vidéo IA',
            prompt: a.prompt.trim(),
            startTime,
            duration,
            mode,
            blendStyle,
            useHeroFrameLook: typeof a.useHeroFrameLook === 'boolean' ? a.useHeroFrameLook : true,
            heroLookPrompt:
              typeof a.heroLookPrompt === 'string' && a.heroLookPrompt.trim()
                ? a.heroLookPrompt.trim()
                : undefined,
          });
        }
        break;
      }

      case 'APPLY_VIBE_PACK':
        if (typeof a.packId === 'string' && VALID_PACK_IDS.has(a.packId)) {
          valid.push({ type: 'APPLY_VIBE_PACK', packId: a.packId });
        }
        break;
      case 'ADD_VFX_ON_SECTION':
        if (
          typeof a.assetId === 'string' &&
          VALID_ASSET_IDS.has(a.assetId) &&
          typeof a.section === 'string' &&
          ['Intro', 'Couplet', 'Refrain', 'Drop', 'Outro'].includes(a.section)
        ) {
          valid.push({
            type: 'ADD_VFX_ON_SECTION',
            section: a.section as 'Intro' | 'Couplet' | 'Refrain' | 'Drop' | 'Outro',
            assetId: a.assetId,
            intensity: clampNum(a.intensity, 0.1, 1, 0.85),
          });
        }
        break;
      case 'ADD_VFX_ON_DROPS':
        if (typeof a.assetId === 'string' && VALID_ASSET_IDS.has(a.assetId)) {
          valid.push({
            type: 'ADD_VFX_ON_DROPS',
            assetId: a.assetId,
            intensity: clampNum(a.intensity, 0.1, 1, 0.85),
            duration: clampNum(a.duration, 0.2, 4, 0.65),
          });
        }
        break;
      case 'ADD_VFX_AT_TIME':
        if (typeof a.assetId === 'string' && VALID_ASSET_IDS.has(a.assetId)) {
          valid.push({
            type: 'ADD_VFX_AT_TIME',
            assetId: a.assetId,
            startTime: clampNum(a.startTime, 0, context.duration, context.currentTime),
            duration: clampNum(a.duration, 0.2, 8, 1.2),
            intensity: clampNum(a.intensity, 0.1, 1, 0.85),
          });
        }
        break;
      case 'SET_SPEED_RAMP':
        if (typeof a.enabled === 'boolean') valid.push({ type: 'SET_SPEED_RAMP', enabled: a.enabled });
        break;
      case 'SET_ASPECT_RATIO':
        if (a.ratio === '16:9' || a.ratio === '9:16') valid.push({ type: 'SET_ASPECT_RATIO', ratio: a.ratio });
        break;
      case 'BOOST_INTENSITY':
        if (typeof a.factor === 'number') {
          valid.push({ type: 'BOOST_INTENSITY', factor: clampNum(a.factor, 0.5, 1.5, 1.15) });
        }
        break;
      case 'CLEAR_VFX':
        valid.push({ type: 'CLEAR_VFX' });
        break;
    }
  }

  return valid;
}

function runLocalDirectorFallback(
  userPrompt: string,
  context: DirectorContextSnapshot,
  start: number
): ChatGptResponse {
  const normalized = userPrompt.toLowerCase();
  const actions: TimelineCommandAction[] = [];
  const summaryBadges: string[] = [];
  let reply = '';

  const primaryEntity = context.sceneAnalysis?.entities[0];
  const anchorX = primaryEntity?.anchor.x ?? 0.5;
  const anchorY = primaryEntity?.anchor.y ?? 0.45;
  const behindRequested =
    normalized.includes('derrière') || normalized.includes('derriere') || normalized.includes('behind');

  if (behindRequested && !context.hasSubjectMatte) {
    actions.push({ type: 'ENABLE_SUBJECT_ROTO', subjectPrompt: 'main foreground subject' });
    summaryBadges.push('Rotoscopie Sujet ON');
  }

  if (normalized.includes('éclair') || normalized.includes('eclair') || normalized.includes('lightning')) {
    actions.push({
      type: 'CREATE_PRO_LAYER',
      name: 'Arc Électrique Plasma',
      engine: 'webgl_lightning',
      startTime: context.currentTime,
      duration: Math.min(2.5, Math.max(0.8, context.duration - context.currentTime)),
      intensity: 0.92,
      color: '#5EEAD4',
      depthOrder: behindRequested ? 'behind_subject' : 'in_front',
      blendMode: 'screen',
      transform: { x: anchorX, y: anchorY, scale: 1.0, rotation: 0, opacity: 1 },
      trackTarget: primaryEntity
        ? { label: primaryEntity.label, x: anchorX, y: anchorY, anchorTime: context.currentTime }
        : undefined,
    });
    summaryBadges.push('+Arc Plasma WebGL');
    reply = 'J’ai généré un **Arc Électrique Plasma** ancré sur la scène avec halo optique HDR.';
  } else if (normalized.includes('titre') || normalized.includes('texte') || normalized.includes('callout') || normalized.includes('hud')) {
    const isHud = normalized.includes('callout') || normalized.includes('hud') || normalized.includes('track');
    actions.push({
      type: 'CREATE_PRO_LAYER',
      name: isHud ? 'Callout Télémétrie' : 'Titre Cinéma',
      engine: isHud ? 'webgl_neon_hud' : 'webgl_cinematic_title',
      startTime: context.currentTime,
      duration: Math.min(3.5, Math.max(1.0, context.duration - context.currentTime)),
      intensity: 0.95,
      color: isHud ? '#E5A93C' : '#F8FAFC',
      depthOrder: behindRequested ? 'behind_subject' : 'in_front',
      transform: { x: anchorX, y: isHud ? anchorY : 0.42, scale: 1.0, rotation: 0, opacity: 1 },
      proParams: {
        titleText: isHud ? (primaryEntity?.label || 'Cible verrouillée') : 'CRAFT STUDIO',
        subtitleText: isHud ? 'TRACKING OPTIQUE 60 FPS' : '',
      },
      trackTarget: isHud
        ? { label: primaryEntity?.label || 'Cible', x: anchorX, y: anchorY, anchorTime: context.currentTime }
        : undefined,
    });
    summaryBadges.push(isHud ? '+Callout Tracké' : '+Titre Cinéma');
    reply = isHud
      ? 'J’ai posé un **Callout Télémétrie** verrouillé par suivi optique sur le sujet.'
      : 'J’ai inséré un **Titre Cinéma** éditable sur la séquence.';
  } else if (normalized.includes('reset') || normalized.includes('nettoie') || normalized.includes('supprime tout')) {
    actions.push({ type: 'CLEAR_VFX' });
    summaryBadges.push('Scène réinitialisée');
    reply = 'Tous les calques VFX ont été retirés de la timeline.';
  } else {
    actions.push({
      type: 'CREATE_PRO_LAYER',
      name: 'Onde Réfractive',
      engine: 'webgl_shockwave',
      startTime: context.currentTime,
      duration: 1.0,
      intensity: 0.85,
      color: '#E2E8F0',
      transform: { x: anchorX, y: anchorY, scale: 1.0, rotation: 0, opacity: 1 },
    });
    summaryBadges.push('+Onde Réfractive UV');
    reply = `Effet **Onde de Choc Réfractive** positionné à ${context.currentTime.toFixed(2)}s.`;
  }

  return {
    reply,
    summaryBadges,
    actions,
    modelVersion: `${CHATGPT_6_CONFIG.model} (local fallback)`,
    latencyMs: Math.round(performance.now() - start),
    usedFallback: true,
  };
}

/**
 * Superviseur VFX multimodal propulsé par `gpt-6-3-astra` sur Kie.ai.
 * Supporte l'envoi d'images en direct (rendu composite actuel + frame brute) pour la boucle de correction visuelle.
 */
export async function sendDirectorPromptToChatGpt6(
  userPrompt: string,
  context: DirectorContextSnapshot
): Promise<ChatGptResponse> {
  const start = performance.now();

  if (CHATGPT_6_CONFIG.useMock) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return runLocalDirectorFallback(userPrompt, context, start);
  }

  try {
    const hasVisionImages = Boolean(context.compositeFrameImageUrl || context.rawFrameImageUrl);
    const contentParts: KieMultimodalPart[] = [
      {
        type: 'input_text',
        text: hasVisionImages
          ? `Demande de l'utilisateur : "${userPrompt}"\nObserve l'image ci-jointe du moniteur WebGL au timecode ${context.currentTime.toFixed(2)}s pour placer ou corriger chirurgicalement les calques.`
          : userPrompt,
      },
    ];

    if (context.compositeFrameImageUrl) {
      contentParts.push({
        type: 'input_image',
        image_url: context.compositeFrameImageUrl,
      });
    }
    if (context.rawFrameImageUrl && context.rawFrameImageUrl !== context.compositeFrameImageUrl) {
      contentParts.push({
        type: 'input_image',
        image_url: context.rawFrameImageUrl,
      });
    }

    const res = await callGpt63Astra({
      model: CHATGPT_6_CONFIG.model,
      instructions: buildDirectorInstructions(context),
      input: hasVisionImages
        ? [{ role: 'user', content: contentParts }]
        : userPrompt,
      reasoningEffort: hasVisionImages ? 'medium' : 'low',
    });

    const parsed = parseJsonObjectFromText(res.text);
    if (parsed) {
      const actions = sanitizeActions(parsed.actions, context);
      const summaryBadges = Array.isArray(parsed.summaryBadges)
        ? parsed.summaryBadges.filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
        : [];
      const reply =
        typeof parsed.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : res.text.trim() || 'Calques mis à jour sur la timeline.';

      return {
        reply,
        summaryBadges,
        actions,
        modelVersion: res.model,
        latencyMs: res.latencyMs,
        usedFallback: false,
      };
    }

    if (res.text.trim()) {
      return {
        reply: res.text.trim(),
        summaryBadges: ['gpt-6-3-astra'],
        actions: [],
        modelVersion: res.model,
        latencyMs: res.latencyMs,
        usedFallback: false,
      };
    }
  } catch (err) {
    console.warn('[CraftOS] Échec appel Kie.ai gpt-6-3-astra, bascule locale :', err);
  }

  return runLocalDirectorFallback(userPrompt, context, start);
}
