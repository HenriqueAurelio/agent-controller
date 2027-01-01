// Stands in for `claude auth login` and `codex login`: prints what they print, and keeps a login
// (an empty one) in the folder of the account when the code is the right one.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const claude = process.argv[2] === 'auth';
const folder = path.resolve(process.env[claude ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME'] || '/');
// Never the folder of who runs the tests: theirs is not among the temporary ones.
const temporary = (dir) => fs.realpathSync.native(dir).toLowerCase() + path.sep;
if (!fs.existsSync(folder) || !temporary(folder).startsWith(temporary(os.tmpdir()))) {
  process.exit(2);
}
const signIn = () => {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, claude ? '.credentials.json' : 'auth.json'), '{}');
  process.exit(0);
};

if (claude) {
  const url = 'https://claude.ai/oauth/authorize?code=true&state=teste';
  console.log('Opening browser to sign in…');
  process.stdout.write(
    `If the browser didn't open, visit:\x1b[94m\r\n\x1b]8;;${url}\x07${url}\x1b]8;;\x07\x1b[m\r\n`,
  );
  process.stdout.write('Paste code here if prompted > ');
  process.stdin.once('data', (data) => {
    if (String(data).trim() === 'certo#1') signIn();
    console.log("\r\nCouldn't log in: That code wasn't accepted.");
    process.exit(1);
  });
} else if (process.argv.includes('--device-auth')) {
  console.log('1. Open this link\r\n   \x1b[94mhttps://auth.openai.com/codex/device\x1b[m');
  console.log('2. Enter this one-time code\r\n   \x1b[94mAB12-CD345\x1b[m\r\n');
  setTimeout(signIn, Number(process.env.FAKE_LOGIN_MS || 1500));
} else {
  console.log('Starting local login server on http://localhost:1455.');
  console.log('If your browser did not open, navigate to this URL:\r\n');
  console.log('https://auth.openai.com/oauth/authorize?state=teste\r\n');
  setInterval(() => {}, 1000);
}
