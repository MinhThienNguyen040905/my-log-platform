#!/usr/bin/env node
/**
 * Sinh hình linh vật cho mobile từ component web (nguồn duy nhất của hình vẽ và chuyển động).
 *
 *   node scripts/generate-mascots.mjs [thư-mục-mascots-của-web]
 *
 * Mặc định đọc ../my-app-web/features/insights/components/mascots. Với mỗi linh vật, script dịch TSX bằng
 * TypeScript, render tĩnh bằng react-dom/server (mood "normal", không tương tác) rồi ghi markup SVG và CSS
 * vào src/features/mascot/generated.ts. Chạy lại mỗi khi web đổi hình; không sửa file sinh ra bằng tay.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = resolve(process.argv[2] ?? join(appDir, '../my-app-web/features/insights/components/mascots'));
const cacheDir = join(appDir, 'node_modules/.cache/mylog-mascots');
const outFile = join(appDir, 'src/features/mascot/generated.ts');

/** Thư mục web → mã linh vật trong hồ sơ (`mascot`). */
const MASCOTS = { sprout: 'sprout', 'orange-cat': 'cat', 'coffee-cup': 'coffee', 'game-console': 'console' };

const React = await import(pathToFileURL(join(appDir, 'node_modules/react/index.js')).href);
const { renderToStaticMarkup } = await import(pathToFileURL(join(appDir, 'node_modules/react-dom/server.node.js')).href);
mkdirSync(cacheDir, { recursive: true });

const art = {};
for (const [folder, id] of Object.entries(MASCOTS)) {
  const dir = join(sourceDir, folder);
  const files = readdirSync(dir);
  const tsx = files.find((name) => name.endsWith('.tsx'));
  const css = files.find((name) => name.endsWith('.css'));
  if (!tsx || !css) throw new Error(`Thiếu .tsx hoặc .css trong ${dir}`);
  const source = readFileSync(join(dir, tsx), 'utf8').replace(/^import\s+["'][^"']+\.css["'];?\s*$/m, '');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  // Module tạm nằm trong node_modules của mobile để `react` được resolve từ đây.
  const modulePath = join(cacheDir, `${folder}.mjs`);
  writeFileSync(modulePath, outputText);
  const mod = await import(`${pathToFileURL(modulePath).href}?t=${Date.now()}`);
  const Component = mod.default ?? Object.values(mod).find((value) => typeof value === 'function');
  let svg = renderToStaticMarkup(React.createElement(Component, { mood: 'normal', interactive: false, label: '' }));
  // Mobile tự đặt mood và nhãn truy cập trên khung chứa; bỏ các thuộc tính đó khỏi thẻ gốc.
  svg = svg.replace(/^<svg([^>]*)>/, (_, attrs) => `<svg${attrs
    .replace(/\s(data-mood|aria-label|role|style)="[^"]*"/g, '')} aria-hidden="true" focusable="false">`);
  art[id] = { svg, css: readFileSync(join(dir, css), 'utf8') };
  process.stdout.write(`${id}: svg ${svg.length} ký tự, css ${art[id].css.length} ký tự\n`);
}

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, `// File sinh tự động bởi scripts/generate-mascots.mjs từ component web; không sửa bằng tay.
// Nguồn: front-end/my-app-web/features/insights/components/mascots
import type { MascotId } from './mascots';

export const MASCOT_ART: Record<MascotId, { svg: string; css: string }> = ${JSON.stringify(art, null, 2)};
`);
process.stdout.write(`Đã ghi ${outFile}\n`);
