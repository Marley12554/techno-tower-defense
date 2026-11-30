// Silhouette check (the tier-difference gate). Needs the dev server (npm run dev) and Playwright.
//   LIN=inspector EL=15 CUT=0.13 node design/tools/silhouette.cjs
// EL: camera elevation in degrees (15 = profile; 48 = the game camera, which the base dominates).
// CUT: clips everything below this height, so the plinth doesn't swamp the body.
// Reference (round 30): the accepted Sandbox I -> II step changes 0.405 of the upper-body profile.
// Silhouette check: renders each tower in a lineage as a flat mask at the game camera angle and measures
// how much the outline changes from tier to tier (1 - IoU). Holograms, glows and shadows are excluded.
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const L = process.env.LIN || 'inspector', OUT = process.env.OUT || 'sil';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 400, height: 300 } });
  await p.goto(`http://127.0.0.1:5173/design/lab.html?lineage=${L}${process.env.VER ? '&v=' + process.env.VER : ''}`);
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  if (process.env.VER) await p.evaluate((v) => window.__lab.setVersion(v), process.env.VER);
  await p.waitForTimeout(800);
  await p.evaluate(([e, c]) => { window.__EL = e; window.__CUT = c; }, [Number(process.env.EL || 48), Number(process.env.CUT || 0)]);
  const res = await p.evaluate(() => {
    const THREE = window.__lab.three, N = 160;
    const ren = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    ren.setSize(N, N); ren.localClippingEnabled = true; ren.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -(window.__CUT ?? 0))];
    const cam = new THREE.OrthographicCamera(-0.62, 0.62, 0.62, -0.62, 0.01, 20);
    const el = (window.__EL ?? 48) * Math.PI / 180;
    cam.position.set(0, 0.32 + Math.sin(el) * 5, Math.cos(el) * 5); cam.lookAt(0, 0.32, 0);
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const masks = [], names = [];
    for (const s of window.__lab.slots) {
      const root = s.tower.root, parent = root.parent, pos = root.position.clone();
      const scene = new THREE.Scene(); scene.background = new THREE.Color(0);
      scene.add(root); root.position.set(0, 0, 0); root.updateMatrixWorld(true);
      const hidden = [];
      root.traverse((o) => {
        const m = o.material;
        if (o.isSprite || (m && (m.transparent || m.isShaderMaterial || m.blending === THREE.AdditiveBlending))) { if (o.visible) { hidden.push(o); o.visible = false; } }
      });
      scene.overrideMaterial = white;
      ren.render(scene, cam);
      const gl = ren.getContext(), px = new Uint8Array(N * N * 4);
      gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const mask = new Uint8Array(N * N);
      for (let i = 0; i < N * N; i++) mask[i] = px[i * 4] > 127 ? 1 : 0;
      masks.push(Array.from(mask)); names.push(s.name);
      hidden.forEach((o) => (o.visible = true));
      parent.add(root); root.position.copy(pos);
    }
    const area = (m) => m.reduce((a, b) => a + b, 0);
    const height = (m) => { let top = N, bot = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y * N + x]) { top = Math.min(top, y); bot = Math.max(bot, y); } return bot - top; };
    const iou = (a, b) => { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { i += a[k] & b[k]; u += a[k] | b[k]; } return i / u; };
    const rows = names.map((n, i) => ({ name: n, area: area(masks[i]), height: height(masks[i]), changeFromPrev: i ? +(1 - iou(masks[i - 1], masks[i])).toFixed(3) : null }));
    // sheet: masks side by side (flip y)
    const c = document.createElement('canvas'); c.width = N * masks.length; c.height = N;
    const g = c.getContext('2d'), img = g.createImageData(c.width, N);
    masks.forEach((m, k) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = m[(N - 1 - y) * N + x] * 235, o = (y * c.width + k * N + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = v; img.data[o + 3] = 255; } });
    g.putImageData(img, 0, 0);
    return { rows, png: c.toDataURL().split(',')[1] };
  });
  fs.writeFileSync(`${OUT}-${L}.png`, Buffer.from(res.png, 'base64'));
  for (const r of res.rows) console.log(`${r.name.padEnd(28)} area ${String(r.area).padStart(5)}  height ${String(r.height).padStart(3)}  change ${r.changeFromPrev ?? '-'}`);
  await b.close();
})();
