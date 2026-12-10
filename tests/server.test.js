/**
 * tests/server.test.js
 *
 * Tests for the live-AI backend (server.js): the system prompt is
 * built from the catalogue (ground truth), the HTTP endpoints
 * behave (health, catalog, chat — and /api/chat answering 503
 * without a Gemini key, like Aura), and the Gemini path works
 * with an injected fake model.
 *
 * The live Gemini call itself is NOT tested here: it needs the
 * free key, which the Supervisor recovers in AI Studio at deploy
 * time. The server is started on an ephemeral port with plain
 * node http — no extra test deps.
 *
 * Run: node --test tests/server.test.js
 */

'use strict';

var test = require('node:test').test;
var describe = require('node:test').describe;
var assert = require('node:assert/strict');
var http = require('http');
var server = require('../server/server.js');
var catalog = require('../public/js/catalog.js');
var booking = require('../public/js/booking.js');

// ── Helpers ──────────────────────────────────────────────────

var _port = null;
var _httpServer = null;

function baseUrl() {
  return 'http://127.0.0.1:' + _port;
}

function request(method, path, body) {
  return new Promise(function (resolve, reject) {
    var data = body ? JSON.stringify(body) : null;
    var req = http.request(baseUrl() + path, {
      method: method,
      headers: data
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
        : {},
    }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        var raw = Buffer.concat(chunks).toString('utf8');
        var parsed = null;
        try { parsed = JSON.parse(raw); } catch (e) { /* not JSON (static HTML) */ }
        resolve({ status: res.statusCode, body: parsed, raw: raw });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test.before(function () {
  return new Promise(function (resolve) {
    _httpServer = server.listen(0, '127.0.0.1', function () {
      _port = _httpServer.address().port;
      resolve();
    });
  });
});

// A Date to YYYY-MM-DD from local calendar parts (same
// convention as the server's bookingDay, never toISOString).
function isoOf(date) {
  var m = date.getMonth() + 1;
  var d = date.getDate();
  return date.getFullYear() + '-' + (m < 10 ? '0' + m : '' + m) + '-' + (d < 10 ? '0' + d : '' + d);
}

test.after(function () {
  return new Promise(function (resolve) { _httpServer.close(resolve); });
});

// ── System prompt (ground truth) ──────────────────────────────

describe('System prompt', function () {
  test('buildSystemPrompt contains the clinic, services and prices', function () {
    var prompt = server.buildSystemPrompt(catalog, 'en');
    catalog.listServices().forEach(function (s) {
      assert.ok(prompt.indexOf(s.id) !== -1, 'prompt missing service ' + s.id);
      if (s.priceUSD > 0) {
        assert.ok(prompt.indexOf('$' + s.priceUSD) !== -1, 'prompt missing price of ' + s.id);
      }
    });
    assert.ok(prompt.indexOf('Bright Smile Dental') !== -1);
    assert.ok(prompt.indexOf('1234 SW 8th Street') !== -1);
    assert.ok(prompt.indexOf('(305) 555-0147') !== -1);
  });

  test('buildSystemPrompt names the services in both languages', function () {
    var prompt = server.buildSystemPrompt(catalog, 'es');
    assert.ok(prompt.indexOf('Limpieza y examen dental') !== -1);
    assert.ok(prompt.indexOf('Dental Cleaning & Exam') !== -1);
  });

  test('buildSystemPrompt answers in Spanish by default, English when asked', function () {
    assert.ok(server.buildSystemPrompt(catalog).indexOf('Reply in Spanish') !== -1);
    assert.ok(server.buildSystemPrompt(catalog, 'es').indexOf('Reply in Spanish') !== -1);
    assert.ok(server.buildSystemPrompt(catalog, 'en').indexOf('Reply in English') !== -1);
  });

  test('buildSystemPrompt carries the never-invent rule and the human identity rule', function () {
    var prompt = server.buildSystemPrompt(catalog);
    assert.ok(prompt.indexOf('Never invent prices') !== -1);
    assert.ok(prompt.indexOf('never claim to be human') !== -1);
    assert.ok(prompt.indexOf('Never ask for payment data') !== -1);
    assert.ok(prompt.indexOf('no real appointment') !== -1);
  });

  test('GEMINI_MODEL defaults to gemini-flash-lite-latest', function () {
    assert.equal(server.GEMINI_MODEL, process.env.GEMINI_MODEL || 'gemini-flash-lite-latest');
  });
});

// ── Rule engine on the server ─────────────────────────────────

describe('Rule engine on the server', function () {
  test('answerWithRules books a cleaning and returns the card', function () {
    var session = { conversation: booking.createConversation('srv-1', 'en') };
    var last = null;
    [
      'I want to book an appointment', 'cleaning', 'tomorrow', '10 AM',
      'Maria', '3055550123', 'yes',
    ].forEach(function (msg) { last = server.answerWithRules(session, msg); });
    assert.ok(last.card, 'confirmation card expected');
    assert.equal(last.card.service, 'Dental Cleaning & Exam');
    assert.ok(/^BSD-\d{4}$/.test(last.card.ref));
  });

  test('answerWithRules books a cleaning in Spanish by default', function () {
    var session = { conversation: booking.createConversation('srv-1-es') };
    var last = null;
    [
      'Quiero reservar una cita', 'limpieza', 'mañana', '10 AM',
      'María', '3055550123', 'sí',
    ].forEach(function (msg) { last = server.answerWithRules(session, msg); });
    assert.ok(last.card, 'confirmation card expected');
    assert.equal(last.card.service, 'Limpieza y examen dental');
    // Same "mañana" the flow parsed, formatted in Spanish.
    assert.equal(last.card.day, booking.formatDay(booking.parseDay('mañana'), 'es'));
    assert.ok(last.card.day.indexOf(' de ') !== -1, last.card.day);
    assert.equal(last.lang, 'es');
  });

  test('answerWithRules quotes the whitening price', function () {
    var session = { conversation: booking.createConversation('srv-2') };
    var reply = server.answerWithRules(session, 'How much is whitening?');
    assert.ok(reply.text.indexOf('$199') !== -1);
  });
});

// ── HTTP endpoints ────────────────────────────────────────────

describe('GET /api/health', function () {
  test('returns ok and gemini false without a key', function () {
    return request('GET', '/api/health').then(function (r) {
      assert.equal(r.status, 200);
      assert.equal(r.body.status, 'ok');
      assert.equal(r.body.gemini, false);
    });
  });
});

describe('GET /api/catalog', function () {
  test('returns the clinic, hours and 8 services', function () {
    return request('GET', '/api/catalog').then(function (r) {
      assert.equal(r.status, 200);
      assert.equal(r.body.business.name, 'Bright Smile Dental');
      assert.ok(r.body.hours.indexOf('Monday') !== -1);
      assert.equal(r.body.services.length, 8);
      var cleaning = r.body.services.filter(function (s) { return s.id === 'cleaning-exam'; })[0];
      assert.equal(cleaning.priceUSD, 89);
    });
  });
});

describe('POST /api/chat without a Gemini key', function () {
  test('empty message is a 400', function () {
    return request('POST', '/api/chat', { message: '   ' }).then(function (r) {
      assert.equal(r.status, 400);
      assert.ok(r.body.error);
    });
  });

  test('missing message is a 400', function () {
    return request('POST', '/api/chat', {}).then(function (r) {
      assert.equal(r.status, 400);
    });
  });

  test('a real message is a 503 (like Aura without a key)', function () {
    return request('POST', '/api/chat', { message: 'Hello' }).then(function (r) {
      assert.equal(r.status, 503);
      assert.ok(r.body.error.indexOf('GEMINI_API_KEY') !== -1);
    });
  });
});

describe('POST /api/chat with an injected fake Gemini model', function () {
  var fakeModel = {
    startChat: function () {
      return {
        sendMessage: function () {
          return Promise.resolve({
            response: { text: function () { return 'Fake Gemini reply about the cleaning price.'; } },
          });
        },
      };
    },
  };

  test.before(function () { server.__setGeminiModel(fakeModel); });
  test.after(function () { server.__setGeminiModel(null); });

  test('answers through the fake model with via gemini', function () {
    return request('POST', '/api/chat', { message: 'How much is a cleaning?', sessionId: 'fake-1', lang: 'en' })
      .then(function (r) {
        assert.equal(r.status, 200);
        assert.equal(r.body.via, 'gemini');
        assert.ok(r.body.text.indexOf('Fake Gemini reply') !== -1);
        assert.equal(r.body.intent, 'price');
        assert.equal(r.body.lang, 'en');
        // No booking in progress: step stays idle, no day chosen.
        assert.equal(r.body.step, 'idle');
        assert.equal(r.body.bookingDay, null);
      });
  });

  test('a booking over HTTP keeps the session and returns the card', function () {
    var sid = 'fake-booking-1';
    var steps = [
      'I want to book an appointment', 'cleaning', 'tomorrow', '10 AM',
      'Maria', '3055550123', 'yes',
    ];
    var chain = Promise.resolve();
    var last = null;
    steps.forEach(function (msg) {
      chain = chain.then(function () {
        return request('POST', '/api/chat', { message: msg, sessionId: sid, lang: 'en' });
      }).then(function (r) {
        assert.equal(r.status, 200, 'step failed: ' + msg);
        last = r.body;
      });
    });
    return chain.then(function () {
      assert.ok(last.card, 'confirmation card expected');
      assert.equal(last.card.service, 'Dental Cleaning & Exam');
      assert.equal(last.card.time, '10:00 AM');
      assert.ok(/^BSD-\d{4}$/.test(last.card.ref));
      // v3: the browser UI follows step + bookingDay.
      assert.equal(last.step, 'done');
      assert.equal(last.bookingDay, isoOf(booking.parseDay('tomorrow')));
    });
  });

  test('a booking over HTTP in Spanish returns the card in Spanish', function () {
    var sid = 'fake-booking-es-1';
    var steps = [
      'Quiero reservar una cita', 'limpieza', 'mañana', '10 AM',
      'María', '3055550123', 'sí',
    ];
    var chain = Promise.resolve();
    var last = null;
    steps.forEach(function (msg) {
      chain = chain.then(function () {
        return request('POST', '/api/chat', { message: msg, sessionId: sid, lang: 'es' });
      }).then(function (r) {
        assert.equal(r.status, 200, 'step failed: ' + msg);
        last = r.body;
      });
    });
    return chain.then(function () {
      assert.ok(last.card, 'confirmation card expected');
      assert.equal(last.card.service, 'Limpieza y examen dental');
      assert.equal(last.card.day, booking.formatDay(booking.parseDay('mañana'), 'es'));
      assert.equal(last.lang, 'es');
      assert.ok(/^BSD-\d{4}$/.test(last.card.ref));
      // v3: the browser UI follows step + bookingDay.
      assert.equal(last.step, 'done');
      assert.equal(last.bookingDay, isoOf(booking.parseDay('mañana')));
    });
  });

  test('English and Spanish requests use different models (v4.3 EN bug fix)', function () {
    // Regression test for the live v4.2 bug: a single 'es' model
    // answered every English turn in Spanish. Inject a distinct
    // fake per language and prove /api/chat picks the right one.
    function fakeFor(tag) {
      return {
        startChat: function () {
          return {
            sendMessage: function () {
              return Promise.resolve({
                response: { text: function () { return 'Reply from ' + tag + ' model.'; } },
              });
            },
          };
        },
      };
    }
    server.__setGeminiModelForLang('en', fakeFor('ENGLISH'));
    server.__setGeminiModelForLang('es', fakeFor('SPANISH'));
    return request('POST', '/api/chat', { message: 'How much is a cleaning?', sessionId: 'fake-lang-en', lang: 'en' })
      .then(function (r) {
        assert.equal(r.status, 200);
        assert.ok(r.body.text.indexOf('Reply from ENGLISH model') !== -1, r.body.text);
        return request('POST', '/api/chat', { message: '¿Cuánto cuesta una limpieza?', sessionId: 'fake-lang-es', lang: 'es' });
      })
      .then(function (r) {
        assert.equal(r.status, 200);
        assert.ok(r.body.text.indexOf('Reply from SPANISH model') !== -1, r.body.text);
      })
      .finally(function () { server.__setGeminiModel(fakeModel); });
  });

  test('a failing Gemini model answers 502', function () {
    server.__setGeminiModel({
      startChat: function () {
        return {
          sendMessage: function () { return Promise.reject(new Error('boom')); },
        };
      },
    });
    return request('POST', '/api/chat', { message: 'Hello', sessionId: 'fake-2' })
      .then(function (r) {
        assert.equal(r.status, 502);
        assert.ok(r.body.error.indexOf('Gemini request failed') !== -1);
      });
  });
});

describe('Static frontend', function () {
  test('GET / serves the clinic page in Spanish, with the hardened form', function () {
    return request('GET', '/').then(function (r) {
      assert.equal(r.status, 200);
      assert.ok(r.raw.indexOf('Bright Smile Dental') !== -1);
      assert.ok(r.raw.indexOf('chat-messages') !== -1);
      assert.ok(r.raw.indexOf('Sofía') !== -1);
      assert.ok(r.raw.indexOf('¿Cuánto cuesta una limpieza?') !== -1);
      assert.ok(r.raw.indexOf('onsubmit="return false;"') !== -1, 'form must never reload the page');
      assert.ok(r.raw.indexOf('data-lang="en"') !== -1, 'language toggle expected');
      // v3: tap-to-book container + Sofía SVG avatar.
      assert.ok(r.raw.indexOf('id="chat-actions"') !== -1, 'chat-actions container expected');
      assert.ok(r.raw.indexOf('<svg') !== -1, 'Sofía SVG avatar expected');
    });
  });

  test('GET /js/catalog.js serves the catalogue', function () {
    return request('GET', '/js/catalog.js').then(function (r) {
      assert.equal(r.status, 200);
      assert.ok(r.raw.indexOf('Bright Smile Dental') !== -1);
    });
  });

  test('GET /js/chat.js serves the chat controller', function () {
    return request('GET', '/js/chat.js').then(function (r) {
      assert.equal(r.status, 200);
      assert.ok(r.raw.indexOf('RENDER_BACKEND_URL') !== -1);
    });
  });
});
