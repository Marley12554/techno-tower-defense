// Needs the dev server (npm run dev) and Playwright.   LIN=throttler node design/tools/focus.cjs
// Focus check: renders each tier with its own materials and lights (no bloom) at the game camera, and reports
// how high its brightest region sits (mean height of the brightest 4% of pixels, in world units). It should climb.
const { chromium } = require('playwright');
(async () => {
  const L = process.env.LIN || 'throttler';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 400, height: 300 } });
  await p.goto(`http://127.0.0.1:5173/design/lab.html?lineage=${L}`);
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await p.click('#hostiles');
  await p.waitForTimeout(1500);
  const rows = await p.evaluate(() => {
    const THREE = window.__lab.three, N = 200, W = 1.6;
    const ren = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); ren.setSize(N, N);
    const cam = new THREE.OrthographicCamera(-W / 2, W / 2, W / 2, -W / 2, 0.01, 20);
    const el = 48 * Math.PI / 180; cam.position.set(0, 0.45 + Math.sin(el) * 5, Math.cos(el) * 5); cam.lookAt(0, 0.45, 0);
    const out = [];
    for (const s of window.__lab.slots) {
      const root = s.tower.root, parent = root.parent, pos = root.position.clone();
      const scene = new THREE.Scene(); scene.background = new THREE.Color(0);
      scene.add(new THREE.AmbientLight(0xffffff, 0.25)); const dl = new THREE.DirectionalLight(0xffffff, 0.5); dl.position.set(2, 4, 3); scene.add(dl);
      scene.add(root); root.position.set(0, 0, 0); root.updateMatrixWorld(true);
      const hidden = []; root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' && o.position.y < 0.02) { hidden.push(o); o.visible = false; } }); // ground field, pool, shadow
      ren.render(scene, cam);
      const gl = ren.getContext(), px = new Uint8Array(N * N * 4); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const lum = []; for (let i = 0; i < N * N; i++) lum.push([0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2], Math.floor(i / N)]);
      lum.sort((a, b) => b[0] - a[0]);
      const top = lum.slice(0, Math.floor(N * N * 0.04)); const row = top.reduce((a, b) => a + b[1], 0) / top.length;
      // row 0 is the bottom of the image; convert to a rough world height along the screen's up axis
      out.push({ name: s.name, focus: +(((row / N) - 0.5) * W / Math.sin(el) + 0.45).toFixed(3) });
      hidden.forEach((o) => (o.visible = true)); parent.add(root); root.position.copy(pos);
    }
    return out;
  });
  for (const r of rows) console.log(`${r.name.padEnd(28)} focus height ${r.focus}`);
  await b.close();
})();
