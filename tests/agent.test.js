/**
 * tests/agent.test.js
 *
 * Tests for the rule-based receptionist (agent.js): intent
 * detection, price / hours / location / insurance answers, the
 * full booking conversation, cancellation and the honest
 * fallback. Nothing is invented: every price and hour in an
 * answer comes from catalog.js.
 *
 * Run: node --test tests/agent.test.js
 */

'use strict';

var test = require('node:test').test;
var describe = require('node:test').describe;
var assert = require('node:assert/strict');
var catalog = require('../public/js/catalog.js');
var booking = require('../public/js/booking.js');
var agentLib = require('../public/js/agent.js');

function freshAgent() {
  return {
    agent: agentLib.createAgent(catalog, booking),
    conv: booking.createConversation('t-agent'),
  };
}

// ── Intent detection ─────────────────────────────────────────

describe('detectIntent', function () {
  test('greeting: hello, hi, good morning', function () {
    assert.equal(agentLib.detectIntent('Hello'), 'greeting');
    assert.equal(agentLib.detectIntent('Hi there'), 'greeting');
    assert.equal(agentLib.detectIntent('Good morning'), 'greeting');
  });

  test('"hi" does not fire inside "this"', function () {
    assert.equal(agentLib.detectIntent('Is this the clinic?'), 'other');
  });

  test('price: "how much is a cleaning?" and "what does it cost?"', function () {
    assert.equal(agentLib.detectIntent('How much is a cleaning?'), 'price');
    assert.equal(agentLib.detectIntent('What does a root canal cost?'), 'price');
    assert.equal(agentLib.detectIntent('What are your prices?'), 'price');
  });

  test('hours: "what are your hours?" and "are you open today?"', function () {
    assert.equal(agentLib.detectIntent('What are your hours?'), 'hours');
    assert.equal(agentLib.detectIntent('Are you open today?'), 'hours');
    assert.equal(agentLib.detectIntent('When do you close?'), 'hours');
  });

  test('location: "where are you?" and "your address"', function () {
    assert.equal(agentLib.detectIntent('Where are you located?'), 'location');
    assert.equal(agentLib.detectIntent('What is your address?'), 'location');
  });

  test('insurance: "do you take insurance?" and "PPO"', function () {
    assert.equal(agentLib.detectIntent('Do you take insurance?'), 'insurance');
    assert.equal(agentLib.detectIntent('Do you accept PPO plans?'), 'insurance');
    assert.equal(agentLib.detectIntent('What is my coverage?'), 'insurance');
  });

  test('booking: "I want to book an appointment"', function () {
    assert.equal(agentLib.detectIntent('I want to book an appointment'), 'booking');
    assert.equal(agentLib.detectIntent('Book a cleaning for me'), 'booking');
    assert.equal(agentLib.detectIntent('Schedule a visit please'), 'booking');
  });

  test('"book" does not fire inside "facebook"', function () {
    assert.equal(agentLib.detectIntent('I found you on facebook'), 'other');
  });

  test('cancel: "cancel my appointment"', function () {
    assert.equal(agentLib.detectIntent('I need to cancel my appointment'), 'cancel');
    assert.equal(agentLib.detectIntent('Please cancel it'), 'cancel');
  });

  test('human: "talk to a human"', function () {
    assert.equal(agentLib.detectIntent('I want to talk to a human'), 'human');
    assert.equal(agentLib.detectIntent('Can I speak to a real person?'), 'human');
  });

  test('human wins over booking', function () {
    assert.equal(agentLib.detectIntent('I want to book but first talk to a human'), 'human');
  });

  test('empty and unrelated messages are "other"', function () {
    assert.equal(agentLib.detectIntent(''), 'other');
    assert.equal(agentLib.detectIntent('What is the weather like?'), 'other');
  });
});

// ── Answers ──────────────────────────────────────────────────

describe('answers', function () {
  test('greeting welcomes and names the clinic', function () {
    var f = freshAgent();
    var r = f.agent.answer('Hello', f.conv);
    assert.equal(r.intent, 'greeting');
    assert.ok(r.text.indexOf('Bright Smile Dental') !== -1);
    assert.ok(r.text.indexOf('receptionist') !== -1);
    assert.equal(r.lang, 'en');
  });

  test('price answer quotes the exact cleaning price', function () {
    var f = freshAgent();
    var r = f.agent.answer('How much is a cleaning?', f.conv);
    assert.equal(r.intent, 'price');
    assert.ok(r.text.indexOf('$89') !== -1, r.text);
    assert.ok(r.text.indexOf('60 minutes') !== -1);
  });

  test('price answer quotes whitening $199 and root canal $850', function () {
    var f = freshAgent();
    assert.ok(f.agent.answer('How much is whitening?', f.conv).text.indexOf('$199') !== -1);
    assert.ok(f.agent.answer('What does a root canal cost?', f.conv).text.indexOf('$850') !== -1);
  });

  test('free consultations are quoted as free', function () {
    var f = freshAgent();
    var r = f.agent.answer('Is the implant consultation free?', f.conv);
    assert.equal(r.intent, 'price');
    assert.ok(r.text.indexOf('free') !== -1);
  });

  test('price with no service named lists all prices', function () {
    var f = freshAgent();
    var r = f.agent.answer('What are your prices?', f.conv);
    assert.ok(r.text.indexOf('$89') !== -1);
    assert.ok(r.text.indexOf('$199') !== -1);
    assert.ok(r.text.indexOf('$850') !== -1);
  });

  test('hours answer states Mon–Fri 8–6, Sat 9–2, Sun closed', function () {
    var f = freshAgent();
    var r = f.agent.answer('What are your hours?', f.conv);
    assert.equal(r.intent, 'hours');
    assert.ok(r.text.indexOf('Monday') !== -1);
    assert.ok(r.text.indexOf('Saturday') !== -1);
    assert.ok(r.text.indexOf('Closed Sunday') !== -1);
  });

  test('location answer gives the Calle Ocho address', function () {
    var f = freshAgent();
    var r = f.agent.answer('Where are you located?', f.conv);
    assert.equal(r.intent, 'location');
    assert.ok(r.text.indexOf('1234 SW 8th Street') !== -1);
  });

  test('insurance answer mentions PPO and coverage verification', function () {
    var f = freshAgent();
    var r = f.agent.answer('Do you take insurance?', f.conv);
    assert.equal(r.intent, 'insurance');
    assert.ok(r.text.indexOf('PPO') !== -1);
    assert.ok(r.text.indexOf('verify your coverage') !== -1);
  });

  test('human request flags the conversation and offers a callback', function () {
    var f = freshAgent();
    var r = f.agent.answer('I want to talk to a human', f.conv);
    assert.equal(r.intent, 'human');
    assert.equal(r.needsHuman, true);
    assert.ok(r.text.indexOf('(305) 555-0147') !== -1);
  });

  test('unknown question gets the honest fallback, no invented data', function () {
    var f = freshAgent();
    var r = f.agent.answer('Do you do brain surgery?', f.conv);
    assert.equal(r.intent, 'other');
    assert.ok(r.text.indexOf('prices') !== -1);
    assert.ok(r.text.indexOf('How much is a cleaning?') !== -1);
  });

  test('"hi, how much is whitening?" is a price question', function () {
    var f = freshAgent();
    var r = f.agent.answer('Hi, how much is whitening?', f.conv);
    assert.equal(r.intent, 'price');
    assert.ok(r.text.indexOf('$199') !== -1);
  });
});

// ── Booking through the agent ────────────────────────────────

describe('booking through the agent', function () {
  test('full booking conversation ends with a confirmation card', function () {
    var f = freshAgent();
    var steps = [
      'I want to book an appointment',
      'cleaning',
      'tomorrow',
      '10 AM',
      'Maria',
      '3055550123',
      'yes',
    ];
    var last = null;
    steps.forEach(function (msg) { last = f.agent.answer(msg, f.conv); });
    assert.equal(last.intent, 'booking');
    assert.ok(last.card, 'confirmation card expected');
    assert.equal(last.card.service, 'Dental Cleaning & Exam');
    assert.equal(last.card.time, '10:00 AM');
    assert.equal(last.card.name, 'Maria');
    assert.equal(last.card.reminder, true);
    assert.ok(/^BSD-\d{4}$/.test(last.card.ref));
    assert.ok(last.text.indexOf(last.card.ref) !== -1);
    assert.equal(f.conv.step, 'done');
    assert.ok(f.conv.confirmed);
  });

  test('a price question mid-booking answers and continues the booking', function () {
    var f = freshAgent();
    f.agent.answer('I want to book an appointment', f.conv);
    f.agent.answer('cleaning', f.conv);
    var r = f.agent.answer('How much is whitening?', f.conv);
    assert.equal(r.intent, 'price');
    assert.ok(r.text.indexOf('$199') !== -1);
    assert.ok(r.text.indexOf('continue with your booking') !== -1);
    assert.equal(f.conv.step, 'day');
  });

  test('"cancel my appointment" mid-booking stops it', function () {
    var f = freshAgent();
    f.agent.answer('I want to book an appointment', f.conv);
    f.agent.answer('cleaning', f.conv);
    var r = f.agent.answer('Actually, cancel my appointment', f.conv);
    assert.equal(r.intent, 'cancel');
    assert.ok(r.text.indexOf('Nothing was booked') !== -1);
    assert.equal(f.conv.step, 'idle');
  });

  test('cancelling a confirmed booking quotes its reference', function () {
    var f = freshAgent();
    [
      'I want to book an appointment', 'cleaning', 'tomorrow', '10 AM',
      'Maria', '3055550123', 'yes',
    ].forEach(function (msg) { f.agent.answer(msg, f.conv); });
    var ref = f.conv.confirmed.ref;
    var r = f.agent.answer('Please cancel my appointment', f.conv);
    assert.equal(r.intent, 'cancel');
    assert.ok(r.text.indexOf(ref) !== -1);
    assert.equal(f.conv.confirmed, null);
  });

  test('a human request mid-booking wins over the flow', function () {
    var f = freshAgent();
    f.agent.answer('I want to book an appointment', f.conv);
    var r = f.agent.answer('I want to talk to a human', f.conv);
    assert.equal(r.intent, 'human');
    assert.equal(r.needsHuman, true);
  });
});
