import type { Plugin } from 'vite';
import { logPipeline } from './pipelineLogger';
// @ts-expect-error node builtins available in Vite config runtime
import fs from 'node:fs';
// @ts-expect-error node builtins available in Vite config runtime
import path from 'node:path';

/**
 * Catalogue Poly Haven : `/api/polyhaven/*`
 * Les fichiers (licence CC0) sont téléchargés une seule fois puis gardés dans `.craft-cache/polyhaven`.
 * Poly Haven demande à chaque logiciel de s'annoncer avec un nom : POLYHAVEN_APP permet de le changer.
 */
const API = 'https://api.polyhaven.com';
const HOSTS = ['api.polyhaven.com', 'dl.polyhaven.org'];
const AGENT = process.env.POLYHAVEN_APP || 'StudioMontageLocal/1.0 (local video editor)';
const DAY = 86_400_000;
const MAX_MO = 120;

type Req = { url?: string; method?: string };
type Res = { statusCode: number; setHeader(k: string, v: string): void; end(d?: string | Uint8Array): void };
interface FileRef {
  url: string;
  size?: number;
  include?: Record<string, FileRef>;
}
type Tree = Record<string, Record<string, Record<string, FileRef>>> & { tonemapped?: FileRef };
interface Asset {
  name: string;
  type: number;
  category?: string;
  categories?: string[];
  tags?: string[];
  download_count?: number;
  polycount?: number;
  thumbnail_url?: string;
}
interface Gltf {
  buffers?: { uri?: string; byteLength: number }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number }[];
  images?: { uri?: string; mimeType?: string; bufferView?: number }[];
}

async function get(url: string): Promise<Uint8Array> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !HOSTS.includes(u.hostname)) throw new Error('adresse refusée');
  const r = await fetch(u, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`Poly Haven a répondu ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
const text = (b: Uint8Array) => new TextDecoder().decode(b);

/** Réunit le .gltf, sa géométrie et ses images dans un seul fichier .glb. */
async function pack(f: FileRef): Promise<Uint8Array> {
  const inc = f.include || {};
  const names = Object.keys(inc);
  const mo = Math.round(names.reduce((n, k) => n + (inc[k].size || 0), 0) / 1e6);
  if (mo > MAX_MO) throw new Error(`il pèse ${mo} Mo, c’est trop lourd pour rester fluide`);
  const [main, ...parts] = await Promise.all([get(f.url), ...names.map((n) => get(inc[n].url))]);
  const doc = JSON.parse(text(main)) as Gltf;
  const find = (uri: string): Uint8Array => {
    const i = names.indexOf(decodeURIComponent(uri).replace(/^\.\//, ''));
    if (i < 0) throw new Error(`fichier manquant : ${uri}`);
    return parts[i];
  };
  const bin: Uint8Array[] = [];
  let size = 0;
  const push = (b: Uint8Array): number => {
    const at = size;
    const pad = (4 - (b.length % 4)) % 4;
    bin.push(b, new Uint8Array(pad));
    size += b.length + pad;
    return at;
  };
  doc.bufferViews ||= [];
  const starts = (doc.buffers || []).map((b) => push(find(b.uri || '')));
  for (const v of doc.bufferViews) {
    v.byteOffset = (v.byteOffset || 0) + starts[v.buffer];
    v.buffer = 0;
  }
  for (const im of doc.images || []) {
    if (!im.uri) continue;
    const b = find(im.uri);
    im.mimeType = /\.png$/i.test(im.uri) ? 'image/png' : 'image/jpeg';
    im.bufferView = doc.bufferViews.push({ buffer: 0, byteOffset: push(b), byteLength: b.length }) - 1;
    delete im.uri;
  }
  doc.buffers = [{ byteLength: size }];
  let json = new TextEncoder().encode(JSON.stringify(doc));
  if (json.length % 4) {
    const j = new Uint8Array(json.length + 4 - (json.length % 4)).fill(32);
    j.set(json);
    json = j;
  }
  const out = new Uint8Array(28 + json.length + size);
  const dv = new DataView(out.buffer);
  [0x46546c67, 2, out.length, json.length, 0x4e4f534a].forEach((n, i) => dv.setUint32(i * 4, n, true));
  out.set(json, 20);
  dv.setUint32(20 + json.length, size, true);
  dv.setUint32(24 + json.length, 0x004e4942, true);
  let at = 28 + json.length;
  for (const b of bin) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

const pick = (t: Record<string, Record<string, FileRef>> | undefined, res: string[], ext: string[]): FileRef | null => {
  for (const r of [...res, ...Object.keys(t || {})]) for (const e of ext) if (t?.[r]?.[e]) return t[r][e];
  return null;
};

export function polyhavenPlugin(): Plugin {
  let dir = '.';
  const busy = new Map<string, Promise<Uint8Array>>();
  /** Sert le fichier gardé sur le disque, sinon le fabrique une seule fois même si on le demande dix fois. */
  const cached = (name: string, make: () => Promise<Uint8Array>, maxAge = Infinity): Promise<Uint8Array> => {
    const file = path.join(dir, name);
    const old = fs.existsSync(file);
    if (old && Date.now() - fs.statSync(file).mtimeMs < maxAge) return Promise.resolve(fs.readFileSync(file) as Uint8Array);
    const running = busy.get(name);
    if (running) return running;
    const p = make()
      .then((b) => {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(`${file}.tmp`, b);
        fs.renameSync(`${file}.tmp`, file);
        return b;
      })
      .catch((e: Error) => {
        if (old) return fs.readFileSync(file) as Uint8Array;
        throw e;
      })
      .finally(() => busy.delete(name));
    busy.set(name, p);
    return p;
  };
  const tree = async (id: string) => JSON.parse(text(await cached(`${id}.json`, () => get(`${API}/files/${id}`), 30 * DAY))) as Tree;
  const need = (f: FileRef | null | undefined): FileRef => {
    if (!f?.url) throw new Error('ce format n’existe pas pour cet élément');
    return f;
  };

  const handler = async (req: Req, res: Res, next: () => void) => {
    const u = new URL(req.url || '/', 'http://local');
    if (!u.pathname.startsWith('/api/polyhaven/')) return next();
    const send = (code: number, type: string, body: string | Uint8Array, keep = false) => {
      res.statusCode = code;
      res.setHeader('Content-Type', type);
      res.setHeader('Cache-Control', keep ? 'private, max-age=604800' : 'no-store');
      res.end(body);
    };
    try {
      const what = u.pathname.slice('/api/polyhaven/'.length);
      if (what === 'list') {
        const type = u.searchParams.get('type') || '';
        if (!['models', 'textures', 'hdris'].includes(type)) return send(400, 'application/json', '{"error":"type inconnu"}');
        const b = await cached(
          `liste-${type}.json`,
          async () => {
            const all = JSON.parse(text(await get(`${API}/assets?type=${type}`))) as Record<string, Asset>;
            const list = Object.entries(all)
              .filter(([id, a]) => (a.polycount || 0) < 4_000_000 && id !== 'jacaranda_tree') // plusieurs centaines de Mo
              .sort((a, b) => (b[1].download_count || 0) - (a[1].download_count || 0))
              .map(([id, a]) => ({ id, name: a.name, cat: a.category || '', words: [...(a.categories || []), ...(a.tags || [])].join(' '), img: a.thumbnail_url || '' }));
            return new TextEncoder().encode(JSON.stringify(list));
          },
          DAY
        );
        return send(200, 'application/json; charset=utf-8', b);
      }
      const id = u.searchParams.get('id') || '';
      if (!/^[\w-]{1,120}$/.test(id)) return send(400, 'application/json', '{"error":"élément inconnu"}');
      if (what === 'model') {
        const b = await cached(`${id}.glb`, async () => {
          logPipeline('INGEST', 'info', `Poly Haven : modèle ${id}`);
          return pack(need(pick((await tree(id)).gltf, ['1k', '2k'], ['gltf'])));
        });
        return send(200, 'model/gltf-binary', b, true);
      }
      if (what === 'texture') {
        const map = u.searchParams.get('map') || 'couleur';
        const re = { couleur: /^(diffuse|diff|albedo|col)/i, relief: /^nor_gl/i, grain: /^rough/i }[map];
        if (!re) return send(400, 'application/json', '{"error":"image inconnue"}');
        const b = await cached(`${id}-${map}.jpg`, async () => {
          const t = await tree(id);
          const k = Object.keys(t).find((n) => re.test(n));
          return get(need(pick(k ? t[k] : undefined, [map === 'couleur' ? '2k' : '1k'], ['jpg', 'png'])).url);
        });
        return send(200, b[0] === 0x89 ? 'image/png' : 'image/jpeg', b, true);
      }
      if (what === 'hdri') {
        const light = u.searchParams.get('map') === 'lumiere';
        const b = await cached(`${id}${light ? '.hdr' : '-decor.jpg'}`, async () => {
          const t = await tree(id);
          return get(need(light ? pick(t.hdri, ['1k'], ['hdr']) : t.tonemapped).url);
        });
        return send(200, light ? 'application/octet-stream' : 'image/jpeg', b, true);
      }
      return send(404, 'application/json', '{"error":"route inconnue"}');
    } catch (e) {
      const m = (e as Error).message;
      logPipeline('INGEST', 'error', `Poly Haven : ${m}`);
      return send(502, 'application/json; charset=utf-8', JSON.stringify({ error: /fetch failed|timeout|aborted/i.test(m) ? 'Poly Haven ne répond pas. Vérifie ta connexion internet.' : m }));
    }
  };
  const attach = (server: { config: { root: string }; middlewares: { use: (h: never) => void } }): void => {
    dir = path.resolve(server.config.root, '.craft-cache/polyhaven');
    server.middlewares.use(handler as never);
  };
  return { name: 'craftos-polyhaven', configureServer: attach as never, configurePreviewServer: attach as never };
}
