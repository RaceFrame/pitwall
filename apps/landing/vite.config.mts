import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';

interface PrerenderModule {
  PRERENDER_ROUTES: Array<{ path: string; outputFile: string }>;
  render: (url: string) => { html: string; head: string };
}

/**
 * Static Site Generation (SSG) post-build plugin for the PITWALL marketing site.
 * Compiles `src/entry-server.tsx` in SSR mode and pre-renders every public route
 * (plus `404.html`) into full static HTML with route-specific SEO `<head>` tags.
 */
function prerenderLandingRoutes(rootDir: string, outDir: string): Plugin {
  return {
    name: 'pitwall-landing-prerender',
    apply: 'build',
    async closeBundle() {
      const templatePath = path.join(outDir, 'index.html');
      if (!fs.existsSync(templatePath)) return;

      const template = fs.readFileSync(templatePath, 'utf-8');
      const ssrOutDir = path.resolve(rootDir, '../../node_modules/.vite/apps/landing/ssr');

      await build({
        configFile: false,
        root: rootDir,
        logLevel: 'warn',
        plugins: [react(), nxViteTsPaths()],
        build: {
          ssr: path.resolve(rootDir, 'src/entry-server.tsx'),
          outDir: ssrOutDir,
          emptyOutDir: true,
          rollupOptions: {
            output: {
              format: 'es',
              entryFileNames: 'entry-server.mjs',
            },
          },
        },
      });

      const entryPath = path.join(ssrOutDir, 'entry-server.mjs');
      const mod = (await import(`${pathToFileURL(entryPath).href}?t=${Date.now()}`)) as PrerenderModule;

      const headPattern = /<!--app-head-start-->[\s\S]*?<!--app-head-end-->/;
      for (const route of mod.PRERENDER_ROUTES) {
        const { html, head } = mod.render(route.path);
        const pageHtml = template
          .replace(headPattern, head)
          .replace('<!--app-html-->', html);

        const targetPath = path.join(outDir, route.outputFile);
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, pageHtml, 'utf-8');
      }

      fs.rmSync(ssrOutDir, { recursive: true, force: true });
    },
  };
}

export default defineConfig(() => {
  const rootDir = import.meta.dirname;
  const outDir = path.resolve(rootDir, '../../dist/apps/landing');

  return {
    root: rootDir,
    cacheDir: '../../node_modules/.vite/apps/landing',
    server: {
      port: 4202,
      host: 'localhost',
    },
    preview: {
      port: 4202,
      host: 'localhost',
    },
    plugins: [react(), nxViteTsPaths(), prerenderLandingRoutes(rootDir, outDir)],
    build: {
      outDir: '../../dist/apps/landing',
      emptyOutDir: true,
      reportCompressedSize: true,
      commonjsOptions: {
        transformMixedEsModules: true,
      },
    },
  };
});
