// What the user asked by voice (ADR 0040). Speech turns into text elsewhere (the system, the
// browser of the phone); here the text turns into a request the app shows before doing it. The
// words of every language of the interface are understood at once: who speaks may mix them.

export type VoiceIntent =
  | { kind: 'send'; sessionId: string; text: string }
  | { kind: 'open'; sessionId: string }
  | { kind: 'allow' | 'deny'; sessionId: string }
  | { kind: 'new'; folder: string; text: string };

export interface VoiceTargets {
  sessions: ReadonlyArray<{ id: string; name: string; asking: boolean }>;
  /** The session in sight: where a text with no address goes. */
  currentId: string | null;
  folders: readonly string[];
}

/**
 * The same text with no accents, capitals or punctuation, each character in the place it had: a
 * position found here is the same position in what was said.
 */
function plain(text: string): string {
  return [...text.normalize('NFC')]
    .map((ch) => {
      const base = ch.normalize('NFD')[0]!.toLowerCase();
      return /[a-z0-9]/.test(base) ? base : ' '.repeat(ch.length);
    })
    .join('');
}

const words = (text: string) => plain(text).replace(/ +/g, ' ').trim();

const ALLOW = /^(permit\w*|autoriz\w*|aprov\w*|aprob\w*|aprueb\w*|allow|approve)\b/;
const DENY = /^(neg\w*|nieg\w*|recus\w*|rechaz\w*|deny|reject)\b/;
const OPEN =
  /^(abr\w*|mostr\w*|muestr\w*|open|show|go to|ir para|vai para|va para|ve a|ir a)( the| a| o| la| el)?( sessao| session| sesion)? /;
const SEND =
  /^(mand\w*|envi\w*|respond\w*|dig\w*|diz\w*|fal\w*|dile|tell|send|reply|answer)( to| para| pra| pro| ao| a| al)?( the| a| o| la| el)?( sessao| session| sesion)? /;
const NEW =
  /^(nova sessao|novo agente|new session|nueva sesion)( em| no| na| in| on| en)?( the| a| o| la| el)? /;
/** What links the session to the message: "manda para Loja **que** rode os testes". */
const LINK = /^( |que |to |dizendo |saying |diciendo )+/;

/** Which of the names starts at this position, the longest one first. */
function nameAt<T>(
  said: string,
  from: number,
  items: readonly T[],
  nameOf: (item: T) => string,
): { item: T; end: number } | null {
  const sorted = [...items].sort((a, b) => nameOf(b).length - nameOf(a).length);
  for (const item of sorted) {
    const parts = words(nameOf(item)).split(' ').filter(Boolean);
    if (parts.length === 0) continue;
    const match = new RegExp(`^ *${parts.join(' +')}(?= |$)`).exec(said.slice(from));
    if (match) return { item, end: from + match[0].length };
  }
  return null;
}

const baseName = (folder: string) => folder.split(/[\\/]/).filter(Boolean).pop() ?? folder;

/** Null when nothing can be done with it: no words, or no session to send them to. */
export function voiceIntent(text: string, targets: VoiceTargets): VoiceIntent | null {
  const spoken = text.normalize('NFC').trim();
  const said = plain(spoken);
  const rest = (from: number) =>
    spoken.slice(from + (LINK.exec(said.slice(from))?.[0].length ?? 0)).replace(/^[\s,:;.]+/, '');
  const { sessions, currentId } = targets;

  for (const [kind, pattern] of [
    ['allow', ALLOW],
    ['deny', DENY],
  ] as const) {
    const match = pattern.exec(said);
    if (!match) continue;
    const asking = sessions.filter((s) => s.asking);
    const after = said.slice(match[0].length).trim();
    const named = asking.find((s) => ` ${after} `.includes(` ${words(s.name)} `));
    // With no name it must be the whole phrase: "negar o acesso do usuário" is a text to send.
    const only =
      after === '' &&
      (asking.find((s) => s.id === currentId) ?? (asking.length === 1 ? asking[0] : undefined));
    const session = named ?? only;
    if (session) return { kind, sessionId: session.id };
  }

  const open = OPEN.exec(said);
  if (open) {
    const found = nameAt(said, open[0].length, sessions, (s) => s.name);
    if (found && said.slice(found.end).trim() === '') {
      return { kind: 'open', sessionId: found.item.id };
    }
  }
  const fresh = NEW.exec(said);
  if (fresh) {
    const found = nameAt(said, fresh[0].length, targets.folders, baseName);
    if (found) return { kind: 'new', folder: found.item, text: rest(found.end) };
  }
  const send = SEND.exec(said);
  if (send) {
    const found = nameAt(said, send[0].length, sessions, (s) => s.name);
    const message = found && rest(found.end);
    if (message) return { kind: 'send', sessionId: found.item.id, text: message };
  }
  return spoken && currentId ? { kind: 'send', sessionId: currentId, text: spoken } : null;
}
