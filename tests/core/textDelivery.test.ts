// A text goes to the agent looking at its screen: the input box first, then the text in it, then
// the text gone. The screens are the ones Claude Code 2.1.358 draws.
import { describe, expect, it } from 'vitest';
import { getProfile } from '@core/agents';
import { boxHolds, promptBoxText } from '@core/agents/promptBox';
import { deliverLooking } from '@core/sessions/TextDelivery';

const claude = getProfile('claude-code');
const RULE = '─'.repeat(100);
const box = (text = '', above = '') =>
  `${above}\n${RULE}\n❯ ${text}\n${RULE}\n  ⏵⏵ bypass permissions on (shift+tab to cycle)`;
const TRUST = `${RULE}\n Trust this folder?\n\n ❯ No, exit\n   Yes, I trust this folder\n\n enter to confirm`;
const TIMES = { pollMs: 5, boxMs: 60, pasteMs: 60, enterMs: 40 };

/** An agent whose screen the test changes; what it is sent goes to `log`. */
function agent(screen: string) {
  const a = {
    screen,
    running: true,
    log: [] as string[],
    onPaste: (text: string) => void (a.screen = box(text)),
    onEnter: () => void (a.screen = box('', '❯ enviado')),
  };
  const target = {
    profile: claude,
    isRunning: () => a.running,
    screen: () => Promise.resolve(a.screen),
    paste: (text: string) => {
      a.log.push(text);
      a.onPaste(text);
    },
    enter: () => {
      a.log.push('<enter>');
      a.onEnter();
    },
  };
  return { a, send: (text: string) => deliverLooking(target, text, TIMES) };
}

describe('the input box on the screen', () => {
  it('is told from a menu, and from the messages above it', () => {
    expect(promptBoxText(claude, box())).toBe('');
    expect(promptBoxText(claude, box('olá mundo', '❯ antes\n● resposta'))).toBe('olámundo');
    expect(promptBoxText(claude, TRUST)).toBeNull();
    expect(promptBoxText(claude, '')).toBeNull();
    expect(promptBoxText(getProfile('codex'), box())).toBeNull();
  });

  it('holds a text that wrapped, and a long one that became a note', () => {
    const text = 'uma frase comprida que a caixa quebra em duas linhas';
    expect(
      boxHolds(promptBoxText(claude, box(`${text.slice(0, 30)}\n  ${text.slice(30)}`)), text),
    ).toBe(true);
    expect(boxHolds(promptBoxText(claude, box('[Pasted text #1 +3 lines]')), text)).toBe(true);
    expect(boxHolds(promptBoxText(claude, box()), text)).toBe(false);
  });
});

describe('sending a text', () => {
  it('goes once, with one Enter, to an agent at its prompt', async () => {
    const { a, send } = agent(box());
    expect(await send('oi')).toBe(true);
    expect(a.log).toEqual(['oi', '<enter>']);
  });

  it('waits for the box of an agent still opening', async () => {
    const { a, send } = agent('');
    setTimeout(() => (a.screen = box()), 30);
    expect(await send('oi')).toBe(true);
    expect(a.log).toEqual(['oi', '<enter>']);
  });

  it('presses Enter again while the text stays in the box', async () => {
    const { a, send } = agent(box());
    a.onEnter = () => {
      if (a.log.filter((l) => l === '<enter>').length === 2) a.screen = box();
    };
    expect(await send('oi')).toBe(true);
    expect(a.log).toEqual(['oi', '<enter>', '<enter>']);
  });

  it('pastes again what never showed up', async () => {
    const { a, send } = agent(box());
    a.onPaste = (text) => {
      if (a.log.length === 2) a.screen = box(text);
    };
    expect(await send('oi')).toBe(true);
    expect(a.log).toEqual(['oi', 'oi', '<enter>']);
  });

  it('never answers a menu: the text waits for the user to', async () => {
    const { a, send } = agent(TRUST);
    const sent = send('oi');
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(a.log).toEqual([]);
    a.screen = box();
    expect(await sent).toBe(true);
    expect(a.log).toEqual(['oi', '<enter>']);
  });

  it('goes without looking to a screen it does not know', async () => {
    const { a, send } = agent('outro programa');
    expect(await send('oi')).toBe(true);
    expect(a.log).toEqual(['oi', '<enter>']);
  });

  it('says so when the agent ended before', async () => {
    const { a, send } = agent('');
    setTimeout(() => (a.running = false), 20);
    expect(await send('oi')).toBe(false);
    expect(a.log).toEqual([]);
  });
});
