// What the login of an agent writes in its terminal, read for the few things the app shows.
import type { AgentProfileId } from '@shared/session';

/** Where each provider authorizes an account. A link to anywhere else is never offered. */
const HOSTS: Record<AgentProfileId, readonly string[]> = {
  'claude-code': ['claude.ai', 'claude.com', 'platform.claude.com', 'console.anthropic.com'],
  codex: ['auth.openai.com', 'chatgpt.com'],
};

/* eslint-disable no-control-regex */
/** The text alone: no colors, titles, hyperlinks or moves of the cursor. */
export function plainOutput(raw: string): string {
  return raw
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[\d*C/g, ' ')
    .replace(/\x1b\[\d*(?:;\d*)?H/g, '\n')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '\n');
}
/* eslint-enable no-control-regex */

/** The first link to one of these hosts. Only a whole one counts: output arrives in pieces. */
export function linkTo(hosts: readonly string[], text: string): string | null {
  for (const [, link] of text.matchAll(/(https:\/\/\S+)\s/g)) {
    try {
      const url = new URL(link!);
      if (hosts.includes(url.hostname)) return url.href;
    } catch {
      // Not a link after all.
    }
  }
  return null;
}

/** The page that authorizes. */
export function loginUrl(profile: AgentProfileId, text: string): string | null {
  return linkTo(HOSTS[profile], text);
}

/** The code to type in the page, when the login is by code. */
export function deviceCode(text: string): string | null {
  return /^\s*([A-Z0-9]{4}-[A-Z0-9]{4,6})\s*$/m.exec(text)?.[1] ?? null;
}

/** The last thing said, which is where a program explains why it gave up. */
export function lastWords(text: string): string {
  const lines = text
    .replace(/https?:\/\/\S+/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return (lines.at(-1) ?? '').slice(0, 300);
}
