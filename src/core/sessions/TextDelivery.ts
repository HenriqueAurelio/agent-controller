import { boxHolds, promptBoxText } from '../agents/promptBox';
import type { AgentProfile } from '../agents/profiles';
import { oneLine } from './oneLine';
import { SUBMIT_DELAY_MS } from './streamFlow';

/** What the delivery needs of the session, while its agent runs. */
export interface DeliveryTarget {
  profile: AgentProfile;
  isRunning(): boolean;
  screen(): Promise<string>;
  paste(text: string): void;
  enter(): void;
}

export interface DeliveryTimes {
  pollMs: number;
  /** With no input box seen for this long, and no menu, the text goes without looking. */
  boxMs: number;
  /** How long a pasted text may take to show up in the box, and a sent one to leave it. */
  pasteMs: number;
  enterMs: number;
}

export const DELIVERY_TIMES: DeliveryTimes = {
  pollMs: 100,
  boxMs: 20_000,
  pasteMs: 5000,
  enterMs: 2000,
};

const ENTER_TRIES = 3;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Sends a text looking at the screen of the agent, as a person would: waits for the input box,
 * pastes, sees the text in it, presses Enter and sees it leave. What is typed while an agent
 * opens is lost, or stays in the box unsent: measured with Claude Code 2.1.358, whose title says
 * it is ready before it is. Returns false when the agent ended before the text could go.
 */
export async function deliverLooking(
  target: DeliveryTarget,
  text: string,
  times: DeliveryTimes = DELIVERY_TIMES,
): Promise<boolean> {
  const line = oneLine(text);
  const box = async () => promptBoxText(target.profile, await target.screen());
  /** Looks until `done`, for at most `ms`; null when the agent ended. */
  const until = async (done: (found: string | null) => boolean, ms: number) => {
    const deadline = Date.now() + ms;
    for (;;) {
      if (!target.isRunning()) return null;
      if (done(await box())) return true;
      if (Date.now() >= deadline) return false;
      await sleep(times.pollMs);
    }
  };

  for (;;) {
    const ready = await until((found) => found !== null, times.boxMs);
    if (ready === null) return false;
    if (ready) break;
    // A menu (trust this folder?) would take the Enter as its answer: the text waits for the user.
    if (!target.profile.promptMarker?.test(lastMarked(target.profile, await target.screen()))) {
      target.paste(line);
      await sleep(SUBMIT_DELAY_MS);
      if (target.isRunning()) target.enter();
      return true;
    }
  }

  for (let pastes = 0; pastes < 2; pastes++) {
    target.paste(line);
    await sleep(SUBMIT_DELAY_MS);
    const shown = await until((found) => boxHolds(found, line), times.pasteMs);
    if (shown === null) return false;
    if (shown) break;
  }
  for (let tries = 0; tries < ENTER_TRIES; tries++) {
    if (!target.isRunning()) return false;
    target.enter();
    const left = await until((found) => !boxHolds(found, line), times.enterMs);
    if (left !== false) return true;
  }
  return true;
}

/** The last line with the mark of the prompt, box or menu; empty when there is none. */
function lastMarked(profile: AgentProfile, screen: string): string {
  return (
    screen
      .split('\n')
      .reverse()
      .find((line) => profile.promptMarker?.test(line)) ?? ''
  );
}
