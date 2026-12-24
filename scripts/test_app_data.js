import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { APP_DATA, appData } from './export_app_data.js';

test('the Android app has the same translations as the website', () => {
  assert.equal(fs.readFileSync(APP_DATA, 'utf8'), appData(), 'Run: node scripts/export_app_data.js');
});
