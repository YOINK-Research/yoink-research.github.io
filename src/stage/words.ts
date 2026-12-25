import raw from './type-data.json';

export interface WordData { x0: number; x1: number; y0: number; y1: number; g: { c: string; x0: number; x1: number; y0: number; y1: number; d: string }[] }
export const WORDS = raw as unknown as Record<string, WordData>;
