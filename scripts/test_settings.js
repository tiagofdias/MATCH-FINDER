import test from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const frontend = fileURLToPath(new URL('../frontend/', import.meta.url));
const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React.act ? React : require('react-dom/test-utils');
const { buildSync } = require('esbuild');
const compiled = buildSync({
  stdin: {
    contents: `import React from 'react';
      import useSettings from './src/hooks/useSettings';
      import SettingsDialog from './src/components/SettingsDialog';
      import MatchFilters from './src/components/MatchFilters';
      export function Settings() {
        const [settings, update] = useSettings();
        return <SettingsDialog open onClose={() => {}} settings={settings} onChange={update} />;
      }
      export function Filters({ mode = 'matches' } = {}) {
        const [sport, onSport] = React.useState('Futebol');
        const [competition, onCompetition] = React.useState('');
        const [channelMode, onChannelMode] = React.useState('all');
        const [query, onQuery] = React.useState('');
        const [mineOnly, onMineOnly] = React.useState(false);
        return <MatchFilters lang="pt" sports={['Futebol', 'Futsal']} competitions={[{name:'Liga Portugal'}]}
          hasTeams {...{mode, mineOnly, onMineOnly, sport, onSport, competition, onCompetition, channelMode, onChannelMode, query, onQuery}} />;
      }`,
    resolveDir: frontend,
    loader: 'jsx',
  },
  bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false, jsx: 'automatic',
});

test('mobile filters expand, keep selections when closed and reset to football', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://matchfinder.test' });
  const globals = ['window', 'document', 'navigator', 'IS_REACT_ACT_ENVIRONMENT'];
  const previous = globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  for (const key of globals) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key] });
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () => root.render(React.createElement(componentModule.exports.Filters)));
    const toggle = document.querySelector('.mobile-filter-toggle');
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(toggle.textContent, 'Futebol');
    await act(async () => toggle.click());
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    assert.ok(document.getElementById(toggle.getAttribute('aria-controls')));
    const sportSelect = document.querySelector('.mobile-sport-pick select');
    await act(async () => {
      sportSelect.value = 'Futsal';
      sportSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
    await act(async () => document.querySelector('.free-choice input').click());
    assert.equal(toggle.textContent, 'Futsal1');
    await act(async () => document.querySelector('.mobile-filter-done').click());
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    await act(async () => toggle.click());
    assert.equal(sportSelect.value, 'Futsal');
    assert.equal(document.querySelector('.free-choice input').checked, true);
    await act(async () => document.querySelector('.filter-reset').click());
    assert.equal(toggle.textContent, 'Futebol');
    assert.equal(document.querySelector('.free-choice input').checked, false);
    await act(async () => root.render(React.createElement(componentModule.exports.Filters, { mode: 'news' })));
    assert.equal(document.querySelector('.guide-filters').getAttribute('aria-label'), 'Filtrar notícias');
    assert.equal(document.querySelector('.competition-pick'), null);
    assert.equal(document.querySelector('.guide-search .visually-hidden').textContent, 'Pesquisar notícias');
    await act(async () => document.querySelector('.news-team-choice input').click());
    assert.equal(document.querySelector('.mobile-filter-toggle').textContent, 'Futebol1');
    assert.equal(document.querySelector('.mobile-filter-done').textContent, 'Ver notícias');
    await act(async () => document.querySelector('.mobile-filter-done').click());
    assert.equal(document.querySelector('.mobile-filter-toggle').getAttribute('aria-expanded'), 'false');
    await act(async () => document.querySelector('.mobile-filter-toggle').click());
    assert.equal(document.querySelector('.news-team-choice input').checked, true);
    await act(async () => document.querySelector('.filter-reset').click());
    assert.equal(document.querySelector('.news-team-choice input').checked, false);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
const componentModule = new Module(`${frontend}settings-test.cjs`);
componentModule.paths = Module._nodeModulePaths(frontend);
componentModule._compile(compiled.outputFiles[0].text, componentModule.id);

test('text size and language controls update immediately and survive remounting', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://matchfinder.test' });
  const globals = ['window', 'document', 'navigator', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT'];
  const previous = globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  for (const key of globals) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key] });
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  localStorage.setItem('matchfinder_settings_v2', JSON.stringify({ textSize: 'normal', lang: 'pt' }));
  let root = createRoot(document.getElementById('root'));
  const click = async text => {
    const button = [...document.querySelectorAll('button')].find(b => b.textContent === text);
    assert.ok(button, `Missing settings control: ${text}`);
    await act(async () => button.click());
    return button;
  };
  try {
    await act(async () => root.render(React.createElement(componentModule.exports.Settings)));
    assert.equal(document.body.style.overflow, 'hidden');
    assert.equal(document.documentElement.dataset.text, 'normal');
    const large = await click('Grande');
    assert.equal(large.getAttribute('aria-pressed'), 'true');
    assert.equal(document.documentElement.dataset.text, 'large');
    await click('Muito grande');
    assert.equal(document.documentElement.dataset.text, 'xlarge');
    await click('English');
    assert.equal(document.documentElement.lang, 'en');
    assert.equal(document.querySelector('.dialog__title').textContent, 'Settings');
    assert.deepEqual(JSON.parse(localStorage.getItem('matchfinder_settings_v2')), { textSize: 'xlarge', lang: 'en' });
    await act(async () => root.unmount());
    assert.equal(document.body.style.overflow, '');
    root = createRoot(document.getElementById('root'));
    await act(async () => root.render(React.createElement(componentModule.exports.Settings)));
    assert.equal(document.documentElement.dataset.text, 'xlarge');
    assert.equal(document.querySelector('.settings-option[aria-pressed="true"]').textContent, 'Very large');
    await click('Normal');
    assert.equal(document.documentElement.dataset.text, 'normal');
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
