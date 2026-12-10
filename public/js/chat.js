/**
 * chat.js — Chat UI for the Bright Smile Dental live demo
 *
 * Sends the visitor message to POST /api/chat with the active
 * language (`lang`: 'es' by default, 'en' with the toggle). When
 * the backend answers 503 (no Gemini key yet), 502 or is
 * unreachable, it falls back to the rule-based receptionist in
 * the browser (agent.js + booking.js + catalog.js), so the demo
 * never breaks. The fallback answers from the same catalogue,
 * so prices, hours and bookings are identical either way.
 *
 * The page speaks Spanish by default; the ES | EN toggle in the
 * top bar and in the chat header switches every text on the page
 * without reloading: title, hero, chips, placeholder, services,
 * chat answers and the booking flow.
 *
 * BUG FIX (v2): the v1 `initBrowser` used `root.DentalCatalog`,
 * but `root` is a parameter of the outer IIFE, not visible inside
 * this factory — the browser threw `root is not defined`, the chat
 * never started (no greeting, no listeners) and every Send did a
 * native form submit that reloaded the page. The global object is
 * now captured INSIDE the factory (`globalObj`). The form also
 * carries `onsubmit="return false;"` in the HTML, so even if the
 * script failed, sending can never reload the page.
 *
 * TAP-TO-BOOK (v3): after every bot reply the panel under the
 * chat shows the buttons for the current booking step (service /
 * day / time / yes-no) plus a "Step N of 5" progress indicator,
 * so the whole booking can be done by tapping. Every button
 * sends its message through sendMessage as if typed. When the
 * backend answers, the server returns `step` + `bookingDay` and
 * the local flow syncs from them (syncFromServer), because the
 * local conversation would otherwise stay at 'idle'.
 *
 * Pure helpers (buildPayload, renderCardHtml, QUICK_REPLIES,
 * UI_TEXTS) are exported for tests; the DOM controller only runs
 * in the browser.
 */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();          // Node / tests
  } else {
    root.DentalChat = factory();         // Browser
  }
}(typeof self !== 'undefined' ? self : this, function () {

  'use strict';

  // Same pattern as Aura: the GitHub Pages site calls the Render
  // backend by absolute URL; when the page itself is served by
  // Render (same origin) the calls stay relative.
  var RENDER_BACKEND_URL = 'https://dominus-receptionist-demo-backend.onrender.com';

  // The global object, captured INSIDE the factory. The outer
  // IIFE's `root` is NOT in scope here (v1 bug).
  var globalObj = (typeof self !== 'undefined') ? self
    : (typeof window !== 'undefined') ? window
    : (typeof globalThis !== 'undefined') ? globalThis : null;

  function apiBase() {
    if (typeof window !== 'undefined' && window.location &&
        window.location.hostname.indexOf('onrender.com') !== -1) {
      return '';
    }
    return RENDER_BACKEND_URL;
  }

  var API_URL = apiBase() + '/api/chat';

  var DEFAULT_LANG = 'es';

  var QUICK_REPLIES = {
    es: [
      '¿Cuánto cuesta una limpieza?',
      '¿Cuál es el horario?',
      'Quiero reservar una cita',
      '¿Aceptan seguro?',
    ],
    en: [
      'How much is a cleaning?',
      'What are your hours?',
      'I want to book an appointment',
      'Do you take insurance?',
    ],
  };

  function quickReplies(lang) {
    return QUICK_REPLIES[lang === 'en' ? 'en' : 'es'];
  }

  // Every static text on the page, in both languages. Elements
  // carry `data-i18n="<key>"` and the toggle rewrites them.
  var UI_TEXTS = {
    es: {
      docTitle: 'Bright Smile Dental — Miami | Reserva en segundos',
      heroTitle: 'Tu sonrisa, nuestra prioridad.',
      heroLede: 'La clínica dental amiga de Miami, en la Calle Ocho. Reserva tu cita en segundos — nuestra recepcionista con IA está aquí 24/7.',
      heroPoint1: 'Citas en la misma semana',
      heroPoint2: 'La mayoría de los seguros PPO aceptados',
      heroPoint3: 'Urgencias el mismo día',
      demoNote: 'Demo en vivo — clínica ficticia. Prueba la recepcionista: pregunta un precio, el horario o reserva una cita. No se reserva ninguna cita real ni se cobra nada.',
      curiosityTitle: '¿Sabías que…?',
      curiosityText: 'La mayoría de las caries no duelen hasta que ya es tarde. Una revisión a tiempo lo cambia todo — pregúntame por la limpieza.',
      chatName: 'Sofía',
      chatStatus: 'En línea 24/7 — pregunta o reserva aquí mismo',
      liveBadge: '● EN VIVO',
      demoBadge: '● MODO DEMO',
      inputPlaceholder: 'Pregunta un precio, el horario o reserva una cita…',
      sendButton: 'Enviar',
      servicesTitle: 'Nuestros servicios y precios',
      servicesSub: 'Precios transparentes, sin sorpresas. Pregúntale a la recepcionista por cualquiera de ellos — o reserva desde el chat.',
      bookButton: 'Reservar',
      durationText: 'Unos {m} minutos',
      infoHoursTitle: '🕐 Horario',
      infoInsuranceTitle: '🛡️ Seguro',
      infoFindTitle: '📍 Encuéntranos',
      infoFindText: '1234 SW 8th Street, Miami, FL 33135 — en la Calle Ocho, en el corazón de La Pequeña Habana. Estacionamiento gratis detrás del edificio.',
      footerFine: 'Demo en vivo de DOMINUS. Clínica ficticia: servicios, precios, horarios y dirección son datos de demostración. La recepcionista solo reserva citas de demostración — ninguna cita es real y nunca se cobra nada.',
      greeting: '¡Hola! Bienvenido a Bright Smile Dental en Miami. Soy Sofía, tu recepcionista con IA — te digo precios y horarios, y reservo tu cita en menos de un minuto. ¿Qué necesitas?',
      typing: 'Escribiendo…',
      langChanged: 'Ahora hablamos en español. ¿En qué te ayudo?',
      cardTitle: '✅ Cita confirmada (demo)',
      cardRef: 'Referencia',
      cardService: 'Servicio',
      cardDay: 'Día',
      cardTime: 'Hora',
      cardName: 'Nombre',
      cardReminder: 'Recordatorio',
      cardReminderYes: 'Sí — día antes',
      cardReminderNo: 'No',
      stepOf: 'Paso {n} de 5',
      stepNames: ['Servicio', 'Día', 'Hora', 'Tus datos', 'Confirmación'],
      today: 'Hoy',
      tomorrow: 'Mañana',
      yes: 'Sí',
      no: 'No',
      bookAnother: 'Reservar otra cita',
    },
    en: {
      docTitle: 'Bright Smile Dental — Miami | Book in seconds',
      heroTitle: 'Your smile, our priority.',
      heroLede: 'Miami\'s friendly dental clinic on Calle Ocho. Book your appointment in seconds — our AI receptionist is here 24/7.',
      heroPoint1: 'Same-week appointments',
      heroPoint2: 'Most PPO insurance accepted',
      heroPoint3: 'Emergency visits the same day',
      demoNote: 'Live demo — fictional clinic. Try the receptionist: ask for a price, our hours, or book an appointment. No real appointment is booked and no payment is taken.',
      curiosityTitle: 'Did you know…?',
      curiosityText: 'Most cavities don\'t hurt until it\'s too late. A check-up in time changes everything — ask me about a cleaning.',
      chatName: 'Sofia',
      chatStatus: 'Available 24/7 — ask anything or book right here',
      liveBadge: '● LIVE',
      demoBadge: '● DEMO MODE',
      inputPlaceholder: 'Ask about a price, hours, or book a visit…',
      sendButton: 'Send',
      servicesTitle: 'Our services & prices',
      servicesSub: 'Transparent prices, no surprises. Ask the receptionist about any of them — or book right from the chat.',
      bookButton: 'Book this',
      durationText: 'About {m} minutes',
      infoHoursTitle: '🕐 Hours',
      infoInsuranceTitle: '🛡️ Insurance',
      infoFindTitle: '📍 Find us',
      infoFindText: '1234 SW 8th Street, Miami, FL 33135 — on Calle Ocho, in the heart of Little Havana. Free parking behind the building.',
      footerFine: 'Live demo by DOMINUS. Fictional clinic: services, prices, hours and address are demo data. The receptionist books demo appointments only — nothing here is a real appointment and no payment is ever taken.',
      greeting: 'Hello! Welcome to Bright Smile Dental in Miami. I am Sofia, your AI receptionist — I can tell you our prices and hours, and book your appointment in under a minute. What do you need?',
      typing: 'Typing…',
      langChanged: 'Now speaking English. How can I help?',
      cardTitle: '✅ Appointment confirmed (demo)',
      cardRef: 'Reference',
      cardService: 'Service',
      cardDay: 'Day',
      cardTime: 'Time',
      cardName: 'Name',
      cardReminder: 'Reminder',
      cardReminderYes: 'Yes — day before',
      cardReminderNo: 'No',
      stepOf: 'Step {n} of 5',
      stepNames: ['Service', 'Day', 'Time', 'Your details', 'Confirmation'],
      today: 'Today',
      tomorrow: 'Tomorrow',
      yes: 'Yes',
      no: 'No',
      bookAnother: 'Book another appointment',
    },
  };

  function uiText(lang) {
    return UI_TEXTS[lang === 'en' ? 'en' : 'es'];
  }

  function newSessionId() {
    return 'web-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
  }

  function buildPayload(message, sessionId, lang) {
    return {
      message: message,
      sessionId: sessionId || 'default',
      lang: (lang === 'en') ? 'en' : 'es',
    };
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // Render the small inline markdown the receptionist uses
  // (**bold**, *italic*) as HTML (David, 10 dic 2026: the chat
  // showed the asterisks literally). Everything is escaped first,
  // so no markup from the reply — or the visitor — can leak in.
  // Newlines are left as-is: .msg uses white-space: pre-wrap.
  function renderInline(text) {
    var html = escapeHtml(text);
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    return html;
  }

  // Render a booking confirmation card as HTML. Returns '' when
  // the card is not a booking card. Labels follow `lang`.
  function renderCardHtml(card, lang) {
    if (!card || card.type !== 'booking') return '';
    var T = uiText(lang);
    var price = (card.priceUSD === 0 || card.priceUSD === null || typeof card.priceUSD === 'undefined')
      ? ((lang === 'en') ? 'Free consultation' : 'Consulta gratis')
      : ((lang === 'en') ? 'from $' + card.priceUSD : 'desde $' + card.priceUSD);
    return '<div class="booking-card">' +
      '<h4>' + escapeHtml(T.cardTitle) + '</h4>' +
      '<dl>' +
      '<dt>' + escapeHtml(T.cardRef) + '</dt><dd>' + escapeHtml(card.ref) + '</dd>' +
      '<dt>' + escapeHtml(T.cardService) + '</dt><dd>' + escapeHtml(card.service) + ' — ' + escapeHtml(price) + '</dd>' +
      '<dt>' + escapeHtml(T.cardDay) + '</dt><dd>' + escapeHtml(card.day) + '</dd>' +
      '<dt>' + escapeHtml(T.cardTime) + '</dt><dd>' + escapeHtml(card.time) + '</dd>' +
      '<dt>' + escapeHtml(T.cardName) + '</dt><dd>' + escapeHtml(card.name) + '</dd>' +
      '<dt>' + escapeHtml(T.cardReminder) + '</dt><dd>' + (card.reminder ? escapeHtml(T.cardReminderYes) : escapeHtml(T.cardReminderNo)) + '</dd>' +
      '</dl></div>';
  }

  // ── Browser controller (DOM only) ──────────────────────────

  function initBrowser() {
    if (typeof document === 'undefined') return;
    var catalog = globalObj.DentalCatalog;
    var bookingLib = globalObj.DentalBooking;
    var agentLib = globalObj.DentalAgent;

    var lang = DEFAULT_LANG;
    var sessionId = newSessionId();
    var conversation = bookingLib.createConversation(sessionId, lang);
    var localAgent = agentLib.createAgent(catalog, bookingLib);
    var liveMode = true;

    var liveBadge = document.getElementById('chat-live-badge');
    var statusEl = document.getElementById('chat-status');
    var messagesEl = document.getElementById('chat-messages');
    var form = document.getElementById('chat-form');
    var input = document.getElementById('chat-input');
    var chipsEl = document.getElementById('chat-chips');
    var actionsEl = document.getElementById('chat-actions');
    var grid = document.getElementById('services-grid');
    var headerHours = document.getElementById('header-hours');
    var infoHours = document.getElementById('info-hours');
    var infoInsurance = document.getElementById('info-insurance');

    function T() { return uiText(lang); }

    // Scroll the chat so the START of a new message is visible:
    // a long reply is read top-down, nobody should have to scroll
    // up to find where it begins (David, 10 dic 2026). Short
    // messages still land at the bottom (clamped), so the view
    // never leaves empty space below them.
    function scrollToMessage(div) {
      var max = messagesEl.scrollHeight - messagesEl.clientHeight;
      if (!(max > 0)) { messagesEl.scrollTop = messagesEl.scrollHeight; return; }
      var top = (div && typeof div.offsetTop === 'number') ? div.offsetTop : max;
      messagesEl.scrollTop = Math.min(top, max);
    }

    function addMessage(text, who) {
      var div = document.createElement('div');
      div.className = 'msg ' + who;
      div.innerHTML = renderInline(text);
      messagesEl.appendChild(div);
      scrollToMessage(div);
      return div;
    }

    function showTyping() {
      var div = document.createElement('div');
      div.className = 'msg bot typing';
      var i;
      for (i = 0; i < 3; i++) {
        var dot = document.createElement('span');
        dot.className = 'dot';
        div.appendChild(dot);
      }
      messagesEl.appendChild(div);
      scrollToMessage(div);
      return div;
    }

    function addCard(card) {
      var html = renderCardHtml(card, lang);
      if (!html) return;
      var div = document.createElement('div');
      div.innerHTML = html;
      var node = div.firstChild;
      messagesEl.appendChild(node);
      scrollToMessage(node);
    }

    function setLiveMode(live) {
      liveMode = live;
      if (!liveBadge) return;
      if (live) {
        liveBadge.textContent = T().liveBadge;
        liveBadge.classList.remove('off');
        statusEl.textContent = T().chatStatus;
      } else {
        liveBadge.textContent = T().demoBadge;
        liveBadge.classList.add('off');
        statusEl.textContent = T().chatStatus;
      }
    }

    function renderChips() {
      if (!chipsEl) return;
      chipsEl.innerHTML = '';
      quickReplies(lang).forEach(function (msg) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-msg', msg);
        btn.textContent = msg;
        chipsEl.appendChild(btn);
      });
    }

    // ── Tap-to-book actions ──────────────────────────────────
    // The booking flow must be doable by tapping, not typing:
    // after every bot reply the panel below the chat shows the
    // buttons for the current step (service / day / time / yes-no)
    // plus a "Step N of 5" progress indicator. Every button sends
    // its message through sendMessage, exactly as if the visitor
    // had typed it, so the backend and the local fallback see the
    // same text ("mañana", "10 AM", "sí") and advance the same way.
    //
    // Progress steps (5, visitor-facing): 1 service, 2 day,
    // 3 time, 4 details (name + phone, typed), 5 confirmation
    // (reminder). `done` shows the progress complete.
    var BOOKING_STEPS = ['service', 'day', 'time', 'name', 'phone', 'reminder', 'done'];

    function stepIndex(step) {
      if (step === 'service') return 1;
      if (step === 'day') return 2;
      if (step === 'time') return 3;
      if (step === 'name' || step === 'phone') return 4;
      if (step === 'reminder' || step === 'done') return 5;
      return 0;
    }

    // 'YYYY-MM-DD' (from the server) back to a local Date, without
    // any timezone shift (new Date('2026-12-10') would parse as UTC).
    function parseBookingDay(iso) {
      if (typeof iso !== 'string') return null;
      var parts = iso.split('-');
      if (parts.length !== 3) return null;
      var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      return isNaN(d.getTime()) ? null : d;
    }

    function makeActionButton(label, msg) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'action-btn';
      btn.setAttribute('data-msg', msg);
      btn.textContent = label;
      return btn;
    }

    // Day choices: today / tomorrow (only when the clinic is
    // open that day) plus the next open days after tomorrow, up
    // to 5 buttons. The message sent is the weekday name, which
    // parseDay resolves to the nearest upcoming that weekday.
    function dayOptions() {
      var options = [];
      var today = bookingLib.clinicToday();
      if (catalog.isOpenDay(today.getDay())) {
        options.push({ label: T().today, msg: (lang === 'en') ? 'today' : 'hoy' });
      }
      var tom = bookingLib.addDays(today, 1);
      if (catalog.isOpenDay(tom.getDay())) {
        options.push({ label: T().tomorrow, msg: (lang === 'en') ? 'tomorrow' : 'mañana' });
      }
      var d = bookingLib.addDays(today, 2);
      var names = (lang === 'es') ? bookingLib.WEEKDAYS_ES : bookingLib.WEEKDAYS;
      while (options.length < 5) {
        if (catalog.isOpenDay(d.getDay())) {
          options.push({ label: bookingLib.shortDayLabel(d, lang), msg: names[d.getDay()] });
        }
        d = bookingLib.addDays(d, 1);
      }
      return options;
    }

    function renderActions() {
      if (!actionsEl) return;
      actionsEl.innerHTML = '';
      var step = conversation.step;
      if (BOOKING_STEPS.indexOf(step) === -1) return;
      var idx = stepIndex(step);

      var progress = document.createElement('div');
      progress.className = 'booking-progress';
      var dots = document.createElement('span');
      dots.className = 'progress-dots';
      var i;
      for (i = 1; i <= 5; i++) {
        var dot = document.createElement('i');
        if (i <= idx) dot.className = 'on';
        dots.appendChild(dot);
      }
      var label = document.createElement('span');
      label.className = 'progress-label';
      label.textContent = T().stepOf.replace('{n}', idx) + ' · ' + T().stepNames[idx - 1];
      progress.appendChild(dots);
      progress.appendChild(label);
      actionsEl.appendChild(progress);

      var row = document.createElement('div');
      row.className = 'actions-row';
      if (step === 'service') {
        catalog.listServices().forEach(function (s) {
          var msg = (lang === 'en')
            ? 'I want to book a ' + catalog.serviceName(s, 'en').toLowerCase()
            : 'Quiero reservar: ' + catalog.serviceName(s, 'es');
          row.appendChild(makeActionButton(catalog.serviceName(s, lang), msg));
        });
      } else if (step === 'day') {
        dayOptions().forEach(function (o) {
          row.appendChild(makeActionButton(o.label, o.msg));
        });
      } else if (step === 'time') {
        var day = conversation.booking.day || bookingLib.clinicToday();
        bookingLib.timeSlots(day, catalog).forEach(function (slot) {
          row.appendChild(makeActionButton(slot.label, slot.label));
        });
      } else if (step === 'reminder') {
        row.appendChild(makeActionButton(T().yes, (lang === 'en') ? 'yes' : 'sí'));
        row.appendChild(makeActionButton(T().no, 'no'));
      } else if (step === 'done') {
        row.appendChild(makeActionButton(T().bookAnother,
          (lang === 'en') ? 'I want to book an appointment' : 'Quiero reservar una cita'));
      }
      // name / phone: nothing to tap — the visitor types those.
      if (row.children.length > 0) actionsEl.appendChild(row);
    }

    // Sync the local flow with the server's booking state, so the
    // tap buttons follow the step even when Gemini answers (the
    // local conversation would otherwise stay at 'idle').
    function syncFromServer(data) {
      if (!data) return;
      if (typeof data.step === 'string' && BOOKING_STEPS.indexOf(data.step) !== -1) {
        conversation.step = data.step;
      }
      var day = parseBookingDay(data.bookingDay);
      if (day) conversation.booking.day = day;
    }

    // Services grid from the catalogue (single source of truth).
    // The whole card is clickable: it starts booking that service.
    // The page shows only the 3 most relevant services, compact
    // (David, 10 dic 2026); the chat can still book all 8.
    var FEATURED_SERVICES = 3;
    function renderServices() {
      if (!grid) return;
      grid.innerHTML = '';
      catalog.listServices().slice(0, FEATURED_SERVICES).forEach(function (s) {
        var card = document.createElement('div');
        card.className = 'service-card';
        card.innerHTML =
          '<div class="icon">' + s.icon + '</div>' +
          '<h3>' + escapeHtml(catalog.serviceName(s, lang)) + '</h3>' +
          '<p>' + escapeHtml(catalog.serviceDescription(s, lang)) + '</p>' +
          '<div class="price">' + escapeHtml(catalog.priceLabel(s, lang)) + '</div>' +
          '<div class="meta">' + escapeHtml(T().durationText.replace('{m}', s.durationMin)) + '</div>' +
          '<button type="button">' + escapeHtml(T().bookButton) + '</button>';
        card.addEventListener('click', function () {
          var bookMsg = (lang === 'en')
            ? 'I want to book a ' + catalog.serviceName(s, 'en').toLowerCase()
            : 'Quiero reservar: ' + catalog.serviceName(s, 'es');
          sendMessage(bookMsg);
        });
        grid.appendChild(card);
      });
    }

    // Rewrite every static text on the page for `newLang`.
    function setLang(newLang) {
      lang = (newLang === 'en') ? 'en' : 'es';
      conversation.lang = lang;
      document.documentElement.lang = lang;
      document.title = T().docTitle;
      var els = document.querySelectorAll('[data-i18n]');
      var i;
      for (i = 0; i < els.length; i++) {
        var key = els[i].getAttribute('data-i18n');
        if (T()[key] !== undefined) els[i].textContent = T()[key];
      }
      var toggles = document.querySelectorAll('[data-lang]');
      for (i = 0; i < toggles.length; i++) {
        var active = toggles[i].getAttribute('data-lang') === lang;
        if (active) toggles[i].classList.add('active');
        else toggles[i].classList.remove('active');
        toggles[i].setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      if (input) input.placeholder = T().inputPlaceholder;
      var sendBtn = form ? form.querySelector('button[type="submit"]') : null;
      if (sendBtn) sendBtn.textContent = T().sendButton;
      if (headerHours) headerHours.textContent = catalog.shortHoursLabel(lang);
      if (infoHours) infoHours.textContent = catalog.hoursLabel(lang);
      if (infoInsurance) infoInsurance.textContent = catalog.insuranceLabel(lang);
      renderChips();
      renderServices();
      renderActions();
      setLiveMode(liveMode);
      if (messagesEl.children.length === 0) {
        addMessage(T().greeting, 'bot');
      } else {
        addMessage(T().langChanged, 'bot');
      }
    }

    function fallbackAnswer(message) {
      var reply = localAgent.answer(message, conversation);
      return reply;
    }

    function sendMessage(message) {
      var text = (message || '').trim();
      if (!text) return;
      addMessage(text, 'user');
      var typing = showTyping();
      fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(text, sessionId, lang)),
      }).then(function (res) {
        if (!res.ok) throw new Error('backend ' + res.status);
        return res.json();
      }).then(function (data) {
        if (typing.remove) typing.remove();
        setLiveMode(true);
        addMessage(data.text || data.reply, 'bot');
        if (data.card) addCard(data.card);
        syncFromServer(data);
        renderActions();
      }).catch(function () {
        if (typing.remove) typing.remove();
        setLiveMode(false);
        var reply = fallbackAnswer(text);
        addMessage(reply.text, 'bot');
        if (reply.card) addCard(reply.card);
        renderActions();
      });
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var value = input.value;
      input.value = '';
      input.blur();
      sendMessage(value);
    });

    chipsEl.addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-msg]');
      if (btn) sendMessage(btn.getAttribute('data-msg'));
    });

    // Tap-to-book buttons: clear them at once (no double taps)
    // and let the reply re-render the next step's buttons.
    if (actionsEl) {
      actionsEl.addEventListener('click', function (ev) {
        var btn = ev.target.closest('button[data-msg]');
        if (!btn) return;
        var msg = btn.getAttribute('data-msg');
        actionsEl.innerHTML = '';
        sendMessage(msg);
      });
    }

    var toggles = document.querySelectorAll('[data-lang]');
    var j;
    for (j = 0; j < toggles.length; j++) {
      toggles[j].addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-lang]') || ev.currentTarget;
        setLang(btn.getAttribute('data-lang'));
      });
    }

    setLang(lang);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initBrowser);
    } else {
      initBrowser();
    }
  }

  return {
    API_URL: API_URL,
    RENDER_BACKEND_URL: RENDER_BACKEND_URL,
    apiBase: apiBase,
    QUICK_REPLIES: QUICK_REPLIES,
    quickReplies: quickReplies,
    UI_TEXTS: UI_TEXTS,
    uiText: uiText,
    DEFAULT_LANG: DEFAULT_LANG,
    newSessionId: newSessionId,
    buildPayload: buildPayload,
    renderCardHtml: renderCardHtml,
    renderInline: renderInline,
    escapeHtml: escapeHtml,
  };
}));
