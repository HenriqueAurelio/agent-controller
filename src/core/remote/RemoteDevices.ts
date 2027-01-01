import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { RemoteDevice } from '@shared/remote';
import { JsonStore } from '../store/JsonStore';

/** Long enough to find the phone and read the code; short for a code left on the screen. */
export const PAIRING_MS = 5 * 60_000;
/** Wrong codes accepted before the one on the screen stops working. */
const WRONG_LIMIT = 5;
const DEVICES_LIMIT = 20;
const NAME_LIMIT = 60;
/** The last use is written at most this often. */
const SEEN_EVERY_MS = 60_000;

interface Stored {
  version: number;
  devices: Array<RemoteDevice & { hash: string }>;
}

const hashOf = (secret: string) => createHash('sha256').update(secret).digest('hex');
const secret = () => randomBytes(32).toString('base64url');

/**
 * The phones that may use the app. A device gets in once, with a code shown on the computer that
 * is good for one use and a few minutes, and from then on with a token of its own. Only the hash
 * of the token is kept here: the file gives access to nobody.
 */
export class RemoteDevices {
  private readonly store: JsonStore<Stored>;
  private devices: Stored['devices'];
  private code: { hash: string; expiresAt: number; wrong: number } | null = null;

  constructor(
    file: string,
    private readonly now: () => number = Date.now,
  ) {
    this.store = new JsonStore<Stored>({
      file,
      version: 1,
      migrations: {},
      defaults: () => ({ version: 1, devices: [] }),
      validate: (raw) => {
        const list = (raw as Partial<Stored>).devices;
        const valid = (Array.isArray(list) ? list : []).filter(
          (d) =>
            d &&
            typeof d.id === 'string' &&
            typeof d.name === 'string' &&
            /^[0-9a-f]{64}$/.test(String(d.hash)),
        );
        return { version: 1, devices: valid.slice(0, DEVICES_LIMIT) };
      },
    });
    this.devices = this.store.load().devices;
  }

  private save(): void {
    this.store.save({ version: 1, devices: this.devices });
  }

  list(): RemoteDevice[] {
    return this.devices.map(({ id, name, createdAt, lastSeenAt }) => ({
      id,
      name,
      createdAt,
      lastSeenAt,
    }));
  }

  /** A new code; the one before it stops working. */
  createCode(): { code: string; expiresAt: number } {
    const code = secret();
    const expiresAt = this.now() + PAIRING_MS;
    this.code = { hash: hashOf(code), expiresAt, wrong: 0 };
    return { code, expiresAt };
  }

  cancelCode(): void {
    this.code = null;
  }

  /** The token of a new device, for a code still good; null otherwise. */
  pair(code: string, name: string): string | null {
    const open = this.code;
    if (!open || open.expiresAt <= this.now()) return null;
    if (hashOf(code) !== open.hash) {
      if (++open.wrong >= WRONG_LIMIT) this.code = null;
      return null;
    }
    this.code = null;
    const token = secret();
    const at = this.now();
    const device = {
      id: randomUUID(),
      name: name.replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT) || '?',
      createdAt: at,
      lastSeenAt: at,
      hash: hashOf(token),
    };
    this.devices = [...this.devices, device].slice(-DEVICES_LIMIT);
    this.save();
    return token;
  }

  /** The device a token belongs to. */
  find(token: string | undefined): RemoteDevice | null {
    if (!token) return null;
    const hash = hashOf(token);
    const device = this.devices.find((d) => d.hash === hash);
    if (!device) return null;
    if (this.now() - device.lastSeenAt > SEEN_EVERY_MS) {
      device.lastSeenAt = this.now();
      this.save();
    }
    return device;
  }

  revoke(id: string): void {
    this.devices = this.devices.filter((d) => d.id !== id);
    this.save();
  }
}
