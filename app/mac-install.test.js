// The Mac installer with made-up macOS tools: a copy of the project's files in a temporary folder, a PATH with stubs only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const installer = 'Install Mail Radar.command';
const skip = process.platform === 'win32';

function setup(t, { folder = 'Mail Radar', language = 'en-US', press = true, server = false } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mail-radar-mac-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const project = path.join(base, folder);
  const dashboard = path.join(project, 'app');
  const bin = path.join(base, 'bin');
  const home = path.join(base, 'home');
  const log = path.join(base, 'log');
  for (const dir of [path.join(dashboard, 'mac'), path.join(dashboard, '.data'), bin, home]) fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(root, '..', installer), path.join(project, installer));
  for (const name of ['build-app.sh', 'MailRadar.applescript']) fs.copyFileSync(path.join(root, 'mac', name), path.join(dashboard, 'mac', name));
  // The usual install places move into the temporary folder, so the Node.js of this computer is not found.
  const findNode = fs.readFileSync(path.join(root, 'mac', 'find-node.sh'), 'utf8').replace(/ (\/usr\/local|\/opt)\//g, ` "${base}"$1/`);
  fs.writeFileSync(path.join(dashboard, 'mac', 'find-node.sh'), findNode);
  fs.writeFileSync(path.join(dashboard, '.env'), 'SECRET=1');
  fs.writeFileSync(path.join(dashboard, '.data', 'settings.json'), '{}');

  for (const name of ['sh', 'sed', 'dirname', 'mktemp', 'mkdir', 'rm', 'touch', 'tr', 'grep', 'cut', 'cat', 'mv']) {
    fs.symlinkSync(['/bin', '/usr/bin'].map(dir => path.join(dir, name)).find(file => fs.existsSync(file)), path.join(bin, name));
  }
  const stub = (file, body) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  };
  const logged = name => `{ printf '%s' ${name}; printf ' <%s>' "$@"; echo; } >> "${log}"`;
  stub(path.join(bin, 'defaults'), `printf '(\\n    "${language}",\\n    "de-DE"\\n)\\n'`);
  stub(path.join(bin, 'osascript'), `${logged('osascript')}\nexit ${press ? 0 : 1}`);
  stub(path.join(bin, 'open'), logged('open'));
  // The server answers until it is told to shut down.
  if (server) fs.writeFileSync(path.join(base, 'running'), '');
  stub(path.join(bin, 'curl'), `${logged('curl')}\n[ -f "${base}/running" ] || { printf 000; exit 7; }\ncase "$*" in *api/shutdown*) rm "${base}/running"; printf 202 ;; *) printf 200 ;; esac`);
  stub(path.join(bin, 'sleep'), ':');
  stub(path.join(bin, 'osacompile'), `[ -d "$(dirname "$2")" ] || exit 1\nmkdir -p "$2/Contents/Resources"\ncat "$3" > "$2/script"`);
  for (const name of ['sips', 'iconutil', 'plutil', 'codesign']) stub(path.join(bin, name), ':');

  const addNode = (dir, version, { npm = true } = {}) => {
    stub(path.join(dir, 'node'), `echo ${version}`);
    if (npm) stub(path.join(dir, 'npm'), ':');
  };
  const run = file => spawnSync(path.join(bin, 'sh'), [file], { env: { PATH: bin, HOME: home }, encoding: 'utf8' });
  return {
    base, project, dashboard, home, bin, addNode,
    app: path.join(home, 'Applications', 'Mail Radar.app'),
    install: () => run(path.join(project, installer)),
    findNode: () => run(path.join(dashboard, 'mac', 'find-node.sh')),
    log: () => fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : ''
  };
}

// Finder does not open a `.command` file without the executable bit, and a ZIP from GitHub keeps the mode from Git.
test('the installer is executable, so a double click can start it', { skip }, () => {
  assert.equal(fs.statSync(path.join(root, '..', installer)).mode & 0o111, 0o111);
});

test('installer builds the app with the Node.js from the usual place and opens it', { skip }, t => {
  const mac = setup(t, { folder: 'R&D "mail" | new' });
  const nodeDir = path.join(mac.base, 'usr/local/bin');
  mac.addNode(nodeDir, '24.1.0');
  for (let i = 0; i < 2; i++) {
    const result = mac.install();
    assert.equal(result.status, 0, result.stderr);
  }
  const script = fs.readFileSync(path.join(mac.app, 'script'), 'utf8');
  assert.ok(script.includes(`property projectDir : "${mac.dashboard.replaceAll('"', '\\"')}"`));
  assert.ok(script.includes(`property nodeDir : "${nodeDir}"`));
  assert.ok(mac.log().includes(`open <${mac.app}>`));
  // The build sets the icon with osascript; any other call would be an error dialog.
  assert.ok(mac.log().includes(`osascript <-l> <JavaScript> <-> <${path.join(mac.dashboard, 'mac', 'dock-icon.png')}> <${mac.app}>`));
  assert.doesNotMatch(mac.log(), /osascript (?!<-l> <JavaScript>)|nodejs\.org/);
  assert.equal(fs.readFileSync(path.join(mac.dashboard, '.env'), 'utf8'), 'SECRET=1');
  assert.equal(fs.readFileSync(path.join(mac.dashboard, '.data', 'settings.json'), 'utf8'), '{}');
});

test('without Node.js the installer opens nodejs.org only when the button is pressed', { skip }, t => {
  for (const press of [true, false]) {
    const mac = setup(t, { press, language: 'fr-CA' });
    assert.equal(mac.install().status, 1);
    assert.match(mac.log(), /Mail Radar a besoin de Node\.js/);
    assert.equal(mac.log().includes('open <https://nodejs.org/>'), press);
    assert.equal(fs.existsSync(mac.app), false);
  }
});

test('an old Node.js is named, in English for a language Mail Radar does not speak', { skip }, t => {
  const mac = setup(t, { language: 'it-IT' });
  mac.addNode(mac.bin, '22.8.0');
  assert.equal(mac.install().status, 1);
  assert.match(mac.log(), /Node\.js on this Mac is too old\..* 22\.8\.0\./);
});

test('Node.js is looked for past an old one and one without npm', { skip }, t => {
  const mac = setup(t);
  assert.equal(mac.findNode().status, 1);
  mac.addNode(mac.bin, '20.11.1');
  mac.addNode(path.join(mac.base, 'usr/local/bin'), '24.0.0', { npm: false });
  const old = mac.findNode();
  assert.deepEqual([old.status, old.stdout], [2, '20.11.1\n']);
  const good = path.join(mac.home, '.nvm/versions/node/v22.9.0/bin');
  mac.addNode(good, '22.9.0');
  assert.deepEqual([mac.findNode().status, mac.findNode().stdout], [0, `${good}\n`]);
});

test('a running server is stopped before the app opens', { skip }, t => {
  const mac = setup(t, { server: true });
  mac.addNode(mac.bin, '22.9.0');
  assert.equal(mac.install().status, 0);
  const log = mac.log();
  assert.ok(log.indexOf('/api/shutdown') > -1 && log.indexOf('/api/shutdown') < log.indexOf('open <'));
});

test('an installer without the project next to it and a failed build say so', { skip }, t => {
  const mac = setup(t, { language: 'ru-RU' });
  mac.addNode(mac.bin, '22.9.0');
  fs.writeFileSync(path.join(mac.bin, 'osacompile'), '#!/bin/sh\nexit 1\n');
  assert.equal(mac.install().status, 1);
  assert.match(mac.log(), /Не удалось собрать приложение/);
  fs.rmSync(mac.dashboard, { recursive: true });
  assert.equal(mac.install().status, 1);
  assert.match(mac.log(), /Рядом с этим файлом нет/);
  assert.doesNotMatch(mac.log(), /^open/m);
});

test('the app speaks about a moved folder in the same languages as the installer', () => {
  const script = fs.readFileSync(path.join(root, 'mac', 'MailRadar.applescript'), 'utf8');
  const shell = fs.readFileSync(path.join(root, '..', installer), 'utf8');
  const languages = [...script.matchAll(/if lang is "(\w+)"/g)].map(match => match[1]);
  assert.deepEqual(languages, ['ru', 'de', 'es', 'fr', 'nl']);
  assert.deepEqual([...shell.matchAll(/^ {2}(\w\w)\)$/gm)].map(match => match[1]), languages);
  for (const name of ['missing', 'old', 'install', 'open_site', 'alone', 'failed', 'building', 'ready']) {
    assert.equal(shell.match(new RegExp(`^ {4}${name}=`, 'gm')).length, 6, name);
  }
});

test('data from the old place of the app moves once and never replaces newer data', { skip }, t => {
  const mac = setup(t);
  mac.addNode(mac.bin, '22.9.0');
  const old = path.join(mac.project, 'outputs', 'mail-dashboard');
  const read = (dir, name) => fs.readFileSync(path.join(dir, name), 'utf8');
  fs.mkdirSync(path.join(old, '.data'), { recursive: true });
  fs.writeFileSync(path.join(old, '.data', 'settings.json'), 'old');
  fs.writeFileSync(path.join(old, '.env'), 'SECRET=old');
  fs.rmSync(path.join(mac.dashboard, '.data'), { recursive: true });
  assert.equal(mac.install().status, 0);
  assert.equal(read(mac.dashboard, '.data/settings.json'), 'old');
  assert.equal(fs.existsSync(path.join(old, '.data')), false);
  assert.equal(read(mac.dashboard, '.env'), 'SECRET=1');
  assert.equal(read(old, '.env'), 'SECRET=old');
});
