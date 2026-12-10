/**
 * chat.js — Chat UI for the Bright Smile Dental live demo
 *
 * Sends the visitor message to POST /api/chat. When the backend
 * answers 503 (no Gemini key yet), 502 or is unreachable, it
 * falls back to the rule-based receptionist in the browser
 * (agent.js + booking.js + catalog.js), so the demo never breaks.
 * The fallback answers from the same catalogue, so prices, hours
 * and bookings are identical either way.
 *
 * Pure helpers (buildPayload, renderCardHtml, QUICK_REPLIES) are
 * exported for tests; the DOM controller only runs in the browser.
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

  function apiBase() {
    if (typeof window !== 'undefined' && window.location &&
        window.location.hostname.indexOf('onrender.com') !== -1) {
      return '';
    }
    return RENDER_BACKEND_URL;
  }

  var API_URL = apiBase() + '/api/chat';

  var QUICK_REPLIES = [
    'How much is a cleaning?',
    'What are your hours?',
    'I want to book an appointment',
    'Do you take insurance?',
  ];

  function newSessionId() {
    return 'web-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
  }

  function buildPayload(message, sessionId) {
    return { message: message, sessionId: sessionId || 'default' };
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // Render a booking confirmation card as HTML. Returns '' when
  // the card is not a booking card.
  function renderCardHtml(card) {
    if (!card || card.type !== 'booking') return '';
    var price = (card.priceUSD === 0 || card.priceUSD === null || typeof card.priceUSD === 'undefined')
      ? 'Free consultation'
      : 'from $' + card.priceUSD;
    return '<div class="booking-card">' +
      '<h4>✅ Appointment confirmed (demo)</h4>' +
      '<dl>' +
      '<dt>Reference</dt><dd>' + escapeHtml(card.ref) + '</dd>' +
      '<dt>Service</dt><dd>' + escapeHtml(card.service) + ' — ' + escapeHtml(price) + '</dd>' +
      '<dt>Day</dt><dd>' + escapeHtml(card.day) + '</dd>' +
      '<dt>Time</dt><dd>' + escapeHtml(card.time) + '</dd>' +
      '<dt>Name</dt><dd>' + escapeHtml(card.name) + '</dd>' +
      '<dt>Reminder</dt><dd>' + (card.reminder ? 'Yes — day before' : 'No') + '</dd>' +
      '</dl></div>';
  }

  // ── Browser controller (DOM only) ──────────────────────────

  function initBrowser() {
    if (typeof document === 'undefined') return;
    var catalog = root.DentalCatalog;
    var bookingLib = root.DentalBooking;
    var agentLib = root.DentalAgent;

    var sessionId = newSessionId();
    var conversation = bookingLib.createConversation(sessionId);
    var localAgent = agentLib.createAgent(catalog, bookingLib);
    var liveBadge = document.getElementById('chat-live-badge');
    var statusEl = document.getElementById('chat-status');
    var messagesEl = document.getElementById('chat-messages');
    var form = document.getElementById('chat-form');
    var input = document.getElementById('chat-input');
    var chipsEl = document.getElementById('chat-chips');

    // Services grid from the catalogue (single source of truth).
    var grid = document.getElementById('services-grid');
    catalog.listServices().forEach(function (s) {
      var card = document.createElement('div');
      card.className = 'service-card';
      card.innerHTML =
        '<div class="icon">' + s.icon + '</div>' +
        '<h3>' + escapeHtml(s.name.en) + '</h3>' +
        '<p>' + escapeHtml(s.description.en) + '</p>' +
        '<div class="price">' + escapeHtml(catalog.priceLabel(s)) + '</div>' +
        '<div class="meta">About ' + s.durationMin + ' minutes</div>' +
        '<button type="button">Book this</button>';
      card.querySelector('button').addEventListener('click', function () {
        sendMessage('I want to book a ' + s.name.en.toLowerCase());
        input.focus();
      });
      grid.appendChild(card);
    });

    function addMessage(text, who) {
      var div = document.createElement('div');
      div.className = 'msg ' + who;
      div.textContent = text;
      messagesEl.appendChild(div);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return div;
    }

    function addCard(card) {
      var html = renderCardHtml(card);
      if (!html) return;
      var div = document.createElement('div');
      div.innerHTML = html;
      messagesEl.appendChild(div.firstChild);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function setLiveMode(live) {
      if (!liveBadge) return;
      if (live) {
        liveBadge.textContent = '● LIVE';
        liveBadge.classList.remove('off');
        statusEl.textContent = 'Available 24/7 — ask anything or book right here';
      } else {
        liveBadge.textContent = '● DEMO MODE';
        liveBadge.classList.add('off');
        statusEl.textContent = 'Demo mode — the receptionist answers from the clinic price list';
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
      var typing = addMessage('Typing…', 'bot typing');
      fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(text, sessionId)),
      }).then(function (res) {
        if (!res.ok) throw new Error('backend ' + res.status);
        return res.json();
      }).then(function (data) {
        typing.remove();
        setLiveMode(true);
        addMessage(data.text || data.reply, 'bot');
        if (data.card) addCard(data.card);
      }).catch(function () {
        typing.remove();
        setLiveMode(false);
        var reply = fallbackAnswer(text);
        addMessage(reply.text, 'bot');
        if (reply.card) addCard(reply.card);
      });
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var value = input.value;
      input.value = '';
      sendMessage(value);
    });

    chipsEl.addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-msg]');
      if (btn) sendMessage(btn.getAttribute('data-msg'));
    });

    addMessage(
      'Hello! Welcome to Bright Smile Dental in Miami. I am the AI receptionist — I can tell you our prices and hours, and book your appointment in under a minute. What do you need?',
      'bot'
    );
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
    newSessionId: newSessionId,
    buildPayload: buildPayload,
    renderCardHtml: renderCardHtml,
    escapeHtml: escapeHtml,
  };
}));
