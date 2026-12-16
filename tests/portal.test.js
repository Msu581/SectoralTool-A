'use strict';
// The portal links Tool 03 and the link resolves to the new app folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

test('portal has a Tool 03 card wired to apps/wmba-amba/', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
  assert.match(html, /data-tool="wmbaAmba"/);
  assert.match(js, /wmbaAmba:\s*"apps\/wmba-amba\/"/);
  assert.ok(fs.existsSync(path.join(ROOT, 'apps/wmba-amba/index.html')));
  assert.ok(fs.existsSync(path.join(ROOT, 'apps/wmba-amba/core.js')));
});
