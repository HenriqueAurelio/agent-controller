// The block elements (▛ ▜ ▘…) come from a small font of the app: few fonts have them all, and the
// agents draw with them. It covers nothing else, so the font the user chose keeps the text.
const BLOCKS = '"Aurelium Blocks"';

export const terminalFont = (chosen: string) => `${BLOCKS}, ${chosen}`;

/** Before the first terminal: xterm measures a character once, and keeps what it measured. */
export const loadTerminalFont = () => document.fonts.load(`16px ${BLOCKS}`, '▛').catch(() => []);
