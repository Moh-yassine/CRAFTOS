import {
  AiVideoBlendStyle,
  AiVideoMode,
  AiVideoSegmentClip,
  AspectRatio,
} from '../types/editor';
import {
  createKieJobTask,
  generateWithNanoBanana3,
  getKieJobRecordInfo,
  KIE_AI_CONFIG,
} from './kieAiClient';

export interface TrimmedSegmentInfo {
  segmentFileName: string;
  segmentUrl: string;
  segmentKieUrl?: string;
  startTime: number;
  duration: number;
  firstFrame: { url: string; kieUrl?: string };
  midFrame: { url: string; kieUrl?: string };
  lastFrame: { url: string; kieUrl?: string };
}

/**
 * 1. Découpe exactement le segment [startTime..endTime] via FFmpeg local
 *    et uploade le sous-clip MP4 + les 3 frames clés (début/milieu/fin) sur Kie.ai.
 */
export async function trimAndPrepareVideoSegment(
  mediaId: string,
  startTime: number,
  endTime: number
): Promise<TrimmedSegmentInfo> {
  const resp = await fetch('/api/media/trim-segment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mediaId,
      startTime,
      endTime,
      uploadToKie: true,
    }),
  });
  const data = (await resp.json()) as TrimmedSegmentInfo & { ok?: boolean; error?: string };
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || `Échec découpe segment (${resp.status})`);
  }
  return data;
}

/**
 * 2. Look-Dev 5 secondes : génère la "Hero Frame" transformée photoréaliste via `nano-banana-3`
 *    (image-to-image fidèle aux mains, cadrage et lumière du plan réel).
 */
export async function generateHeroLookFrame(params: {
  sourceFrameKieUrl: string;
  transformationPrompt: string;
  aspectRatio: AspectRatio;
  lightingNotes?: string;
}): Promise<{ heroFrameUrl: string; taskId: string }> {
  const lightHint = params.lightingNotes
    ? `Preserve the exact lighting direction and shadows: ${params.lightingNotes}.`
    : 'Preserve the exact camera angle, hands, background, and lighting of @image1.';

  const fullPrompt = `Photorealistic film still edit of @image1. ${params.transformationPrompt}. ${lightHint} Keep the exact same framing, hand pose, and surrounding environment from @image1 unless explicitly asked to change the background. Ultra-realistic commercial cinema quality, sharp focus, natural reflections, no text.`;

  const res = await generateWithNanoBanana3({
    model: KIE_AI_CONFIG.imageModel,
    prompt: fullPrompt,
    aspectRatio: params.aspectRatio,
    resolution: '1K',
    background: 'opaque',
    referenceImageUrls: [params.sourceFrameKieUrl],
  });

  return {
    heroFrameUrl: res.imageUrl,
    taskId: res.taskId,
  };
}

async function pollVideoTask(
  taskId: string,
  modelLabel: string,
  onStatus?: (msg: string) => void,
  timeoutMs = 360_000
): Promise<string> {
  const start = performance.now();
  let delayMs = 2500;

  while (performance.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, delayMs));
    const info = await getKieJobRecordInfo(taskId);
    const elapsedSec = Math.round((performance.now() - start) / 1000);

    if (info.state === 'waiting' || info.state === 'queuing') {
      onStatus?.(`${modelLabel} en file d’attente (${elapsedSec}s)...`);
    } else if (info.state === 'generating') {
      onStatus?.(`${modelLabel} génère la vidéo IA (${elapsedSec}s)...`);
    } else if (info.state === 'success') {
      const firstUrl = info.resultUrls[0];
      if (!firstUrl) {
        throw new Error(`${modelLabel} terminé sans URL vidéo (taskId=${taskId})`);
      }
      return firstUrl;
    } else if (info.state === 'fail') {
      throw new Error(`${modelLabel} a échoué : ${info.failMsg || 'erreur inconnue'}`);
    }

    delayMs = Math.min(5000, Math.round(delayMs * 1.15));
  }

  throw new Error(`${modelLabel} timeout après ${Math.round(timeoutMs / 1000)}s`);
}

async function cacheRemoteVideoLocally(remoteUrl: string): Promise<string> {
  const resp = await fetch('/api/media/cache-remote-video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ remoteUrl }),
  });
  const data = (await resp.json()) as { ok?: boolean; localUrl?: string; error?: string };
  if (!resp.ok || !data.localUrl) {
    throw new Error(data.error || 'Échec téléchargement local du MP4 IA');
  }
  return data.localUrl;
}

export interface GenerateAiVideoSegmentParams {
  mediaId: string;
  name?: string;
  prompt: string;
  mode: AiVideoMode;
  startTime: number;
  duration: number;
  aspectRatio: AspectRatio;
  blendStyle?: AiVideoBlendStyle;
  lightingNotes?: string;
  precomputedHeroFrameUrl?: string;
  useHeroFrameLook?: boolean;
  heroLookPrompt?: string;
  onStatus?: (msg: string) => void;
}

/**
 * 3. Pipeline complet Vidéo IA Kie.ai :
 *    - Mode `video_edit_v2v` : `wan/2-7-videoedit` (vidéo source + Hero Frame NB3)
 *    - Mode `keyframe_morph` : `kling-4.0/keyframe-to-video` (firstFrame → Hero Frame → lastFrame) avec fallback `kling-2.6/image-to-video`
 *    - Mode `broll_insert`   : `veo-3-1` (Hero Frame → plan B-roll commercial) avec fallback `kling-2.6/image-to-video`
 *    Télécharge ensuite le MP4 en cache local pour lecture WebGL2 60fps & export Master FFmpeg.
 */
export async function generateAiVideoSegment(
  params: GenerateAiVideoSegmentParams
): Promise<AiVideoSegmentClip> {
  const safeDur = Math.max(2, Math.min(8, Number(params.duration.toFixed(2))));
  const endTime = params.startTime + safeDur;

  params.onStatus?.('Découpe FFmpeg du segment & upload vers Kie.ai...');
  const trimmed = await trimAndPrepareVideoSegment(params.mediaId, params.startTime, endTime);

  // Étape Look-Dev Hero Frame via Nano Banana 3 si demandée ou si non fournie pour morph/broll
  let heroFrameUrl = params.precomputedHeroFrameUrl;
  const needsHeroFrame =
    !heroFrameUrl &&
    (params.useHeroFrameLook !== false ||
      params.mode === 'keyframe_morph' ||
      params.mode === 'broll_insert');

  if (needsHeroFrame && trimmed.midFrame.kieUrl) {
    params.onStatus?.('Génération de la frame de référence photoréaliste (Nano Banana 3)...');
    try {
      const hero = await generateHeroLookFrame({
        sourceFrameKieUrl: trimmed.midFrame.kieUrl,
        transformationPrompt: params.heroLookPrompt || params.prompt,
        aspectRatio: params.aspectRatio,
        lightingNotes: params.lightingNotes,
      });
      heroFrameUrl = hero.heroFrameUrl;
    } catch (err) {
      console.warn('[CraftOS] Hero Frame NB3 ignorée, poursuite directe vidéo IA :', err);
    }
  }

  let taskId = '';
  let modelUsed = '';

  if (params.mode === 'video_edit_v2v') {
    if (!trimmed.segmentKieUrl) {
      throw new Error('Segment vidéo non uploadé sur Kie.ai');
    }
    try {
      modelUsed = 'wan/2-7-videoedit';
      params.onStatus?.('Soumission Video-to-Video (Wan 2.7 Video Edit)...');
      const inputPayload: Record<string, unknown> = {
        prompt: `${params.prompt}. Keep natural hand motion, crisp commercial lighting, realistic reflections, smooth temporal consistency.`,
        negative_prompt: 'blur, flicker, distorted hands, low quality, artifacts, text, watermark',
        video_url: trimmed.segmentKieUrl,
        resolution: '720p',
        aspect_ratio: params.aspectRatio,
      };
      if (heroFrameUrl) {
        inputPayload.reference_image = heroFrameUrl;
      }
      taskId = await createKieJobTask(modelUsed, inputPayload);
    } catch (firstErr) {
      console.warn('[CraftOS] Fallback vers kling-3.0-omni/reference-to-video :', firstErr);
      modelUsed = 'kling-3.0-omni/reference-to-video';
      params.onStatus?.('Bascule sur Kling 3.0 Omni Reference-to-Video...');
      taskId = await createKieJobTask(modelUsed, {
        prompt: params.prompt,
        video_urls: [trimmed.segmentKieUrl],
        image_urls: heroFrameUrl ? [heroFrameUrl] : undefined,
        duration: Math.min(5, Math.max(3, Math.round(safeDur))),
        aspect_ratio: params.aspectRatio,
        resolution: '720p',
      });
    }
  } else if (params.mode === 'keyframe_morph') {
    const firstUrl = trimmed.firstFrame.kieUrl;
    const lastUrl = trimmed.lastFrame.kieUrl;
    const midUrl = heroFrameUrl || trimmed.midFrame.kieUrl;

    if (!firstUrl || !lastUrl) {
      throw new Error('Frames de début/fin indisponibles pour le morphing');
    }

    try {
      modelUsed = 'kling-4.0/keyframe-to-video';
      params.onStatus?.('Soumission Morph Aller-Retour (Kling 4.0 Keyframe-to-Video)...');
      taskId = await createKieJobTask(modelUsed, {
        prompt: `Smooth photorealistic commercial transformation starting seamlessly from @first_frame, peaking with ${params.prompt} at @keyframe_1, then seamlessly returning back to @last_frame. Preserve exact camera and hand continuity.`,
        image_urls: midUrl ? [firstUrl, midUrl, lastUrl] : [firstUrl, lastUrl],
        duration: Math.min(8, Math.max(3, Math.round(safeDur))),
        aspect_ratio: params.aspectRatio,
        resolution: '1080p',
      });
    } catch (firstErr) {
      console.warn('[CraftOS] Fallback vers kling-2.6/image-to-video :', firstErr);
      modelUsed = 'kling-2.6/image-to-video';
      params.onStatus?.('Bascule sur Kling 2.6 Keyframe Interpolation...');
      taskId = await createKieJobTask(modelUsed, {
        prompt: `${params.prompt}. Seamless smooth transformation from start frame to end frame, photorealistic commercial lighting.`,
        image_url: midUrl || firstUrl,
        tail_image_url: lastUrl,
        duration: 5,
        resolution: '720p',
      });
    }
  } else {
    // Mode `broll_insert` : Veo 3.1 / Kling 2.6 commercial macro B-roll
    const refUrl = heroFrameUrl || trimmed.midFrame.kieUrl;
    try {
      modelUsed = 'veo-3-1';
      params.onStatus?.('Soumission Plan Insert Cinéma (Google Veo 3.1)...');
      taskId = await createKieJobTask(modelUsed, {
        prompt: `High-end commercial product cinematography: ${params.prompt}. Smooth studio camera motion, shallow depth of field, realistic lighting.`,
        image_urls: refUrl ? [refUrl] : undefined,
        aspect_ratio: params.aspectRatio,
        resolution: '1080p',
        duration: safeDur <= 4 ? 4 : safeDur <= 6 ? 6 : 8,
        model: 'Lite',
      });
    } catch (firstErr) {
      console.warn('[CraftOS] Fallback vers kling-2.6/image-to-video :', firstErr);
      modelUsed = 'kling-2.6/image-to-video';
      params.onStatus?.('Bascule sur Kling 2.6 Image-to-Video...');
      taskId = await createKieJobTask(modelUsed, {
        prompt: `High-end commercial product cinematography: ${params.prompt}`,
        image_url: refUrl,
        duration: 5,
        resolution: '720p',
      });
    }
  }

  const remoteVideoUrl = await pollVideoTask(taskId, modelUsed, params.onStatus);

  params.onStatus?.('Téléchargement local du MP4 IA (cache 60 fps)...');
  const localVideoUrl = await cacheRemoteVideoLocally(remoteVideoUrl);

  const defaultBlend: AiVideoBlendStyle =
    params.blendStyle ||
    (params.mode === 'broll_insert'
      ? 'dissolve'
      : params.mode === 'keyframe_morph'
        ? 'dissolve'
        : 'wave_wipe');

  const shortLabel =
    params.name ||
    (params.prompt.length > 26 ? `${params.prompt.slice(0, 26).trim()}…` : params.prompt);

  return {
    id: `aivid-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: shortLabel,
    prompt: params.prompt,
    mode: params.mode,
    modelUsed,
    startTime: Number(params.startTime.toFixed(2)),
    duration: safeDur,
    localVideoUrl,
    remoteVideoUrl,
    heroFrameUrl,
    blendStyle: defaultBlend,
    transitionIn: params.mode === 'broll_insert' ? 0.35 : 0.55,
    transitionOut: params.mode === 'broll_insert' ? 0.35 : 0.55,
    opacity: 1.0,
    visible: true,
    kieTaskId: taskId,
  };
}
