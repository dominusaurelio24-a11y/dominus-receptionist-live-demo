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
 * appears, submit never reloads the page, chips and service chips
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
var booking = require('../public/js/booking.js');
var catalog = require('../public/js/catalog.js');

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
    clientHeight: 0,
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
      // Like a real browser, textContent is the visible text.
      this._text = String(v).replace(/<[^>]*>/g, '');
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
  Object.defineProperty(el, 'offsetTop', {
    get: function () {
      if (!this.parentNode) return 0;
      // Stub geometry: each sibling is ~100 px tall.
      return this.parentNode.children.indexOf(this) * 100;
    },
  });
  return el;
}

function flush() {
  return new Promise(function (resolve) {
    setImmediate(function () { setImmediate(resolve); });
  });
}

function loadDemo(opts) {
  opts = opts || {};
  var sandbox = {
    console: console,
    location: { hostname: 'localhost' },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;

  var fetchCalls = [];
  sandbox.fetch = function (url, fetchOpts) {
    var body = fetchOpts && fetchOpts.body ? fetchOpts.body : '';
    fetchCalls.push({ url: url, body: body });
    if (opts.fetchMode === 'reject') {
      return Promise.reject(new Error('backend offline (test)'));
    }
    if (opts.fetchResponder) {
      var payload = {};
      try { payload = JSON.parse(body); } catch (e) { /* empty */ }
      return Promise.resolve({
        ok: true,
        json: function () { return Promise.resolve(opts.fetchResponder(payload)); },
      });
    }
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
    'chat-input', 'chat-chips', 'chat-actions', 'service-chips', 'header-hours',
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

// ── Tap-to-book helpers (v3) ─────────────────────────────────

function actionsPanel(doc) {
  return doc._byId['chat-actions'];
}

function progressLabel(doc) {
  var panel = actionsPanel(doc);
  var prog = panel.children.filter(function (c) { return c.className === 'booking-progress'; })[0];
  if (!prog) return null;
  var label = prog.children.filter(function (c) { return c.className === 'progress-label'; })[0];
  return label ? label.textContent : null;
}

function actionButtons(doc) {
  var panel = actionsPanel(doc);
  var row = panel.children.filter(function (c) { return c.className === 'actions-row'; })[0];
  return row ? row.children.slice() : [];
}

function clickButton(doc, btn) {
  var panel = actionsPanel(doc);
  assert.equal((panel.listeners.click || []).length, 1, 'one delegated actions listener expected');
  panel.listeners.click[0]({ target: btn, currentTarget: panel });
}

function submitForm(doc, value) {
  var form = doc._byId['chat-form'];
  var input = doc._byId['chat-input'];
  input.value = value;
  form.listeners.submit[0]({ preventDefault: function () {} });
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function isoOf(date) {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

describe('initBrowser (real browser code, stub DOM)', function () {
  test('starts: greeting in Spanish, 3 featured service chips in one row, chips wired', function () {
    var env = loadDemo();
    var doc = env.doc;
    var messages = doc._byId['chat-messages'];
    assert.ok(messages.children.length >= 1, 'greeting expected');
    assert.ok(messages.children[0].textContent.indexOf('Sofía') !== -1, messages.children[0].textContent);
    var chipsRow = doc._byId['service-chips'];
    assert.ok(chipsRow, 'service chips row expected');
    assert.equal(chipsRow.children.length, 3, '3 featured service chips expected');
    assert.equal(doc.getElementById('services-grid'), null, 'the old cards grid must be gone');
    chipsRow.children.forEach(function (chip) {
      assert.equal(chip.className, 'service-chip', 'chip, not card');
      assert.equal(chip.tagName, 'BUTTON', 'chips are real buttons');
    });
    assert.ok(chipsRow.children[0].textContent.indexOf('Limpieza') !== -1);
    assert.ok(chipsRow.children[0].textContent.indexOf('$89') !== -1);
    assert.ok(chipsRow.children[1].textContent.indexOf('Blanqueamiento') !== -1);
    assert.ok(chipsRow.children[1].textContent.indexOf('$199') !== -1);
    assert.ok(chipsRow.children[2].textContent.indexOf('Empaste') !== -1);
    assert.ok(chipsRow.children[2].textContent.indexOf('$150') !== -1);
    assert.equal(doc._byId['chat-chips'].children.length, 4, '4 chips expected');
    assert.ok(doc._byId['chat-chips'].children[0].textContent.indexOf('limpieza') !== -1);
    assert.equal(doc.title, 'Bright Smile Dental — Miami | Reserva en segundos');
  });

  test('showcase is one compact chip row: no cards, no wrapping, 44px targets', function () {
    var css = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'main.css'), 'utf8');
    assert.equal(css.indexOf('.service-card'), -1, 'no service-card CSS may remain');
    assert.equal(css.indexOf('services-grid'), -1, 'no services-grid CSS may remain');
    assert.ok(css.indexOf('.service-chips') !== -1, 'chips row CSS expected');
    assert.ok(/\.service-chips\s*\{[^}]*flex-wrap:\s*nowrap/.test(css), 'chips row must not wrap into a stack');
    assert.ok(/\.service-chips\s*\{[^}]*overflow-x:\s*auto/.test(css), 'chips row scrolls instead of overflowing the page');
    assert.ok(/\.service-chip\s*\{[^}]*min-height:\s*44px/.test(css), 'chips stay 44px touch targets');
    var env = loadDemo();
    var row = env.doc._byId['service-chips'];
    assert.equal(row.children.length, 3, 'exactly 3 chips: one row, no stack');
    row.children.forEach(function (chip) {
      assert.equal(chip.className, 'service-chip', 'no card class anywhere');
    });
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

  test('service chip click starts booking that service', async function () {
    var env = loadDemo();
    var doc = env.doc;
    var row = doc._byId['service-chips'];
    var chip = row.children[0];
    assert.equal((chip.listeners.click || []).length, 1, 'chip click expected');
    chip.listeners.click[0]({ target: chip, currentTarget: chip });
    await flush();
    assert.equal(env.fetchCalls.length, 1);
    assert.ok(env.fetchCalls[0].body.indexOf('Limpieza') !== -1, env.fetchCalls[0].body);
  });

  test('long bot reply shows its start, not its end', async function () {
    var env = loadDemo();
    var doc = env.doc;
    var messages = doc._byId['chat-messages'];
    messages.scrollHeight = 1000;
    messages.clientHeight = 200;
    var chips = doc._byId['chat-chips'];
    var chip = chips.children[0];
    chips.listeners.click[0]({ target: chip, currentTarget: chips });
    await flush();
    var bot = messages.children.filter(function (c) {
      return c.className.indexOf('bot') !== -1 && c.className.indexOf('typing') === -1;
    }).pop();
    assert.ok(bot, 'bot reply expected');
    assert.equal(messages.scrollTop, Math.min(bot.offsetTop, 800),
      'reply start visible, not its end');
  });

  test('short reply still lands at the bottom (clamped)', async function () {
    var env = loadDemo();
    var doc = env.doc;
    var messages = doc._byId['chat-messages'];
    messages.scrollHeight = 1000;
    messages.clientHeight = 900;
    var chips = doc._byId['chat-chips'];
    var chip = chips.children[0];
    chips.listeners.click[0]({ target: chip, currentTarget: chips });
    await flush();
    assert.equal(messages.scrollTop, 100, 'clamped to the bottom when the reply is short');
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
    assert.ok(doc._byId['service-chips'].children[0].textContent.indexOf('Dental Cleaning') !== -1);
    assert.ok(doc._byId['service-chips'].children[0].textContent.indexOf('$89') !== -1);

    var form = doc._byId['chat-form'];
    var input = doc._byId['chat-input'];
    input.value = 'What are your hours?';
    form.listeners.submit[0]({ preventDefault: function () {} });
    await flush();
    assert.ok(env.fetchCalls[0].body.indexOf('"lang":"en"') !== -1, env.fetchCalls[0].body);
  });

  test('full booking by tapping only, via the local fallback (v3)', async function () {
    var env = loadDemo({ fetchMode: 'reject' });
    var doc = env.doc;

    // Start booking by typing once → service step, 8 tap buttons.
    submitForm(doc, 'Quiero reservar una cita');
    await flush();
    assert.equal(progressLabel(doc), 'Paso 1 de 5 · Servicio');
    var serviceBtns = actionButtons(doc);
    assert.equal(serviceBtns.length, 8);
    assert.ok(serviceBtns[0].textContent.indexOf('Limpieza') !== -1);

    // Pick the cleaning by tapping → day step, 5 day buttons.
    clickButton(doc, serviceBtns[0]);
    await flush();
    assert.equal(progressLabel(doc), 'Paso 2 de 5 · Día');
    var dayBtns = actionButtons(doc);
    assert.equal(dayBtns.length, 5, 'today + tomorrow + 3 open days');
    assert.equal(dayBtns[0].textContent, 'Hoy');
    assert.equal(dayBtns[1].textContent, 'Mañana');

    // Pick the first open day offered (robust to the run date).
    var picked = null;
    var i;
    for (i = 0; i < dayBtns.length; i++) {
      var day = booking.parseDay(dayBtns[i].getAttribute('data-msg'));
      if (day && catalog.isOpenDay(day.getDay())) { picked = { btn: dayBtns[i], day: day }; break; }
    }
    assert.ok(picked, 'an open day button expected');
    clickButton(doc, picked.btn);
    await flush();
    assert.equal(progressLabel(doc), 'Paso 3 de 5 · Hora');
    var slots = actionButtons(doc);
    var expected = booking.timeSlots(picked.day, catalog);
    assert.equal(slots.length, expected.length, 'slots follow that day\'s hours');
    assert.equal(slots[0].textContent, expected[0].label);
    assert.equal(slots[slots.length - 1].textContent, expected[expected.length - 1].label);

    // Pick 10 AM when offered, else the first slot → name step.
    var slot10 = slots.filter(function (b) { return b.textContent === '10:00 AM'; })[0] || slots[0];
    clickButton(doc, slot10);
    await flush();
    assert.equal(progressLabel(doc), 'Paso 4 de 5 · Tus datos');
    assert.equal(actionButtons(doc).length, 0, 'name/phone are typed, no buttons');

    // Name + phone by typing.
    submitForm(doc, 'María');
    await flush();
    assert.equal(progressLabel(doc), 'Paso 4 de 5 · Tus datos');
    submitForm(doc, '3055550100');
    await flush();
    assert.equal(progressLabel(doc), 'Paso 5 de 5 · Confirmación');
    var yn = actionButtons(doc);
    assert.equal(yn.length, 2);
    assert.equal(yn[0].textContent, 'Sí');
    assert.equal(yn[1].textContent, 'No');

    // Confirm with Sí → done: card + "book another" button.
    var before = doc._byId['chat-messages'].children.length;
    clickButton(doc, yn[0]);
    await flush();
    assert.equal(progressLabel(doc), 'Paso 5 de 5 · Confirmación');
    assert.equal(actionButtons(doc).length, 1);
    assert.ok(actionButtons(doc)[0].textContent.indexOf('Reservar otra cita') !== -1);
    assert.ok(doc._byId['chat-messages'].children.length >= before + 3, 'user + bot + card expected');
    assert.equal(env.fetchCalls.length, 7, 'every tap went through sendMessage');
  });

  test('backend reply with step + bookingDay drives the tap buttons (v3)', async function () {
    var tomorrow = booking.parseDay('tomorrow');
    var env = loadDemo({
      fetchResponder: function () {
        return {
          text: 'Perfecto, ' + booking.formatDay(tomorrow, 'es') + '. ¿A qué hora?',
          reply: 'Perfecto, ' + booking.formatDay(tomorrow, 'es') + '. ¿A qué hora?',
          card: null, intent: 'booking', step: 'time', bookingDay: isoOf(tomorrow),
        };
      },
    });
    var doc = env.doc;
    submitForm(doc, 'mañana');
    await flush();
    // The local flow was idle; the server state syncs it to time.
    assert.equal(progressLabel(doc), 'Paso 3 de 5 · Hora');
    var slots = actionButtons(doc);
    var expected = booking.timeSlots(tomorrow, catalog);
    assert.equal(slots.length, expected.length);
    assert.equal(slots[0].textContent, expected[0].label);
  });

  test('toggle rewrites the tap-to-book texts to English (v3)', async function () {
    var env = loadDemo({ fetchMode: 'reject' });
    var doc = env.doc;
    submitForm(doc, 'Quiero reservar una cita');
    await flush();
    clickButton(doc, actionButtons(doc)[0]); // cleaning
    await flush();
    assert.equal(progressLabel(doc), 'Paso 2 de 5 · Día');
    var enBtn = doc._langBtns.filter(function (b) { return b.getAttribute('data-lang') === 'en'; })[0];
    enBtn.listeners.click[0]({ target: enBtn, currentTarget: enBtn });
    assert.equal(progressLabel(doc), 'Step 2 of 5 · Day');
    var dayBtns = actionButtons(doc);
    assert.equal(dayBtns[0].textContent, 'Today');
    assert.equal(dayBtns[1].textContent, 'Tomorrow');
  });
});

// ── renderInline (chat markdown, David 10 dic 2026) ────────────

describe('renderInline (chat markdown)', function () {
  test('bold, italic, plain text and escaping', function () {
    var env = loadDemo();
    var renderInline = env.sandbox.DentalChat.renderInline;
    assert.equal(
      renderInline('**Limpieza y examen dental:** $89'),
      '<strong>Limpieza y examen dental:</strong> $89');
    assert.equal(
      renderInline('*rápido* y seguro'),
      '<em>rápido</em> y seguro');
    assert.equal(renderInline('sin formato'), 'sin formato');
    assert.equal(
      renderInline('<script>alert(1)</script>'),
      '&lt;script&gt;alert(1)&lt;/script&gt;');
    assert.equal(
      renderInline('**a** y **b**'),
      '<strong>a</strong> y <strong>b</strong>');
  });

  test('bot reply with markdown renders bold in the DOM', async function () {
    var env = loadDemo({
      fetchResponder: function () {
        return {
          text: '**Limpieza y examen dental:** $89, *sin dolor*.',
          reply: '**Limpieza y examen dental:** $89, *sin dolor*.',
          card: null,
          intent: 'other',
        };
      },
    });
    var doc = env.doc;
    submitForm(doc, '¿Cuánto cuesta la limpieza?');
    await flush();
    var messages = doc._byId['chat-messages'];
    var bot = messages.children.filter(function (c) {
      return c.className.indexOf('bot') !== -1 && c.className.indexOf('typing') === -1;
    }).pop();
    assert.ok(bot, 'bot reply expected');
    assert.ok(bot._html.indexOf('<strong>Limpieza y examen dental:</strong>') !== -1, bot._html);
    assert.ok(bot._html.indexOf('<em>sin dolor</em>') !== -1, bot._html);
    assert.ok(bot._html.indexOf('**') === -1, 'no literal asterisks left');
    assert.ok(bot.textContent.indexOf('Limpieza y examen dental: $89') !== -1, bot.textContent);
  });
});
