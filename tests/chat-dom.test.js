/**
 * tests/chat-dom.test.js
 *
 * The v1 bug escaped because `initBrowser` NEVER ran in any test:
 * in Node `document` is undefined, so chat.js skipped the whole
 * DOM controller — and in the browser it threw `root is not
 * defined` on the first line, so there was no greeting, no
 * listeners, and every Send did a native submit that reloaded
 * the page.
 *
 * This file executes the real browser scripts in a `vm` context
 * (no new dependencies, no jsdom) with a hand-made minimal DOM
 * stub, and verifies the controller actually starts: the greeting
 * appears, submit never reloads the page, chips and service cards
 * send messages, and the ES | EN toggle rewrites the texts.
 *
 * Run: node --test tests/chat-dom.test.js
 */

'use strict';

var test = require('node:test').test;
var describe = require('node:test').describe;
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');

// ── Minimal DOM stub ─────────────────────────────────────────

function makeEl(tag) {
  var el = {
    tagName: (tag || 'div').toUpperCase(),
    children: [],
    listeners: {},
    _attrs: {},
    _text: '',
    _html: '',
    value: '',
    placeholder: '',
    className: '',
    style: {},
    scrollTop: 0,
    scrollHeight: 0,
    parentNode: null,
    _button: null,
    classList: {
      _s: {},
      add: function (c) { this._s[c] = true; },
      remove: function (c) { delete this._s[c]; },
      contains: function (c) { return !!this._s[c]; },
    },
    appendChild: function (c) { this.children.push(c); c.parentNode = this; return c; },
    addEventListener: function (t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    removeEventListener: function () {},
    setAttribute: function (k, v) { this._attrs[k] = String(v); },
    getAttribute: function (k) { return this._attrs[k]; },
    querySelector: function (sel) {
      if (sel && sel.indexOf('button') !== -1) return this._button;
      return null;
    },
    querySelectorAll: function () { return []; },
    closest: function () { return this; },
    focus: function () {},
    blur: function () {},
    remove: function () {},
  };
  Object.defineProperty(el, 'textContent', {
    get: function () { return this._text; },
    set: function (v) { this._text = String(v); },
  });
  Object.defineProperty(el, 'innerHTML', {
    get: function () { return this._html; },
    set: function (v) {
      this._html = String(v);
      this.children = [];
      this._button = null;
      if (v.indexOf('<button') !== -1) {
        var b = makeEl('button');
        this._button = b;
        this.children.push(b);
      } else if (v.trim() !== '') {
        this.children.push(makeEl('div'));
      }
    },
  });
  Object.defineProperty(el, 'firstChild', {
    get: function () { return this.children[0] || null; },
  });
  return el;
}

function flush() {
  return new Promise(function (resolve) {
    setImmediate(function () { setImmediate(resolve); });
  });
}

function loadDemo() {
  var sandbox = {
    console: console,
    location: { hostname: 'localhost' },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;

  var fetchCalls = [];
  sandbox.fetch = function (url, opts) {
    fetchCalls.push({ url: url, body: opts && opts.body ? opts.body : '' });
    return Promise.resolve({
      ok: true,
      json: function () {
        return Promise.resolve({
          text: 'Respuesta simulada de la recepcionista.',
          reply: 'Respuesta simulada de la recepcionista.',
          card: null,
          intent: 'other',
        });
      },
    });
  };

  // Document stub with every element initBrowser looks up.
  var doc = {
    readyState: 'complete',
    title: '',
    documentElement: makeEl('html'),
    _byId: {},
    _i18nEls: [],
    _langBtns: [],
    getElementById: function (id) { return this._byId[id] || null; },
    createElement: function (tag) { return makeEl(tag); },
    querySelectorAll: function (sel) {
      if (sel === '[data-i18n]') return this._i18nEls;
      if (sel === '[data-lang]') return this._langBtns;
      return [];
    },
    addEventListener: function () {},
    body: makeEl('body'),
  };
  [
    'chat-live-badge', 'chat-status', 'chat-messages', 'chat-form',
    'chat-input', 'chat-chips', 'services-grid', 'header-hours',
    'info-hours', 'info-insurance',
  ].forEach(function (id) { doc._byId[id] = makeEl('div'); });
  // The form's submit button (setLang looks it up).
  doc._byId['chat-form']._button = makeEl('button');
  doc._byId['chat-form']._button.setAttribute('type', 'submit');

  // A few data-i18n elements (hero title, chat name, footer).
  ['heroTitle', 'chatName', 'footerFine'].forEach(function (key) {
    var el = makeEl('span');
    el.setAttribute('data-i18n', key);
    doc._i18nEls.push(el);
  });
  // Language toggle buttons (top bar + chat header).
  ['es', 'en'].forEach(function (l) {
    var btn = makeEl('button');
    btn.setAttribute('data-lang', l);
    doc._langBtns.push(btn);
  });

  sandbox.document = doc;
  vm.createContext(sandbox);

  var base = path.join(__dirname, '..', 'public', 'js');
  ['catalog.js', 'booking.js', 'agent.js', 'chat.js'].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(base, f), 'utf8'), sandbox, { filename: f });
  });

  return { sandbox: sandbox, doc: doc, fetchCalls: fetchCalls };
}

describe('initBrowser (real browser code, stub DOM)', function () {
  test('starts: greeting in Spanish, 8 service cards, chips wired', function () {
    var env = loadDemo();
    var doc = env.doc;
    var messages = doc._byId['chat-messages'];
    assert.ok(messages.children.length >= 1, 'greeting expected');
    assert.ok(messages.children[0].textContent.indexOf('Sofía') !== -1, messages.children[0].textContent);
    assert.equal(doc._byId['services-grid'].children.length, 8, '8 service cards expected');
    assert.ok(doc._byId['services-grid'].children[0]._html.indexOf('Limpieza') !== -1);
    assert.equal(doc._byId['chat-chips'].children.length, 4, '4 chips expected');
    assert.ok(doc._byId['chat-chips'].children[0].textContent.indexOf('limpieza') !== -1);
    assert.equal(doc.title, 'Bright Smile Dental — Miami | Reserva en segundos');
  });

  test('submit never reloads the page and sends lang es', async function () {
    var env = loadDemo();
    var doc = env.doc;
    var form = doc._byId['chat-form'];
    var input = doc._byId['chat-input'];
    var messages = doc._byId['chat-messages'];

    assert.equal((form.listeners.submit || []).length, 1, 'one submit listener expected');
    input.value = '¿Cuál es el horario?';
    var prevented = false;
    form.listeners.submit[0]({ preventDefault: function () { prevented = true; } });
    assert.equal(prevented, true, 'submit must preventDefault');
    assert.equal(input.value, '', 'input is cleared after send');
    await flush();
    assert.equal(env.fetchCalls.length, 1, 'one fetch expected');
    assert.ok(env.fetchCalls[0].url.indexOf('/api/chat') !== -1);
    assert.ok(env.fetchCalls[0].body.indexOf('"lang":"es"') !== -1, env.fetchCalls[0].body);
    assert.ok(env.fetchCalls[0].body.indexOf('horario') !== -1);
    var texts = messages.children.map(function (c) { return c.textContent; }).join(' ');
    assert.ok(texts.indexOf('¿Cuál es el horario?') !== -1, 'user message shown');
    assert.ok(texts.indexOf('Respuesta simulada') !== -1, 'bot reply shown');
  });

  test('chip click sends its question', async function () {
    var env = loadDemo();
    var doc = env.doc;
    var chips = doc._byId['chat-chips'];
    var chip = chips.children[0];
    assert.equal((chips.listeners.click || []).length, 1, 'one delegated chip listener expected');
    chips.listeners.click[0]({ target: chip, currentTarget: chips });
    await flush();
    assert.equal(env.fetchCalls.length, 1);
    assert.ok(env.fetchCalls[0].body.indexOf('limpieza') !== -1, env.fetchCalls[0].body);
  });

  test('service card click starts booking that service', async function () {
    var env = loadDemo();
    var doc = env.doc;
    var grid = doc._byId['services-grid'];
    var card = grid.children[0];
    assert.equal((card.listeners.click || []).length, 1, 'card click expected');
    card.listeners.click[0]({ target: card, currentTarget: card });
    await flush();
    assert.equal(env.fetchCalls.length, 1);
    assert.ok(env.fetchCalls[0].body.indexOf('Limpieza') !== -1, env.fetchCalls[0].body);
  });

  test('ES | EN toggle rewrites the texts and switches the chat language', async function () {
    var env = loadDemo();
    var doc = env.doc;
    var enBtn = doc._langBtns.filter(function (b) { return b.getAttribute('data-lang') === 'en'; })[0];
    assert.equal((enBtn.listeners.click || []).length, 1, 'toggle listener expected');
    enBtn.listeners.click[0]({ target: enBtn, currentTarget: enBtn });

    assert.equal(doc.title, 'Bright Smile Dental — Miami | Book in seconds');
    var hero = doc._i18nEls.filter(function (e) { return e.getAttribute('data-i18n') === 'heroTitle'; })[0];
    assert.ok(hero.textContent.indexOf('smile') !== -1, hero.textContent);
    assert.ok(doc._byId['chat-chips'].children[0].textContent.indexOf('cleaning') !== -1);
    assert.equal(doc._byId['chat-input'].placeholder, 'Ask about a price, hours, or book a visit…');
    assert.ok(doc._byId['services-grid'].children[0]._html.indexOf('Dental Cleaning') !== -1);

    var form = doc._byId['chat-form'];
    var input = doc._byId['chat-input'];
    input.value = 'What are your hours?';
    form.listeners.submit[0]({ preventDefault: function () {} });
    await flush();
    assert.ok(env.fetchCalls[0].body.indexOf('"lang":"en"') !== -1, env.fetchCalls[0].body);
  });
});
