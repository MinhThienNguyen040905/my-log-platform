#!/usr/bin/env node
/**
 * Sinh bộ tổng hợp "âm thanh dịu" cho mobile từ code Web Audio của web (nguồn duy nhất của âm thanh).
 *
 *   node scripts/generate-ambient.mjs [thư-mục-ambient-của-web]
 *
 * Mặc định đọc ../my-app-web/features/journal/utils/ambient. Script dịch các file TS sang JS, bỏ
 * import/export, ghép thành một script tự chạy gắn `window.mylogAmbient`, rồi ghi vào
 * src/features/calming/ambient-script.ts. Chạy lại khi web đổi âm thanh; không sửa file sinh ra bằng tay.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = resolve(process.argv[2] ?? join(appDir, '../my-app-web/features/journal/utils/ambient'));
const outFile = join(appDir, 'src/features/calming/ambient-script.ts');
// Thứ tự phụ thuộc: khối âm thanh → các bài → danh mục bài → engine.
const FILES = ['audio-blocks.ts', 'tracks.ts', 'ambient-tracks.ts', 'ambient-engine.ts'];

const parts = FILES.map((name) => {
  const { outputText } = ts.transpileModule(readFileSync(join(sourceDir, name), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, removeComments: true },
  });
  return `// ${name}\n${outputText
    .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^export\s+(?=(const|function|class|let|type)\b)/gm, '')
    .replace(/^export\s*\{\s*\};?\s*$/gm, '')}`;
});

const script = `(function () {
${parts.join('\n')}
var engine = new AmbientEngine();
window.mylogAmbient = {
  play: function (id) { return engine.play(trackById(id)); },
  pause: function () { engine.pause(); },
  resume: function () { engine.resume(); },
  setVolume: function (volume) { engine.setVolume(volume, false); },
  stop: function () { return engine.fadeOutAndClose(0.6); }
};
})();`;

// Danh mục bài cho giao diện (id, tên, mô tả) đọc từ ambient-tracks.ts.
const catalog = [...readFileSync(join(sourceDir, 'ambient-tracks.ts'), 'utf8')
  .matchAll(/\{\s*id:\s*'([^']+)',\s*title:\s*'([^']+)',\s*description:\s*'([^']+)'/g)]
  .map(([, id, title, description]) => ({ id, title, description }));
if (!catalog.length) throw new Error('Không đọc được danh mục bài trong ambient-tracks.ts');

writeFileSync(outFile, `// File sinh tự động bởi scripts/generate-ambient.mjs từ code Web Audio của web; không sửa bằng tay.
// Nguồn: front-end/my-app-web/features/journal/utils/ambient

export type AmbientTrackInfo = { id: string; title: string; description: string };
export const AMBIENT_TRACKS: AmbientTrackInfo[] = ${JSON.stringify(catalog, null, 2)};

/** Script tự chạy: tạo \`window.mylogAmbient\` với play(id) / pause() / resume() / setVolume(v) / stop(). */
export const AMBIENT_SCRIPT = ${JSON.stringify(script)};
`);
process.stdout.write(`${catalog.length} bài, script ${script.length} ký tự → ${outFile}\n`);
