/**
 * booking.js — Appointment booking flow for Bright Smile Dental
 *
 * A small state machine over the conversation object. It never
 * invents data: the service comes from catalog.js, the day and
 * time are validated against the clinic hours, and the reference
 * is generated here. No real appointment is booked — every
 * confirmation is a demo confirmation.
 *
 * Steps: idle → service → day → time → name → phone → reminder
 * → done. The conversation object lives in the caller (the agent
 * keeps it per session) so the flow is stateless per turn.
 *
 * Used by: browser (script tag), Node backend (require), tests.
 * No ES module syntax — classic script for GitHub Pages compatibility.
 */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();          // Node / tests
  } else {
    root.DentalBooking = factory();      // Browser
  }
}(typeof self !== 'undefined' ? self : this, function () {

  'use strict';

  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var WEEKDAY_SHORT = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  // ── Conversation ─────────────────────────────────────────────

  function createConversation(sessionId) {
    return {
      sessionId: sessionId || 'default',
      step: 'idle',            // idle|service|day|time|name|phone|reminder|done
      booking: {
        serviceId: null,
        day: null,             // Date (local)
        dayLabel: null,        // e.g. "Thursday, December 11, 2026"
        time: null,            // "10:00 AM"
        time24: null,          // "10:00"
        name: null,
        phone: null,
        reminder: null,        // true|false
        ref: null,
      },
      confirmed: null,         // last confirmed booking (copy of booking)
      turns: 0,
    };
  }

  // ── Dates ────────────────────────────────────────────────────

  // The clinic is in Miami. The server runs in UTC and a visitor's
  // browser may be anywhere, so "today" must come from the clinic
  // timezone, not from the machine clock. Intl gives the calendar
  // parts in that zone; the Date is built from those parts, so all
  // the calendar maths below (getDay, addDays, formatDay) stays
  // consistent.
  var CLINIC_TIME_ZONE = 'America/New_York';

  function clinicToday() {
    var parts = new Intl.DateTimeFormat('en-US', {
      timeZone: CLINIC_TIME_ZONE,
      year: 'numeric', month: 'numeric', day: 'numeric',
    }).formatToParts(new Date());
    var y = 0, m = 0, d = 0;
    parts.forEach(function (p) {
      if (p.type === 'year') y = parseInt(p.value, 10);
      if (p.type === 'month') m = parseInt(p.value, 10);
      if (p.type === 'day') d = parseInt(p.value, 10);
    });
    return new Date(y, m - 1, d);
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function addDays(date, n) {
    var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + n);
    return d;
  }

  function formatDay(date) {
    return WEEKDAYS[date.getDay()] + ', ' +
      ['January', 'February', 'March', 'April', 'May', 'June',
       'July', 'August', 'September', 'October', 'November', 'December'][date.getMonth()] +
      ' ' + date.getDate() + ', ' + date.getFullYear();
  }

  // Parse "today", "tomorrow", a weekday name, or "next <weekday>".
  // Returns a Date or null. `now` can be injected (tests). Without
  // `now`, "today" is the clinic's day in America/New_York, not
  // the machine's local date (the server runs in UTC).
  function parseDay(text, now) {
    var t = (text || '').toLowerCase();
    var base = now ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
                   : clinicToday();
    if (/\btoday\b/.test(t)) return base;
    if (/\btomorrow\b/.test(t)) return addDays(base, 1);

    var next = /\bnext\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(t);
    var plain = null;
    if (next) {
      plain = next[1];
    } else {
      var m = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(t);
      if (m) plain = m[1];
    }
    if (!plain) return null;
    var target = WEEKDAYS.map(function (w) { return w.toLowerCase(); }).indexOf(plain);
    var d = new Date(base.getTime());
    var diff = (target - base.getDay() + 7) % 7;
    if (next) diff = diff === 0 ? 7 : diff;      // "next Monday" = next week
    // plain weekday today = today (diff 0)
    d.setDate(d.getDate() + diff);
    return d;
  }

  // Parse "10am", "10:30 am", "2pm", "14:00", "10". Returns
  // { time24: "10:00", label: "10:00 AM" } or null.
  function parseTime(text) {
    var t = (text || '').toLowerCase();
    var m = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/.exec(t);
    if (!m) return null;
    var h = parseInt(m[1], 10);
    var min = m[2] ? parseInt(m[2], 10) : 0;
    var ap = m[3] || null;
    if (min > 59) return null;
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (!ap && (h < 1 || h > 23)) return null;
    if (ap && (h < 0 || h > 23)) return null;
    if (h < 0 || h > 23) return null;
    var labelH = h % 12 === 0 ? 12 : h % 12;
    var labelAp = h < 12 ? 'AM' : 'PM';
    var mm = min < 10 ? '0' + min : '' + min;
    var hh = h < 10 ? '0' + h : '' + h;
    return { time24: hh + ':' + mm, label: labelH + ':' + mm + ' ' + labelAp };
  }

  // Is the time inside the clinic hours for that day? `hours`
  // is the catalog HOURS object.
  function timeWithinHours(day, time24, hours) {
    var dayHours = hours.dayHours[day.getDay()];
    if (!dayHours) return false; // closed that day
    return time24 >= dayHours.open && time24 < dayHours.close;
  }

  // ── Reference ────────────────────────────────────────────────

  var _refSeq = 1000;
  function generateRef(randomFn) {
    var rnd = randomFn || Math.random;
    var n = 1000 + Math.floor(rnd() * 9000);
    _refSeq += 1;
    return 'BSD-' + n;
  }

  // ── Flow ─────────────────────────────────────────────────────

  // Advance the booking from the visitor message. `catalog` is the
  // catalog module, `now` injects "today" (tests). Returns
  // { ok, reply, card, done, step } — reply is the next question
  // or the confirmation text; card is the booking card once
  // confirmed (and null otherwise).
  function advance(conversation, message, catalog, options) {
    var opts = options || {};
    var now = opts.now || null;
    var randomFn = opts.randomFn || null;
    var b = conversation.booking;
    var text = (message || '').trim();

    function fail(reply) {
      return { ok: false, reply: reply, card: null, done: false, step: conversation.step };
    }

    if (conversation.step === 'service') {
      var service = catalog.findService(text);
      if (!service) {
        return fail('Which service would you like? For example: cleaning, whitening, a filling, a root canal, or an emergency visit. You can see all services and prices on this page.');
      }
      b.serviceId = service.id;
      conversation.step = 'day';
      return {
        ok: true,
        reply: 'Great — ' + service.name.en + ' (' + catalog.priceLabel(service) + ', about ' + service.durationMin + ' minutes). Which day works for you? We are open ' + catalog.HOURS.shortLabel.en + '. You can say "tomorrow", "Friday", or "next Monday".',
        card: null, done: false, step: 'day',
      };
    }

    if (conversation.step === 'day') {
      var day = parseDay(text, now);
      if (!day) {
        return fail('Which day would you like? You can say "today", "tomorrow", or a weekday like "Thursday". We are open ' + catalog.HOURS.shortLabel.en + '.');
      }
      if (!catalog.isOpenDay(day.getDay())) {
        return fail('We are closed on Sundays. Could you pick another day? We are open ' + catalog.HOURS.shortLabel.en + '.');
      }
      b.day = day;
      b.dayLabel = formatDay(day);
      conversation.step = 'time';
      return {
        ok: true,
        reply: 'Perfect, ' + b.dayLabel + '. What time works for you? For example "10 AM" or "2:30 PM".',
        card: null, done: false, step: 'time',
      };
    }

    if (conversation.step === 'time') {
      var parsed = parseTime(text);
      if (!parsed) {
        return fail('What time would you like? For example "10 AM" or "2:30 PM".');
      }
      if (!timeWithinHours(b.day, parsed.time24, catalog.HOURS)) {
        var dh = catalog.hoursForDay(b.day.getDay());
        return fail('On ' + WEEKDAYS[b.day.getDay()] + ' we are open ' + dh.open + ' to ' + dh.close + '. Could you pick a time inside those hours?');
      }
      b.time = parsed.label;
      b.time24 = parsed.time24;
      conversation.step = 'name';
      return {
        ok: true,
        reply: b.dayLabel + ' at ' + b.time + ' — noted. May I have your name for the booking?',
        card: null, done: false, step: 'name',
      };
    }

    if (conversation.step === 'name') {
      if (text.length < 2 || /\?/.test(text) || /how much|what time|where|price|cost|hours|open/i.test(text)) {
        return fail('May I have your name for the booking? Just your first name is enough.');
      }
      b.name = text.replace(/\s+/g, ' ').trim();
      conversation.step = 'phone';
      return {
        ok: true,
        reply: 'Thanks, ' + b.name.split(' ')[0] + '. And a phone number where we can reach you if anything changes?',
        card: null, done: false, step: 'phone',
      };
    }

    if (conversation.step === 'phone') {
      var digits = text.replace(/\D/g, '');
      if (digits.length < 7) {
        return fail('Could you share a phone number with at least 7 digits? We only use it if your appointment changes.');
      }
      b.phone = text.trim();
      b.ref = generateRef(randomFn);
      conversation.step = 'reminder';
      return {
        ok: true,
        reply: 'Almost done. Would you like a reminder the day before your appointment? Just say yes or no.',
        card: null, done: false, step: 'reminder',
      };
    }

    if (conversation.step === 'reminder') {
      var yes = /\b(yes|yeah|yep|please|sure|ok|okay)\b/i.test(text);
      var no = /\b(no|nope|not needed|don\'t|dont)\b/i.test(text);
      if (!yes && !no) {
        return fail('Would you like a reminder the day before? Just say yes or no.');
      }
      b.reminder = yes;
      conversation.step = 'done';
      var service = catalog.getService(b.serviceId);
      conversation.confirmed = {
        ref: b.ref,
        service: service ? service.name.en : b.serviceId,
        serviceId: b.serviceId,
        priceUSD: service ? service.priceUSD : null,
        day: b.dayLabel,
        time: b.time,
        name: b.name,
        phone: b.phone,
        reminder: b.reminder,
      };
      var card = {
        type: 'booking',
        ref: b.ref,
        service: conversation.confirmed.service,
        priceUSD: conversation.confirmed.priceUSD,
        day: b.dayLabel,
        time: b.time,
        name: b.name,
        reminder: b.reminder,
      };
      var reminderText = b.reminder
        ? 'We will send you a reminder the day before.'
        : 'No reminder — noted.';
      return {
        ok: true,
        reply: 'You are booked! ' + service.name.en + ' on ' + b.dayLabel + ' at ' + b.time + ', under the name ' + b.name + '. Your booking reference is ' + b.ref + '. ' + reminderText + ' If anything changes, just call us at ' + catalog.BUSINESS.phone + ' and mention your reference.',
        card: card, done: true, step: 'done',
      };
    }

    return fail('Sorry — I lost track of the booking. Would you like to start over? Just say "book an appointment".');
  }

  function startBooking(conversation) {
    conversation.step = 'service';
    conversation.booking = {
      serviceId: null, day: null, dayLabel: null, time: null,
      time24: null, name: null, phone: null, reminder: null, ref: null,
    };
    return 'Of course! Which service would you like to book? For example: cleaning, whitening, a filling, a root canal, or an emergency visit. All services and prices are on this page.';
  }

  function cancelBooking(conversation) {
    if (conversation.confirmed) {
      var ref = conversation.confirmed.ref;
      conversation.confirmed = null;
      conversation.step = 'idle';
      return 'Your appointment ' + ref + ' has been cancelled. No charge — it was a demo booking. Would you like to book another time?';
    }
    if (conversation.step !== 'idle' && conversation.step !== 'done') {
      conversation.step = 'idle';
      return 'No problem — I stopped the booking. Nothing was booked. Would you like anything else?';
    }
    return 'You have no appointment booked with us at the moment. Would you like to book one?';
  }

  return {
    WEEKDAYS: WEEKDAYS,
    CLINIC_TIME_ZONE: CLINIC_TIME_ZONE,
    clinicToday: clinicToday,
    createConversation: createConversation,
    parseDay: parseDay,
    parseTime: parseTime,
    formatDay: formatDay,
    timeWithinHours: timeWithinHours,
    generateRef: generateRef,
    advance: advance,
    startBooking: startBooking,
    cancelBooking: cancelBooking,
  };
}));
