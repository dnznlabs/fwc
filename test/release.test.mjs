/* What a release may send. The deploy never changes who owns a contract and never locks one:
   ownership moves by hand after the DAO votes for it (docs/ROADMAP.md, M07), and a locked App
   cannot be fixed. So nothing that sends a transaction for this project may name one of those
   calls, and this file fails when one does. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const under = (dir, re) => readdirSync(join(root, dir)).filter(f => re.test(f)).map(f => join(dir, f));
/* Everything that can send: the release, the forge scripts it and make run, and make's recipes. */
const SENDERS = ['scripts/release.sh', ...under('scripts/forge', /\.sol$/), ...under('mk', /\.mk$/)];

/* Every way Ownable and App have of moving, dropping or freezing: by name, so a call, a selector
   string and a `--sig` all match. `lock` is matched as a call or a signature, since the word alone
   is ordinary prose. */
const FORBIDDEN = [
  /transferOwnership/, /renounceOwnership/, /completeOwnershipHandover/, /requestOwnershipHandover/, /cancelOwnershipHandover/,
  /_setOwner/, /_initializeOwner/,
  /\.lock\s*\(/, /["'`]lock\(\)/, /\block\(\)\s*["'`]/,
];
/* A comment may say what the file does not do. */
const code = (file, text) => text.split('\n')
  .filter(l => !(file.endsWith('.sol') ? /^\s*(\/\/|\/\*|\*)/ : /^\s*#/).test(l)).join('\n');

test('the scan reads the files that send, and would see a forbidden call in each kind', () => {
  assert.ok(SENDERS.includes('scripts/forge/DeployApp.s.sol') && SENDERS.includes('scripts/forge/Chunks.s.sol') && SENDERS.some(f => f.startsWith('mk/')), SENDERS.join(', '));
  for (const [file, line] of [['x.sol', '        app.lock();'], ['x.sol', 'app.transferOwnership(dao);'], ['x.sh', 'cast send "$app" "lock()"'],
    ['x.sh', "cast send $app 'renounceOwnership()'"], ['x.mk', '\tforge script s.sol --sig "lock()"'], ['x.sol', 'app.requestOwnershipHandover();']]) {
    assert.ok(FORBIDDEN.some(re => re.test(code(file, line))), `not caught in ${file}: ${line}`);
  }
  assert.ok(!FORBIDDEN.some(re => re.test(code('x.sh', '# never calls lock() or transferOwnership'))));
});

test('nothing that sends changes an owner or locks a contract', () => {
  for (const file of SENDERS) {
    const text = code(file, readFileSync(join(root, file), 'utf8'));
    for (const re of FORBIDDEN) {
      const m = re.exec(text);
      assert.equal(m, null, `${file} names ${m && m[0]}: a release never changes an owner and never locks a contract`);
    }
  }
});

test('the release sends two things: the creation of App, and its chunks', () => {
  const text = code('scripts/release.sh', readFileSync(join(root, 'scripts/release.sh'), 'utf8'));
  assert.deepEqual([...text.matchAll(/forge script (\S+)/g)].map(m => m[1]), ['scripts/forge/DeployApp.s.sol']);
  assert.deepEqual([...text.matchAll(/\bmake [^\n|]*? (dapp-nodev|chunks|record|attest|dapp)\b/g)].map(m => m[1]), ['dapp', 'record', 'dapp-nodev', 'chunks', 'attest']);
  assert.ok(!/cast send|cast publish|--unlocked|--private-key/.test(text), 'the release sends through forge with the keystore account, and nothing else');
  /* The owner App is created with is the deployer, and it is read back after every send. */
  assert.ok(text.includes('OWNER="$DEPLOYER"') && (text.match(/^hold$/gm) || []).length === 2);
});
