/**
 * The design system, as this site reads it. design/tokens.json is a copy of the YOINK Research design system's own
 * tokens.json; no value is decided here.
 *
 *   virtual:design.css   every token as a CSS variable, plus --type-<style> (a font shorthand) and --track-<style>
 *   virtual:design       the colours as hex and as GLSL constants, for the stage
 *   {{name}}             a token inside index.html
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

interface Token { name: string; value: string | Record<string, string> }
interface Style { name: string; family?: string; fontSize: string; lineHeight: number | string; fontWeight: number; letterSpacing?: string }
interface Tokens {
  color: { themes: { id: string }[]; tokens: Token[] };
  type: { families: Record<string, string>; groups: { family: string; styles: Style[] }[] };
}

const FILE = resolve('design/tokens.json');
const SHEET = '/src/style.css';
const PALETTE = ['carbon', 'white', 'graphite', 'silver', 'peacock', 'electric'];

function read() {
  const t = JSON.parse(readFileSync(FILE, 'utf8')) as Tokens;
  const themes = t.color.themes.map((x) => x.id);
  const colours = new Map(t.color.tokens.map((x) => [x.name, x.value]));
  const lengths = Object.entries(t as unknown as Record<string, { tokens?: Token[] }>)
    .filter(([family, v]) => family !== 'color' && Array.isArray(v?.tokens))
    .flatMap(([, v]) => v.tokens!.map((x) => [x.name, String(x.value)] as const));
  const written = (name: string, theme: string): string => {
    const v = colours.get(name);
    if (v === undefined) throw new Error(`design/tokens.json has no colour named "${name}"`);
    return typeof v === 'string' ? v : v[theme] ?? v[themes[0]];
  };
  const hex = (name: string, theme = themes[0]): string => {
    const v = written(name, theme);
    return v.startsWith('{') ? hex(v.slice(1, -1), theme) : v;
  };
  return { t, themes, colours, lengths: new Map(lengths), written, hex };
}

function css(selectors: Record<string, string>) {
  const { t, themes, colours, lengths, written } = read();
  const theme = (id: string) => [...colours.keys()].map((n) => { const v = written(n, id); return `  --${n}: ${v.startsWith('{') ? `var(--${v.slice(1, -1)})` : v};`; });
  const type = t.type.groups.flatMap((g) => g.styles.flatMap((s) => [
    `  --type-${s.name}: ${s.fontWeight} ${lengths.has(`fluid-${s.name}`) ? `var(--fluid-${s.name})` : s.fontSize}/${s.lineHeight} var(--font-${s.family ?? g.family});`,
    `  --track-${s.name}: ${s.letterSpacing ?? 'normal'};`,
  ]));
  return [
    ...themes.map((id, i) => `${[i ? '' : ':root', `[data-theme="${id}"]`, selectors[id] ?? ''].filter(Boolean).join(', ')} {\n${theme(id).join('\n')}\n}`),
    `:root {\n${[...lengths].map(([n, v]) => `  --${n}: ${v};`).join('\n')}\n${Object.entries(t.type.families).map(([k, v]) => `  --font-${k}: ${v};`).join('\n')}\n${type.join('\n')}\n}`,
  ].join('\n');
}

/** sRGB hex as a GLSL constant in linear light, which is what the scenes are lit in. */
function glsl(hex: string) {
  const linear = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return `vec3(${linear.map((c) => c.toFixed(4)).join(', ')})`;
}

/** `selectors` lets a class of the page stand for a theme, next to [data-theme]. */
export function design({ selectors = {} }: { selectors?: Record<string, string> } = {}): Plugin {
  return {
    name: 'yoink-design',
    enforce: 'pre',
    resolveId: (id) => (id === 'virtual:design.css' || id === 'virtual:design' ? `\0${id}` : undefined),
    load(id) {
      if (id !== '\0virtual:design.css' && id !== '\0virtual:design') return;
      this.addWatchFile(FILE);
      if (id.endsWith('.css')) return css(selectors);
      const { hex } = read();
      const pick = (f: (h: string) => string) => JSON.stringify(Object.fromEntries(PALETTE.map((n) => [n, f(hex(n))])));
      return `export const COLOR = ${pick((h) => h)};\nexport const GLSL = ${pick(glsl)};\n`;
    },
    // a token that was renamed or removed stops the build instead of silently dropping a rule
    transform(code, id) {
      if (!id.split('?')[0].endsWith(SHEET)) return;
      const defined = new Set([...`${css(selectors)}${code}`.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
      const lost = [...new Set([...code.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]))].filter((n) => !defined.has(n));
      if (lost.length) this.error(`src/style.css uses ${lost.join(', ')}. design/tokens.json does not define ${lost.length > 1 ? 'them' : 'it'}.`);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const { hex, lengths } = read();
        return html.replace(/(%23)?\{\{([\w-]+)\}\}/g, (_, escaped: string | undefined, n: string) => (lengths.get(n) ?? (escaped ? `%23${hex(n).slice(1)}` : hex(n))));
      },
    },
  };
}
