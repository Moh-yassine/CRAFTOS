import { createDefaultLayerFields } from '../data/artcraftLibrary';
import { NanoBanaGenerationRequest, NanoBanaGenerationResult, TimelineVfxClip } from '../types/editor';
import { generateWithNanoBanana3, KIE_AI_CONFIG } from './kieAiClient';

export const NANO_BANA_3_CONFIG = {
  provider: 'kie.ai' as const,
  engine: KIE_AI_CONFIG.imageModel,
  endpoint: `${KIE_AI_CONFIG.proxyBase}/api/v1/jobs/createTask`,
  useMock: KIE_AI_CONFIG.useMock,
};

function inferProceduralStyle(prompt: string): {
  nanoStyle: NonNullable<TimelineVfxClip['nanoStyle']>;
  color: string;
  shortLabel: string;
} {
  const lower = prompt.toLowerCase();

  if (
    lower.includes('feu') ||
    lower.includes('flamme') ||
    lower.includes('braise') ||
    lower.includes('burn') ||
    lower.includes('fire') ||
    lower.includes('explosion')
  ) {
    return { nanoStyle: 'fire_embers', color: '#F97316', shortLabel: 'Brasier IA' };
  }

  if (
    lower.includes('chrome') ||
    lower.includes('liquide') ||
    lower.includes('métal') ||
    lower.includes('metal') ||
    lower.includes('argent')
  ) {
    return { nanoStyle: 'liquid_chrome', color: '#E2E8F0', shortLabel: 'Chrome 3D' };
  }

  if (
    lower.includes('fumée') ||
    lower.includes('fumee') ||
    lower.includes('smoke') ||
    lower.includes('aura') ||
    lower.includes('portail') ||
    lower.includes('néon') ||
    lower.includes('neon')
  ) {
    return { nanoStyle: 'neon_smoke', color: '#38BDF8', shortLabel: 'Volume IA' };
  }

  return { nanoStyle: 'cyber_lightning', color: '#5EEAD4', shortLabel: 'Calque NB3' };
}

/**
 * Génère un calque VFX RGBA détouré via `nano-banana-3` sur Kie.ai,
 * conditionné par la frame réelle du plan (`referenceImageUrls`) et sa lumière (`lightingContext`)
 * pour une intégration photoréaliste dans le compositeur WebGL2.
 */
export async function generateVfxWithNanoBana3(
  request: NanoBanaGenerationRequest
): Promise<NanoBanaGenerationResult> {
  const start = performance.now();
  const trimmedPrompt = request.prompt.trim();
  const { nanoStyle, color, shortLabel } = inferProceduralStyle(trimmedPrompt);
  const renderSeed = Math.floor(100000 + Math.random() * 900000);

  let overlayImageUrl: string | undefined;
  let taskId: string | undefined;
  let usedFallback = false;

  if (!NANO_BANA_3_CONFIG.useMock) {
    try {
      const hasRef = Boolean(request.referenceImageUrls && request.referenceImageUrls.length > 0);
      const lightHint = request.lightingContext
        ? `Match lighting direction and color temperature: ${request.lightingContext}.`
        : 'Cinematic studio lighting with physically accurate highlights.';

      const compositingPrompt = hasRef
        ? `Create ONLY the isolated visual effect or object element described here: "${trimmedPrompt}". Match the exact camera angle, focal length, perspective, and lighting of @image1 (${lightHint}), but DO NOT include the background or person from @image1—output strictly the isolated VFX element on a 100% clean transparent RGBA background for professional Nuke/After Effects compositing, photorealistic detail, no text.`
        : `Isolated photorealistic VFX compositing element: "${trimmedPrompt}". ${lightHint} Output strictly the isolated element on a 100% clean transparent RGBA background, cinema VFX asset, no text, high detail.`;

      const result = await generateWithNanoBanana3({
        model: NANO_BANA_3_CONFIG.engine,
        prompt: compositingPrompt,
        aspectRatio: request.aspectRatio,
        resolution: '1K',
        background: 'transparent',
        referenceImageUrls: request.referenceImageUrls,
      });
      overlayImageUrl = result.imageUrl;
      taskId = result.taskId;
    } catch (err) {
      console.warn('[CraftOS] Échec appel Kie.ai nano-banana-3, bascule sur calque procédural :', err);
      usedFallback = true;
    }
  } else {
    await new Promise((resolve) => setTimeout(resolve, 450));
    usedFallback = true;
  }

  const labelPreview =
    trimmedPrompt.length > 24 ? `${trimmedPrompt.slice(0, 24).trim()}…` : trimmedPrompt || shortLabel;

  const defaultFields = createDefaultLayerFields('nano_bana_vfx', {
    depthOrder: request.depthOrder,
    blendMode: request.blendMode,
    transform: request.initialTransform,
  });

  const clip: TimelineVfxClip = {
    id: `nb3-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    assetId: `nano-bana-${nanoStyle}`,
    name: overlayImageUrl ? `NB3 · ${labelPreview}` : `NB3 · ${shortLabel}`,
    engine: 'nano_bana_vfx',
    startTime: Number(request.startTime.toFixed(2)),
    duration: Number(request.duration.toFixed(2)),
    intensity: 0.92,
    color,
    source: 'nano_bana',
    prompt: trimmedPrompt,
    nanoStyle,
    overlayImageUrl,
    kieTaskId: taskId,
    ...defaultFields,
  };

  return {
    clip,
    renderSeed,
    engineVersion: usedFallback ? `${NANO_BANA_3_CONFIG.engine} (fallback)` : NANO_BANA_3_CONFIG.engine,
    generationTimeMs: Math.round(performance.now() - start),
    taskId,
    usedFallback,
  };
}
