/** Section length in viewport heights and the beats inside it. */
export const LEDGER = { vh: 4.6, hold: 1.25, arrive: 2.35, leave: 3.45 };

export type ActId = 'manifesto' | 'y1' | 'numbers' | 'ledger' | 'supply' | 'research' | 'ending' | 'coda';
/** Section lengths in viewport heights. The document's own height is the film's running time. */
export const LENGTH: Record<Exclude<ActId, 'research' | 'coda'>, number> = { manifesto: 8.6, y1: 11.5, numbers: 8.8, ledger: LEDGER.vh, supply: 11, ending: 6.6 };
