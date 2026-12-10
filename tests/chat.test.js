/**
 * tests/chat.test.js
 *
 * Tests for the chat UI helpers (chat.js): the request payload
 * (now with `lang`), the booking-card HTML in both languages,
 * the quick replies and the UI texts. The DOM controller is
 * tested separately in tests/chat-dom.test.js, which executes
 * initBrowser with a stub document.
 *
 * Run: node --test tests/chat.test.js
 */

'use strict';

var test = require('node:test').test;
var describe = require('node:test').describe;
var assert = require('node:assert/strict');
var chat = require('../public/js/chat.js');

describe('Chat helpers', function () {
  test('API URL ends with /api/chat', function () {
    assert.ok(chat.API_URL.indexOf('/api/chat') !== -1, chat.API_URL);
  });

  test('RENDER_BACKEND_URL is the Render service URL', function () {
    assert.equal(chat.RENDER_BACKEND_URL, 'https://dominus-receptionist-demo-backend.onrender.com');
  });

  test('buildPayload keeps the message and session, Spanish by default', function () {
    assert.deepEqual(chat.buildPayload('Hola', 's1'), { message: 'Hola', sessionId: 's1', lang: 'es' });
    assert.deepEqual(chat.buildPayload('Hello'), { message: 'Hello', sessionId: 'default', lang: 'es' });
    assert.deepEqual(chat.buildPayload('Hello', 's1', 'en'), { message: 'Hello', sessionId: 's1', lang: 'en' });
  });

  test('default language is Spanish', function () {
    assert.equal(chat.DEFAULT_LANG, 'es');
  });

  test('newSessionId is unique and namespaced', function () {
    var a = chat.newSessionId();
    var b = chat.newSessionId();
    assert.ok(a.indexOf('web-') === 0);
    assert.notEqual(a, b);
  });

  test('renderCardHtml renders an English booking card', function () {
    var html = chat.renderCardHtml({
      type: 'booking', ref: 'BSD-4821', service: 'Dental Cleaning & Exam',
      priceUSD: 89, day: 'Thursday, December 10, 2026', time: '10:00 AM',
      name: 'Maria', reminder: true,
    }, 'en');
    assert.ok(html.indexOf('BSD-4821') !== -1);
    assert.ok(html.indexOf('Dental Cleaning &amp; Exam') !== -1);
    assert.ok(html.indexOf('Thursday, December 10, 2026') !== -1);
    assert.ok(html.indexOf('10:00 AM') !== -1);
    assert.ok(html.indexOf('from $89') !== -1);
    assert.ok(html.indexOf('Yes — day before') !== -1);
    assert.ok(html.indexOf('Appointment confirmed') !== -1);
  });

  test('renderCardHtml renders a Spanish booking card by default', function () {
    var html = chat.renderCardHtml({
      type: 'booking', ref: 'BSD-4821', service: 'Limpieza y examen dental',
      priceUSD: 89, day: 'jueves, 10 de diciembre de 2026', time: '10:00 AM',
      name: 'María', reminder: true,
    });
    assert.ok(html.indexOf('BSD-4821') !== -1);
    assert.ok(html.indexOf('Limpieza y examen dental') !== -1);
    assert.ok(html.indexOf('jueves, 10 de diciembre de 2026') !== -1);
    assert.ok(html.indexOf('desde $89') !== -1);
    assert.ok(html.indexOf('Sí — día antes') !== -1);
    assert.ok(html.indexOf('Cita confirmada') !== -1);
    assert.ok(html.indexOf('Referencia') !== -1);
  });

  test('renderCardHtml shows "Free consultation" / "Consulta gratis" for a $0 service', function () {
    var htmlEn = chat.renderCardHtml({
      type: 'booking', ref: 'BSD-1001', service: 'Dental Implant Consultation',
      priceUSD: 0, day: 'Friday, December 11, 2026', time: '2:00 PM',
      name: 'Carlos', reminder: false,
    }, 'en');
    assert.ok(htmlEn.indexOf('Free consultation') !== -1);
    assert.ok(htmlEn.indexOf('No') !== -1);
    var htmlEs = chat.renderCardHtml({
      type: 'booking', ref: 'BSD-1001', service: 'Consulta de implantes dentales',
      priceUSD: 0, day: 'viernes, 11 de diciembre de 2026', time: '2:00 PM',
      name: 'Carlos', reminder: false,
    }, 'es');
    assert.ok(htmlEs.indexOf('Consulta gratis') !== -1);
  });

  test('renderCardHtml escapes HTML in the name', function () {
    var html = chat.renderCardHtml({
      type: 'booking', ref: 'BSD-1002', service: 'Dental Cleaning & Exam',
      priceUSD: 89, day: 'Thursday, December 10, 2026', time: '10:00 AM',
      name: '<script>alert(1)</script>', reminder: false,
    }, 'en');
    assert.ok(html.indexOf('<script>') === -1);
    assert.ok(html.indexOf('&lt;script&gt;') !== -1);
  });

  test('renderCardHtml returns empty for a non-booking card', function () {
    assert.equal(chat.renderCardHtml(null), '');
    assert.equal(chat.renderCardHtml({ type: 'other' }), '');
  });

  test('quick replies cover price, hours, booking and insurance in both languages', function () {
    assert.equal(chat.QUICK_REPLIES.es.length, 4);
    assert.equal(chat.QUICK_REPLIES.en.length, 4);
    assert.ok(chat.QUICK_REPLIES.en.join(' ').indexOf('cleaning') !== -1);
    assert.ok(chat.QUICK_REPLIES.en.join(' ').indexOf('hours') !== -1);
    assert.ok(chat.QUICK_REPLIES.en.join(' ').indexOf('book') !== -1);
    assert.ok(chat.QUICK_REPLIES.en.join(' ').indexOf('insurance') !== -1);
    assert.ok(chat.QUICK_REPLIES.es.join(' ').indexOf('limpieza') !== -1);
    assert.ok(chat.QUICK_REPLIES.es.join(' ').indexOf('horario') !== -1);
    assert.ok(chat.QUICK_REPLIES.es.join(' ').indexOf('reservar') !== -1);
    assert.ok(chat.QUICK_REPLIES.es.join(' ').indexOf('seguro') !== -1);
    assert.deepEqual(chat.quickReplies('es'), chat.QUICK_REPLIES.es);
    assert.deepEqual(chat.quickReplies('en'), chat.QUICK_REPLIES.en);
  });

  test('UI texts exist in both languages with the same keys', function () {
    var esKeys = Object.keys(chat.UI_TEXTS.es).sort();
    var enKeys = Object.keys(chat.UI_TEXTS.en).sort();
    assert.deepEqual(esKeys, enKeys);
    assert.ok(chat.UI_TEXTS.es.greeting.indexOf('Sofía') !== -1);
    assert.ok(chat.UI_TEXTS.en.greeting.indexOf('Sofia') !== -1);
    assert.ok(chat.UI_TEXTS.es.heroTitle.indexOf('sonrisa') !== -1);
    assert.ok(chat.UI_TEXTS.en.heroTitle.indexOf('smile') !== -1);
    assert.ok(chat.UI_TEXTS.es.curiosityText.indexOf('caries') !== -1);
    assert.equal(chat.uiText('es').sendButton, 'Enviar');
    assert.equal(chat.uiText('en').sendButton, 'Send');
  });

  test('tap-to-book texts exist in both languages (v3)', function () {
    var es = chat.UI_TEXTS.es;
    var en = chat.UI_TEXTS.en;
    assert.equal(es.stepOf, 'Paso {n} de 5');
    assert.equal(en.stepOf, 'Step {n} of 5');
    assert.deepEqual(es.stepNames, ['Servicio', 'Día', 'Hora', 'Tus datos', 'Confirmación']);
    assert.deepEqual(en.stepNames, ['Service', 'Day', 'Time', 'Your details', 'Confirmation']);
    assert.equal(es.today, 'Hoy');
    assert.equal(en.today, 'Today');
    assert.equal(es.tomorrow, 'Mañana');
    assert.equal(en.tomorrow, 'Tomorrow');
    assert.equal(es.yes, 'Sí');
    assert.equal(en.yes, 'Yes');
    assert.equal(es.no, 'No');
    assert.equal(en.no, 'No');
    assert.equal(es.bookAnother, 'Reservar otra cita');
    assert.equal(en.bookAnother, 'Book another appointment');
  });
});
