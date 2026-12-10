/**
 * tests/chat.test.js
 *
 * Tests for the chat UI helpers (chat.js): the request payload,
 * the booking-card HTML, and the quick replies. The DOM
 * controller only runs in the browser and is not tested here.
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

  test('buildPayload keeps the message and session', function () {
    assert.deepEqual(chat.buildPayload('Hello', 's1'), { message: 'Hello', sessionId: 's1' });
    assert.deepEqual(chat.buildPayload('Hello'), { message: 'Hello', sessionId: 'default' });
  });

  test('newSessionId is unique and namespaced', function () {
    var a = chat.newSessionId();
    var b = chat.newSessionId();
    assert.ok(a.indexOf('web-') === 0);
    assert.notEqual(a, b);
  });

  test('renderCardHtml renders a booking card with reference, service, day and time', function () {
    var html = chat.renderCardHtml({
      type: 'booking', ref: 'BSD-4821', service: 'Dental Cleaning & Exam',
      priceUSD: 89, day: 'Thursday, December 10, 2026', time: '10:00 AM',
      name: 'Maria', reminder: true,
    });
    assert.ok(html.indexOf('BSD-4821') !== -1);
    assert.ok(html.indexOf('Dental Cleaning &amp; Exam') !== -1);
    assert.ok(html.indexOf('Thursday, December 10, 2026') !== -1);
    assert.ok(html.indexOf('10:00 AM') !== -1);
    assert.ok(html.indexOf('from $89') !== -1);
    assert.ok(html.indexOf('Yes — day before') !== -1);
  });

  test('renderCardHtml shows "Free consultation" for a $0 service', function () {
    var html = chat.renderCardHtml({
      type: 'booking', ref: 'BSD-1001', service: 'Dental Implant Consultation',
      priceUSD: 0, day: 'Friday, December 11, 2026', time: '2:00 PM',
      name: 'Carlos', reminder: false,
    });
    assert.ok(html.indexOf('Free consultation') !== -1);
    assert.ok(html.indexOf('No') !== -1);
  });

  test('renderCardHtml escapes HTML in the name', function () {
    var html = chat.renderCardHtml({
      type: 'booking', ref: 'BSD-1002', service: 'Dental Cleaning & Exam',
      priceUSD: 89, day: 'Thursday, December 10, 2026', time: '10:00 AM',
      name: '<script>alert(1)</script>', reminder: false,
    });
    assert.ok(html.indexOf('<script>') === -1);
    assert.ok(html.indexOf('&lt;script&gt;') !== -1);
  });

  test('renderCardHtml returns empty for a non-booking card', function () {
    assert.equal(chat.renderCardHtml(null), '');
    assert.equal(chat.renderCardHtml({ type: 'other' }), '');
  });

  test('quick replies cover price, hours, booking and insurance', function () {
    assert.equal(chat.QUICK_REPLIES.length, 4);
    assert.ok(chat.QUICK_REPLIES.join(' ').indexOf('cleaning') !== -1);
    assert.ok(chat.QUICK_REPLIES.join(' ').indexOf('hours') !== -1);
    assert.ok(chat.QUICK_REPLIES.join(' ').indexOf('book') !== -1);
    assert.ok(chat.QUICK_REPLIES.join(' ').indexOf('insurance') !== -1);
  });
});
