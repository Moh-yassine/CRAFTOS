import type { Plugin } from 'vite';
import { getPipelineLogs, logPipeline } from './pipelineLogger';
// @ts-expect-error node builtins available in Vite config runtime
import fs from 'node:fs';
// @ts-expect-error node builtins available in Vite config runtime
import path from 'node:path';
// @ts-expect-error node builtins available in Vite config runtime
import { spawn } from 'node:child_process';

interface ExportSession {
  id: string;
  proc: ReturnType<typeof spawn>;
  outputPath: string;
  fileName: string;
  framesWritten: number;
  stderrLog: string;
  donePromise: Promise<number>;
}

function findFfmpeg(): string {
  for (const p of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    if (fs.existsSync(p)) return p;
  }
  return 'ffmpeg';
}

function findPythonBin(rootDir: string): string {
  const venvPy = path.resolve(rootDir, '.venv/bin/python');
  if (fs.existsSync(venvPy)) return venvPy;
  return 'python3';
}

async function readRequestBuffer(req: AsyncIterable<Uint8Array | string>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk;
    chunks.push(buf);
    total += buf.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function readRequestJson<T = Record<string, unknown>>(req: AsyncIterable<Uint8Array | string>): Promise<T> {
  const buf = await readRequestBuffer(req);
  const txt = new TextDecoder().decode(buf);
  return (txt.trim() ? JSON.parse(txt) : {}) as T;
}

async function runPythonCv<T = Record<string, unknown>>(
  rootDir: string,
  subcmd: 'analyze' | 'frame' | 'track' | 'matte',
  payload: Record<string, unknown>
): Promise<T> {
  const pyBin = findPythonBin(rootDir);
  const scriptPath = path.resolve(rootDir, 'server/cv_engine.py');

  return new Promise<T>((resolve, reject) => {
    const proc = spawn(pyBin, [scriptPath, subcmd], {
      cwd: rootDir,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d: Uint8Array) => {
      stdout += new TextDecoder().decode(d);
    });
    proc.stderr.on('data', (d: Uint8Array) => {
      stderr += new TextDecoder().decode(d);
    });
    proc.on('error', (err: Error) => reject(err));
    proc.on('close', (code: number | null) => {
      try {
        const parsed = JSON.parse(stdout.trim() || '{}');
        if (code !== 0 || parsed.ok === false) {
          reject(new Error(parsed.error || stderr || `cv_engine ${subcmd} exited ${code}`));
          return;
        }
        resolve(parsed as T);
      } catch {
        reject(new Error(`Sortie invalide cv_engine (${subcmd}): ${stderr || stdout.slice(0, 240)}`));
      }
    });

    proc.stdin.write(JSON.stringify(payload));
    proc.stdin.end();
  });
}

async function uploadBase64ToKieStorage(
  kieApiKey: string,
  fileBase64: string,
  fileName = 'frame.jpg'
): Promise<string> {
  if (!kieApiKey) {
    throw new Error('KIE_API_KEY manquante pour upload Kie.ai');
  }

  const resp = await fetch('https://kieai.redpandaai.co/api/file-base64-upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${kieApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      base64Data: fileBase64,
      fileBase64,
      uploadPath: 'craftos-frames',
      fileName,
    }),
  });

  const raw = await resp.text();
  if (!resp.ok) {
    throw new Error(`Kie Upload HTTP ${resp.status}: ${raw.slice(0, 240)}`);
  }

  const parsed = JSON.parse(raw) as {
    code?: number;
    msg?: string;
    data?: {
      downloadUrl?: string;
      fileUrl?: string;
      url?: string;
    };
    downloadUrl?: string;
    fileUrl?: string;
    url?: string;
  };

  const url =
    parsed.data?.downloadUrl ||
    parsed.data?.fileUrl ||
    parsed.data?.url ||
    parsed.downloadUrl ||
    parsed.fileUrl ||
    parsed.url;

  if (!url) {
    throw new Error(`Kie Upload n'a pas retourné d'URL: ${raw.slice(0, 240)}`);
  }
  return url;
}

async function uploadLocalFileStreamToKie(
  kieApiKey: string,
  localFilePath: string,
  fileName: string,
  mimeType = 'video/mp4'
): Promise<string> {
  if (!kieApiKey) {
    throw new Error('KIE_API_KEY manquante pour upload stream Kie.ai');
  }
  const bytes = fs.readFileSync(localFilePath);
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mimeType }), fileName);
  form.append('uploadPath', 'craftos-videos');
  form.append('fileName', fileName);

  const resp = await fetch('https://kieai.redpandaai.co/api/file-stream-upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${kieApiKey}`,
    },
    body: form,
  });

  const raw = await resp.text();
  if (!resp.ok) {
    throw new Error(`Kie Stream Upload HTTP ${resp.status}: ${raw.slice(0, 240)}`);
  }

  const parsed = JSON.parse(raw) as {
    data?: { downloadUrl?: string; fileUrl?: string; url?: string };
    downloadUrl?: string;
    fileUrl?: string;
    url?: string;
  };
  const url =
    parsed.data?.downloadUrl ||
    parsed.data?.fileUrl ||
    parsed.data?.url ||
    parsed.downloadUrl ||
    parsed.fileUrl ||
    parsed.url;

  if (!url) {
    throw new Error(`Kie Stream Upload sans URL: ${raw.slice(0, 240)}`);
  }
  return url;
}

async function runFfmpegArgs(args: string[]): Promise<void> {
  const ffmpegBin = findFfmpeg();
  return new Promise<void>((resolve, reject) => {
    const proc = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr?.on('data', (d: Uint8Array) => {
      stderr += new TextDecoder().decode(d);
      if (stderr.length > 2000) stderr = stderr.slice(-2000);
    });
    proc.on('error', reject);
    proc.on('close', (code: number | null) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg code ${code}: ${stderr.slice(-300)}`));
    });
  });
}

async function segmentFrameViaKie(
  kieApiKey: string,
  kieImageUrl: string,
  subjectPrompt: string
): Promise<string | null> {
  if (!kieApiKey) return null;

  const createResp = await fetch('https://api.kie.ai/api/v1/jobs/createTask', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${kieApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'nano-banana-3-segment',
      input: {
        prompt: subjectPrompt.slice(0, 190) || 'main foreground subject',
        image_urls: [kieImageUrl],
        images: [kieImageUrl],
      },
    }),
  });

  if (!createResp.ok) return null;
  const created = (await createResp.json()) as { code?: number; data?: { taskId?: string } };
  const taskId = created.data?.taskId;
  if (!taskId) return null;

  const deadline = Date.now() + 55_000;
  let waitMs = 1500;

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, waitMs));
    const infoResp = await fetch(
      `https://api.kie.ai/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`,
      {
        headers: { Authorization: `Bearer ${kieApiKey}` },
      }
    );
    if (!infoResp.ok) break;
    const info = (await infoResp.json()) as {
      data?: { state?: string; resultJson?: string | { resultUrls?: string[] } };
    };
    const state = info.data?.state;
    if (state === 'success' && info.data?.resultJson) {
      const rj =
        typeof info.data.resultJson === 'string'
          ? (JSON.parse(info.data.resultJson) as { resultUrls?: string[] })
          : info.data.resultJson;
      const firstUrl = rj.resultUrls?.[0];
      if (firstUrl) return firstUrl;
      break;
    }
    if (state === 'fail') break;
    waitMs = Math.min(3000, Math.round(waitMs * 1.25));
  }

  return null;
}

export function mediaAndCvServerPlugin(kieApiKey: string): Plugin {
  let rootDir = '.';
  const exportSessions = new Map<string, ExportSession>();
  const mediaRegistry = new Map<string, string>();

  const ensureDirs = () => {
    const cacheRoot = path.resolve(rootDir, '.craft-cache');
    const mediaDir = path.resolve(cacheRoot, 'media');
    const exportDir = path.resolve(cacheRoot, 'exports');
    fs.mkdirSync(mediaDir, { recursive: true });
    fs.mkdirSync(exportDir, { recursive: true });
    return { cacheRoot, mediaDir, exportDir };
  };

  const resolveMediaVideoPath = (mediaDir: string, mediaId: string): string | null => {
    const known = mediaRegistry.get(mediaId);
    if (known && fs.existsSync(known)) return known;
    for (const ext of ['.mp4', '.mov', '.webm', '.m4v']) {
      const candidate = path.resolve(mediaDir, `${mediaId}${ext}`);
      if (fs.existsSync(candidate)) {
        mediaRegistry.set(mediaId, candidate);
        return candidate;
      }
    }
    return null;
  };

  const sendJson = (
    res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b?: unknown) => void },
    status: number,
    data: unknown
  ) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(data));
  };

  const createMiddleware = () => {
    return async (
      req: {
        url?: string;
        method?: string;
        headers?: Record<string, string | string[] | undefined>;
        [Symbol.asyncIterator]: () => AsyncIterator<Uint8Array | string>;
      },
      res: {
        statusCode: number;
        setHeader: (k: string, v: string) => void;
        end: (b?: unknown) => void;
      },
      next: () => void
    ) => {
      if (!req.url) return next();
      const [cleanUrl] = req.url.split('?');

      if (
        !cleanUrl.startsWith('/api/media/') &&
        !cleanUrl.startsWith('/api/cv/') &&
        !cleanUrl.startsWith('/api/kie-upload/')
      ) {
        return next();
      }

      const { mediaDir, exportDir } = ensureDirs();

      try {
        // 0. Live Pipeline Telemetry Logs
        if (cleanUrl === '/api/media/logs' && req.method === 'GET') {
          sendJson(res, 200, { ok: true, logs: getPipelineLogs() });
          return;
        }

        // 1. Kie.ai Base64 File Upload Gateway
        if (cleanUrl === '/api/kie-upload/base64' && req.method === 'POST') {
          const body = await readRequestJson<{ fileBase64: string; fileName?: string }>(req);
          logPipeline('KIE', 'info', `Upload image vers Kie.ai (${body.fileName || 'frame.jpg'})...`);
          const fileUrl = await uploadBase64ToKieStorage(
            kieApiKey,
            body.fileBase64,
            body.fileName || `frame_${Date.now()}.jpg`
          );
          logPipeline('KIE', 'ok', `Image hébergée sur Kie.ai prête`);
          sendJson(res, 200, { ok: true, fileUrl });
          return;
        }

        // 1b. Kie.ai Binary Video Stream Upload (`file-stream-upload`)
        if (cleanUrl === '/api/kie-upload/video-segment' && req.method === 'POST') {
          const body = await readRequestJson<{ fileName: string }>(req);
          const safeName = path.basename(body.fileName || '');
          const localPath = path.resolve(mediaDir, safeName);
          if (!fs.existsSync(localPath)) {
            sendJson(res, 404, { ok: false, error: `Segment vidéo introuvable: ${safeName}` });
            return;
          }
          const mb = (fs.statSync(localPath).size / (1024 * 1024)).toFixed(1);
          logPipeline('KIE', 'info', `Upload stream vidéo "${safeName}" (${mb} Mo) vers Kie.ai...`);
          const fileUrl = await uploadLocalFileStreamToKie(kieApiKey, localPath, safeName, 'video/mp4');
          logPipeline('KIE', 'ok', `Segment vidéo hébergé sur Kie.ai prêt`);
          sendJson(res, 200, { ok: true, fileUrl });
          return;
        }

        // 1c. Trim exact video segment [startTime..endTime] into 1080p MP4 + extract start/mid/end frames
        if (cleanUrl === '/api/media/trim-segment' && req.method === 'POST') {
          const body = await readRequestJson<{
            mediaId: string;
            startTime: number;
            endTime: number;
            uploadToKie?: boolean;
          }>(req);

          const videoPath = resolveMediaVideoPath(mediaDir, body.mediaId);
          if (!videoPath) {
            sendJson(res, 404, { ok: false, error: 'Rush source introuvable sur le serveur local' });
            return;
          }

          const startSec = Math.max(0, Number(body.startTime || 0));
          const endSec = Math.max(startSec + 0.8, Number(body.endTime || startSec + 4));
          const durSec = Math.min(10, Number((endSec - startSec).toFixed(3)));
          const midSec = Number((startSec + durSec * 0.5).toFixed(3));

          const segId = `seg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const segFileName = `${segId}.mp4`;
          const segPath = path.resolve(mediaDir, segFileName);

          logPipeline(
            'INGEST',
            'info',
            `Découpe FFmpeg segment [${startSec.toFixed(2)}s → ${(startSec + durSec).toFixed(2)}s] (${durSec.toFixed(1)}s)...`
          );

          await runFfmpegArgs([
            '-y',
            '-ss',
            String(startSec),
            '-i',
            videoPath,
            '-t',
            String(durSec),
            '-vf',
            "scale='if(gte(iw,ih),min(1280,iw),-2)':'if(gte(iw,ih),-2,min(1280,ih))',scale=trunc(iw/2)*2:trunc(ih/2)*2",
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            '19',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            segPath,
          ]);

          const [firstFrame, midFrame, lastFrame] = await Promise.all([
            runPythonCv<{ url: string; base64: string; fileName: string }>(rootDir, 'frame', {
              videoPath,
              outDir: mediaDir,
              mediaId: segId,
              time: startSec,
              maxDim: 1280,
            }),
            runPythonCv<{ url: string; base64: string; fileName: string }>(rootDir, 'frame', {
              videoPath,
              outDir: mediaDir,
              mediaId: segId,
              time: midSec,
              maxDim: 1280,
            }),
            runPythonCv<{ url: string; base64: string; fileName: string }>(rootDir, 'frame', {
              videoPath,
              outDir: mediaDir,
              mediaId: segId,
              time: Math.max(startSec, startSec + durSec - 0.04),
              maxDim: 1280,
            }),
          ]);

          let segmentKieUrl: string | undefined;
          let firstFrameKieUrl: string | undefined;
          let midFrameKieUrl: string | undefined;
          let lastFrameKieUrl: string | undefined;

          if (body.uploadToKie !== false && kieApiKey) {
            const [sUrl, fUrl, mUrl, lUrl] = await Promise.all([
              uploadLocalFileStreamToKie(kieApiKey, segPath, segFileName, 'video/mp4'),
              uploadBase64ToKieStorage(kieApiKey, firstFrame.base64, firstFrame.fileName),
              uploadBase64ToKieStorage(kieApiKey, midFrame.base64, midFrame.fileName),
              uploadBase64ToKieStorage(kieApiKey, lastFrame.base64, lastFrame.fileName),
            ]);
            segmentKieUrl = sUrl;
            firstFrameKieUrl = fUrl;
            midFrameKieUrl = mUrl;
            lastFrameKieUrl = lUrl;
          }

          logPipeline('INGEST', 'ok', `Segment prêt (${durSec.toFixed(1)}s) + 3 frames clés uploadées`);
          sendJson(res, 200, {
            ok: true,
            segmentFileName: segFileName,
            segmentUrl: `/api/media/file/${segFileName}`,
            segmentKieUrl,
            startTime: startSec,
            duration: durSec,
            firstFrame: { url: firstFrame.url, kieUrl: firstFrameKieUrl },
            midFrame: { url: midFrame.url, kieUrl: midFrameKieUrl },
            lastFrame: { url: lastFrame.url, kieUrl: lastFrameKieUrl },
          });
          return;
        }

        // 1d. Download & cache a generated Kie.ai MP4 locally for 60fps zero-lag WebGL2 playback & FFmpeg export
        if (cleanUrl === '/api/media/cache-remote-video' && req.method === 'POST') {
          const body = await readRequestJson<{ remoteUrl: string; label?: string }>(req);
          if (!body.remoteUrl) {
            sendJson(res, 400, { ok: false, error: 'remoteUrl requis' });
            return;
          }
          logPipeline('INGEST', 'info', 'Téléchargement local du plan Vidéo IA généré...');
          const remoteResp = await fetch(body.remoteUrl);
          if (!remoteResp.ok) {
            throw new Error(`Téléchargement vidéo IA HTTP ${remoteResp.status}`);
          }
          const arr = new Uint8Array(await remoteResp.arrayBuffer());
          const remoteType = (remoteResp.headers.get('content-type') || '').split(';')[0];
          const ext = ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' } as Record<string, string>)[remoteType]
            || (/\.(png|jpe?g|webp)(?:\?|$)/i.exec(body.remoteUrl)?.[1] ? `.${/\.(png|jpe?g|webp)(?:\?|$)/i.exec(body.remoteUrl)![1].toLowerCase()}` : '.mp4');
          const fileName = `aivid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${ext}`;
          const outPath = path.resolve(mediaDir, fileName);
          fs.writeFileSync(outPath, arr);
          const mb = (arr.byteLength / (1024 * 1024)).toFixed(2);
          logPipeline('INGEST', 'ok', `Plan Vidéo IA mis en cache local (${mb} Mo) : ${fileName}`);
          sendJson(res, 200, {
            ok: true,
            fileName,
            localUrl: `/api/media/file/${fileName}`,
            sizeBytes: arr.byteLength,
          });
          return;
        }

        // 2. Serve cached media / mattes / exports with HTTP Range support
        if (cleanUrl.startsWith('/api/media/file/') && req.method === 'GET') {
          const rawName = decodeURIComponent(cleanUrl.slice('/api/media/file/'.length));
          const safeName = path.basename(rawName);
          let targetPath = path.resolve(mediaDir, safeName);
          if (!fs.existsSync(targetPath)) {
            targetPath = path.resolve(exportDir, safeName);
          }
          if (!fs.existsSync(targetPath)) {
            sendJson(res, 404, { ok: false, error: 'Fichier introuvable' });
            return;
          }

          const stat = fs.statSync(targetPath);
          const ext = path.extname(safeName).toLowerCase();
          const mimeMap: Record<string, string> = {
            '.mp4': 'video/mp4',
            '.mov': 'video/quicktime',
            '.webm': 'video/webm',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.png': 'image/png',
            '.webp': 'image/webp',
          };
          const mime = mimeMap[ext] || 'application/octet-stream';
          const rangeHeader = req.headers?.range ? String(req.headers.range) : '';

          if (rangeHeader && rangeHeader.startsWith('bytes=')) {
            const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
            const start = Math.max(0, parseInt(startStr, 10) || 0);
            const end = endStr ? Math.min(stat.size - 1, parseInt(endStr, 10)) : stat.size - 1;
            const chunkLen = end - start + 1;
            const fd = fs.openSync(targetPath, 'r');
            const buf = new Uint8Array(chunkLen);
            fs.readSync(fd, buf, 0, chunkLen, start);
            fs.closeSync(fd);

            res.statusCode = 206;
            res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Content-Length', String(chunkLen));
            res.setHeader('Content-Type', mime);
            res.end(buf);
            return;
          }

          res.statusCode = 200;
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Content-Length', String(stat.size));
          res.setHeader('Content-Type', mime);
          if (targetPath.startsWith(exportDir)) {
            res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
          }
          res.end(fs.readFileSync(targetPath));
          return;
        }

        // 3. Ingest Video + Shot Cut Detection + Contact Sheet
        if (cleanUrl === '/api/media/ingest' && req.method === 'POST') {
          const origName = decodeURIComponent(String(req.headers?.['x-file-name'] || 'source.mp4'));
          const rawExt = path.extname(origName).toLowerCase();
          const ext = ['.mp4', '.mov', '.webm', '.m4v'].includes(rawExt) ? rawExt : '.mp4';
          const mediaId = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const savedFileName = `${mediaId}${ext}`;
          const videoPath = path.resolve(mediaDir, savedFileName);

          const rawBuf = await readRequestBuffer(req);
          fs.writeFileSync(videoPath, rawBuf);
          mediaRegistry.set(mediaId, videoPath);
          const mb = (rawBuf.byteLength / (1024 * 1024)).toFixed(1);
          logPipeline('INGEST', 'info', `Réception rush "${origName}" (${mb} Mo) -> détection plans & proxy CV...`);
          const t0 = Date.now();

          const analyzed = await runPythonCv<{
            ok: boolean;
            meta: {
              width: number;
              height: number;
              fps: number;
              frameCount: number;
              duration: number;
              hasAudio: boolean;
            };
            shots: Array<{ id: string; index: number; startTime: number; endTime: number; midTime: number }>;
            keyframes: Array<{
              index: number;
              time: number;
              shotIndex: number;
              fileName: string;
              url: string;
              avgHex: string;
              luminance: number;
            }>;
            contactSheetUrl: string;
            contactSheetBase64: string;
          }>(rootDir, 'analyze', {
            videoPath,
            outDir: mediaDir,
            mediaId,
          });

          logPipeline(
            'INGEST',
            'ok',
            `Rush ${analyzed.meta.width}x${analyzed.meta.height} @ ${analyzed.meta.fps}fps analysé en ${((Date.now() - t0) / 1000).toFixed(1)}s (${analyzed.shots.length} plan(s), ${analyzed.keyframes.length} keyframes)`
          );

          let contactSheetKieUrl: string | undefined;
          // `x-local-only` : le studio analyse en local sans rien envoyer à Kie.ai
          if (kieApiKey && analyzed.contactSheetBase64 && req.headers?.['x-local-only'] !== '1') {
            try {
              logPipeline('KIE', 'info', 'Upload planche contact vers Kie.ai pour gpt-6-3-astra...');
              contactSheetKieUrl = await uploadBase64ToKieStorage(
                kieApiKey,
                analyzed.contactSheetBase64,
                `${mediaId}_contact_sheet.jpg`
              );
              logPipeline('KIE', 'ok', 'Planche contact envoyée à Kie.ai');
            } catch {
              logPipeline('KIE', 'warn', 'Upload Kie.ai ignoré, envoi Base64 direct');
            }
          }

          sendJson(res, 200, {
            ok: true,
            mediaId,
            videoUrl: `/api/media/file/${savedFileName}`,
            meta: analyzed.meta,
            shots: analyzed.shots,
            keyframes: analyzed.keyframes,
            contactSheetUrl: analyzed.contactSheetUrl,
            contactSheetBase64: analyzed.contactSheetBase64,
            contactSheetKieUrl,
          });
          return;
        }

        // 4. Extract Exact Frame (+ optional Kie upload for Nano Banana 3 conditioning)
        if (cleanUrl === '/api/media/frame' && req.method === 'POST') {
          const body = await readRequestJson<{
            mediaId: string;
            time: number;
            uploadToKie?: boolean;
            maxDim?: number;
          }>(req);
          const videoPath = resolveMediaVideoPath(mediaDir, body.mediaId);
          if (!videoPath) {
            sendJson(res, 404, { ok: false, error: 'Média source introuvable sur le serveur local' });
            return;
          }

          const frameRes = await runPythonCv<{
            ok: boolean;
            time: number;
            width: number;
            height: number;
            fileName: string;
            url: string;
            base64: string;
          }>(rootDir, 'frame', {
            videoPath,
            outDir: mediaDir,
            mediaId: body.mediaId,
            time: body.time,
            maxDim: body.maxDim ?? 1536,
          });

          let kieUrl: string | undefined;
          if (body.uploadToKie && kieApiKey) {
            kieUrl = await uploadBase64ToKieStorage(kieApiKey, frameRes.base64, frameRes.fileName);
          }

          sendJson(res, 200, { ...frameRes, kieUrl });
          return;
        }

        // 5. 60fps Sub-pixel Optical Tracking
        if (cleanUrl === '/api/cv/track' && req.method === 'POST') {
          const body = await readRequestJson<{
            mediaId: string;
            anchorTime: number;
            startTime: number;
            endTime: number;
            x: number;
            y: number;
            boxWidth?: number;
            boxHeight?: number;
          }>(req);

          const videoPath = resolveMediaVideoPath(mediaDir, body.mediaId);
          if (!videoPath) {
            sendJson(res, 404, { ok: false, error: 'Média source introuvable pour le tracking' });
            return;
          }

          logPipeline(
            'CV',
            'info',
            `Suivi optique OpenCV lancé à (${Math.round(body.x * 100)}%, ${Math.round(body.y * 100)}%) [${body.startTime.toFixed(2)}s..${body.endTime.toFixed(2)}s]...`
          );
          const tTrack = Date.now();
          const trackRes = await runPythonCv<{ pointCount?: number; averageConfidence?: number }>(rootDir, 'track', {
            videoPath,
            anchorTime: body.anchorTime,
            startTime: body.startTime,
            endTime: body.endTime,
            x: body.x,
            y: body.y,
            boxWidth: body.boxWidth ?? 0.14,
            boxHeight: body.boxHeight ?? 0.14,
          });
          logPipeline(
            'CV',
            'ok',
            `Tracking terminé en ${((Date.now() - tTrack) / 1000).toFixed(2)}s (${trackRes.pointCount || 0} frames, confiance ${Math.round((trackRes.averageConfidence || 0) * 100)}%)`
          );

          sendJson(res, 200, trackRes);
          return;
        }

        // 6. Hybrid AI Subject Rotoscopy (Nano Banana 3 Segment + Dense Optical Flow Video Matte)
        if (cleanUrl === '/api/cv/matte' && req.method === 'POST') {
          const body = await readRequestJson<{
            mediaId: string;
            anchorTime: number;
            startTime: number;
            endTime: number;
            subjectPrompt?: string;
            subjectBox?: [number, number, number, number];
            useKieSegmentation?: boolean;
          }>(req);

          const videoPath = resolveMediaVideoPath(mediaDir, body.mediaId);
          if (!videoPath) {
            sendJson(res, 404, { ok: false, error: 'Média source introuvable pour la rotoscopie' });
            return;
          }

          logPipeline('ROTO', 'info', `Rotoscopie sujet lancée [${body.startTime.toFixed(1)}s..${body.endTime.toFixed(1)}s]...`);
          const tRoto = Date.now();
          const matteId = `${body.mediaId}_${Date.now()}`;
          let maskImagePath: string | undefined;
          let method: 'nano-banana-3-segment+dis-flow' | 'opencv-grabcut+dis-flow' =
            'opencv-grabcut+dis-flow';

          if (body.useKieSegmentation !== false && kieApiKey) {
            try {
              const frameRes = await runPythonCv<{ base64: string; fileName: string }>(
                rootDir,
                'frame',
                {
                  videoPath,
                  outDir: mediaDir,
                  mediaId: body.mediaId,
                  time: body.anchorTime,
                  maxDim: 1280,
                }
              );
              const kieFrameUrl = await uploadBase64ToKieStorage(
                kieApiKey,
                frameRes.base64,
                frameRes.fileName
              );
              const segUrl = await segmentFrameViaKie(
                kieApiKey,
                kieFrameUrl,
                body.subjectPrompt || 'main foreground person or subject'
              );
              if (segUrl) {
                const segFetch = await fetch(segUrl);
                if (segFetch.ok) {
                  const arr = new Uint8Array(await segFetch.arrayBuffer());
                  maskImagePath = path.resolve(mediaDir, `seg_${matteId}.png`);
                  fs.writeFileSync(maskImagePath, arr);
                  method = 'nano-banana-3-segment+dis-flow';
                }
              }
            } catch {
              // Seamless fallback to OpenCV GrabCut + DIS flow
            }
          }

          const matteRes = await runPythonCv<Record<string, unknown>>(rootDir, 'matte', {
            videoPath,
            outDir: mediaDir,
            matteId,
            anchorTime: body.anchorTime,
            startTime: body.startTime,
            endTime: body.endTime,
            maskImagePath,
            subjectBox: body.subjectBox,
          });

          logPipeline('ROTO', 'ok', `Masque Alpha vidéo encodé (${method}) en ${((Date.now() - tRoto) / 1000).toFixed(1)}s`);
          sendJson(res, 200, { ...matteRes, method });
          return;
        }

        // 7a. Mix audio du studio (WAV) à joindre à l'export Master
        if (cleanUrl === '/api/media/audio' && req.method === 'POST') {
          const fileName = `mix_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.wav`;
          fs.writeFileSync(path.resolve(mediaDir, fileName), await readRequestBuffer(req));
          sendJson(res, 200, { ok: true, fileName });
          return;
        }

        // 7. Frame-Accurate FFmpeg Master Export Pipeline
        if (cleanUrl === '/api/media/export/start' && req.method === 'POST') {
          const body = await readRequestJson<{
            mediaId?: string;
            fps: number;
            width: number;
            height: number;
            format: 'mp4_master' | 'prores_422' | 'prores_4444_alpha';
            baseName?: string;
            audioFile?: string;
          }>(req);

          const sessionId = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const safeBase = (body.baseName || 'CraftOS_Master').replace(/[^a-zA-Z0-9_-]/g, '_');
          const isMov = body.format !== 'mp4_master';
          const ext = isMov ? '.mov' : '.mp4';
          const fileName = `${safeBase}_${sessionId}${ext}`;
          const outputPath = path.resolve(exportDir, fileName);

          const mixPath = body.audioFile ? path.resolve(mediaDir, path.basename(body.audioFile)) : null;
          const sourceVideoPath =
            mixPath && fs.existsSync(mixPath) ? mixPath : body.mediaId ? resolveMediaVideoPath(mediaDir, body.mediaId) : null;
          const ffmpegBin = findFfmpeg();
          const fpsStr = String(Math.max(12, Math.min(120, body.fps || 30)));

          const args: string[] = [
            '-y',
            '-f',
            'image2pipe',
            '-vcodec',
            'png',
            '-r',
            fpsStr,
            '-i',
            'pipe:0',
          ];

          const includeAudio = Boolean(sourceVideoPath && body.format !== 'prores_4444_alpha');
          if (includeAudio && sourceVideoPath) {
            args.push('-i', sourceVideoPath);
            args.push('-map', '0:v:0', '-map', '1:a:0?', '-shortest');
          }

          // Ensure even dimensions for YUV420/422 codecs
          if (body.format !== 'prores_4444_alpha') {
            args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
          }

          if (body.format === 'prores_422') {
            args.push(
              '-c:v',
              'prores_ks',
              '-profile:v',
              '3',
              '-pix_fmt',
              'yuv422p10le',
              '-c:a',
              'pcm_s16le'
            );
          } else if (body.format === 'prores_4444_alpha') {
            args.push('-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuva444p10le', '-an');
          } else {
            args.push(
              '-c:v',
              'libx264',
              '-preset',
              'medium',
              '-crf',
              '16',
              '-pix_fmt',
              'yuv420p',
              '-c:a',
              'aac',
              '-b:a',
              '256k',
              '-movflags',
              '+faststart'
            );
          }

          args.push(outputPath);

          const proc = spawn(ffmpegBin, args, { stdio: ['pipe', 'ignore', 'pipe'] });
          let stderrLog = '';
          proc.stderr?.on('data', (d: Uint8Array) => {
            stderrLog += new TextDecoder().decode(d);
            if (stderrLog.length > 4000) stderrLog = stderrLog.slice(-4000);
          });

          const donePromise = new Promise<number>((resolve, reject) => {
            proc.on('error', reject);
            proc.on('close', (code: number | null) => resolve(code ?? 1));
          });

          exportSessions.set(sessionId, {
            id: sessionId,
            proc,
            outputPath,
            fileName,
            framesWritten: 0,
            stderrLog: '',
            donePromise,
          });

          // Keep latest stderr attached
          proc.stderr?.on('data', () => {
            const s = exportSessions.get(sessionId);
            if (s) s.stderrLog = stderrLog;
          });

          sendJson(res, 200, { ok: true, sessionId, fileName });
          return;
        }

        if (cleanUrl === '/api/media/export/frame' && req.method === 'POST') {
          const sessionId = String(req.headers?.['x-export-session'] || '');
          const session = exportSessions.get(sessionId);
          if (!session || !session.proc.stdin) {
            sendJson(res, 404, { ok: false, error: 'Session export introuvable' });
            return;
          }

          const pngBytes = await readRequestBuffer(req);
          const canContinue = session.proc.stdin.write(pngBytes);
          session.framesWritten += 1;
          if (!canContinue) {
            await new Promise<void>((resolve) => session.proc.stdin?.once('drain', () => resolve()));
          }

          sendJson(res, 200, { ok: true, framesWritten: session.framesWritten });
          return;
        }

        if (cleanUrl === '/api/media/export/finish' && req.method === 'POST') {
          const body = await readRequestJson<{ sessionId: string }>(req);
          const session = exportSessions.get(body.sessionId);
          if (!session) {
            sendJson(res, 404, { ok: false, error: 'Session export introuvable' });
            return;
          }

          session.proc.stdin?.end();
          const code = await session.donePromise;
          exportSessions.delete(body.sessionId);

          if (code !== 0 || !fs.existsSync(session.outputPath)) {
            sendJson(res, 500, {
              ok: false,
              error: `FFmpeg code ${code}: ${session.stderrLog.slice(-300)}`,
            });
            return;
          }

          const stat = fs.statSync(session.outputPath);
          sendJson(res, 200, {
            ok: true,
            fileName: session.fileName,
            filePath: session.outputPath,
            downloadUrl: `/api/media/file/${encodeURIComponent(session.fileName)}`,
            sizeBytes: stat.size,
            framesWritten: session.framesWritten,
          });
          return;
        }

        if (cleanUrl === '/api/media/export/reveal' && req.method === 'POST') {
          const body = await readRequestJson<{ fileName: string }>(req);
          const safeName = path.basename(body.fileName || '');
          const target = path.resolve(exportDir, safeName);
          if (!fs.existsSync(target)) {
            sendJson(res, 404, { ok: false, error: 'Fichier exporté introuvable' });
            return;
          }
          const child = spawn('open', ['-R', target], { detached: true, stdio: 'ignore' });
          child.unref();
          sendJson(res, 200, { ok: true });
          return;
        }

        next();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logPipeline('CV', 'error', msg);
        sendJson(res, 500, {
          ok: false,
          error: msg,
        });
      }
    };
  };

  return {
    name: 'craftos-media-cv-server',
    configResolved(config) {
      rootDir = config.root;
    },
    configureServer(server) {
      server.middlewares.use(createMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createMiddleware());
    },
  };
}
