/**
 * agent.js — Rule-based receptionist for Bright Smile Dental
 *
 * Intent detection + the rule-based receptionist (price, hours,
 * location, insurance, booking flow, cancellation, reminder,
 * honest "I don't know" with a human offer). Every price, hour,
 * service and address comes from catalog.js; every booking fact
 * comes from booking.js. Nothing is invented.
 *
 * Bilingual: intents are detected in Spanish and English, and
 * every answer is in the conversation language (`conversation.lang`,
 * Spanish by default). The language travels with the conversation
 * so the whole booking flow answers in the visitor's language.
 *
 * This is the FALLBACK agent: the live demo MUST answer through
 * Gemini via the backend. The rule-based agent only answers when
 * the backend is down (or has no key yet), so the demo never
 * breaks — and it is also the ground truth the Gemini prompt is
 * built from.
 *
 * Used by: browser (script tag), Node backend (require), tests.
 * No ES module syntax — classic script for GitHub Pages compatibility.
 */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();               // Node / tests
  } else {
    root.DentalAgent = factory();             // Browser
  }
}(typeof self !== 'undefined' ? self : this, function () {

  'use strict';

  // ── Normalise ────────────────────────────────────────────────
  // Lowercase, strip accents, collapse whitespace. Matching is
  // accent-insensitive so "téléfono" and "telefono" both hit.
  function normalize(text) {
    return (text || '')
      .toLowerCase()
      .replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e')
      .replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o')
      .replace(/[úùü]/g, 'u').replace(/ñ/g, 'n')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // ── Intent keywords ──────────────────────────────────────────
  // Phrases (not single words) keep "how much is a cleaning"
  // (price) apart from "book a cleaning" (booking), and "I have
  // pain" (emergency service) apart from "cancel my appointment"
  // (cancel). Priority order breaks ties: human > cancel >
  // booking > price > hours > location > insurance > greeting.
  // Spanish phrases sit next to the English ones.
  var INTENT_KEYWORDS = {
    human: [
      'talk to a human', 'talk to someone', 'real person', 'a human',
      'human please', 'speak to someone', 'speak with someone',
      'operator', 'representative', 'real agent', 'a person',
      'speak to a person', 'talk to a person', 'customer service',
      'hablar con una persona', 'hablar con alguien', 'persona real',
      'un humano', 'hablar con un humano', 'operador', 'representante',
      'quiero hablar con alguien', 'atencion al cliente',
      'hablar con una persona real', 'una persona de verdad',
    ],
    cancel: [
      'cancel my appointment', 'cancel my booking', 'cancel the appointment',
      'cancel appointment', 'cancel booking', 'cancel it', 'cancel my visit',
      'i need to cancel', 'want to cancel', 'please cancel',
      'cancelar mi cita', 'cancelar la cita', 'cancelar mi reserva',
      'cancelar cita', 'cancelar reserva', 'quiero cancelar',
      'cancela mi cita', 'cancelar', 'necesito cancelar',
    ],
    booking: [
      'book an appointment', 'book a visit', 'book appointment',
      'make an appointment', 'schedule an appointment', 'schedule a visit',
      'i want to book', 'i would like to book', 'i need an appointment',
      'book a cleaning', 'book whitening', 'book a filling',
      'book a root canal', 'book an emergency', 'book a consultation',
      'book', 'appointment', 'reserve', 'booking', 'schedule',
      'reservar una cita', 'reservar cita', 'quiero reservar',
      'agendar una cita', 'pedir una cita', 'quiero una cita',
      'reservar', 'cita', 'reserva', 'agendar',
      'reservar una limpieza', 'reservar un blanqueamiento',
    ],
    price: [
      'how much', 'how much is', 'how much does', 'what is the price',
      'whats the price', 'what does it cost', 'how much do you charge',
      'price of', 'price for', 'cost of', 'cost for', 'how expensive',
      'price list', 'your prices', 'what are your prices', 'pricing',
      'does it cost', 'is it free', 'is the consultation free',
      'cost', 'price', 'free',
      'cuanto cuesta', 'cuanto es', 'que precio', 'cuanto vale',
      'precio de', 'precio', 'costo', 'cuesta', 'precios',
      'es gratis', 'la consulta es gratis', 'cuanto cobran',
    ],
    hours: [
      'what are your hours', 'what time do you open', 'what time do you close',
      'when do you open', 'when do you close', 'are you open',
      'opening hours', 'business hours', 'what time are you open',
      'open today', 'open on sunday', 'open on saturday', 'hours',
      'are you open today', 'are you open tomorrow', 'when are you open',
      'cual es el horario', 'horario', 'a que hora abren',
      'a que hora cierran', 'cuando abren', 'cuando cierran',
      'estan abiertos', 'estan abierto', 'horario de atencion',
      'que dias abren', 'abren hoy', 'abren manana', 'abren el domingo',
    ],
    location: [
      'where are you', 'where is the clinic', 'your address',
      'what is your address', 'location', 'address', 'how do i get there',
      'where are you located', 'directions', 'parking',
      'donde estan', 'donde queda', 'direccion', 'ubicacion',
      'como llego', 'estacionamiento', 'donde estan ubicados',
    ],
    insurance: [
      'insurance', 'do you take insurance', 'do you accept insurance',
      'do you accept my insurance', 'ppo', 'dental plan', 'coverage',
      'do you take delta', 'do you take cigna', 'do you take aetna',
      'do you take metlife', 'medicaid', 'medicare',
      'seguro', 'seguro dental', 'aceptan seguro', 'tienen seguro',
      'aceptan mi seguro', 'plan dental', 'cobertura',
      'aceptan delta', 'aceptan cigna', 'aceptan aetna',
    ],
    greeting: [
      'hello', 'hi', 'hey', 'good morning', 'good afternoon',
      'good evening', 'hola', 'buenas', 'how are you',
      'buenos dias', 'buenas tardes', 'buenas noches', 'que tal',
      'como estas', 'saludos',
    ],
  };

  var INTENT_ORDER = ['human', 'cancel', 'booking', 'price', 'hours', 'location', 'insurance', 'greeting'];

  // A multi-word phrase matches as a substring; a single word
  // matches on word boundaries only, so "hi" does not fire inside
  // "this" and "book" does not fire inside "facebook".
  function phraseHit(norm, phrase) {
    var p = normalize(phrase);
    if (p.indexOf(' ') !== -1) return norm.indexOf(p) !== -1;
    return new RegExp('\\b' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(norm);
  }

  function detectIntent(message) {
    var norm = normalize(message);
    if (!norm) return 'other';
    for (var i = 0; i < INTENT_ORDER.length; i++) {
      var intent = INTENT_ORDER[i];
      var phrases = INTENT_KEYWORDS[intent];
      for (var k = 0; k < phrases.length; k++) {
        if (phraseHit(norm, phrases[k])) return intent;
      }
    }
    return 'other';
  }

  // ── Answers ──────────────────────────────────────────────────
  // Every answer in both languages. `{s}` = service name,
  // `{p}` = price sentence, `{m}` = minutes, `{d}` = description,
  // `{list}` = all prices, `{h}` = hours label, `{a}` = address,
  // `{ph}` = phone, `{i}` = insurance label.

  var STRINGS = {
    es: {
      greeting: '¡Hola! Bienvenido a Bright Smile Dental en Miami. Soy Sofía, la recepcionista con IA — te digo precios y horarios, y reservo tu cita en menos de un minuto. ¿Qué necesitas?',
      priceService: 'La {s} cuesta desde ${p}. Dura unos {m} minutos. {d} ¿Quieres que te la reserve?',
      priceServiceFree: 'La {s} es gratis. Dura unos {m} minutos. {d} ¿Quieres que te la reserve?',
      priceList: 'Estos son nuestros precios: {list}. ¿Por qué servicio preguntabas? También puedo reservártelo ahora mismo.',
      hours: 'Estamos abiertos {h} Puedes reservar en línea aquí cuando quieras — estoy aquí 24/7.',
      location: 'Estamos en {a}. Nos encuentras en la Calle Ocho, en el corazón de La Pequeña Habana. Hay estacionamiento gratis detrás del edificio.',
      insurance: '{i} ¿Qué plan tienes? Puedo anotarlo en tu reserva.',
      human: 'Claro — ya marqué esta conversación y un miembro de nuestro equipo te llamará al {ph} en horario de oficina. ¿Te ayudo en algo más mientras tanto?',
      other: 'Puedo ayudarte con precios, horarios, ubicación, seguro o a reservar una cita. ¿Qué quieres saber? Por ejemplo, pregunta "¿Cuánto cuesta una limpieza?" o di "Quiero reservar una cita".',
      continueBooking: ' ¿Seguimos con tu reserva?',
    },
    en: {
      greeting: 'Hello! Welcome to Bright Smile Dental in Miami. I am the AI receptionist — I can tell you our prices and hours, and book your appointment in under a minute. What do you need?',
      priceService: 'The {s} costs from ${p}. It takes about {m} minutes. {d} Would you like me to book it for you?',
      priceServiceFree: 'The {s} is free. It takes about {m} minutes. {d} Would you like me to book it for you?',
      priceList: 'Here are our prices: {list}. Which service were you asking about? I can also book it for you right now.',
      hours: 'We are open {h} You can book online here any time — I am here 24/7.',
      location: 'We are at {a}. You can find us on Calle Ocho, in the heart of Little Havana. Free parking is available behind the building.',
      insurance: '{i} Which plan do you have? I can note it on your booking.',
      human: 'Of course — I have flagged this conversation and a member of our team will call you back at {ph} during office hours. Is there anything else I can help you with meanwhile?',
      other: 'I can help you with our prices, opening hours, location, insurance, or booking an appointment. What would you like to know? For example, ask "How much is a cleaning?" or say "I want to book an appointment".',
      continueBooking: ' Shall we continue with your booking?',
    },
  };

  function fill(template, vars) {
    return template.replace(/\{(\w+)\}/g, function (m, k) {
      return (vars[k] === undefined || vars[k] === null) ? m : vars[k];
    });
  }

  // ── Agent ────────────────────────────────────────────────────

  function createAgent(catalog, booking) {
    function servicesListText(lang) {
      return catalog.listServices().map(function (s) {
        return catalog.serviceName(s, lang) + ' — ' + catalog.priceLabel(s, lang);
      }).join(', ');
    }

    function priceAnswer(message, lang) {
      var S = STRINGS[lang];
      var service = catalog.findService(message);
      if (service) {
        var tpl = service.priceUSD === 0 ? S.priceServiceFree : S.priceService;
        return fill(tpl, {
          s: catalog.serviceName(service, lang),
          p: service.priceUSD,
          m: service.durationMin,
          d: catalog.serviceDescription(service, lang),
        });
      }
      return fill(S.priceList, { list: servicesListText(lang) });
    }

    function hoursAnswer(lang) {
      return fill(STRINGS[lang].hours, { h: catalog.hoursLabel(lang) });
    }

    function locationAnswer(lang) {
      return fill(STRINGS[lang].location, { a: catalog.BUSINESS.address });
    }

    function insuranceAnswer(lang) {
      return fill(STRINGS[lang].insurance, { i: catalog.insuranceLabel(lang) });
    }

    function greetingAnswer(lang) {
      return STRINGS[lang].greeting;
    }

    function humanAnswer(lang) {
      return fill(STRINGS[lang].human, { ph: catalog.BUSINESS.phone });
    }

    function otherAnswer(lang) {
      return STRINGS[lang].other;
    }

    // answer(message, conversation, opts) -> { intent, lang, text,
    // card, needsHuman, conversation }. `conversation` is the
    // object from booking.createConversation(); it is mutated in
    // place. `opts.lang` ('es' | 'en') switches the reply language.
    function answer(message, conversation, opts) {
      if (opts && (opts.lang === 'es' || opts.lang === 'en')) conversation.lang = opts.lang;
      var lang = (conversation.lang === 'en') ? 'en' : 'es';
      var S = STRINGS[lang];

      function result(intent, text, card, needsHuman) {
        return {
          intent: intent, lang: lang, text: text,
          card: card || null, needsHuman: !!needsHuman,
          conversation: conversation,
        };
      }

      conversation.turns += 1;

      // 1. Human request always wins, even mid-booking.
      if (detectIntent(message) === 'human') {
        return result('human', humanAnswer(lang), null, true);
      }

      // 2. Cancel wins, even mid-booking.
      if (detectIntent(message) === 'cancel') {
        var cancelled = booking.cancelBooking(conversation);
        return result('cancel', cancelled, null, false);
      }

      // 3. Mid-booking: every message advances the flow, unless it
      // is clearly a question about something else (price/hours).
      if (conversation.step !== 'idle' && conversation.step !== 'done') {
        var qIntent = detectIntent(message);
        if (qIntent === 'price' || qIntent === 'hours' || qIntent === 'location' || qIntent === 'insurance') {
          var quick = qIntent === 'price' ? priceAnswer(message, lang)
            : qIntent === 'hours' ? hoursAnswer(lang)
            : qIntent === 'location' ? locationAnswer(lang)
            : insuranceAnswer(lang);
          return result(qIntent, quick + S.continueBooking, null, false);
        }
        var res = booking.advance(conversation, message, catalog, { now: opts && opts.now ? opts.now : null });
        return result('booking', res.reply, res.card, false);
      }

      // 4. Fresh intent.
      var intent = detectIntent(message);
      if (intent === 'booking') {
        var first = booking.startBooking(conversation);
        // If the visitor already named the service ("Quiero
        // reservar una limpieza"), skip straight to the day step
        // instead of asking which service again.
        var res2 = booking.advance(conversation, message, catalog, { now: opts && opts.now ? opts.now : null });
        if (res2.ok) return result('booking', res2.reply, res2.card, false);
        return result('booking', first, null, false);
      }
      if (intent === 'price') {
        return result('price', priceAnswer(message, lang), null, false);
      }
      if (intent === 'hours') {
        return result('hours', hoursAnswer(lang), null, false);
      }
      if (intent === 'location') {
        return result('location', locationAnswer(lang), null, false);
      }
      if (intent === 'insurance') {
        return result('insurance', insuranceAnswer(lang), null, false);
      }
      if (intent === 'greeting') {
        // "hi" + a service ("hi, how much is whitening?") is a price question.
        if (catalog.findService(message)) {
          return result('price', priceAnswer(message, lang), null, false);
        }
        return result('greeting', greetingAnswer(lang), null, false);
      }
      return result('other', otherAnswer(lang), null, false);
    }

    return {
      detectIntent: detectIntent,
      answer: answer,
      normalize: normalize,
    };
  }

  return {
    createAgent: createAgent,
    detectIntent: detectIntent,
    normalize: normalize,
    INTENT_ORDER: INTENT_ORDER,
  };
}));
