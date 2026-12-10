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
  var WEEKDAYS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var WEEKDAY_SHORT_ES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  var MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  // ── Language ─────────────────────────────────────────────────
  // The demo speaks Spanish by default ('es'); the visitor (or the
  // page toggle) picks the language, which travels with the
  // conversation so every reply, day label and confirmation is in
  // that language. Prices, hours and the BSD-… reference never change.

  var DEFAULT_LANG = 'es';

  function langOf(conversation, opts) {
    if (opts && (opts.lang === 'es' || opts.lang === 'en')) return opts.lang;
    if (conversation && (conversation.lang === 'es' || conversation.lang === 'en')) return conversation.lang;
    return DEFAULT_LANG;
  }

  function stripAccents(text) {
    return (text || '').toLowerCase()
      .replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e')
      .replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o')
      .replace(/[úùü]/g, 'u').replace(/ñ/g, 'n');
  }

  // ── Conversation ─────────────────────────────────────────────

  function createConversation(sessionId, lang) {
    return {
      sessionId: sessionId || 'default',
      lang: (lang === 'es' || lang === 'en') ? lang : DEFAULT_LANG,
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

  function formatDay(date, lang) {
    if (lang === 'es') {
      return WEEKDAYS_ES[date.getDay()] + ', ' +
        date.getDate() + ' de ' + MONTHS_ES[date.getMonth()] +
        ' de ' + date.getFullYear();
    }
    return WEEKDAYS[date.getDay()] + ', ' +
      MONTHS[date.getMonth()] +
      ' ' + date.getDate() + ', ' + date.getFullYear();
  }

  // Short day label for the tap-to-pick day buttons, e.g.
  // "jue 11 dic" / "Thu, Dec 11". Used by the chat UI; the
  // message sent is still the weekday name, which parseDay
  // resolves to the nearest upcoming that weekday.
  function shortDayLabel(date, lang) {
    if (lang === 'es') {
      return WEEKDAY_SHORT_ES[date.getDay()] + ' ' + date.getDate() +
        ' ' + MONTHS_ES[date.getMonth()].slice(0, 3);
    }
    return WEEKDAY_SHORT[date.getDay()] + ', ' +
      MONTHS[date.getMonth()].slice(0, 3) + ' ' + date.getDate();
  }

  // Hourly time slots inside the clinic hours for `day`, e.g.
  // Mon–Fri 08:00–18:00 → 10 slots (8 AM … 5 PM); Saturday
  // 09:00–14:00 → 5 slots (9 AM … 1 PM); Sunday → []. Each
  // slot label ("10 AM") is sent to the flow as the visitor
  // message, so parseTime accepts it unchanged.
  function timeSlots(day, catalog) {
    var dh = catalog.hoursForDay(day.getDay());
    if (!dh) return [];
    var openH = parseInt(dh.open.split(':')[0], 10);
    var closeH = parseInt(dh.close.split(':')[0], 10);
    var slots = [];
    var h;
    for (h = openH; h < closeH; h++) {
      var labelH = h % 12 === 0 ? 12 : h % 12;
      var label = labelH + ':00 ' + (h < 12 ? 'AM' : 'PM');
      var hh = h < 10 ? '0' + h : '' + h;
      slots.push({ time24: hh + ':00', label: label });
    }
    return slots;
  }

  // Parse "today"/"hoy", "tomorrow"/"mañana", a weekday name, or
  // "next <weekday>"/"el próximo <día>". Returns a Date or null.
  // `now` can be injected (tests). Without `now`, "today" is the
  // clinic's day in America/New_York, not the machine's local
  // date (the server runs in UTC). Matching is accent-insensitive.
  function parseDay(text, now) {
    var t = stripAccents(text);
    var base = now ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
                   : clinicToday();
    if (/\bhoy\b/.test(t) || /\btoday\b/.test(t)) return base;
    if (/\bmanana\b/.test(t) || /\btomorrow\b/.test(t)) return addDays(base, 1);

    var namesEn = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    var namesEs = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    var next = /\bnext\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(t) ||
      /\bproximo\s+(domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b/.exec(t);
    var plain = null;
    if (next) {
      plain = next[1];
    } else {
      var m = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday|domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b/.exec(t);
      if (m) plain = m[1];
    }
    if (!plain) return null;
    var target = namesEn.indexOf(plain);
    if (target === -1) target = namesEs.indexOf(plain);
    var d = new Date(base.getTime());
    var diff = (target - base.getDay() + 7) % 7;
    if (next) diff = diff === 0 ? 7 : diff;      // "next Monday" = next week
    // plain weekday today = today (diff 0)
    d.setDate(d.getDate() + diff);
    return d;
  }

  // Parse "10am", "10:30 am", "2pm", "14:00", "10" — and the
  // Spanish forms "10 de la mañana", "2:30 de la tarde",
  // "8 de la noche", "mediodía". Returns
  // { time24: "10:00", label: "10:00 AM" } or null.
  function parseTime(text) {
    var t = (text || '').toLowerCase();
    var m = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/.exec(t);
    if (!m) return null;
    var h = parseInt(m[1], 10);
    var min = m[2] ? parseInt(m[2], 10) : 0;
    var ap = m[3] || null;
    // Spanish markers when no am/pm was written.
    if (!ap) {
      var tn = stripAccents(t);
      if (/\bmediodia\b/.test(tn)) { h = 12; ap = 'pm'; }
      else if (/\btarde\b/.test(tn) || /\bnoche\b/.test(tn)) ap = 'pm';
      else if (/\bmanana\b/.test(tn)) ap = 'am';
    }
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

  // Every message the booking flow sends, in both languages.
  // `{s}` = service name, `{p}` = price label, `{m}` = minutes,
  // `{h}` = hours short label, `{d}` = day label, `{t}` = time,
  // `{w}` = weekday name, `{o}` = open hour, `{c}` = close hour,
  // `{n}` = name, `{f}` = first name, `{r}` = reference,
  // `{ph}` = clinic phone, `{rt}` = reminder sentence.
  var STRINGS = {
    es: {
      serviceAsk: '¿Qué servicio te gustaría? Por ejemplo: limpieza, blanqueamiento, empaste, conducto o una visita de urgencia. Puedes ver todos los servicios y precios en esta página.',
      serviceOk: 'Genial — {s} ({p}, unos {m} minutos). ¿Qué día te viene bien? Estamos abiertos {h}. Puedes decir "mañana", "viernes" o "el próximo lunes".',
      dayAsk: '¿Qué día te gustaría? Puedes decir "hoy", "mañana" o un día de la semana, como "jueves". Estamos abiertos {h}.',
      dayClosed: 'Los domingos estamos cerrados. ¿Podrías elegir otro día? Estamos abiertos {h}.',
      dayOk: 'Perfecto, {d}. ¿A qué hora te viene bien? Por ejemplo "10 AM" o "2:30 PM".',
      timeAsk: '¿A qué hora te gustaría? Por ejemplo "10 AM" o "2:30 PM".',
      timeOutside: 'El {w} estamos abiertos de {o} a {c}. ¿Podrías elegir una hora dentro de ese horario?',
      timeOk: '{d} a las {t} — anotado. ¿Me das tu nombre para la reserva?',
      nameAsk: '¿Me das tu nombre para la reserva? Con tu primer nombre basta.',
      nameOk: 'Gracias, {f}. ¿Y un número de teléfono donde podamos avisarte si algo cambia?',
      phoneAsk: '¿Podrías compartir un número de teléfono con al menos 7 dígitos? Solo lo usamos si tu cita cambia.',
      phoneOk: 'Ya casi. ¿Quieres un recordatorio el día antes de tu cita? Solo di sí o no.',
      reminderAsk: '¿Quieres un recordatorio el día antes? Solo di sí o no.',
      reminderYes: 'Te enviaremos un recordatorio el día antes.',
      reminderNo: 'Sin recordatorio — anotado.',
      booked: '¡Listo! {s} el {d} a las {t}, a nombre de {n}. Tu referencia de reserva es {r}. {rt} Si algo cambia, llámanos al {ph} y menciona tu referencia.',
      lost: 'Perdón, perdí el hilo de la reserva. ¿Quieres empezar de nuevo? Solo di "reservar una cita".',
      start: '¡Claro! ¿Qué servicio te gustaría reservar? Por ejemplo: limpieza, blanqueamiento, empaste, conducto o una visita de urgencia. Todos los servicios y precios están en esta página.',
      cancelDone: 'Tu cita {r} ha sido cancelada. Sin cargo — era una reserva de demostración. ¿Quieres reservar otro horario?',
      cancelMid: 'Sin problema — detuve la reserva. No se reservó nada. ¿Te ayudo en algo más?',
      cancelNone: 'No tienes ninguna cita reservada en este momento. ¿Quieres reservar una?',
    },
    en: {
      serviceAsk: 'Which service would you like? For example: cleaning, whitening, a filling, a root canal, or an emergency visit. You can see all services and prices on this page.',
      serviceOk: 'Great — {s} ({p}, about {m} minutes). Which day works for you? We are open {h}. You can say "tomorrow", "Friday", or "next Monday".',
      dayAsk: 'Which day would you like? You can say "today", "tomorrow", or a weekday like "Thursday". We are open {h}.',
      dayClosed: 'We are closed on Sundays. Could you pick another day? We are open {h}.',
      dayOk: 'Perfect, {d}. What time works for you? For example "10 AM" or "2:30 PM".',
      timeAsk: 'What time would you like? For example "10 AM" or "2:30 PM".',
      timeOutside: 'On {w} we are open {o} to {c}. Could you pick a time inside those hours?',
      timeOk: '{d} at {t} — noted. May I have your name for the booking?',
      nameAsk: 'May I have your name for the booking? Just your first name is enough.',
      nameOk: 'Thanks, {f}. And a phone number where we can reach you if anything changes?',
      phoneAsk: 'Could you share a phone number with at least 7 digits? We only use it if your appointment changes.',
      phoneOk: 'Almost done. Would you like a reminder the day before your appointment? Just say yes or no.',
      reminderAsk: 'Would you like a reminder the day before? Just say yes or no.',
      reminderYes: 'We will send you a reminder the day before.',
      reminderNo: 'No reminder — noted.',
      booked: 'You are booked! {s} on {d} at {t}, under the name {n}. Your booking reference is {r}. {rt} If anything changes, just call us at {ph} and mention your reference.',
      lost: 'Sorry — I lost track of the booking. Would you like to start over? Just say "book an appointment".',
      start: 'Of course! Which service would you like to book? For example: cleaning, whitening, a filling, a root canal, or an emergency visit. All services and prices are on this page.',
      cancelDone: 'Your appointment {r} has been cancelled. No charge — it was a demo booking. Would you like to book another time?',
      cancelMid: 'No problem — I stopped the booking. Nothing was booked. Would you like anything else?',
      cancelNone: 'You have no appointment booked with us at the moment. Would you like to book one?',
    },
  };

  function fill(template, vars) {
    return template.replace(/\{(\w+)\}/g, function (m, k) {
      return (vars[k] === undefined || vars[k] === null) ? m : vars[k];
    });
  }

  // Advance the booking from the visitor message. `catalog` is the
  // catalog module, `now` injects "today" (tests), `lang` picks
  // the reply language ('es' | 'en'). Returns
  // { ok, reply, card, done, step } — reply is the next question
  // or the confirmation text; card is the booking card once
  // confirmed (and null otherwise).
  function advance(conversation, message, catalog, options) {
    var opts = options || {};
    var now = opts.now || null;
    var randomFn = opts.randomFn || null;
    if (opts.lang === 'es' || opts.lang === 'en') conversation.lang = opts.lang;
    var lang = langOf(conversation, opts);
    var S = STRINGS[lang];
    var b = conversation.booking;
    var text = (message || '').trim();

    function fail(reply) {
      return { ok: false, reply: reply, card: null, done: false, step: conversation.step };
    }

    if (conversation.step === 'service') {
      var service = catalog.findService(text);
      if (!service) {
        return fail(S.serviceAsk);
      }
      b.serviceId = service.id;
      conversation.step = 'day';
      return {
        ok: true,
        reply: fill(S.serviceOk, {
          s: catalog.serviceName(service, lang),
          p: catalog.priceLabel(service, lang),
          m: service.durationMin,
          h: catalog.shortHoursLabel(lang),
        }),
        card: null, done: false, step: 'day',
      };
    }

    if (conversation.step === 'day') {
      var day = parseDay(text, now);
      if (!day) {
        return fail(fill(S.dayAsk, { h: catalog.shortHoursLabel(lang) }));
      }
      if (!catalog.isOpenDay(day.getDay())) {
        return fail(fill(S.dayClosed, { h: catalog.shortHoursLabel(lang) }));
      }
      b.day = day;
      b.dayLabel = formatDay(day, lang);
      conversation.step = 'time';
      return {
        ok: true,
        reply: fill(S.dayOk, { d: b.dayLabel }),
        card: null, done: false, step: 'time',
      };
    }

    if (conversation.step === 'time') {
      var parsed = parseTime(text);
      if (!parsed) {
        return fail(S.timeAsk);
      }
      if (!timeWithinHours(b.day, parsed.time24, catalog.HOURS)) {
        var dh = catalog.hoursForDay(b.day.getDay());
        return fail(fill(S.timeOutside, {
          w: (lang === 'es' ? WEEKDAYS_ES : WEEKDAYS)[b.day.getDay()],
          o: dh.open, c: dh.close,
        }));
      }
      b.time = parsed.label;
      b.time24 = parsed.time24;
      conversation.step = 'name';
      return {
        ok: true,
        reply: fill(S.timeOk, { d: b.dayLabel, t: b.time }),
        card: null, done: false, step: 'name',
      };
    }

    if (conversation.step === 'name') {
      if (text.length < 2 || /\?/.test(text) ||
          /how much|what time|where|price|cost|hours|open|cuanto|cuesta|precio|horario|donde|hora|seguro/i.test(text)) {
        return fail(S.nameAsk);
      }
      b.name = text.replace(/\s+/g, ' ').trim();
      conversation.step = 'phone';
      return {
        ok: true,
        reply: fill(S.nameOk, { f: b.name.split(' ')[0] }),
        card: null, done: false, step: 'phone',
      };
    }

    if (conversation.step === 'phone') {
      var digits = text.replace(/\D/g, '');
      if (digits.length < 7) {
        return fail(S.phoneAsk);
      }
      b.phone = text.trim();
      b.ref = generateRef(randomFn);
      conversation.step = 'reminder';
      return {
        ok: true,
        reply: S.phoneOk,
        card: null, done: false, step: 'reminder',
      };
    }

    if (conversation.step === 'reminder') {
      var norm = stripAccents(text);
      var yes = /\b(yes|yeah|yep|please|sure|ok|okay|si|claro|vale|por favor|de acuerdo)\b/.test(norm);
      var no = /\b(no|nope|not needed|don\'t|dont|no gracias)\b/.test(norm);
      if (!yes && !no) {
        return fail(S.reminderAsk);
      }
      b.reminder = yes;
      conversation.step = 'done';
      var service = catalog.getService(b.serviceId);
      conversation.confirmed = {
        ref: b.ref,
        service: service ? catalog.serviceName(service, lang) : b.serviceId,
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
      var reminderText = b.reminder ? S.reminderYes : S.reminderNo;
      return {
        ok: true,
        reply: fill(S.booked, {
          s: catalog.serviceName(service, lang),
          d: b.dayLabel, t: b.time, n: b.name, r: b.ref,
          rt: reminderText, ph: catalog.BUSINESS.phone,
        }),
        card: card, done: true, step: 'done',
      };
    }

    return fail(S.lost);
  }

  function startBooking(conversation, opts) {
    conversation.step = 'service';
    conversation.booking = {
      serviceId: null, day: null, dayLabel: null, time: null,
      time24: null, name: null, phone: null, reminder: null, ref: null,
    };
    return STRINGS[langOf(conversation, opts)].start;
  }

  function cancelBooking(conversation, opts) {
    var S = STRINGS[langOf(conversation, opts)];
    if (conversation.confirmed) {
      var ref = conversation.confirmed.ref;
      conversation.confirmed = null;
      conversation.step = 'idle';
      return fill(S.cancelDone, { r: ref });
    }
    if (conversation.step !== 'idle' && conversation.step !== 'done') {
      conversation.step = 'idle';
      return S.cancelMid;
    }
    return S.cancelNone;
  }

  return {
    WEEKDAYS: WEEKDAYS,
    WEEKDAYS_ES: WEEKDAYS_ES,
    WEEKDAY_SHORT: WEEKDAY_SHORT,
    WEEKDAY_SHORT_ES: WEEKDAY_SHORT_ES,
    DEFAULT_LANG: DEFAULT_LANG,
    CLINIC_TIME_ZONE: CLINIC_TIME_ZONE,
    clinicToday: clinicToday,
    addDays: addDays,
    shortDayLabel: shortDayLabel,
    timeSlots: timeSlots,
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
