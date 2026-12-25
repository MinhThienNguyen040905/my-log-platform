import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { THEME_COLORS, THEMES, toTheme } from '../src/constants/themes.ts';

const css = readFileSync(new URL('../../my-app-web/app/globals.css', import.meta.url), 'utf8');

/** Biến màu của web trong khối `[data-theme='…']`. */
function webColors(theme) {
  const start = css.indexOf(`[data-theme='${theme}'] {`);
  assert.ok(start >= 0, `web has no ${theme}`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map(([, name, value]) => [name, value.toUpperCase()]));
}

const channel = (value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) =>
  sum + weight * channel(parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16)), 0);
const contrast = (a, b) => { const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };

for (const theme of THEMES) {
  const colors = THEME_COLORS[theme];
  test(`${theme} has the same colours as the web app`, () => {
    const web = webColors(theme);
    assert.deepEqual({
      'color-bg-canvas': colors.canvas, 'color-paper-warm': colors.paper, 'theme-shelf': colors.shelf, 'theme-on-shelf': colors.onShelf,
      'theme-shelf-board': colors.board, 'theme-done': colors.done, 'theme-chart-mood': colors.chartMood, 'theme-chart-stress': colors.chartStress,
      ...Object.fromEntries(colors.notes.map((color, index) => [`theme-note-${index + 1}`, color])),
      ...Object.fromEntries(colors.covers.flatMap((cover, index) => [[`theme-book-${index + 1}`, cover.background], [`theme-on-book-${index + 1}`, cover.text]])),
    }, Object.fromEntries(Object.entries(web).filter(([name]) => !['theme-task-surface', 'theme-table-head', 'theme-day-high', 'theme-day-low'].includes(name))));
  });

  test(`${theme} text and chart lines are readable`, () => {
    const ink = '#111111', secondary = '#4D4D49';
    assert.ok(contrast(colors.shelf, colors.onShelf) >= 4.5);
    for (const cover of colors.covers) assert.ok(contrast(cover.background, cover.text) >= 4.5, cover.background);
    for (const background of [colors.canvas, colors.paper, ...colors.notes]) {
      assert.ok(contrast(background, ink) >= 7 && contrast(background, secondary) >= 4.5, background);
    }
    assert.ok(contrast(colors.done, ink) >= 4.5);
    for (const line of [colors.chartMood, colors.chartStress]) assert.ok(contrast(line, '#FFFFFF') >= 3, line);
  });
}

test('an unknown or missing theme reads as the default', () => {
  assert.equal(toTheme(undefined), 'paper');
  assert.equal(toTheme('neon'), 'paper');
  assert.equal(toTheme('night'), 'night');
});
