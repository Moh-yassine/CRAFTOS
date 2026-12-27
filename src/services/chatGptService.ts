import { ChatGptResponse, TimelineCommandAction } from '../types/editor';

/**
 * Configuration prête pour brancher l'API réelle ChatGPT 6.
 * Remplacer `USE_MOCK_API` par `false` et renseigner `VITE_OPENAI_API_KEY`.
 */
export const CHATGPT_6_CONFIG = {
  model: 'gpt-6-video-director-preview' as const,
  endpoint: 'https://api.openai.com/v1/responses',
  useMock: true,
};

export interface DirectorContextSnapshot {
  currentTime: number;
  duration: number;
  bpm: number;
  activeVfxCount: number;
  aspectRatio: '16:9' | '9:16';
}

/**
 * Service IA `chatGptService` (Moteur ChatGPT 6).
 * Traduit une intention créative en langage naturel en commandes structurées
 * directement exécutables sur la timeline Zustand.
 */
export async function sendDirectorPromptToChatGpt6(
  userPrompt: string,
  context: DirectorContextSnapshot
): Promise<ChatGptResponse> {
  const start = performance.now();

  // Simulation d'une latence réseau réaliste ultra-rapide (350-550ms)
  await new Promise((resolve) => setTimeout(resolve, 420));

  const normalized = userPrompt.toLowerCase();
  const actions: TimelineCommandAction[] = [];
  const summaryBadges: string[] = [];
  let reply = '';

  // 1. Détection de demandes liées aux flashes / refrain
  if (normalized.includes('flash') || normalized.includes('refrain') || normalized.includes('strobe')) {
    actions.push({
      type: 'ADD_VFX_ON_SECTION',
      section: 'Refrain',
      assetId: 'ac-strobe-flash',
      intensity: 0.92,
    });
    summaryBadges.push('+Strobe Flash (Refrain)');
    reply =
      'J’ai synchronisé des **Strobe Impact Flashes** directement sur les marqueurs forts du refrain pour accentuer la montée d’énergie.';
  }

  // 2. Détection de demandes "plus nerveux / dynamique / Sponge / speed ramp / punch"
  if (
    normalized.includes('nerveux') ||
    normalized.includes('dynamique') ||
    normalized.includes('agressif') ||
    normalized.includes('punch') ||
    normalized.includes('speed')
  ) {
    actions.push({ type: 'SET_SPEED_RAMP', enabled: true });
    actions.push({
      type: 'ADD_VFX_ON_DROPS',
      assetId: 'ac-rgb-glitch',
      intensity: 0.9,
      duration: 0.6,
    });
    actions.push({
      type: 'ADD_VFX_ON_DROPS',
      assetId: 'ac-punch-zoom',
      intensity: 0.88,
      duration: 0.55,
    });
    actions.push({ type: 'BOOST_INTENSITY', factor: 1.15 });
    summaryBadges.push('Speed-Ramp ON', '+RGB Glitch (Drops)', '+Punch Zoom');
    reply =
      (reply ? `${reply} ` : '') +
      `Montage boosté façon **SpongeProductions** à ${context.bpm} BPM : Speed-Ramps activés, Zooms percussifs et Glitch RGB calés sur les drops.`;
  }

  // 3. Détection de changement de format (TikTok 9:16 vs YouTube 16:9)
  if (normalized.includes('9:16') || normalized.includes('tiktok') || normalized.includes('reel') || normalized.includes('vertical')) {
    actions.push({ type: 'SET_ASPECT_RATIO', ratio: '9:16' });
    summaryBadges.push('Format 9:16 Vertical');
    reply =
      (reply ? `${reply} ` : '') +
      'Cadrage basculé en **9:16 (TikTok / Reels)** avec recadrage centré intelligent.';
  } else if (normalized.includes('16:9') || normalized.includes('youtube') || normalized.includes('horizontal')) {
    actions.push({ type: 'SET_ASPECT_RATIO', ratio: '16:9' });
    summaryBadges.push('Format 16:9 Cinéma');
    reply =
      (reply ? `${reply} ` : '') +
      'Cadrage basculé en **16:9 (YouTube / Aftermovie)** plein écran.';
  }

  // 4. Détection de styles / niches One-Click
  if (normalized.includes('rap') || normalized.includes('drill') || normalized.includes('street') || normalized.includes('clip')) {
    actions.push({ type: 'APPLY_VIBE_PACK', packId: 'vibe-sponge-rap' });
    summaryBadges.push('Pack Sponge Street Drill');
    reply =
      'J’ai appliqué le pack **SPONGE STREET DRILL** : grain Kodak 500T, secousses 808 Bass Shake et glitchs chromatiques sur les temps forts.';
  } else if (normalized.includes('food') || normalized.includes('burger') || normalized.includes('gourmand')) {
    actions.push({ type: 'APPLY_VIBE_PACK', packId: 'vibe-tiktok-food' });
    summaryBadges.push('Pack Crispy Smash Viral');
    reply =
      'Pack **CRISPY SMASH VIRAL** activé : colorimétrie chaude saturée, whip-pans fluides et zooms macro sur le rythme.';
  } else if (normalized.includes('aftermovie') || normalized.includes('festival') || normalized.includes('event') || normalized.includes('hype')) {
    actions.push({ type: 'APPLY_VIBE_PACK', packId: 'vibe-event-aftermovie' });
    summaryBadges.push('Pack Festival Main-Stage');
    reply =
      'Direction artistique **FESTIVAL MAIN-STAGE** appliquée : strobes haute intensité, brûlures 16mm et rémanence shutter.';
  }

  // 5. Détection d'effets unitaires (VHS, Burn, Grain, Shake, Thermique)
  if (normalized.includes('vhs') || normalized.includes('retro') || normalized.includes('cassette')) {
    actions.push({
      type: 'ADD_VFX_AT_TIME',
      assetId: 'ac-vhs-tape',
      startTime: context.currentTime,
      duration: 3.0,
      intensity: 0.8,
    });
    summaryBadges.push('+VHS Tracking');
    reply = reply || `Texture **Dirty VHS Tracking 98** insérée au timecode ${context.currentTime.toFixed(1)}s.`;
  }

  if (normalized.includes('burn') || normalized.includes('brûlure') || normalized.includes('brulure') || normalized.includes('transition')) {
    actions.push({
      type: 'ADD_VFX_ON_DROPS',
      assetId: 'ac-film-burn',
      intensity: 0.85,
      duration: 0.9,
    });
    summaryBadges.push('+16mm Film Burn');
    reply = reply || 'Transitions **Organic 16mm Film Burn** posées sur les changements de mesure.';
  }

  if (normalized.includes('reset') || normalized.includes('nettoie') || normalized.includes('supprime') || normalized.includes('clean')) {
    actions.length = 0;
    actions.push({ type: 'CLEAR_VFX' });
    summaryBadges.push('Timeline VFX nettoyée');
    reply = 'J’ai nettoyé la piste VFX pour repartir sur votre rush brut.';
  }

  // 6. Fallback créatif intelligent si le brief est libre
  if (actions.length === 0) {
    actions.push({
      type: 'ADD_VFX_AT_TIME',
      assetId: 'ac-punch-zoom',
      startTime: context.currentTime,
      duration: 0.8,
      intensity: 0.85,
    });
    actions.push({
      type: 'ADD_VFX_AT_TIME',
      assetId: 'ac-neon-halide',
      startTime: Math.min(context.duration - 1.8, context.currentTime + 0.3),
      duration: 1.8,
      intensity: 0.78,
    });
    summaryBadges.push('+Punch Zoom', '+Toxic Neon Aura');
    reply = `Brief analysé ! J’ai injecté un **Punch Zoom** suivi d’un halo **Toxic Neon Edge Aura** à ${context.currentTime.toFixed(1)}s pour dynamiser votre séquence.`;
  }

  return {
    reply,
    summaryBadges,
    actions,
    modelVersion: CHATGPT_6_CONFIG.model,
    latencyMs: Math.round(performance.now() - start),
  };
}
