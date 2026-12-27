import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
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

export default defineConfig({
  plugins: [craftSuiteServerPlugin(), react()],
  server: {
    port: 5173,
    host: true,
  },
});
