import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const run = (...args) => spawnSync(process.execPath, [here('../bin/throwshade.js'), ...args], { encoding: 'utf8' });
const lg = here('./fixtures/tailwind-lg.png');

test('prints CSS and the name', () => {
  const r = run(lg);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /That's Tailwind CSS shadow-lg/);
  assert.match(r.stdout, /0 10px 15px -3px rgba\(0, 0, 0, \.1\)/);
});

test('--json is valid and has the parts agents need', () => {
  const r = run(lg, '--json', '--at', '150,150', '--format', 'tailwind');
  const j = JSON.parse(r.stdout);
  assert.equal(j.boxes[0].match.name, 'shadow-lg');
  assert.equal(j.boxes[0].code, 'rounded-lg shadow-lg');
  assert.equal(j.boxes[0].confidence, 'high');
});

test('--box takes a rough rectangle', () => {
  assert.match(run(lg, '--box', '72,58,176,124').stdout, /180 × 120px box at 70,60/);
});

test('--preview writes a picture', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'throwshade-')), 'out.png');
  assert.equal(run(lg, '--preview', file).status, 0);
  assert.ok(existsSync(file));
});

test('exit codes and errors are clear', () => {
  assert.equal(run(here('./fixtures/none.png')).status, 1);
  for (const [args, message] of [
    [['missing.png'], /no file called missing\.png/],
    [[here('./fixtures')], /is a folder/],
    [[here('./fixtures/fixtures.json')], /not a PNG or JPEG/],
    [[lg, '--at', '5'], /needs 2 numbers/],
    [[lg, '--at', '9999,10'], /outside the picture/],
    [[lg, '--at', '3,3'], /no box found/],
    [[lg, '--box', '300,200,90,90'], /does not fit/],
    [[lg, '--format', 'cobol'], /unknown format/],
    [[lg, '--nope'], /--help/],
  ]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, message);
  }
  assert.equal(run('--version').stdout.trim(), '1.0.0');
});
