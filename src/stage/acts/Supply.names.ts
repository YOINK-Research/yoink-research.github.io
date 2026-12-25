export const FORWARD: string[][] = [['SILICON'], ['FABRICATION'], ['PACKAGING'], ['BOARD', 'ASSEMBLY'], ['ENTERPRISE', 'DEPLOYMENT'], ['DEPRECIATION'], ['DECOMMISSIONING'], ['DISPOSAL']];
export const REVERSE: string[][] = [['YOINK'], ['HARDWARE', 'ANALYSIS'], ['RUNTIME', 'DEVELOPMENT'], ['KERNEL', 'ENGINEERING'], ['UNINTENDED', 'APPLICATIONS']];
export const FORWARD_NAMES = FORWARD.map((w) => w.join(' '));
export const REVERSE_NAMES = REVERSE.map((w) => w.join(' '));
