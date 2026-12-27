import { NanoBanaGenerationRequest, NanoBanaGenerationResult, TimelineVfxClip } from '../types/editor';

/**
 * Configuration prête pour brancher le moteur génératif vidéo Nano Bana 3.
 */
export const NANO_BANA_3_CONFIG = {
  engine: 'nano-bana-3-realtime' as const,
  endpoint: 'https://api.nanobana.ai/v3/vfx/inpaint-segment',
  useMock: true,
};

/**
 * Service IA `nanoBanaService` (Moteur Nano Bana 3).
 * Génère un calque VFX / incrustation procédurale contextualisée à partir d'un prompt texte
 * sur un segment précis de la timeline (startTime -> startTime + duration).
 */
export async function generateVfxWithNanoBana3(
  request: NanoBanaGenerationRequest
): Promise<NanoBanaGenerationResult> {
  const start = performance.now();

  // Simulation du pipeline de génération latente Nano Bana 3
  await new Promise((resolve) => setTimeout(resolve, 680));

  const lower = request.prompt.toLowerCase();

  let nanoStyle: NonNullable<TimelineVfxClip['nanoStyle']> = 'cyber_lightning';
  let color = '#00F0FF';
  let shortLabel = 'Éclairs Cyber';

  if (
    lower.includes('feu') ||
    lower.includes('flamme') ||
    lower.includes('braise') ||
    lower.includes('burn') ||
    lower.includes('fire') ||
    lower.includes('chaud')
  ) {
    nanoStyle = 'fire_embers';
    color = '#FF5500';
    shortLabel = 'Braises & Flammes';
  } else if (
    lower.includes('chrome') ||
    lower.includes('liquide') ||
    lower.includes('métal') ||
    lower.includes('metal') ||
    lower.includes('argent')
  ) {
    nanoStyle = 'liquid_chrome';
    color = '#E2E8F0';
    shortLabel = 'Chrome Liquide 3D';
  } else if (
    lower.includes('fumée') ||
    lower.includes('fumee') ||
    lower.includes('smoke') ||
    lower.includes('aura') ||
    lower.includes('vert') ||
    lower.includes('neon')
  ) {
    nanoStyle = 'neon_smoke';
    color = '#CCFF00';
    shortLabel = 'Vapeur Néon Acide';
  }

  const renderSeed = Math.floor(100000 + Math.random() * 900000);
  const trimmedPrompt = request.prompt.trim();

  const clip: TimelineVfxClip = {
    id: `nb3-${Date.now()}`,
    assetId: `nano-bana-${nanoStyle}`,
    name: `NB3 • ${shortLabel}`,
    engine: 'nano_bana_vfx',
    startTime: Number(request.startTime.toFixed(2)),
    duration: Number(request.duration.toFixed(2)),
    intensity: 0.9,
    color,
    source: 'nano_bana',
    prompt: trimmedPrompt,
    nanoStyle,
  };

  return {
    clip,
    renderSeed,
    engineVersion: NANO_BANA_3_CONFIG.engine,
    generationTimeMs: Math.round(performance.now() - start),
  };
}
