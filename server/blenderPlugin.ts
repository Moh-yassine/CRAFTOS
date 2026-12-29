import type { Plugin } from 'vite';
import { logPipeline } from './pipelineLogger';
// @ts-expect-error node builtins available in Vite config runtime
import fs from 'node:fs';
// @ts-expect-error node builtins available in Vite config runtime
import path from 'node:path';
// @ts-expect-error node builtins available in Vite config runtime
import net from 'node:net';
// @ts-expect-error node builtins available in Vite config runtime
import os from 'node:os';
// @ts-expect-error node builtins available in Vite config runtime
import crypto from 'node:crypto';
// @ts-expect-error node builtins available in Vite config runtime
import { spawn } from 'node:child_process';

declare const process: { env: Record<string, string | undefined>; platform: string };

type Json = Record<string, unknown>;
interface Req {
  url?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string };
  [Symbol.asyncIterator]: () => AsyncIterator<Uint8Array>;
}
interface Res {
  statusCode: number;
  setHeader: (k: string, v: string) => void;
  end: (b?: unknown) => void;
}

const PORT = Number(process.env.CRAFTOS_BLENDER_PORT || 9877);

const firstExisting = (list: string[]): string | null => list.find((p) => p && fs.existsSync(p)) || null;
const inPath = (bin: string): string[] => (process.env.PATH || '').split(':').map((d) => path.join(d, bin));

const findBlender = (): string | null =>
  firstExisting([
    process.env.BLENDER_PATH || '',
    '/Applications/Blender.app/Contents/MacOS/Blender',
    path.join(os.homedir(), 'Applications/Blender.app/Contents/MacOS/Blender'),
    ...inPath('blender'),
  ]);
const findClaude = (): string | null =>
  firstExisting([
    process.env.CLAUDE_PATH || '',
    path.join(os.homedir(), '.local/bin/claude'),
    path.join(os.homedir(), '.claude/local/claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
    ...inPath('claude'),
  ]);

/** Envoie une ligne JSON sur un port local et attend une réponse JSON complète. */
function talk(port: number, message: Json, timeoutMs: number): Promise<Json> {
  return new Promise((resolve, reject) => {
    const s = net.createConnection({ host: '127.0.0.1', port });
    const dec = new TextDecoder();
    let buf = '';
    s.setTimeout(timeoutMs, () => s.destroy(new Error('Blender ne répond pas')));
    s.on('connect', () => s.write(JSON.stringify(message) + '\n'));
    s.on('data', (d: Uint8Array) => {
      buf += dec.decode(d, { stream: true });
      try {
        const j = JSON.parse(buf) as Json;
        s.end();
        resolve(j);
      } catch {
        // réponse encore incomplète
      }
    });
    s.on('error', reject);
    s.on('close', () => reject(new Error('Blender a coupé la connexion')));
  });
}

/**
 * Page Blender de CRAFTOS : `/api/blender/*`
 * Ces routes pilotent une application du Mac : elles ne répondent qu'à ce Mac, jamais au reste du réseau.
 */
export function blenderPlugin(): Plugin {
  let root = '.';
  const cache = () => {
    const d = path.resolve(root, '.craft-cache/blender');
    fs.mkdirSync(path.join(d, 'ia'), { recursive: true });
    return d;
  };
  const token = (): string => {
    const f = path.join(cache(), 'token');
    if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(24).toString('hex'), { mode: 0o600 });
    return fs.readFileSync(f, 'utf-8').trim();
  };
  const bridge = () => path.resolve(root, 'server/blender/craftos_bridge.py');
  const ask = (cmd: string, body: Json = {}, ms = 185_000) => talk(PORT, { ...body, cmd, token: token() }, ms);

  const isLocal = (req: Req): boolean => {
    const ip = req.socket.remoteAddress || '';
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) return false;
    const host = String(req.headers.host || '');
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false;
    const origin = req.headers.origin;
    if (origin && String(origin).replace(/^https?:\/\//, '') !== host) return false;
    return req.method === 'GET' || String(req.headers['content-type'] || '').startsWith('application/json');
  };

  const runClaude = (bin: string, system: string, prompt: string): Promise<string> =>
    new Promise((resolve, reject) => {
      const p = spawn(
        bin,
        ['-p', '--output-format', 'json', '--tools', 'Read', '--strict-mcp-config', '--no-session-persistence', '--setting-sources', '', '--system-prompt', system],
        { cwd: path.join(cache(), 'ia'), stdio: ['pipe', 'pipe', 'pipe'] }
      );
      const dec = new TextDecoder();
      let out = '';
      let err = '';
      const timer = setTimeout(() => p.kill(), 240_000);
      p.stdout.on('data', (d: Uint8Array) => (out += dec.decode(d, { stream: true })));
      p.stderr.on('data', (d: Uint8Array) => (err += new TextDecoder().decode(d)));
      p.on('error', reject);
      p.on('close', () => {
        clearTimeout(timer);
        try {
          const j = JSON.parse(out) as { result?: string; is_error?: boolean };
          if (j.is_error || !j.result) throw new Error(j.result || 'Claude n’a pas répondu');
          resolve(j.result);
        } catch (e) {
          reject(new Error(e instanceof SyntaxError ? err.trim().slice(-240) || 'Claude n’a pas répondu' : (e as Error).message));
        }
      });
      p.stdin.on('error', () => undefined);
      p.stdin.end(prompt);
    });

  const wait = async (tries: number) => {
    for (let i = 0; i < tries; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const s = await ask('status', {}, 4000).catch(() => null);
      if (s?.ok) return s;
    }
    return null;
  };

  const handler = async (req: Req, res: Res, next: () => void) => {
    if (!req.url?.startsWith('/api/blender/')) return next();
    const send = (code: number, data: Json) => {
      res.statusCode = code;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(data));
    };
    if (!isLocal(req)) return send(403, { ok: false, error: 'Blender se pilote seulement depuis ce Mac, sur http://localhost.' });
    const url = new URL(req.url, 'http://localhost');
    const route = url.pathname.slice('/api/blender/'.length);
    try {
      if (req.method === 'GET') {
        if (route === 'status') {
          const s = await ask('status', {}, 3000).catch(() => null);
          return send(200, { ok: true, installed: Boolean(findBlender()), claude: Boolean(findClaude()), connected: Boolean(s?.ok), scene: s?.ok ? s : null });
        }
        if (route === 'progress') return send(200, await ask('progress', {}, 5000));
        if (route === 'frame') {
          const f = path.join(cache(), 'rendus', path.basename(url.searchParams.get('id') || ''), `f${String(Number(url.searchParams.get('i')) || 0).padStart(4, '0')}.png`);
          if (!fs.existsSync(f)) return send(404, { ok: false, error: 'image absente' });
          res.setHeader('Content-Type', 'image/png');
          return res.end(fs.readFileSync(f));
        }
        return send(404, { ok: false, error: 'inconnu' });
      }
      const dec = new TextDecoder();
      let raw = '';
      for await (const c of { [Symbol.asyncIterator]: () => req[Symbol.asyncIterator]() }) raw += dec.decode(c, { stream: true });
      const body = (raw ? JSON.parse(raw) : {}) as Json;

      if (route === 'open') {
        let s = await ask('status', {}, 3000).catch(() => null);
        if (s?.ok) return send(200, { ok: true, scene: s, how: 'deja' });
        // Blender déjà ouvert avec l'extension BlenderMCP : on s'y branche au lieu d'ouvrir une deuxième fenêtre.
        const code = `CRAFTOS_TOKEN=${JSON.stringify(token())}\nexec(compile(open(${JSON.stringify(bridge())}, encoding="utf-8").read(), "craftos_bridge", "exec"))`;
        const viaMcp = await talk(9876, { type: 'execute_code', params: { code } }, 6000).catch(() => null);
        if (viaMcp?.status === 'success') s = await wait(8);
        if (s?.ok) return send(200, { ok: true, scene: s, how: 'mcp' });
        const bin = findBlender();
        if (!bin) return send(404, { ok: false, error: 'Blender n’est pas dans le dossier Applications.' });
        logPipeline('INGEST', 'info', 'Ouverture de Blender');
        const p = spawn(bin, ['--python', bridge()], {
          detached: true,
          stdio: 'ignore',
          env: { ...process.env, CRAFTOS_BLENDER_TOKEN: token(), CRAFTOS_BLENDER_PORT: String(PORT) },
        });
        p.on('error', () => undefined);
        p.unref();
        s = await wait(90);
        return s?.ok ? send(200, { ok: true, scene: s, how: 'ouvert' }) : send(504, { ok: false, error: 'Blender s’ouvre, mais la liaison ne répond pas encore. Réessaie dans un instant.' });
      }
      if (route === 'claude') {
        const bin = findClaude();
        if (!bin) return send(404, { ok: false, error: 'Claude Code n’est pas installé sur ce Mac.' });
        const jpg = String(body.jpg || '');
        const view = path.join(cache(), 'ia', 'vue.jpg');
        if (jpg) fs.writeFileSync(view, Uint8Array.from(atob(jpg), (c) => c.charCodeAt(0)));
        const text = await runClaude(bin, String(body.system || ''), String(body.prompt || '') + (jpg ? '\n\nLa vue actuelle de la scène est dans vue.jpg : regarde-la avec Read si ça aide.' : ''));
        return send(200, { ok: true, text });
      }
      if (route === 'render') {
        const id = `r${Date.now()}`;
        const w = Math.max(64, Math.min(4096, Number(body.w) || 1920));
        const h = Math.max(64, Math.min(4096, Number(body.h) || 1080));
        const r = await ask('render', { ...body, w, h, dir: path.join(cache(), 'rendus', id) });
        return send(r.ok ? 200 : 500, { ...r, id });
      }
      if (route === 'clean') {
        fs.rmSync(path.join(cache(), 'rendus', path.basename(String(body.id || 'rien'))), { recursive: true, force: true });
        return send(200, { ok: true });
      }
      if (['run', 'view', 'undo', 'render_stop'].includes(route)) {
        const r = await ask(route, body);
        return send(r.ok ? 200 : 422, r);
      }
      return send(404, { ok: false, error: 'inconnu' });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      return send(502, { ok: false, error: /ECONNREFUSED/.test(m) ? 'Blender est fermé.' : m });
    }
  };

  const attach = (server: { middlewares: { use: (fn: never) => void } }): void => {
    server.middlewares.use(handler as never);
  };
  return {
    name: 'craftos-blender',
    configResolved(c) {
      root = c.root;
    },
    configureServer: attach as never,
    configurePreviewServer: attach as never,
  };
}
