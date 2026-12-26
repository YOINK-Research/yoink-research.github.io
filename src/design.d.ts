/** Served by scripts/design.ts from design/tokens.json. */
declare module 'virtual:design.css';
declare module 'virtual:design' {
  type Colour = 'carbon' | 'white' | 'graphite' | 'silver' | 'peacock' | 'electric';
  /** Hex, as in the design system. */
  export const COLOR: Record<Colour, string>;
  /** The same colours as `vec3(…)` in linear light. */
  export const GLSL: Record<Colour, string>;
}
