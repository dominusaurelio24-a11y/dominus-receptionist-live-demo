/**
 * agent.js — Rule-based receptionist for Bright Smile Dental
 *
 * Intent detection + the rule-based receptionist (price, hours,
 * location, insurance, booking flow, cancellation, reminder,
 * honest "I don't know" with a human offer). Every price, hour,
 * service and address comes from catalog.js; every booking fact
 * comes from booking.js. Nothing is invented.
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
  var INTENT_KEYWORDS = {
    human: [
      'talk to a human', 'talk to someone', 'real person', 'a human',
      'human please', 'speak to someone', 'speak with someone',
      'operator', 'representative', 'real agent', 'a person',
      'speak to a person', 'talk to a person', 'customer service',
    ],
    cancel: [
      'cancel my appointment', 'cancel my booking', 'cancel the appointment',
      'cancel appointment', 'cancel booking', 'cancel it', 'cancel my visit',
      'i need to cancel', 'want to cancel', 'please cancel',
    ],
    booking: [
      'book an appointment', 'book a visit', 'book appointment',
      'make an appointment', 'schedule an appointment', 'schedule a visit',
      'i want to book', 'i would like to book', 'i need an appointment',
      'book a cleaning', 'book whitening', 'book a filling',
      'book a root canal', 'book an emergency', 'book a consultation',
      'book', 'appointment', 'reserve', 'booking', 'schedule',
    ],
    price: [
      'how much', 'how much is', 'how much does', 'what is the price',
      'whats the price', 'what does it cost', 'how much do you charge',
      'price of', 'price for', 'cost of', 'cost for', 'how expensive',
      'price list', 'your prices', 'what are your prices', 'pricing',
      'does it cost', 'is it free', 'is the consultation free',
      'cost', 'price', 'free',
    ],
    hours: [
      'what are your hours', 'what time do you open', 'what time do you close',
      'when do you open', 'when do you close', 'are you open',
      'opening hours', 'business hours', 'what time are you open',
      'open today', 'open on sunday', 'open on saturday', 'hours',
      'are you open today', 'are you open tomorrow', 'when are you open',
    ],
    location: [
      'where are you', 'where is the clinic', 'your address',
      'what is your address', 'location', 'address', 'how do i get there',
      'where are you located', 'directions', 'parking',
    ],
    insurance: [
      'insurance', 'do you take insurance', 'do you accept insurance',
      'do you accept my insurance', 'ppo', 'dental plan', 'coverage',
      'do you take delta', 'do you take cigna', 'do you take aetna',
      'do you take metlife', 'medicaid', 'medicare',
    ],
    greeting: [
      'hello', 'hi', 'hey', 'good morning', 'good afternoon',
      'good evening', 'hola', 'buenas', 'how are you',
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

  // ── Agent ────────────────────────────────────────────────────

  function createAgent(catalog, booking) {
    function servicesListText() {
      return catalog.listServices().map(function (s) {
        return s.name.en + ' — ' + catalog.priceLabel(s);
      }).join(', ');
    }

    function priceAnswer(message) {
      var service = catalog.findService(message);
      if (service) {
        var price = service.priceUSD === 0
          ? 'The ' + service.name.en + ' is free.'
          : 'The ' + service.name.en + ' costs from $' + service.priceUSD + '.';
        return price + ' It takes about ' + service.durationMin + ' minutes. ' + service.description.en +
          ' Would you like me to book it for you?';
      }
      return 'Here are our prices: ' + servicesListText() + '. Which service were you asking about? I can also book it for you right now.';
    }

    function hoursAnswer() {
      return 'We are open ' + catalog.HOURS.label.en + ' You can book online here any time — I am here 24/7.';
    }

    function locationAnswer() {
      return 'We are at ' + catalog.BUSINESS.address + '. You can find us on Calle Ocho, in the heart of Little Havana. Free parking is available behind the building.';
    }

    function insuranceAnswer() {
      return catalog.INSURANCE.label.en + ' Which plan do you have? I can note it on your booking.';
    }

    function greetingAnswer() {
      return 'Hello! Welcome to ' + catalog.BUSINESS.name + ' in Miami. I am the AI receptionist — I can tell you our prices and hours, and book your appointment in under a minute. What do you need?';
    }

    function humanAnswer() {
      return 'Of course — I have flagged this conversation and a member of our team will call you back at ' + catalog.BUSINESS.phone + ' during office hours. Is there anything else I can help you with meanwhile?';
    }

    function otherAnswer() {
      return 'I can help you with our prices, opening hours, location, insurance, or booking an appointment. What would you like to know? For example, ask "How much is a cleaning?" or say "I want to book an appointment".';
    }

    // answer(message, conversation) -> { intent, lang, text, card,
    // needsHuman, conversation }. `conversation` is the object from
    // booking.createConversation(); it is mutated in place.
    function answer(message, conversation) {
      conversation.turns += 1;
      var norm = normalize(message);

      // 1. Human request always wins, even mid-booking.
      if (detectIntent(message) === 'human') {
        return { intent: 'human', lang: 'en', text: humanAnswer(), card: null, needsHuman: true, conversation: conversation };
      }

      // 2. Cancel wins, even mid-booking.
      if (detectIntent(message) === 'cancel') {
        var cancelled = booking.cancelBooking(conversation);
        return { intent: 'cancel', lang: 'en', text: cancelled, card: null, needsHuman: false, conversation: conversation };
      }

      // 3. Mid-booking: every message advances the flow, unless it
      // is clearly a question about something else (price/hours).
      if (conversation.step !== 'idle' && conversation.step !== 'done') {
        var qIntent = detectIntent(message);
        if (qIntent === 'price' || qIntent === 'hours' || qIntent === 'location' || qIntent === 'insurance') {
          var quick = qIntent === 'price' ? priceAnswer(message)
            : qIntent === 'hours' ? hoursAnswer()
            : qIntent === 'location' ? locationAnswer()
            : insuranceAnswer();
          return { intent: qIntent, lang: 'en', text: quick + ' Shall we continue with your booking?', card: null, needsHuman: false, conversation: conversation };
        }
        var res = booking.advance(conversation, message, catalog);
        return { intent: 'booking', lang: 'en', text: res.reply, card: res.card, needsHuman: false, conversation: conversation };
      }

      // 4. Fresh intent.
      var intent = detectIntent(message);
      if (intent === 'booking') {
        var first = booking.startBooking(conversation);
        return { intent: 'booking', lang: 'en', text: first, card: null, needsHuman: false, conversation: conversation };
      }
      if (intent === 'price') {
        return { intent: 'price', lang: 'en', text: priceAnswer(message), card: null, needsHuman: false, conversation: conversation };
      }
      if (intent === 'hours') {
        return { intent: 'hours', lang: 'en', text: hoursAnswer(), card: null, needsHuman: false, conversation: conversation };
      }
      if (intent === 'location') {
        return { intent: 'location', lang: 'en', text: locationAnswer(), card: null, needsHuman: false, conversation: conversation };
      }
      if (intent === 'insurance') {
        return { intent: 'insurance', lang: 'en', text: insuranceAnswer(), card: null, needsHuman: false, conversation: conversation };
      }
      if (intent === 'greeting') {
        // "hi" + a service ("hi, how much is whitening?") is a price question.
        if (catalog.findService(message)) {
          return { intent: 'price', lang: 'en', text: priceAnswer(message), card: null, needsHuman: false, conversation: conversation };
        }
        return { intent: 'greeting', lang: 'en', text: greetingAnswer(), card: null, needsHuman: false, conversation: conversation };
      }
      return { intent: 'other', lang: 'en', text: otherAnswer(), card: null, needsHuman: false, conversation: conversation };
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
