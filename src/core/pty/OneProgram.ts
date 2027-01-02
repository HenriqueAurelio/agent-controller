import { EventEmitter } from 'node:events';
import { PtyManager } from './PtyManager';

export interface ProgramCommand {
  file: string;
  args: string[];
  env?: Record<string, string>;
}

const ID = 'program';
/** So that no link is broken in two lines. */
const COLS = 4000;
const OUTPUT_LIMIT = 64_000;

/**
 * A program of someone else run behind a window of the app, one at a time: a login, an installer.
 * In a terminal, because that is where they say what they need.
 */
export class OneProgram extends EventEmitter<{ output: [output: string] }> {
  private readonly pty = new PtyManager();
  /** What the program in course, or the last one, has written. */
  output = '';

  constructor(private readonly cwd: string) {
    super();
    this.pty.on('data', (_id, chunk) => {
      // The terminal of Windows asks what it talks to, and holds the output back until it knows.
      if (chunk.includes('\x1b[c')) this.write('\x1b[?62c');
      this.output = (this.output + chunk).slice(-OUTPUT_LIMIT);
      this.emit('output', this.output);
    });
  }

  /** Resolves with the exit code. Past the time, the program is ended. */
  run(command: ProgramCommand, timeoutMs: number): Promise<number> {
    this.output = '';
    return new Promise((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined = undefined;
      const onExit = (_id: string, exit: { exitCode: number }) => {
        clearTimeout(timer);
        this.pty.off('exit', onExit);
        resolve(exit.exitCode);
      };
      this.pty.on('exit', onExit);
      try {
        this.pty.create({ id: ID, ...command, cwd: this.cwd, cols: COLS, rows: 40 });
        timer = setTimeout(() => void this.end(), timeoutMs);
      } catch (err) {
        this.pty.off('exit', onExit);
        reject(err as Error);
      }
    });
  }

  write(data: string): void {
    this.pty.write(ID, data);
  }

  async end(): Promise<void> {
    if (this.pty.has(ID)) await this.pty.kill(ID, { graceMs: 0 });
  }
}
