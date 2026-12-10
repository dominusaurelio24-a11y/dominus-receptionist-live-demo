/**
 * tests/booking.test.js
 *
 * Tests for the appointment booking flow (booking.js): day and
 * time parsing, hours validation, the step machine, the
 * confirmation card and cancellation. The base date is fixed
 * (Wednesday, December 9, 2026) so weekday maths is deterministic.
 *
 * Run: node --test tests/booking.test.js
 */

'use strict';

var test = require('node:test').test;
var describe = require('node:test').describe;
var assert = require('node:assert/strict');
var booking = require('../public/js/booking.js');
var catalog = require('../public/js/catalog.js');

// Wednesday, December 9, 2026.
var NOW = new Date(2026, 11, 9);

// Legacy English flow tests run with an explicit 'en' conversation;
// the product default is Spanish (see the 'Spanish flow' block).
function startFlow(lang) {
  var conv = booking.createConversation('t1', lang || 'en');
  var first = booking.startBooking(conv);
  assert.equal(conv.step, 'service');
  assert.ok(first.indexOf('Which service') !== -1 || first.indexOf('Qué servicio') !== -1);
  return conv;
}

// ── Day parsing ──────────────────────────────────────────────

describe('parseDay', function () {
  test('"today" is the base date', function () {
    var d = booking.parseDay('today', NOW);
    assert.equal(d.getFullYear(), 2026);
    assert.equal(d.getMonth(), 11);
    assert.equal(d.getDate(), 9);
  });

  test('"tomorrow" is Thursday, December 10, 2026', function () {
    var d = booking.parseDay('tomorrow', NOW);
    assert.equal(d.getDate(), 10);
    assert.equal(d.getDay(), 4);
  });

  test('a weekday name is the next occurrence', function () {
    assert.equal(booking.parseDay('Friday', NOW).getDate(), 11);
    assert.equal(booking.parseDay('Saturday', NOW).getDate(), 12);
    assert.equal(booking.parseDay('Monday', NOW).getDate(), 14);
    assert.equal(booking.parseDay('Wednesday', NOW).getDate(), 9); // today
  });

  test('"next Monday" is next week, not today', function () {
    assert.equal(booking.parseDay('next Monday', NOW).getDate(), 14);
    assert.equal(booking.parseDay('next Wednesday', NOW).getDate(), 16);
  });

  test('Sunday parses to December 13, 2026', function () {
    var d = booking.parseDay('Sunday', NOW);
    assert.equal(d.getDate(), 13);
    assert.equal(d.getDay(), 0);
  });

  test('returns null when no day is named', function () {
    assert.equal(booking.parseDay('some time soon', NOW), null);
    assert.equal(booking.parseDay('', NOW), null);
  });
});

// ── Clinic timezone (America/New_York) ───────────────────────
describe('clinic timezone', function () {
  // Independent Miami date from Intl (same technique as the fix,
  // computed here in the test, not via the module under test).
  function miamiParts(date) {
    var parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric', month: 'numeric', day: 'numeric',
    }).formatToParts(date);
    var out = {};
    parts.forEach(function (p) { out[p.type] = parseInt(p.value, 10); });
    return out;
  }

  test('"today" without now is today in Miami, not server UTC', function () {
    var expected = miamiParts(new Date());
    var d = booking.parseDay('today');
    assert.equal(d.getFullYear(), expected.year);
    assert.equal(d.getMonth(), expected.month - 1);
    assert.equal(d.getDate(), expected.day);
  });

  test('"tomorrow" without now is tomorrow in Miami', function () {
    var expected = miamiParts(new Date());
    var d = booking.parseDay('tomorrow');
    var plusOne = new Date(expected.year, expected.month - 1, expected.day + 1);
    assert.equal(d.getFullYear(), plusOne.getFullYear());
    assert.equal(d.getMonth(), plusOne.getMonth());
    assert.equal(d.getDate(), plusOne.getDate());
  });
});

// ── Time parsing ─────────────────────────────────────────────

describe('parseTime', function () {
  test('"10 AM" → 10:00 / 10:00 AM', function () {
    assert.deepEqual(booking.parseTime('10 AM'), { time24: '10:00', label: '10:00 AM' });
  });

  test('"2:30 pm" → 14:30 / 2:30 PM', function () {
    assert.deepEqual(booking.parseTime('2:30 pm'), { time24: '14:30', label: '2:30 PM' });
  });

  test('"14:00" (24h, no am/pm) works', function () {
    assert.deepEqual(booking.parseTime('14:00'), { time24: '14:00', label: '2:00 PM' });
  });

  test('"12 pm" is noon, "12 am" is midnight', function () {
    assert.deepEqual(booking.parseTime('12 pm'), { time24: '12:00', label: '12:00 PM' });
    assert.deepEqual(booking.parseTime('12 am'), { time24: '00:00', label: '12:00 AM' });
  });

  test('"9" alone means 9 AM', function () {
    assert.deepEqual(booking.parseTime('9'), { time24: '09:00', label: '9:00 AM' });
  });

  test('rejects nonsense times', function () {
    assert.equal(booking.parseTime('25:00'), null);
    assert.equal(booking.parseTime('10:99'), null);
    assert.equal(booking.parseTime('at noon'), null);
  });
});

// ── Hours validation ─────────────────────────────────────────

describe('timeWithinHours', function () {
  test('10:00 on a weekday is inside hours', function () {
    assert.equal(booking.timeWithinHours(new Date(2026, 11, 10), '10:00', catalog.HOURS), true);
  });

  test('7:00 on a weekday is too early, 18:00 is closing time', function () {
    assert.equal(booking.timeWithinHours(new Date(2026, 11, 10), '07:00', catalog.HOURS), false);
    assert.equal(booking.timeWithinHours(new Date(2026, 11, 10), '18:00', catalog.HOURS), false);
    assert.equal(booking.timeWithinHours(new Date(2026, 11, 10), '17:30', catalog.HOURS), true);
  });

  test('Saturday 9–14 only', function () {
    var sat = new Date(2026, 11, 12);
    assert.equal(booking.timeWithinHours(sat, '09:00', catalog.HOURS), true);
    assert.equal(booking.timeWithinHours(sat, '13:30', catalog.HOURS), true);
    assert.equal(booking.timeWithinHours(sat, '14:00', catalog.HOURS), false);
    assert.equal(booking.timeWithinHours(sat, '08:00', catalog.HOURS), false);
  });

  test('Sunday is always closed', function () {
    var sun = new Date(2026, 11, 13);
    assert.equal(booking.timeWithinHours(sun, '10:00', catalog.HOURS), false);
  });
});

// ── Reference ────────────────────────────────────────────────

describe('generateRef', function () {
  test('references look like BSD-4821', function () {
    var ref = booking.generateRef(function () { return 0.5; });
    assert.ok(/^BSD-\d{4}$/.test(ref), ref);
  });
});

// ── Full flow ────────────────────────────────────────────────

describe('booking flow', function () {
  test('books a cleaning end to end and returns a confirmation card', function () {
    var conv = startFlow();
    var r1 = booking.advance(conv, 'cleaning', catalog, { now: NOW });
    assert.equal(conv.step, 'day');
    assert.ok(r1.reply.indexOf('$89') !== -1);

    var r2 = booking.advance(conv, 'tomorrow', catalog, { now: NOW });
    assert.equal(conv.step, 'time');
    assert.ok(r2.reply.indexOf('Thursday, December 10, 2026') !== -1);

    var r3 = booking.advance(conv, '10 AM', catalog, { now: NOW });
    assert.equal(conv.step, 'name');
    assert.ok(r3.reply.indexOf('10:00 AM') !== -1);

    var r4 = booking.advance(conv, 'Maria', catalog, { now: NOW });
    assert.equal(conv.step, 'phone');

    var r5 = booking.advance(conv, '3055550123', catalog, { now: NOW });
    assert.equal(conv.step, 'reminder');
    assert.ok(r5.reply.indexOf('reminder') !== -1);

    var r6 = booking.advance(conv, 'yes', catalog, { now: NOW, randomFn: function () { return 0.5; } });
    assert.equal(conv.step, 'done');
    assert.equal(r6.done, true);
    assert.ok(r6.card, 'confirmation card expected');
    assert.equal(r6.card.type, 'booking');
    assert.ok(/^BSD-\d{4}$/.test(r6.card.ref), r6.card.ref);
    assert.equal(r6.card.service, 'Dental Cleaning & Exam');
    assert.equal(r6.card.priceUSD, 89);
    assert.equal(r6.card.day, 'Thursday, December 10, 2026');
    assert.equal(r6.card.time, '10:00 AM');
    assert.equal(r6.card.name, 'Maria');
    assert.equal(r6.card.reminder, true);
    assert.ok(r6.reply.indexOf(r6.card.ref) !== -1, 'reply must quote the reference');
    assert.ok(r6.reply.indexOf('reminder') !== -1, 'reply must confirm the reminder');
    assert.deepEqual(conv.confirmed.service, 'Dental Cleaning & Exam');
  });

  test('"no" to the reminder still confirms, with reminder false', function () {
    var conv = startFlow();
    booking.advance(conv, 'whitening', catalog, { now: NOW });
    booking.advance(conv, 'Friday', catalog, { now: NOW });
    booking.advance(conv, '2:30 PM', catalog, { now: NOW });
    booking.advance(conv, 'Carlos', catalog, { now: NOW });
    booking.advance(conv, '(305) 555-0199', catalog, { now: NOW });
    var r = booking.advance(conv, 'no', catalog, { now: NOW });
    assert.equal(r.done, true);
    assert.equal(r.card.reminder, false);
    assert.equal(r.card.service, 'Professional Teeth Whitening');
    assert.equal(r.card.day, 'Friday, December 11, 2026');
    assert.equal(r.card.time, '2:30 PM');
  });

  test('unknown service is re-asked, not booked', function () {
    var conv = startFlow();
    var r = booking.advance(conv, 'I want a massage', catalog, { now: NOW });
    assert.equal(r.ok, false);
    assert.equal(conv.step, 'service');
  });

  test('Sunday is refused with the hours', function () {
    var conv = startFlow();
    booking.advance(conv, 'cleaning', catalog, { now: NOW });
    var r = booking.advance(conv, 'Sunday', catalog, { now: NOW });
    assert.equal(r.ok, false);
    assert.equal(conv.step, 'day');
    assert.ok(r.reply.indexOf('closed on Sundays') !== -1);
  });

  test('a time outside hours is refused with the day hours', function () {
    var conv = startFlow();
    booking.advance(conv, 'cleaning', catalog, { now: NOW });
    booking.advance(conv, 'tomorrow', catalog, { now: NOW });
    var r = booking.advance(conv, '8 PM', catalog, { now: NOW });
    assert.equal(r.ok, false);
    assert.equal(conv.step, 'time');
    assert.ok(r.reply.indexOf('8:00') !== -1 || r.reply.indexOf('18:00') !== -1);
  });

  test('a Saturday 3 PM is refused (Saturday closes at 2 PM)', function () {
    var conv = startFlow();
    booking.advance(conv, 'cleaning', catalog, { now: NOW });
    booking.advance(conv, 'Saturday', catalog, { now: NOW });
    var r = booking.advance(conv, '3 PM', catalog, { now: NOW });
    assert.equal(r.ok, false);
    assert.ok(r.reply.indexOf('09:00') !== -1);
  });

  test('a too-short phone number is re-asked', function () {
    var conv = startFlow();
    booking.advance(conv, 'cleaning', catalog, { now: NOW });
    booking.advance(conv, 'tomorrow', catalog, { now: NOW });
    booking.advance(conv, '10 AM', catalog, { now: NOW });
    booking.advance(conv, 'Maria', catalog, { now: NOW });
    var r = booking.advance(conv, '123', catalog, { now: NOW });
    assert.equal(r.ok, false);
    assert.equal(conv.step, 'phone');
  });

  test('a question instead of a name is re-asked', function () {
    var conv = startFlow();
    booking.advance(conv, 'cleaning', catalog, { now: NOW });
    booking.advance(conv, 'tomorrow', catalog, { now: NOW });
    booking.advance(conv, '10 AM', catalog, { now: NOW });
    var r = booking.advance(conv, 'how much is it?', catalog, { now: NOW });
    assert.equal(r.ok, false);
    assert.equal(conv.step, 'name');
  });

  test('an unclear reminder answer is re-asked', function () {
    var conv = startFlow();
    booking.advance(conv, 'cleaning', catalog, { now: NOW });
    booking.advance(conv, 'tomorrow', catalog, { now: NOW });
    booking.advance(conv, '10 AM', catalog, { now: NOW });
    booking.advance(conv, 'Maria', catalog, { now: NOW });
    booking.advance(conv, '3055550123', catalog, { now: NOW });
    var r = booking.advance(conv, 'maybe later', catalog, { now: NOW });
    assert.equal(r.ok, false);
    assert.equal(conv.step, 'reminder');
  });
});

// ── Spanish flow (es): the product default ───────────────────

describe('Spanish flow', function () {
  test('default conversation language is Spanish', function () {
    assert.equal(booking.createConversation('t-def').lang, 'es');
    assert.equal(booking.DEFAULT_LANG, 'es');
  });

  test('formatDay in Spanish', function () {
    assert.equal(booking.formatDay(new Date(2026, 11, 10), 'es'), 'jueves, 10 de diciembre de 2026');
    assert.equal(booking.formatDay(new Date(2026, 11, 10), 'en'), 'Thursday, December 10, 2026');
  });

  test('parseDay understands "hoy", "mañana" and Spanish weekdays', function () {
    assert.equal(booking.parseDay('hoy', NOW).getDate(), 9);
    assert.equal(booking.parseDay('mañana', NOW).getDate(), 10);
    assert.equal(booking.parseDay('mañana', NOW).getDay(), 4);
    assert.equal(booking.parseDay('viernes', NOW).getDate(), 11);
    assert.equal(booking.parseDay('el próximo lunes', NOW).getDate(), 14);
    assert.equal(booking.parseDay('miércoles', NOW).getDate(), 9); // today
  });

  test('parseTime understands "2 de la tarde" and "10 de la mañana"', function () {
    assert.deepEqual(booking.parseTime('2:30 de la tarde'), { time24: '14:30', label: '2:30 PM' });
    assert.deepEqual(booking.parseTime('2 de la tarde'), { time24: '14:00', label: '2:00 PM' });
    assert.deepEqual(booking.parseTime('10 de la mañana'), { time24: '10:00', label: '10:00 AM' });
    assert.deepEqual(booking.parseTime('8 de la noche'), { time24: '20:00', label: '8:00 PM' });
  });

  test('books a cleaning end to end in Spanish', function () {
    var conv = startFlow('es');
    var r1 = booking.advance(conv, 'limpieza', catalog, { now: NOW });
    assert.equal(conv.step, 'day');
    assert.ok(r1.reply.indexOf('desde $89') !== -1, r1.reply);
    assert.ok(r1.reply.indexOf('Limpieza y examen dental') !== -1, r1.reply);

    var r2 = booking.advance(conv, 'mañana', catalog, { now: NOW });
    assert.equal(conv.step, 'time');
    assert.ok(r2.reply.indexOf('jueves, 10 de diciembre de 2026') !== -1, r2.reply);

    var r3 = booking.advance(conv, '10 AM', catalog, { now: NOW });
    assert.equal(conv.step, 'name');
    assert.ok(r3.reply.indexOf('10:00 AM') !== -1);

    var r4 = booking.advance(conv, 'María', catalog, { now: NOW });
    assert.equal(conv.step, 'phone');

    var r5 = booking.advance(conv, '3055550123', catalog, { now: NOW });
    assert.equal(conv.step, 'reminder');
    assert.ok(r5.reply.indexOf('recordatorio') !== -1);

    var r6 = booking.advance(conv, 'sí', catalog, { now: NOW, randomFn: function () { return 0.5; } });
    assert.equal(conv.step, 'done');
    assert.equal(r6.done, true);
    assert.ok(r6.card, 'confirmation card expected');
    assert.equal(r6.card.service, 'Limpieza y examen dental');
    assert.equal(r6.card.day, 'jueves, 10 de diciembre de 2026');
    assert.equal(r6.card.time, '10:00 AM');
    assert.equal(r6.card.name, 'María');
    assert.equal(r6.card.reminder, true);
    assert.ok(/^BSD-\d{4}$/.test(r6.card.ref), r6.card.ref);
    assert.ok(r6.reply.indexOf('¡Listo!') !== -1, r6.reply);
  });

  test('Sunday is refused in Spanish', function () {
    var conv = startFlow('es');
    booking.advance(conv, 'limpieza', catalog, { now: NOW });
    var r = booking.advance(conv, 'domingo', catalog, { now: NOW });
    assert.equal(r.ok, false);
    assert.equal(conv.step, 'day');
    assert.ok(r.reply.indexOf('domingos estamos cerrados') !== -1, r.reply);
  });
});

// ── Cancellation ─────────────────────────────────────────────

describe('cancelBooking', function () {
  test('cancels a confirmed booking and quotes the reference', function () {
    var conv = booking.createConversation('t2', 'en');
    booking.startBooking(conv);
    booking.advance(conv, 'cleaning', catalog, { now: NOW });
    booking.advance(conv, 'tomorrow', catalog, { now: NOW });
    booking.advance(conv, '10 AM', catalog, { now: NOW });
    booking.advance(conv, 'Maria', catalog, { now: NOW });
    booking.advance(conv, '3055550123', catalog, { now: NOW });
    var done = booking.advance(conv, 'yes', catalog, { now: NOW });
    var ref = done.card.ref;
    var msg = booking.cancelBooking(conv);
    assert.ok(msg.indexOf(ref) !== -1);
    assert.ok(msg.indexOf('cancelled') !== -1);
    assert.equal(conv.confirmed, null);
    assert.equal(conv.step, 'idle');
  });

  test('cancelling mid-flow stops the booking without a reference', function () {
    var conv = booking.createConversation('t3', 'en');
    booking.startBooking(conv);
    booking.advance(conv, 'cleaning', catalog, { now: NOW });
    var msg = booking.cancelBooking(conv);
    assert.ok(msg.indexOf('Nothing was booked') !== -1);
    assert.equal(conv.step, 'idle');
  });

  test('cancelling with nothing booked says so', function () {
    var conv = booking.createConversation('t4', 'en');
    var msg = booking.cancelBooking(conv);
    assert.ok(msg.indexOf('no appointment booked') !== -1);
  });

  test('cancelling in Spanish quotes the reference in Spanish', function () {
    var conv = booking.createConversation('t5', 'es');
    booking.startBooking(conv);
    booking.advance(conv, 'limpieza', catalog, { now: NOW });
    booking.advance(conv, 'mañana', catalog, { now: NOW });
    booking.advance(conv, '10 AM', catalog, { now: NOW });
    booking.advance(conv, 'María', catalog, { now: NOW });
    booking.advance(conv, '3055550123', catalog, { now: NOW });
    var done = booking.advance(conv, 'sí', catalog, { now: NOW });
    var ref = done.card.ref;
    var msg = booking.cancelBooking(conv);
    assert.ok(msg.indexOf(ref) !== -1);
    assert.ok(msg.indexOf('cancelada') !== -1, msg);
    assert.equal(conv.confirmed, null);
    assert.equal(conv.step, 'idle');
  });
});

// ── Tap-to-book helpers (v3) ─────────────────────────────────

describe('addDays / shortDayLabel / timeSlots (v3 tap-to-book)', function () {
  test('addDays adds calendar days across month boundaries', function () {
    var d = booking.addDays(new Date(2026, 11, 30), 2);
    assert.equal(d.getFullYear(), 2027);
    assert.equal(d.getMonth(), 0);
    assert.equal(d.getDate(), 1);
    assert.equal(booking.addDays(NOW, 1).getDate(), 10);
  });

  test('shortDayLabel is short in both languages', function () {
    assert.equal(booking.shortDayLabel(NOW, 'es'), 'mié 9 dic');
    assert.equal(booking.shortDayLabel(NOW, 'en'), 'Wed, Dec 9');
    assert.equal(booking.shortDayLabel(new Date(2026, 11, 10), 'es'), 'jue 10 dic');
    assert.equal(booking.shortDayLabel(new Date(2026, 11, 10), 'en'), 'Thu, Dec 10');
  });

  test('timeSlots: weekday 8 AM–5 PM, Saturday 9 AM–1 PM, Sunday none', function () {
    var weekday = booking.timeSlots(NOW, catalog);
    assert.equal(weekday.length, 10, 'Mon–Fri: 8 AM … 5 PM');
    assert.equal(weekday[0].label, '8:00 AM');
    assert.equal(weekday[weekday.length - 1].label, '5:00 PM');
    assert.equal(weekday[2].time24, '10:00');

    var saturday = booking.timeSlots(new Date(2026, 11, 12), catalog);
    assert.equal(saturday.length, 5, 'Sat: 9 AM … 1 PM');
    assert.equal(saturday[0].label, '9:00 AM');
    assert.equal(saturday[saturday.length - 1].label, '1:00 PM');

    var sunday = booking.timeSlots(new Date(2026, 11, 13), catalog);
    assert.deepEqual(sunday, []);
  });
});
