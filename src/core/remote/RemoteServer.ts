import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { PHONE_HEADER } from '@shared/remote';
import type { RemoteDevices } from './RemoteDevices';

/** An answer that is not 200, decided by who handles the request. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message = '',
  ) {
    super(message);
  }
}

export interface RemoteRequest {
  method: 'GET' | 'POST';
  /** Of the path, after `/api/`. */
  parts: string[];
  query: URLSearchParams;
  body: Record<string, unknown>;
}

export interface RemoteServerOptions {
  devices: RemoteDevices;
  /** The built interface; only the page of the phone and its assets are served. */
  pageDir: string;
  page: string;
  handle(request: RemoteRequest): Promise<unknown>;
  /** What every connected phone gets first, and again at each `push`. */
  state(): unknown;
  /** Words an error for the phone. */
  describeError(err: unknown): string;
}

const COOKIE = 'aurelium';
const BODY_LIMIT = 256 * 1024;
const YEAR_S = 365 * 24 * 3600;
const PING_MS = 25_000;
const STREAMS_LIMIT = 40;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};

const HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
    "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

interface Events {
  /** A device was paired, or came back. */
  devices: [];
}

/**
 * The server a phone talks to (ADR 0039). It listens on one address only, and everything but the
 * page itself asks for the cookie of a paired device. Who is in can run commands on this computer,
 * as its agents do: there is no lesser level of access to fall back to.
 */
export class RemoteServer extends EventEmitter<Events> {
  private server: http.Server | null = null;
  private readonly streams = new Map<http.ServerResponse, string>();
  private ping: NodeJS.Timeout | null = null;

  constructor(private readonly options: RemoteServerOptions) {
    super();
  }

  async listen(host: string, port: number): Promise<number> {
    await this.close();
    const server = http.createServer((req, res) => {
      this.route(req, res).catch((err: unknown) => this.fail(res, err));
    });
    server.requestTimeout = 30_000;
    server.headersTimeout = 10_000;
    server.maxConnections = 100;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
    server.on('error', () => {});
    this.server = server;
    this.ping = setInterval(() => this.write(': ping\n\n'), PING_MS);
    this.ping.unref();
    return (server.address() as { port: number }).port;
  }

  async close(): Promise<void> {
    if (this.ping) clearInterval(this.ping);
    this.ping = null;
    const server = this.server;
    this.server = null;
    for (const stream of this.streams.keys()) stream.end();
    this.streams.clear();
    if (!server) return;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }

  /** How many phones have the app open. */
  get connected(): number {
    return this.streams.size;
  }

  push(): void {
    if (this.streams.size > 0) this.write(this.stateEvent());
  }

  private stateEvent(): string {
    return `event: state\ndata: ${JSON.stringify(this.options.state())}\n\n`;
  }

  private write(text: string): void {
    for (const stream of this.streams.keys()) stream.write(text);
  }

  /** Ends what a device that is no longer paired has open. */
  drop(deviceId: string): void {
    for (const [stream, id] of this.streams) if (id === deviceId) stream.end();
  }

  private fail(res: http.ServerResponse, err: unknown): void {
    if (res.headersSent) {
      res.end();
      return;
    }
    const status = err instanceof HttpError ? err.status : 400;
    this.json(res, status, {
      error: err instanceof HttpError ? err.message : this.options.describeError(err),
    });
  }

  private json(
    res: http.ServerResponse,
    status: number,
    value: unknown,
    headers: http.OutgoingHttpHeaders = {},
  ): void {
    res.writeHead(status, {
      ...HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    });
    res.end(JSON.stringify(value ?? null));
  }

  private async route(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return this.file(req, res, url.pathname);
    const { method } = req;
    if (method !== 'GET' && method !== 'POST') throw new HttpError(405);
    let body: Record<string, unknown> = {};
    if (method === 'POST') {
      this.sameSite(req);
      body = await readBody(req);
    }
    const parts = url.pathname.slice('/api/'.length).split('/').map(decode);
    if (method === 'POST' && parts[0] === 'pair') return this.pair(req, res, body);

    const device = this.options.devices.find(cookieOf(req));
    if (!device) throw new HttpError(401);
    if (method === 'GET' && parts[0] === 'events') return this.stream(req, res, device.id);
    if (method === 'POST' && parts[0] === 'leave') {
      this.options.devices.revoke(device.id);
      this.drop(device.id);
      this.emit('devices');
      return this.json(res, 200, null, { 'Set-Cookie': cookie(req, '', 0) });
    }
    this.json(
      res,
      200,
      await this.options.handle({ method, parts, query: url.searchParams, body }),
    );
  }

  /** What changes something comes from the page of the app, never from another site's. */
  private sameSite(req: http.IncomingMessage): void {
    const { origin, host } = req.headers;
    const json = (req.headers['content-type'] ?? '').startsWith('application/json');
    if (!json || req.headers[PHONE_HEADER] !== '1') throw new HttpError(403);
    if (origin !== undefined) {
      let from: string;
      try {
        from = new URL(origin).host;
      } catch {
        throw new HttpError(403);
      }
      // A tunnel in front of the server keeps the name the phone used in one of the two.
      const forwarded = req.headers['x-forwarded-host'];
      if (from !== host && from !== forwarded) throw new HttpError(403);
    }
  }

  private pair(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    body: Record<string, unknown>,
  ): void {
    const token = this.options.devices.pair(String(body.code ?? ''), String(body.name ?? ''));
    if (!token) throw new HttpError(403);
    this.emit('devices');
    this.json(res, 200, null, { 'Set-Cookie': cookie(req, token, YEAR_S) });
  }

  private stream(req: http.IncomingMessage, res: http.ServerResponse, deviceId: string): void {
    if (this.streams.size >= STREAMS_LIMIT) throw new HttpError(429);
    res.writeHead(200, {
      ...HEADERS,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    });
    res.on('error', () => {});
    res.write(this.stateEvent());
    this.streams.set(res, deviceId);
    req.on('close', () => this.streams.delete(res));
    res.on('close', () => this.streams.delete(res));
  }

  private async file(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    pathname: string,
  ): Promise<void> {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405);
    // The page, or a file by its plain name: no folder of the address reaches the disk.
    const asset = /^\/(?:assets\/)?([\w.-]+)$/.exec(pathname)?.[1];
    const name =
      pathname === '/'
        ? this.options.page
        : asset && !asset.startsWith('.') && pathname.startsWith('/assets/')
          ? path.join('assets', asset)
          : null;
    const type = name && TYPES[path.extname(name)];
    if (!name || !type) throw new HttpError(404);
    let data: Buffer;
    try {
      data = await fs.promises.readFile(path.join(this.options.pageDir, name));
    } catch {
      throw new HttpError(404);
    }
    res.writeHead(200, {
      ...HEADERS,
      'Content-Type': type,
      // The names of the assets change with their content; the page is always asked for again.
      'Cache-Control': pathname === '/' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  }
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    throw new HttpError(400);
  }
}

function cookieOf(req: http.IncomingMessage): string | undefined {
  for (const item of (req.headers.cookie ?? '').split(';')) {
    const [name, value] = item.trim().split('=');
    if (name === COOKIE) return value;
  }
  return undefined;
}

function cookie(req: http.IncomingMessage, value: string, maxAge: number): string {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`;
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new HttpError(413);
    chunks.push(chunk);
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // Refused below.
  }
  throw new HttpError(400);
}
