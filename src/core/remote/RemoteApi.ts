import path from 'node:path';
import type { AccountsState } from '@shared/accounts';
import type { MultiDiff } from '@shared/git';
import { UserError, type Language } from '@shared/i18n';
import {
  PHONE_KEYS,
  PHONE_TEXT_LIMIT,
  type Conversation,
  type PhoneChanges,
  type PhoneSession,
  type PhoneState,
} from '@shared/remote';
import {
  PERMISSION_CHOICES,
  type AgentProfileId,
  type PermissionChoice,
  type Session,
  type SessionView,
} from '@shared/session';
import { readConversation } from '../agents/conversation';
import type { FirstPrompts } from '../sessions/FirstPrompts';
import type { SessionManager } from '../sessions/SessionManager';
import { HttpError, type RemoteRequest } from './RemoteServer';

export type RemoteSessions = Pick<
  SessionManager,
  | 'list'
  | 'get'
  | 'isRunning'
  | 'start'
  | 'stop'
  | 'sendText'
  | 'input'
  | 'answerPermission'
  | 'screenText'
>;

export interface RemoteApiOptions {
  sessions: RemoteSessions;
  prompts: Pick<FirstPrompts, 'send' | 'isWaiting'>;
  accounts: {
    state(): AccountsState;
    switchTo(sessionId: string, accountId: string): Promise<void>;
  };
  /** The conversation file of a session, when there is one. */
  transcript(session: Session): Promise<string | null>;
  /** The blocks changed in the folder of a session; null outside a repository. */
  changes(session: Session): Promise<MultiDiff | null>;
  create(input: {
    name: string;
    cwd: string;
    profile: AgentProfileId;
    accountId?: string;
  }): Promise<Session>;
  folders(): string[];
  agents(): AgentProfileId[];
  language(): Language;
  computer: string;
}

const baseName = (folder: string) => folder.split(/[\\/]/).filter(Boolean).pop() ?? folder;

const text = (value: unknown, limit: number): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new HttpError(400);
  return value;
};

/** Lines of diff a phone gets at once: past this the browser of a phone stops keeping up. */
const DIFF_LINES = 4000;

/** What a paired phone may see and do. Every argument is checked here: it came from the network. */
export class RemoteApi {
  constructor(private readonly options: RemoteApiOptions) {}

  state(): PhoneState {
    const { options } = this;
    const { accounts, exhausted } = options.accounts.state();
    return {
      language: options.language(),
      computer: options.computer,
      sessions: options.sessions.list().map((s) => this.view(s)),
      // Neither the folder nor the e-mail of an account leaves the computer.
      accounts: accounts.map(({ id, profile, name, signedIn, limits, hidden }) => ({
        id,
        profile,
        name,
        signedIn,
        limits,
        hidden,
      })),
      exhausted,
      folders: options.folders(),
      agents: options.agents(),
    };
  }

  private view(s: SessionView): PhoneSession {
    return {
      id: s.id,
      name: s.name,
      folder: baseName(s.cwd),
      profile: s.profile,
      accountId: s.accountId,
      status: s.status,
      running: s.running,
      unread: s.unread,
      permission: s.permission,
      branch: s.worktree?.branch,
      pending: (s.pendingSends ?? 0) + (this.options.prompts.isWaiting(s.id) ? 1 : 0),
    };
  }

  async handle(request: RemoteRequest): Promise<unknown> {
    const { method, parts, body, query } = request;
    const [area, id, action] = parts;
    if (area === 'state' && method === 'GET') return this.state();
    if (area !== 'sessions' || parts.length > 3) throw new HttpError(404);
    if (id === undefined) {
      if (method !== 'POST') throw new HttpError(405);
      return this.create(body);
    }
    const session = this.options.sessions.get(id);
    if (!session) throw new UserError('error.session.notFound');
    if (method === 'GET') {
      if (action === 'conversation') return this.conversation(session, query.get('version'));
      if (action === 'screen') return { text: await this.options.sessions.screenText(id) };
      if (action === 'changes') return this.changes(session);
      throw new HttpError(404);
    }
    switch (action) {
      case 'text':
        return this.send(id, text(body.text, PHONE_TEXT_LIMIT));
      case 'answer':
        return this.answer(id, body);
      case 'key':
        return this.key(id, body.key);
      case 'start':
        return this.options.sessions.start(id);
      case 'stop':
        return this.options.sessions.stop(id);
      case 'account':
        return this.options.accounts.switchTo(id, text(body.accountId, 64));
      default:
        throw new HttpError(404);
    }
  }

  /** A stopped session starts, with its conversation, and gets the text once it is ready. */
  private send(id: string, value: string): { queued: boolean } {
    const { sessions, prompts } = this.options;
    if (!sessions.isRunning(id)) {
      sessions.start(id);
      prompts.send(id, value);
      return { queued: true };
    }
    return { queued: sessions.sendText(id, value, { submit: true }) === 'queued' };
  }

  private async answer(id: string, body: Record<string, unknown>): Promise<{ outcome: string }> {
    const choice = body.choice as PermissionChoice;
    if (!PERMISSION_CHOICES.includes(choice)) throw new HttpError(400);
    const askId = text(body.askId, 200);
    return { outcome: await this.options.sessions.answerPermission(id, askId, choice) };
  }

  private key(id: string, key: unknown): void {
    if (typeof key !== 'string' || !Object.hasOwn(PHONE_KEYS, key)) throw new HttpError(400);
    // A key never starts an agent by accident.
    if (!this.options.sessions.isRunning(id)) throw new UserError('error.session.notRunning');
    this.options.sessions.input(id, PHONE_KEYS[key as keyof typeof PHONE_KEYS]);
  }

  private async conversation(session: Session, known: string | null): Promise<unknown> {
    const empty: Conversation = { messages: [], truncated: false, version: 'none' };
    const file = await this.options.transcript(session);
    const read = file ? await readConversation(session.profile, file).catch(() => empty) : empty;
    return read.version === known ? { version: known } : read;
  }

  private async changes(session: Session): Promise<PhoneChanges> {
    const diff = await this.options.changes(session);
    if (!diff) return { files: [], truncated: false, unavailable: true };
    let left = DIFF_LINES;
    let cut = false;
    const files = diff.files.map((file) => {
      const hunks = file.hunks.filter((hunk) => {
        left -= hunk.lines.length;
        if (left < 0) cut = true;
        return left >= 0;
      });
      return { ...file, hunks };
    });
    return { files, truncated: diff.truncated || cut, unavailable: false };
  }

  private async create(body: Record<string, unknown>): Promise<{ id: string }> {
    const { options } = this;
    const folder = text(body.folder, 4096);
    // Anywhere else on the disk is only opened from the computer.
    if (!options.folders().includes(folder)) throw new UserError('error.remote.folder');
    const profile = body.profile as AgentProfileId;
    if (!options.agents().includes(profile)) throw new UserError('error.unknownProfile');
    const accountId = body.accountId === undefined ? undefined : text(body.accountId, 64);
    const prompt = body.prompt ? text(body.prompt, PHONE_TEXT_LIMIT) : null;
    const name = body.name ? text(body.name, 200).trim() : baseName(path.resolve(folder));
    const session = await options.create({ name, cwd: folder, profile, accountId });
    options.sessions.start(session.id);
    if (prompt) options.prompts.send(session.id, prompt);
    return { id: session.id };
  }
}
