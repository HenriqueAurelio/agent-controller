import type { AgentProfile } from './profiles';

const RULE = /^\s*[╭┌]?[─━]{8,}/;

/**
 * What is written in the input box of the agent, as drawn on its screen, without the spaces; null
 * when the box is not there: the agent is still opening, or a menu took its place.
 */
export function promptBoxText(profile: AgentProfile, screen: string): string | null {
  if (!profile.promptMarker) return null;
  const lines = screen.split('\n');
  for (let i = lines.length - 1; i > 0; i--) {
    // A menu points at its options with the same mark, but has no rule right above it.
    if (!profile.promptMarker.test(lines[i]!) || !RULE.test(lines[i - 1]!)) continue;
    const end = lines.findIndex((line, at) => at > i && RULE.test(line));
    if (end < 0) continue;
    return lines.slice(i, end).join('').replace(profile.promptMarker, '').replace(/\s+/g, '');
  }
  return null;
}

/** Whether the box holds a text that was pasted: its end, or the note that stands for a long one. */
export function boxHolds(box: string | null, text: string): boolean {
  if (box === null) return false;
  const tail = text.replace(/\s+/g, '').slice(-24);
  return box.includes(tail) || /\[Pastedtext/i.test(box);
}
