import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { polyhavenPlugin } from './server/polyhavenPlugin';
import { mediaAndCvServerPlugin } from './server/mediaApiPlugin';
import { logPipeline } from './server/pipelineLogger';
// @ts-expect-error node builtins available in Vite config runtime
import fs from 'node:fs';
// @ts-expect-error node builtins available in Vite config runtime
import path from 'node:path';
// @ts-expect-error node builtins available in Vite config runtime
import { spawn } from 'node:child_process';

/**
 * 1. Sert `/artcraft-launcher/*` et `/craft-apps/*` directement depuis `public/` sans
 *    injection HTML/JS Vite afin de préserver tous les binaires WebAssembly officiels et leurs hashes SRI.
 * 2. Expose `/api/craft/launch?app=<id>` pour ouvrir instantanément les applications macOS
 *    pré-téléchargées dans `.craft-native-apps/` (comme AniCraft, StencilCraft, LoopCraft, BoxCraft).
 */
function craftSuiteServerPlugin(): Plugin {
  const mimeTypes: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.wasm': 'application/wasm',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.json': 'application/json; charset=utf-8',
    '.toml': 'application/toml; charset=utf-8',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.md': 'text/markdown; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
  };

  let resolvedRoot = '.';
  let resolvedPublicDir = 'public';

  const createMiddleware = () => {
    return (
      req: { url?: string; method?: string },
      res: { setHeader: (k: string, v: string) => void; statusCode: number; end: (b?: unknown) => void },
      next: () => void
    ) => {
      if (!req.url) return next();
      const [cleanUrl, queryString = ''] = req.url.split('?');

      // Endpoint local pour ouvrir instantanément une app native macOS pré-téléchargée (ex: AniCraft.app)
      if (cleanUrl === '/api/craft/launch') {
        const params = new URLSearchParams(queryString);
        const appId = params.get('app') || '';
        const manifestPath = path.resolve(resolvedPublicDir, 'craft-apps/manifest.json');

        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (!fs.existsSync(manifestPath)) {
          res.statusCode = 404;
          res.end(JSON.stringify({ ok: false, error: 'manifest.json introuvable' }));
          return;
        }

        try {
          const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
          const entry = manifest[appId];
          if (!entry) {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false, error: `Outil inconnu: ${appId}` }));
            return;
          }

          if (entry.kind === 'macos' && entry.appPath) {
            const allowedRoot = path.resolve(resolvedRoot, '.craft-native-apps');
            const resolvedApp = path.resolve(entry.appPath);
            if (!resolvedApp.startsWith(allowedRoot) || !fs.existsSync(resolvedApp)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Bundle macOS introuvable' }));
              return;
            }

            const child = spawn('open', [resolvedApp], {
              detached: true,
              stdio: 'ignore',
            });
            child.unref();

            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, kind: 'macos', name: entry.name }));
            return;
          }

          res.statusCode = 200;
          res.end(JSON.stringify({ ok: true, kind: 'web', entry: entry.entry, name: entry.name }));
          return;
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: String(err) }));
          return;
        }
      }

      // Fichiers statiques bruts pour `/artcraft-launcher` et `/craft-apps`
      if (!cleanUrl.startsWith('/artcraft-launcher') && !cleanUrl.startsWith('/craft-apps')) {
        return next();
      }

      let relPath = cleanUrl;
      if (relPath.endsWith('/')) {
        relPath = `${relPath}index.html`;
      } else if (!path.extname(relPath)) {
        const candidateDir = path.resolve(resolvedPublicDir, `.${relPath}`);
        if (fs.existsSync(candidateDir) && fs.statSync(candidateDir).isDirectory()) {
          relPath = `${relPath}/index.html`;
        }
      }

      const resolvedPublicRoot = path.resolve(resolvedPublicDir);
      const filePath = path.resolve(resolvedPublicDir, `.${relPath}`);
      if (!filePath.startsWith(resolvedPublicRoot)) return next();

      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        res.statusCode = 200;
        res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
        res.end(fs.readFileSync(filePath));
        return;
      }

      next();
    };
  };

  return {
    name: 'craft-suite-server',
    configResolved(config) {
      resolvedRoot = config.root;
      resolvedPublicDir = config.publicDir;
    },
    configureServer(server) {
      server.middlewares.use(createMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createMiddleware());
    },
  };
}

/**
 * Proxy serveur local `/api/kie/*` -> `https://api.kie.ai/*`
 * - Injecte `Authorization: Bearer <KIE_API_KEY>` côté serveur (clé jamais exposée dans le bundle client)
 * - Évite tout problème CORS dans le navigateur
 * - Expose `/api/kie/health` pour vérifier l'état de la configuration
 */
function kieApiProxyPlugin(kieApiKey: string): Plugin {
  const KIE_ORIGIN = 'https://api.kie.ai';

  const createMiddleware = () => {
    return async (
      req: {
        url?: string;
        method?: string;
        headers?: Record<string, string | string[] | undefined>;
        [Symbol.asyncIterator]?: () => AsyncIterator<Uint8Array>;
      },
      res: {
        setHeader: (k: string, v: string) => void;
        statusCode: number;
        end: (b?: unknown) => void;
      },
      next: () => void
    ) => {
      if (!req.url || !req.url.startsWith('/api/kie/')) {
        return next();
      }

      if (req.url === '/api/kie/health') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            ok: true,
            configured: Boolean(kieApiKey),
            provider: 'kie.ai',
            models: {
              chat: 'gpt-6-3-astra',
              image: 'nano-banana-3',
            },
          })
        );
        return;
      }

      if (!kieApiKey) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            error: 'KIE_API_KEY manquante dans .env.local',
          })
        );
        return;
      }

      const upstreamPath = req.url.replace(/^\/api\/kie/, '');
      const upstreamUrl = `${KIE_ORIGIN}${upstreamPath}`;
      const method = (req.method || 'GET').toUpperCase();

      try {
        let bodyBuffer: Uint8Array | undefined;
        if (method !== 'GET' && method !== 'HEAD' && req[Symbol.asyncIterator]) {
          const chunks: Uint8Array[] = [];
          for await (const chunk of req as AsyncIterable<Uint8Array>) {
            chunks.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk);
          }
          const totalLen = chunks.reduce((acc, c) => acc + c.byteLength, 0);
          bodyBuffer = new Uint8Array(totalLen);
          let offset = 0;
          for (const c of chunks) {
            bodyBuffer.set(c, offset);
            offset += c.byteLength;
          }
        }

        const headers: Record<string, string> = {
          Authorization: `Bearer ${kieApiKey}`,
          Accept: String(req.headers?.accept || 'application/json'),
        };
        if (req.headers?.['content-type']) {
          headers['Content-Type'] = String(req.headers['content-type']);
        } else if (bodyBuffer && bodyBuffer.byteLength > 0) {
          headers['Content-Type'] = 'application/json';
        }

        const t0 = Date.now();
        if (!upstreamPath.includes('recordInfo')) {
          logPipeline('KIE', 'info', `${method} ${upstreamPath} envoyé...`);
        }

        const upstreamResp = await fetch(upstreamUrl, {
          method,
          headers,
          body: bodyBuffer && bodyBuffer.byteLength > 0 ? (bodyBuffer as unknown as BodyInit) : undefined,
        });

        const contentType = upstreamResp.headers.get('content-type') || 'application/json; charset=utf-8';
        const respArrayBuffer = await upstreamResp.arrayBuffer();
        const dt = ((Date.now() - t0) / 1000).toFixed(1);

        if (upstreamResp.ok) {
          if (!upstreamPath.includes('recordInfo')) {
            logPipeline('KIE', 'ok', `${upstreamPath} -> HTTP ${upstreamResp.status} (${dt}s)`);
          }
        } else {
          const errSnippet = new TextDecoder().decode(respArrayBuffer).slice(0, 140);
          logPipeline('KIE', 'error', `${upstreamPath} -> HTTP ${upstreamResp.status}: ${errSnippet}`);
        }

        res.statusCode = upstreamResp.status;
        res.setHeader('Content-Type', contentType);
        res.end(new Uint8Array(respArrayBuffer));
      } catch (err) {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            error: 'Erreur proxy Kie.ai',
            details: err instanceof Error ? err.message : String(err),
          })
        );
      }
    };
  };

  return {
    name: 'kie-ai-proxy',
    configureServer(server) {
      server.middlewares.use(createMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createMiddleware());
    },
  };
}

export default defineConfig(({ mode }) => {
  // @ts-expect-error process.cwd() available in Vite config runtime
  const env = loadEnv(mode, process.cwd(), '');
  const kieApiKey = env.KIE_API_KEY || '';

  return {
    plugins: [
      kieApiProxyPlugin(kieApiKey),
      mediaAndCvServerPlugin(kieApiKey),
      craftSuiteServerPlugin(),
      polyhavenPlugin(),
      react(),
    ],
    // `/` ouvre le studio fusionné, `/classique.html` garde l'interface d'origine.
    build: { rollupOptions: { input: { index: 'index.html', classique: 'classique.html' } } },
    server: {
      port: 5173,
      host: true,
    },
  };
});
