import {
  DetectedEntity,
  DetectedShot,
  KeyframeSampleInfo,
  OpticalTrackPoint,
  SubjectMatteTrack,
  VideoSceneAnalysis,
} from '../types/editor';
import { callGpt63Astra, KIE_AI_CONFIG } from './kieAiClient';

export interface IngestedVideoPayload {
  mediaId: string;
  videoUrl: string;
  meta: {
    width: number;
    height: number;
    fps: number;
    frameCount: number;
    duration: number;
    hasAudio: boolean;
  };
  shots: Array<{
    id: string;
    index: number;
    startTime: number;
    endTime: number;
    midTime: number;
  }>;
  keyframes: KeyframeSampleInfo[];
  contactSheetUrl: string;
  contactSheetBase64: string;
  contactSheetKieUrl?: string;
}

/**
 * 1. Envoie le fichier vidéo brut au serveur local (`/api/media/ingest`) pour :
 *    - Lecture exacte FPS / dimensions / durée via FFprobe + OpenCV
 *    - Détection des changements de plans (shots)
 *    - Génération de la planche contact annotée avec repères [0..1000]
 */
export async function ingestVideoOnLocalEngine(file: File): Promise<IngestedVideoPayload> {
  const buffer = await file.arrayBuffer();
  const resp = await fetch('/api/media/ingest', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(file.name),
    },
    body: buffer,
  });

  const data = (await resp.json()) as IngestedVideoPayload & { ok?: boolean; error?: string };
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || `Échec ingestion média (${resp.status})`);
  }
  return data;
}

function parseJsonClean(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function clamp01(v: unknown, fallback = 0.5): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return fallback;
  // Support both [0..1000] grid units and [0..1] normalized units
  const normalized = v > 1.5 ? v / 1000 : v;
  return Math.max(0.01, Math.min(0.99, Number(normalized.toFixed(4))));
}

/**
 * 2. Analyse visuelle complète de la vidéo par `gpt-6-3-astra` à partir de la planche contact
 *    horodatée et numérotée [0..1000].
 */
export async function analyzeVideoWithAstraVision(
  ingested: IngestedVideoPayload
): Promise<VideoSceneAnalysis> {
  const paletteFromKeyframes = Array.from(
    new Set(ingested.keyframes.map((k) => k.avgHex).filter(Boolean))
  ).slice(0, 5);

  const fallbackAnalysis = (): VideoSceneAnalysis => ({
    summary: `Séquence ${ingested.meta.width}×${ingested.meta.height} à ${ingested.meta.fps} i/s (${ingested.shots.length} plan${ingested.shots.length > 1 ? 's' : ''} détecté${ingested.shots.length > 1 ? 's' : ''}).`,
    dominantPalette: paletteFromKeyframes.length > 0 ? paletteFromKeyframes : ['#1f2937', '#64748b'],
    lightingNotes:
      (ingested.keyframes[0]?.luminance ?? 0.5) < 0.35
        ? 'Ambiance sombre à fort contraste'
        : 'Éclairage équilibré naturel',
    shots: ingested.shots.map((s) => ({
      id: s.id,
      index: s.index,
      startTime: s.startTime,
      endTime: s.endTime,
      description: `Plan ${s.index} (${s.startTime.toFixed(1)}s – ${s.endTime.toFixed(1)}s)`,
      cameraMotion: 'Plan stable',
      lightingDirection: 'Frontale / naturelle',
      lightingColorHex: ingested.keyframes.find((k) => k.shotIndex === s.index)?.avgHex || '#94a3b8',
      mood: 'Neutre',
    })),
    entities: [
      {
        id: 'entity-main-subject',
        label: 'Sujet central',
        category: 'person',
        shotIndex: 1,
        sampleTime: ingested.shots[0]?.midTime ?? 0.5,
        anchor: { x: 0.5, y: 0.45 },
        box: [0.28, 0.14, 0.44, 0.76],
      },
    ],
    keyframes: ingested.keyframes,
    contactSheetUrl: ingested.contactSheetUrl,
    analyzedAt: new Date().toISOString(),
    modelUsed: 'opencv-local',
  });

  if (KIE_AI_CONFIG.useMock) {
    return fallbackAnalysis();
  }

  const imageUrlForVision = ingested.contactSheetKieUrl || ingested.contactSheetBase64;
  if (!imageUrlForVision) {
    return fallbackAnalysis();
  }

  const shotSummaryText = ingested.shots
    .map((s) => `- Plan ${s.index}: de ${s.startTime.toFixed(2)}s à ${s.endTime.toFixed(2)}s`)
    .join('\n');

  const kfSummaryText = ingested.keyframes
    .map((k) => `- Vignette #${k.index}: Plan ${k.shotIndex}, t=${k.time.toFixed(2)}s`)
    .join('\n');

  const promptText = [
    'Analyse cette planche contact vidéo pour notre station de compositing VFX professionnelle.',
    'Chaque vignette comporte des repères de coordonnées gradués de 0 à 1000 sur les axes X (horizontal, gauche->droite) et Y (vertical, haut->bas).',
    `Résolution native: ${ingested.meta.width}x${ingested.meta.height}, ${ingested.meta.fps} fps, durée ${ingested.meta.duration.toFixed(2)}s.`,
    'Plans détectés :',
    shotSummaryText,
    'Vignettes présentes sur l’image :',
    kfSummaryText,
    '',
    'Retourne UNIQUEMENT un objet JSON strict avec cette structure :',
    '{',
    '  "summary": "Résumé visuel concis de la vidéo en français (1-2 phrases)",',
    '  "lightingNotes": "Direction, dureté et teinte de la lumière pour intégrer des VFX réalistes",',
    '  "dominantPalette": ["#hex1", "#hex2", "#hex3"],',
    '  "shots": [',
    '    {',
    '      "index": 1,',
    '      "description": "Ce qui se passe dans ce plan",',
    '      "cameraMotion": "Fixe | Travelling | Panoramique | Caméra épaule | Zoom",',
    '      "lightingDirection": "Ex: Contre-jour haut-droite chaud",',
    '      "lightingColorHex": "#hex",',
    '      "mood": "Ambiance"',
    '    }',
    '  ],',
    '  "entities": [',
    '    {',
    '      "label": "Nom précis en français (ex: Acteur principal, Main droite, Voiture, Visage, Arrière-plan ciel)",',
    '      "category": "person" | "object" | "body_part" | "background",',
    '      "shotIndex": 1,',
    '      "sampleTime": 1.25,',
    '      "anchorX": 500,',
    '      "anchorY": 420,',
    '      "box": [320, 150, 360, 720]',
    '    }',
    '  ]',
    '}',
    'Important: anchorX, anchorY et box=[x, y, largeur, hauteur] sont exprimés sur l’échelle 0..1000 DANS la vignette correspondante (pas sur la planche entière). Identifie entre 2 et 6 entités utiles pour accrocher des VFX ou détourer un sujet.',
  ].join('\n');

  try {
    const res = await callGpt63Astra({
      reasoningEffort: 'medium',
      input: [
        {
          role: 'user',
          content: [
            { type: 'input_text', text: promptText },
            { type: 'input_image', image_url: imageUrlForVision },
          ],
        },
      ],
    });

    const parsed = parseJsonClean(res.text);
    if (!parsed) {
      return fallbackAnalysis();
    }

    const rawShots = Array.isArray(parsed.shots) ? parsed.shots : [];
    const shots: DetectedShot[] = ingested.shots.map((baseShot) => {
      const match = rawShots.find(
        (rs): rs is Record<string, unknown> =>
          Boolean(rs && typeof rs === 'object' && Number((rs as Record<string, unknown>).index) === baseShot.index)
      );
      return {
        id: baseShot.id,
        index: baseShot.index,
        startTime: baseShot.startTime,
        endTime: baseShot.endTime,
        description:
          typeof match?.description === 'string' && match.description.trim()
            ? match.description.trim()
            : `Plan ${baseShot.index}`,
        cameraMotion:
          typeof match?.cameraMotion === 'string' ? match.cameraMotion : 'Mouvement naturel',
        lightingDirection:
          typeof match?.lightingDirection === 'string' ? match.lightingDirection : 'Éclairage ambiant',
        lightingColorHex:
          typeof match?.lightingColorHex === 'string' && match.lightingColorHex.startsWith('#')
            ? match.lightingColorHex
            : paletteFromKeyframes[0] || '#94a3b8',
        mood: typeof match?.mood === 'string' ? match.mood : 'Cinématique',
      };
    });

    const rawEntities = Array.isArray(parsed.entities) ? parsed.entities : [];
    const entities: DetectedEntity[] = rawEntities
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
      .slice(0, 8)
      .map((e, idx) => {
        const shotIdx = typeof e.shotIndex === 'number' ? e.shotIndex : 1;
        const shotRef = ingested.shots.find((s) => s.index === shotIdx) || ingested.shots[0];
        const sampleTime =
          typeof e.sampleTime === 'number'
            ? Math.max(0, Math.min(ingested.meta.duration, e.sampleTime))
            : shotRef?.midTime ?? 0.5;
        const ax = clamp01(e.anchorX, 0.5);
        const ay = clamp01(e.anchorY, 0.5);
        const rawBox = Array.isArray(e.box) ? e.box : [ax * 1000 - 150, ay * 1000 - 150, 300, 300];
        const bx = clamp01(rawBox[0], Math.max(0.02, ax - 0.15));
        const by = clamp01(rawBox[1], Math.max(0.02, ay - 0.15));
        const bw = clamp01(rawBox[2], 0.3);
        const bh = clamp01(rawBox[3], 0.4);
        const cat =
          e.category === 'person' ||
          e.category === 'object' ||
          e.category === 'body_part' ||
          e.category === 'background'
            ? e.category
            : 'object';

        return {
          id: `entity-${idx + 1}`,
          label: typeof e.label === 'string' && e.label.trim() ? e.label.trim() : `Sujet ${idx + 1}`,
          category: cat,
          shotIndex: shotIdx,
          sampleTime,
          anchor: { x: ax, y: ay },
          box: [bx, by, Math.min(1 - bx, bw), Math.min(1 - by, bh)],
        };
      });

    const palette = Array.isArray(parsed.dominantPalette)
      ? parsed.dominantPalette.filter((c): c is string => typeof c === 'string' && c.startsWith('#'))
      : [];

    return {
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : fallbackAnalysis().summary,
      dominantPalette: palette.length > 0 ? palette : paletteFromKeyframes,
      lightingNotes:
        typeof parsed.lightingNotes === 'string' && parsed.lightingNotes.trim()
          ? parsed.lightingNotes.trim()
          : fallbackAnalysis().lightingNotes,
      shots,
      entities: entities.length > 0 ? entities : fallbackAnalysis().entities,
      keyframes: ingested.keyframes,
      contactSheetUrl: ingested.contactSheetUrl,
      analyzedAt: new Date().toISOString(),
      modelUsed: res.model,
    };
  } catch (err) {
    console.warn('[CraftOS] Analyse vision Astra indisponible, utilisation des métadonnées OpenCV :', err);
    return fallbackAnalysis();
  }
}

/**
 * Extrait une frame exacte du rush sur le serveur local et l'upload optionnellement sur Kie.ai.
 */
export async function extractServerFrame(
  mediaId: string,
  time: number,
  uploadToKie = true
): Promise<{ url: string; base64: string; kieUrl?: string }> {
  const resp = await fetch('/api/media/frame', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mediaId, time, uploadToKie }),
  });
  const data = (await resp.json()) as {
    ok?: boolean;
    url: string;
    base64: string;
    kieUrl?: string;
    error?: string;
  };
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || `Impossible d'extraire la frame à ${time.toFixed(2)}s`);
  }
  return data;
}

/**
 * Lance un suivi optique 60fps OpenCV avant/arrière sur une cible `(x, y)` entre `startTime` et `endTime`.
 */
export async function runOpticalTracking(params: {
  mediaId: string;
  anchorTime: number;
  startTime: number;
  endTime: number;
  x: number;
  y: number;
  boxWidth?: number;
  boxHeight?: number;
}): Promise<{
  fps: number;
  averageConfidence: number;
  points: OpticalTrackPoint[];
}> {
  const resp = await fetch('/api/cv/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await resp.json()) as {
    ok?: boolean;
    fps: number;
    averageConfidence: number;
    points: OpticalTrackPoint[];
    error?: string;
  };
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || 'Échec du suivi optique OpenCV');
  }
  return data;
}

/**
 * Génère une piste de rotoscopie (Alpha Matte vidéo) pour passer des effets derrière le sujet.
 */
export async function generateSubjectMatteTrack(params: {
  mediaId: string;
  anchorTime: number;
  startTime: number;
  endTime: number;
  subjectPrompt?: string;
  subjectBox?: [number, number, number, number];
  useKieSegmentation?: boolean;
}): Promise<SubjectMatteTrack> {
  const resp = await fetch('/api/cv/matte', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await resp.json()) as {
    ok?: boolean;
    matteId: string;
    matteUrl: string;
    previewUrl?: string;
    startTime: number;
    endTime: number;
    method: string;
    error?: string;
  };
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || 'Échec de la génération du masque de rotoscopie');
  }

  return {
    id: data.matteId,
    mediaId: params.mediaId,
    matteUrl: data.matteUrl,
    previewUrl: data.previewUrl,
    subjectLabel: params.subjectPrompt || 'Sujet premier plan',
    startTime: data.startTime,
    endTime: data.endTime,
    feather: 0.35,
    lightWrapStrength: 0.55,
    method: data.method,
  };
}
