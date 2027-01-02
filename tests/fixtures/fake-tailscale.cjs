// Stands in for `tailscale`, and for what installs it. The state of its "service" is a file, in
// the folder of FAKE_TAILSCALE. The link of `login` is written as the real one writes it
// (tailscale 1.106.6), on the error output.
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(process.env.FAKE_TAILSCALE || __dirname, 'tailscale-state');
const read = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : 'NeedsLogin');

const verb = process.argv[2];
if (verb === 'status') {
  console.log(JSON.stringify({ BackendState: read(), AuthURL: '' }));
} else if (verb === 'install') {
  if (process.argv[3] === 'refuse') {
    console.log('O instalador foi cancelado.');
    process.exit(1);
  }
  fs.writeFileSync(file, 'NeedsLogin');
} else if (verb === 'up') {
  fs.writeFileSync(file, 'Running');
} else if (verb === 'login') {
  process.stderr.write(
    '\nTo authenticate, visit:\n\n\thttps://login.tailscale.com/a/0123456789abcdef\n\n',
  );
  // Somebody signs in on the page.
  setInterval(() => read() === 'Running' && process.exit(0), 50);
} else {
  process.exit(2);
}
