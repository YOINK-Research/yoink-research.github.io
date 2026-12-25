import type { ReceiptData } from '../stage/acts/Ledger';

export type Status = 'PLANNED' | 'IN DEVELOPMENT' | 'EXPERIMENTAL' | 'VERIFIED';
export type MaterialId = 'findings' | 'docs' | 'diagram' | 'source' | 'bench' | 'repro';
export interface Shelf { state: 'private' | 'public' | 'none' | 'data'; items?: string[]; url?: string; note?: string; steps?: string[]; title?: string; columns?: string[]; rows?: string[][]; bar?: number }
export interface Diagram { caption: string; nodes: [string, number, number, number, number, string, string, number?][]; edges: [string, string, number?][] }
export interface Entry {
  id: string; slug: string; title: string; status: Status; target: string; obtained: string; abstract: string; findings: string[]; limit: string;
  docs: Shelf; source: Shelf; bench: Shelf; repro: Shelf; diagram: Diagram;
}
export interface Research { asOf: string; notice: string; private: string; statuses: Record<Status, string>; materials: Record<MaterialId, string>; entries: Entry[] }
export interface Product {
  model: string; modelStatus: string; notice: string[];
  parts: Record<string, { name: string; lines: string[]; basis: string }>;
  sticker: { title: string; rows: [string, string][] };
  numbers: { value: string; unit: string }[];
  numbersNote: string[];
}
export interface Site { github: string | null; contact: string | null; pending: string }
export interface Content { site: Site; product: Product; research: Research; receipt: ReceiptData }

const get = async <T,>(p: string): Promise<T> => {
  const r = await fetch(new URL(p, document.baseURI));
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.json();
};

/** Content lives beside the build, not inside it. Swap a file, reload, done. */
export async function loadContent(): Promise<Content> {
  const [site, product, research, receipt] = await Promise.all([
    get<Site>('data/site.json'), get<Product>('data/product.json'), get<Research>('data/research.json'), get<ReceiptData>('data/receipt.json'),
  ]);
  return { site, product, research, receipt };
}
