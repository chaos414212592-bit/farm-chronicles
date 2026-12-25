import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const css = fs.readFileSync(path.join(rootDir, 'src/styles/main.css'), 'utf8');

const moduleOrder = [
  'src/data/solarTerms.js',
  'src/data/crops.js',
  'src/data/tech.js',
  'src/data/events.js',
  'src/data/initialState.js',
  'src/engine/simulation.js',
  'src/engine3d/renderer3d.js',
  'src/engine3d/villageModels.js',
  'src/ui/app.js'
];

function stripModuleSyntax(code) {
  return code
    .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, '');
}

const bundledJs = moduleOrder
  .map((rel) => {
    const raw = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    return `// ===== ${rel} =====\n${stripModuleSyntax(raw)}`;
  })
  .join('\n\n');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>青禾村编年史 3D · 第一阶段：生产队长（1965–1978）</title>
  <meta name="description" content="Farm Chronicles 3D（青禾村编年史）：WebGL 低多边形 3D 建模中国乡村微缩沙盘。" />
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23b53429'/%3E%3Ctext x='16' y='22' text-anchor='middle' font-size='18' fill='%23faf4e6' font-family='serif' font-weight='bold'%3E禾%3C/text%3E%3C/svg%3E" />
  <style>
${css}
  </style>
</head>
<body>
  <div id="stage-root" class="stage-root">
    <canvas id="canvas3d" class="canvas3d"></canvas>
    <div id="world-labels" class="world-labels"></div>
    <div id="hud-root" class="hud-root"></div>
  </div>
  <script>
(() => {
'use strict';
${bundledJs}
})();
  </script>
</body>
</html>
`;

const distDir = path.join(rootDir, 'dist');
fs.mkdirSync(distDir, { recursive: true });
const outFile = path.join(distDir, 'farm-chronicles-stage1.html');
fs.writeFileSync(outFile, html, 'utf8');
console.log(`Built 3D standalone bundle: ${outFile} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
