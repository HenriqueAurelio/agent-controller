// The sessions on the phone (ADR 0039): what the app serves to a paired device, and the settings.
import type { AccountView, ExhaustedSession } from './accounts';
import type { FileHunks } from './git';
import type { Language } from './i18n';
import type { AgentProfileId, PermissionAsk, SessionStatus } from './session';

/**
 * Where the server listens, and nowhere else: the address in the private network of Tailscale, the
 * one in the local network, or only this computer (for a tunnel of the user's own).
 */
export type RemoteNetwork = 'tailscale' | 'lan' | 'local';
export const REMOTE_NETWORKS: readonly RemoteNetwork[] = ['tailscale', 'lan', 'local'];

export interface RemoteSettings {
  enabled: boolean;
  network: RemoteNetwork;
  port: number;
  /** The address of a tunnel in front of the server (`tailscale serve`), for the code to name. */
  publicUrl: string;
}

export const DEFAULT_REMOTE_SETTINGS: RemoteSettings = {
  enabled: false,
  network: 'tailscale',
  port: 4517,
  publicUrl: '',
};

/** Only the origin of a web address; empty when it is not one. */
export function cleanOrigin(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 300) return '';
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : '';
  } catch {
    return '';
  }
}

export function sanitizeRemoteSettings(value: unknown): RemoteSettings {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<RemoteSettings>;
  const port = Number(v.port);
  return {
    enabled: v.enabled === true,
    network: REMOTE_NETWORKS.includes(v.network as RemoteNetwork)
      ? (v.network as RemoteNetwork)
      : DEFAULT_REMOTE_SETTINGS.network,
    port:
      Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : DEFAULT_REMOTE_SETTINGS.port,
    publicUrl: cleanOrigin(v.publicUrl),
  };
}

export interface RemoteDevice {
  id: string;
  name: string;
  createdAt: number;
  lastSeenAt: number;
}

/** What the settings show of the server. */
export interface RemoteState {
  /** The address in use, once it listens. */
  url: string | null;
  /** Why it does not listen: the network is not there, or the port is taken. */
  problem: 'no-network' | 'port-in-use' | 'failed' | null;
  /** The networks this computer has now. */
  networks: RemoteNetwork[];
  devices: RemoteDevice[];
}

export const EMPTY_REMOTE_STATE: RemoteState = {
  url: null,
  problem: null,
  networks: [],
  devices: [],
};

export interface PairingCode {
  /** The address for the phone to open, with a code good for one use. */
  url: string;
  expiresAt: number;
}

// ---- what the phone gets ------------------------------------------------------------------------

export interface PhoneSession {
  id: string;
  name: string;
  /** The last part of its folder. */
  folder: string;
  profile: AgentProfileId;
  accountId?: string;
  status: SessionStatus;
  running: boolean;
  unread: boolean;
  permission?: PermissionAsk;
  branch?: string;
  /** Texts that wait for the end of the turn. */
  pending: number;
}

export type PhoneAccount = Pick<
  AccountView,
  'id' | 'profile' | 'name' | 'signedIn' | 'limits' | 'hidden'
>;

export interface PhoneState {
  language: Language;
  /** The computer, for who has more than one. */
  computer: string;
  sessions: PhoneSession[];
  accounts: PhoneAccount[];
  exhausted: Record<string, ExhaustedSession>;
  /** Where a new session may be opened: only folders already used or kept as favorites. */
  folders: string[];
  /** The agents installed. */
  agents: AgentProfileId[];
}

export interface ChatMessage {
  /** `tool`: something the agent did, as `Bash: npm test`. */
  from: 'user' | 'agent' | 'tool';
  text: string;
  /** Epoch ms; null when the file does not say. */
  at: number | null;
}

export interface Conversation {
  messages: ChatMessage[];
  /** There is more before what is here. */
  truncated: boolean;
  /** Changes when the conversation does. */
  version: string;
}

export interface PhoneChanges {
  files: FileHunks[];
  truncated: boolean;
  /** The folder is not in a repository, or git is missing. */
  unavailable: boolean;
}

/** The keys a phone may press in the terminal of an agent: its menus need no others. */
export const PHONE_KEYS = {
  enter: '\r',
  escape: '\x1b',
  up: '\x1b[A',
  down: '\x1b[B',
  left: '\x1b[D',
  right: '\x1b[C',
  tab: '\t',
  shiftTab: '\x1b[Z',
  space: ' ',
  interrupt: '\x03',
  '1': '1',
  '2': '2',
  '3': '3',
  '4': '4',
  '5': '5',
  y: 'y',
  n: 'n',
} as const;
export type PhoneKey = keyof typeof PHONE_KEYS;

export const PHONE_TEXT_LIMIT = 50_000;
/** Sent with every request that changes something: another site's page cannot add it. */
export const PHONE_HEADER = 'x-aurelium';
