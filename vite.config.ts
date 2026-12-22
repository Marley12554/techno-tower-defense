import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
/** Which build this is; the game compares it with version.json on the site to know when it's out of date. */
const build = process.env.GITHUB_SHA?.slice(0, 10) ?? String(Date.now());
export default defineConfig(({ command }) => ({
  base: './',
  define: { __BUILD__: JSON.stringify(command === 'build' ? build : 'dev') },
  plugins: [{ name: 'version', apply: 'build', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) }); } }],
  resolve: { alias: { '@engine': fileURLToPath(new URL('./engine/src', import.meta.url)) } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // The design frames ship alongside the game so they can be viewed on a phone: /design/
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        design: fileURLToPath(new URL('./design/index.html', import.meta.url)),
        frames1: fileURLToPath(new URL('./design/frames/index.html', import.meta.url)),
        frames2: fileURLToPath(new URL('./design/frames/v2.html', import.meta.url)),
        frames3: fileURLToPath(new URL('./design/frames/v3-towers.html', import.meta.url)),
        lab: fileURLToPath(new URL('./design/lab.html', import.meta.url)),
        sketches: fileURLToPath(new URL('./design/sketches.html', import.meta.url)),
      },
    },
  },
}));
