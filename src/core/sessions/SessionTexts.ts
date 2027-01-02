import { UserError } from '@shared/i18n';
import type { SendOutcome, SendTextOptions } from '@shared/prompts';
import { isBusyForText } from '@shared/session';
import { getProfile } from '../agents';
import { oneLine } from './oneLine';
import type { Entry } from './sessionEntry';
import { SUBMIT_DELAY_MS } from './streamFlow';
import { deliverLooking } from './TextDelivery';

export interface SessionTextsHost {
  entry(id: string): Entry | undefined;
  /** Writes to the process of the agent. */
  write(id: string, data: string): void;
  screenText(id: string): Promise<string>;
  changed(): void;
  sent(id: string, text: string): void;
  /** Send a text only when the input box of the agent is seen, and see it leave. */
  looks: boolean;
}

/** The texts the app hands the agents on the user's behalf, and the ones waiting for their turn. */
export class SessionTexts {
  constructor(private readonly host: SessionTextsHost) {}

  /** See `SessionManager.paste`. */
  paste(id: string, text: string): void {
    const runtime = this.host.entry(id)?.runtime;
    if (!runtime?.running) throw new UserError('error.session.notRunning');
    const line = oneLine(text);
    this.host.write(id, `\x1b[200~${line}\x1b[201~`);
    runtime.adapter.onUserInput(line);
  }

  private enter(id: string): void {
    const runtime = this.host.entry(id)?.runtime;
    if (!runtime?.running) return;
    runtime.adapter.onUserInput('\r');
    this.host.write(id, '\r');
  }

  /** See `SessionManager.sendText`. */
  send(id: string, text: string, options: SendTextOptions): SendOutcome {
    const entry = this.host.entry(id);
    if (!entry) throw new UserError('error.session.notFound');
    if (!entry.runtime?.running) throw new UserError('error.session.notRunning');
    this.host.sent(id, text);
    const wait =
      entry.pending.length > 0 || entry.sending || isBusyForText(entry.aggregator.status);
    if (!options.now && wait) {
      entry.pending.push({ text, submit: options.submit });
      this.host.changed();
      return 'queued';
    }
    this.deliver(entry, text, options.submit, options.now);
    return 'sent';
  }

  /** Drops the texts waiting for the end of the turn. */
  cancel(id: string): void {
    const entry = this.host.entry(id);
    if (!entry?.pending.length) return;
    entry.pending = [];
    this.host.changed();
  }

  private deliver(entry: Entry, text: string, submit: boolean, now = false): void {
    const { id } = entry.session;
    if (submit && !now && this.host.looks) {
      void this.deliverLooking(entry, text);
      return;
    }
    this.paste(id, text);
    if (submit) setTimeout(() => this.enter(id), SUBMIT_DELAY_MS);
  }

  /** The text counts as pending until it is seen leaving the input box of the agent. */
  private async deliverLooking(entry: Entry, text: string): Promise<void> {
    const { runtime, session } = entry;
    entry.sending = true;
    this.host.changed();
    const sent = await deliverLooking(
      {
        profile: getProfile(session.profile),
        isRunning: () => entry.runtime === runtime && runtime?.running === true,
        screen: () => this.host.screenText(session.id),
        paste: (line) => this.paste(session.id, line),
        enter: () => this.enter(session.id),
      },
      text,
    ).catch(() => false);
    entry.sending = false;
    // The agent ended first (its account was changed, it was restarted): the next run gets it.
    if (!sent) entry.pending.unshift({ text, submit: true });
    this.release(entry);
    this.host.changed();
  }

  /**
   * The agent is free again: what was waiting goes, up to the first text that is submitted. The
   * ones after it would land in the middle of the turn that one starts.
   */
  release(entry: Entry): void {
    if (!entry.pending.length || entry.sending || !entry.runtime?.running) return;
    if (isBusyForText(entry.aggregator.status)) return;
    while (entry.pending.length) {
      const next = entry.pending.shift()!;
      this.deliver(entry, next.text, next.submit);
      if (next.submit) break;
    }
  }
}
