/**
 * Client unifié pour l'API Kie.ai (via les proxies Vite `/api/kie` et `/api/kie-upload`).
 * Modèles exploités :
 * - Vision, SceneGraph & Direction VFX : `gpt-6-3-astra` (`POST /codex/v1/responses`, texte + images)
 * - Génération d'assets VFX RGBA conditionnés par la frame : `nano-banana-3`
 * - Segmentation & décomposition de calques : `nano-banana-3-segment` & `nano-banana-3-layer-decomposition`
 */

export const KIE_AI_CONFIG = {
  proxyBase: '/api/kie',
  uploadProxyBase: '/api/kie-upload',
  chatModel: (import.meta.env.VITE_KIE_CHAT_MODEL || 'gpt-6-3-astra') as string,
  imageModel: (import.meta.env.VITE_KIE_IMAGE_MODEL || 'nano-banana-3') as string,
  segmentModel: 'nano-banana-3-segment',
  layerDecompModel: 'nano-banana-3-layer-decomposition',
  useMock: import.meta.env.VITE_KIE_USE_MOCK === 'true',
};

export type KieReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface KieHealthStatus {
  ok: boolean;
  configured: boolean;
  provider: string;
  models: {
    chat: string;
    image: string;
  };
}

export type KieMultimodalPart =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image_url: string };

export interface KieMultimodalMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | KieMultimodalPart[];
}

export interface KieResponsesOptions {
  input: string | KieMultimodalMessage[];
  instructions?: string;
  model?: string;
  reasoningEffort?: KieReasoningEffort;
  signal?: AbortSignal;
}

export interface KieResponsesResult {
  text: string;
  model: string;
  raw: unknown;
  latencyMs: number;
}

export type NanoBanana3Resolution = '1K' | '2K' | '4K' | '8K';
export type NanoBanana3Background = 'auto' | 'opaque' | 'transparent';

export interface NanoBanana3Options {
  prompt: string;
  aspectRatio?: string;
  resolution?: NanoBanana3Resolution;
  background?: NanoBanana3Background;
  referenceImageUrls?: string[];
  model?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface NanoBanana3Result {
  taskId: string;
  imageUrl: string;
  allUrls: string[];
  model: string;
  elapsedMs: number;
}

export interface KieJobRecordInfo {
  taskId: string;
  state: 'waiting' | 'queuing' | 'generating' | 'success' | 'fail' | string;
  resultUrls: string[];
  failMsg?: string;
  raw: unknown;
}

export async function checkKieHealth(): Promise<KieHealthStatus | null> {
  try {
    const resp = await fetch(`${KIE_AI_CONFIG.proxyBase}/health`);
    if (!resp.ok) return null;
    return (await resp.json()) as KieHealthStatus;
  } catch {
    return null;
  }
}

/**
 * Upload une image Base64 (ex: capture WebGL ou frame vidéo) sur le stockage Kie.ai
 * afin d'obtenir une URL HTTPS acceptée par `gpt-6-3-astra` et `nano-banana-3`.
 */
export async function uploadBase64ToKie(fileBase64: string, fileName?: string): Promise<string> {
  const resp = await fetch(`${KIE_AI_CONFIG.uploadProxyBase}/base64`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileBase64, fileName }),
  });
  const parsed = (await resp.json()) as { ok?: boolean; fileUrl?: string; error?: string };
  if (!resp.ok || !parsed.fileUrl) {
    throw new Error(parsed.error || `Échec upload Kie.ai (${resp.status})`);
  }
  return parsed.fileUrl;
}

function extractResponsesTextFromJson(payload: Record<string, unknown>): string {
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text;
  }

  if (Array.isArray(payload.output)) {
    const chunks: string[] = [];
    for (const item of payload.output) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.text === 'string') {
        chunks.push(obj.text);
      }
      if (Array.isArray(obj.content)) {
        for (const part of obj.content) {
          if (part && typeof part === 'object') {
            const p = part as Record<string, unknown>;
            if (typeof p.text === 'string') {
              chunks.push(p.text);
            }
          }
        }
      }
    }
    if (chunks.length > 0) return chunks.join('');
  }

  if (Array.isArray(payload.choices) && payload.choices.length > 0) {
    const first = payload.choices[0] as Record<string, unknown>;
    const msg = first.message as Record<string, unknown> | undefined;
    if (msg && typeof msg.content === 'string') {
      return msg.content;
    }
  }

  return '';
}

function extractResponsesTextFromSse(sseText: string): { text: string; lastPayload: unknown } {
  const deltas: string[] = [];
  let completedText = '';
  let lastPayload: unknown = null;

  for (const line of sseText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const dataStr = trimmed.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') continue;

    try {
      const evt = JSON.parse(dataStr) as Record<string, unknown>;
      lastPayload = evt;
      if (evt.type === 'response.output_text.delta' && typeof evt.delta === 'string') {
        deltas.push(evt.delta);
      } else if (evt.type === 'response.output_text.done' && typeof evt.text === 'string') {
        completedText = evt.text;
      } else if (evt.type === 'response.completed' && evt.response && typeof evt.response === 'object') {
        const extracted = extractResponsesTextFromJson(evt.response as Record<string, unknown>);
        if (extracted) completedText = extracted;
      }
    } catch {
      // Ignore non-JSON SSE lines
    }
  }

  return {
    text: completedText || deltas.join(''),
    lastPayload,
  };
}

/**
 * Appelle `gpt-6-3-astra` (texte seul ou multimodal texte + images) via `/codex/v1/responses`.
 */
export async function callGpt63Astra(options: KieResponsesOptions): Promise<KieResponsesResult> {
  const start = performance.now();
  const model = options.model || KIE_AI_CONFIG.chatModel;

  const body: Record<string, unknown> = {
    model,
    input: options.input,
    reasoning: {
      effort: options.reasoningEffort ?? 'medium',
    },
    stream: false,
  };

  if (options.instructions) {
    body.instructions = options.instructions;
  }

  const resp = await fetch(`${KIE_AI_CONFIG.proxyBase}/codex/v1/responses`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: options.signal,
  });

  const contentType = resp.headers.get('content-type') || '';
  const rawText = await resp.text();

  if (!resp.ok) {
    throw new Error(`Kie.ai ${model} HTTP ${resp.status}: ${rawText.slice(0, 300)}`);
  }

  if (
    contentType.includes('text/event-stream') ||
    rawText.trimStart().startsWith('event:') ||
    rawText.trimStart().startsWith('data:')
  ) {
    const { text, lastPayload } = extractResponsesTextFromSse(rawText);
    return {
      text,
      model,
      raw: lastPayload,
      latencyMs: Math.round(performance.now() - start),
    };
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  return {
    text: extractResponsesTextFromJson(parsed),
    model,
    raw: parsed,
    latencyMs: Math.round(performance.now() - start),
  };
}

export async function createKieJobTask(
  model: string,
  input: Record<string, unknown>,
  signal?: AbortSignal
): Promise<string> {
  const resp = await fetch(`${KIE_AI_CONFIG.proxyBase}/api/v1/jobs/createTask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input,
    }),
    signal,
  });

  const rawText = await resp.text();
  if (!resp.ok) {
    throw new Error(`Kie.ai createTask HTTP ${resp.status}: ${rawText.slice(0, 300)}`);
  }

  const parsed = JSON.parse(rawText) as {
    code?: number;
    msg?: string;
    data?: { taskId?: string };
  };

  if (parsed.code !== undefined && parsed.code !== 200) {
    throw new Error(`Kie.ai createTask erreur (${parsed.code}): ${parsed.msg || 'inconnue'}`);
  }

  const taskId = parsed.data?.taskId;
  if (!taskId) {
    throw new Error(`Kie.ai createTask n'a pas retourné de taskId: ${rawText.slice(0, 200)}`);
  }

  return taskId;
}

export async function getKieJobRecordInfo(
  taskId: string,
  signal?: AbortSignal
): Promise<KieJobRecordInfo> {
  const resp = await fetch(
    `${KIE_AI_CONFIG.proxyBase}/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`,
    {
      method: 'GET',
      signal,
    }
  );

  const rawText = await resp.text();
  if (!resp.ok) {
    throw new Error(`Kie.ai recordInfo HTTP ${resp.status}: ${rawText.slice(0, 300)}`);
  }

  const parsed = JSON.parse(rawText) as {
    code?: number;
    msg?: string;
    data?: {
      taskId?: string;
      state?: string;
      resultJson?: string | { resultUrls?: string[] };
      failMsg?: string;
    };
  };

  const data = parsed.data || {};
  let resultUrls: string[] = [];

  if (data.resultJson) {
    try {
      const resultObj =
        typeof data.resultJson === 'string'
          ? (JSON.parse(data.resultJson) as { resultUrls?: string[] })
          : data.resultJson;
      if (Array.isArray(resultObj?.resultUrls)) {
        resultUrls = resultObj.resultUrls.filter((u): u is string => typeof u === 'string' && u.length > 0);
      }
    } catch {
      // Ignore malformed interim JSON
    }
  }

  return {
    taskId: data.taskId || taskId,
    state: data.state || 'waiting',
    resultUrls,
    failMsg: data.failMsg,
    raw: parsed,
  };
}

async function pollKieTaskToCompletion(
  taskId: string,
  model: string,
  timeoutMs: number,
  start: number,
  signal?: AbortSignal
): Promise<NanoBanana3Result> {
  let delayMs = 1500;
  while (performance.now() - start < timeoutMs) {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs);
      if (signal) {
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          },
          { once: true }
        );
      }
    });

    const info = await getKieJobRecordInfo(taskId, signal);

    if (info.state === 'success') {
      const imageUrl = info.resultUrls[0];
      if (!imageUrl) {
        throw new Error(`Kie.ai ${model} terminé sans URL de résultat (taskId=${taskId})`);
      }
      return {
        taskId,
        imageUrl,
        allUrls: info.resultUrls,
        model,
        elapsedMs: Math.round(performance.now() - start),
      };
    }

    if (info.state === 'fail') {
      throw new Error(`Kie.ai ${model} a échoué: ${info.failMsg || 'erreur inconnue'}`);
    }

    delayMs = Math.min(3500, Math.round(delayMs * 1.25));
  }

  throw new Error(`Kie.ai ${model} timeout après ${Math.round(timeoutMs / 1000)}s (taskId=${taskId})`);
}

/**
 * Génère un calque RGBA avec `nano-banana-3` sur Kie.ai, avec support d'images de référence (`image_urls`).
 */
export async function generateWithNanoBanana3(
  options: NanoBanana3Options
): Promise<NanoBanana3Result> {
  const start = performance.now();
  const model = options.model || KIE_AI_CONFIG.imageModel;
  const timeoutMs = options.timeoutMs ?? 120_000;

  const inputPayload: Record<string, unknown> = {
    prompt: options.prompt,
    aspect_ratio: options.aspectRatio || '16:9',
    resolution: options.resolution || '1K',
    background: options.background || 'transparent',
  };

  if (options.referenceImageUrls && options.referenceImageUrls.length > 0) {
    inputPayload.image_urls = options.referenceImageUrls;
    inputPayload.images = options.referenceImageUrls;
  }

  const taskId = await createKieJobTask(model, inputPayload, options.signal);
  return pollKieTaskToCompletion(taskId, model, timeoutMs, start, options.signal);
}

/**
 * Décompose une image en calques transparents alignés (fond nettoyé + éléments isolés)
 * via `nano-banana-3-layer-decomposition`.
 */
export async function decomposeFrameLayersWithNanoBanana3(
  kieImageUrl: string,
  prompt = 'Separate foreground subject and background elements into clean layers',
  signal?: AbortSignal
): Promise<NanoBanana3Result> {
  const start = performance.now();
  const model = KIE_AI_CONFIG.layerDecompModel;
  const taskId = await createKieJobTask(
    model,
    {
      prompt,
      image_urls: [kieImageUrl],
      images: [kieImageUrl],
    },
    signal
  );
  return pollKieTaskToCompletion(taskId, model, 120_000, start, signal);
}
