// agentctl: called by the agents' hooks. Forwards what it received to the app, tagged with the
// session it belongs to.
//
//   agentctl <source> [payload]
//
// The payload comes as the last argument (Codex `notify`) or on stdin (hooks).
// As the status line of Claude Code (`claude-status`) it also runs the user's own status line, in
// its place, with the same input. Apart from that text, it never prints, never fails and never takes long: a closed app means a silent exit 0.
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const HARD_LIMIT_MS = 900;
const STDIN_LIMIT_MS = 400;
const MAX_PAYLOAD = 200 * 1024;

const finish = () => process.exit(0);
process.on('uncaughtException', finish);
process.on('unhandledRejection', finish);

const session = process.env.AGENTCTL_SESSION_ID;
const socketPath = process.env.AGENTCTL_SOCKET;
const [source = 'unknown', ...rest] = process.argv.slice(2);
const STATUS = source === 'claude-status';
const STATUS_LIMIT_MS = 10000;
setTimeout(finish, STATUS ? STATUS_LIMIT_MS : HARD_LIMIT_MS);

/** The status line the user set, looked for where Claude Code would: the folder, then the user. */
function userStatusLine(cwd) {
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const files = [path.join(home, 'settings.json')];
  if (cwd) {
    files.unshift(
      path.join(cwd, '.claude', 'settings.local.json'),
      path.join(cwd, '.claude', 'settings.json'),
    );
  }
  for (const file of files) {
    try {
      const line = JSON.parse(fs.readFileSync(file, 'utf8')).statusLine;
      if (line && typeof line.command === 'string' && line.command.trim()) return line.command;
    } catch {
      // Not there, or not JSON.
    }
  }
  return null;
}

/** Claude Code runs commands through Git Bash on Windows; cmd is what is left without it. */
function shellFor(command) {
  if (process.platform !== 'win32') return ['/bin/sh', ['-c', command], {}];
  const bash = [
    process.env.CLAUDE_CODE_GIT_BASH_PATH,
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'bin', 'bash.exe'),
  ].find((file) => file && fs.existsSync(file));
  if (bash) return [bash, ['-c', command], {}];
  const cmd = process.env.ComSpec || 'cmd.exe';
  return [cmd, ['/d', '/s', '/c', `"${command}"`], { windowsVerbatimArguments: true }];
}

/** The status line has two parts, the text and the app: it ends with the last one. */
let parts = STATUS && session && socketPath ? 2 : 1;
const partDone = () => {
  parts -= 1;
  if (parts <= 0) finish();
};

function runStatusLine(input) {
  let cwd;
  try {
    const data = JSON.parse(input);
    cwd = (data.workspace && data.workspace.project_dir) || data.cwd;
  } catch {
    // The command still gets the text as it came.
  }
  const command = userStatusLine(cwd);
  if (!command) return partDone();
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const [file, args, options] = shellFor(command);
  const child = spawn(file, args, {
    ...options,
    env,
    windowsHide: true,
    stdio: ['pipe', 'inherit', 'ignore'],
  });
  child.on('error', partDone);
  child.on('close', partDone);
  child.stdin.on('error', () => {});
  child.stdin.end(input);
}

function send(text) {
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text.slice(0, MAX_PAYLOAD) };
    }
  }
  const socket = net.connect(socketPath);
  socket.on('error', () => {});
  socket.on('close', partDone);
  socket.on('connect', () => {
    socket.end(JSON.stringify({ v: 1, session, source, payload }) + '\n');
  });
}

if (!STATUS && (!session || !socketPath)) {
  finish();
} else if (rest.length > 0) {
  send(rest[rest.length - 1]);
} else if (process.stdin.isTTY) {
  send('');
} else {
  let input = '';
  let sent = false;
  const flush = () => {
    if (sent) return;
    sent = true;
    if (STATUS) runStatusLine(input);
    if (session && socketPath) send(input);
  };
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    if (input.length < MAX_PAYLOAD) input += chunk;
  });
  process.stdin.on('end', flush);
  process.stdin.on('error', flush);
  setTimeout(flush, STDIN_LIMIT_MS);
}
