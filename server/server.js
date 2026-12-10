/**
 * server.js — Bright Smile Dental live-demo backend
 *
 * Same pattern as Aura (specialist #1) and the Marketing
 * specialist (DOM-14): Node + Express, static frontend served
 * from ../public, Gemini free tier via GEMINI_API_KEY from
 * process.env (server/.env, never committed, never sent to the
 * browser).
 *
 * Routes:
 *   POST /api/chat    — live-AI chat; returns { text, reply, card, intent, lang, via,
 *                       step, bookingDay } — `step` is the booking-flow step after this
 *                       turn and `bookingDay` the chosen day as YYYY-MM-DD (or null),
 *                       so the browser can draw the tap-to-pick day/time buttons even
 *                       when Gemini answers (the local conversation would otherwise
 *                       stay at step 'idle' and the buttons would never appear).
 *   GET  /api/catalog — the demo clinic: services, prices, hours, insurance
 *   GET  /api/health  — { status, gemini, model }
 *
 * How /api/chat works: the rule-based receptionist (agent.js)
 * answers first — price, hours, location, insurance and the
 * whole booking flow — so every number and every booking fact
 * comes from catalog.js / booking.js, never from the model.
 * Gemini then answers the visitor in the session language
 * (Spanish by default, English with the page toggle), guided by
 * the rule engine's draft and the catalogue as ground truth. If
 * Gemini is not configured the endpoint answers 503 (like Aura)
 * and the frontend falls back to the rule-based receptionist
 * silently, so the demo never breaks. If the Gemini call itself
 * fails the endpoint answers 502 for the same reason.
 *
 * The Gemini model is GEMINI_MODEL in env (default
 * 'gemini-flash-lite-latest', same as Aura and the Comercial V1).
 * The live-call verification runs at deploy, when the Supervisor
 * recovers the Gemini key in AI Studio and sets it in the Render
 * env — the key is never written in the repo, the board or the
 * chat. See DEPLOY.md for the 3 live questions to ask.
 *
 * Run:
 *   cd server && npm install && node server.js
 */

'use strict';

require('dotenv').config();

var express = require('express');
var cors = require('cors');
var path = require('path');
var GoogleGenerativeAI = null;
try {
  GoogleGenerativeAI = require('@google/generative-ai').GoogleGenerativeAI;
} catch (e) {
  // @google/generative-ai not installed (npm install not run yet):
  // the server still starts and serves the rule-based endpoints;
  // /api/chat answers 503 until the dependency is installed.
  console.warn('[DentalDemo] @google/generative-ai not installed — run npm install in server/');
}

// ── Load shared modules from public/js ─────────────────────────

var catalog = require('../public/js/catalog.js');
var booking = require('../public/js/booking.js');
var agentLib = require('../public/js/agent.js');

// ── System prompt (catalogue as ground truth) ──────────────────

function buildSystemPrompt(cat, lang) {
  var langName = (lang === 'en') ? 'English' : 'Spanish';
  var services = cat.listServices().map(function (s) {
    return '- ' + s.id + ' | ' + s.name.es + ' / ' + s.name.en +
      ' | ' + (s.priceUSD === 0 ? 'FREE consultation' : 'from $' + s.priceUSD) +
      ' | ' + s.durationMin + ' min';
  }).join('\n');
  var b = cat.BUSINESS;
  return 'You are the AI receptionist of ' + b.name +
    ', a dental clinic in Miami, FL (demo clinic).\n\n' +
    'Clinic details:\n' +
    '- Address: ' + b.address + '\n' +
    '- Phone: ' + b.phone + '\n' +
    '- Hours: ' + cat.HOURS.label.en + ' / ' + cat.HOURS.label.es + '\n' +
    '- Insurance: ' + cat.INSURANCE.label.en + '\n\n' +
    'Services (id | Spanish name / English name | price | duration):\n' + services + '\n\n' +
    'What the receptionist does: it answers questions about ' +
    'prices, hours, location and insurance, and it books ' +
    'appointments — service, day, time, name and phone — then ' +
    'confirms the booking with a reference and offers a reminder ' +
    'the day before.\n\n' +
    'Behaviour rules:\n' +
    '1. Always be warm, professional, and brief (under 120 words).\n' +
    '2. Reply in ' + langName + '. The visitor writes in ' + langName +
    ' (if they switch language mid-chat, answer in the language they just used).\n' +
    '3. Answer ONLY from the catalogue above and the booking facts ' +
    'given in the conversation context. Never invent prices, hours, ' +
    'availability, insurance coverage or real-clinic data. If unsure, ' +
    'say so honestly and offer to have the clinic call the visitor.\n' +
    '4. Never repeat a booking fact differently from the one in the ' +
    'conversation context — the service, day, time, name and reference ' +
    'come from the booking engine, not from you.\n' +
    '5. When the visitor wants a human, say the conversation is flagged ' +
    'and a team member will call them back.\n' +
    '6. Never ask for payment data. This is a demo: no real appointment ' +
    'is booked and no payment is ever taken.\n' +
    '7. Say you are the AI receptionist when asked; never claim to be human.';
}

// ── Gemini setup ───────────────────────────────────────────────

var GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
var GEMINI_KEY = process.env.GEMINI_API_KEY;
// One Gemini model per language: the system instruction fixes the
// reply language, and a single 'es' model made every English
// answer come back in Spanish (bug found in live v4.2 verification,
// 10 Dec 2026). Each model carries its own system prompt.
var geminiModels = { es: null, en: null };
var geminiModel = null; // backwards-compat alias: the 'es' model.

function initGemini() {
  if (GEMINI_KEY && GoogleGenerativeAI) {
    try {
      var genAI = new GoogleGenerativeAI(GEMINI_KEY);
      geminiModels.es = genAI.getGenerativeModel({
        model: GEMINI_MODEL,
        systemInstruction: buildSystemPrompt(catalog, 'es'),
      });
      geminiModels.en = genAI.getGenerativeModel({
        model: GEMINI_MODEL,
        systemInstruction: buildSystemPrompt(catalog, 'en'),
      });
      geminiModel = geminiModels.es;
      console.log('[DentalDemo] Gemini models loaded (es + en): ' + GEMINI_MODEL);
    } catch (err) {
      console.error('[DentalDemo] Failed to init Gemini:', err.message);
    }
  } else if (!GEMINI_KEY) {
    console.warn('[DentalDemo] GEMINI_API_KEY not set — /api/chat will return 503');
  }
}
initGemini();

// Test hook: inject a fake model (tests only, never in production).
// Sets the same fake for both languages, as before.
function __setGeminiModel(model) {
  geminiModels.es = model;
  geminiModels.en = model;
  geminiModel = model;
}

// Test hook: inject a fake model for one language only, so tests
// can prove /api/chat picks the model matching the request lang.
function __setGeminiModelForLang(lang, model) {
  if (lang === 'en' || lang === 'es') {
    geminiModels[lang] = model;
    if (lang === 'es') geminiModel = model;
  }
}

// ── In-memory chat sessions ────────────────────────────────────

var _chatSessions = new Map(); // sessionId -> { conversation, geminiHistory, ts }
var SESSION_TTL_MS = 30 * 60 * 1000; // 30 min inactivity

function getChatSession(sessionId, lang) {
  var s = _chatSessions.get(sessionId);
  if (!s) {
    s = { conversation: booking.createConversation(sessionId, lang), geminiHistory: [], ts: Date.now() };
    _chatSessions.set(sessionId, s);
  }
  return s;
}

function saveChatSession(sessionId, session) {
  session.ts = Date.now();
  _chatSessions.set(sessionId, session);
}

setInterval(function () {
  var now = Date.now();
  _chatSessions.forEach(function (s, id) {
    if (now - s.ts > SESSION_TTL_MS) _chatSessions.delete(id);
  });
}, 10 * 60 * 1000).unref();

// ── Rule-based answer (state + card) ───────────────────────────
// Runs the shared receptionist over the stored conversation so
// the booking flow and the confirmation card are identical to
// the frontend fallback. Exported for tests.

function answerWithRules(session, message) {
  var ag = agentLib.createAgent(catalog, booking);
  var reply = ag.answer(message, session.conversation);
  return reply; // { intent, lang, text, card, needsHuman, conversation }
}

// ── Express ────────────────────────────────────────────────────

var app = express();
var PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve the public folder so the same Node process can serve the full site.
app.use(express.static(path.join(__dirname, '..', 'public')));

// ── POST /api/chat ─────────────────────────────────────────────

app.post('/api/chat', async function (req, res) {
  var body = req.body || {};
  var message = body.message;
  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'message is required' });
  }
  if (!geminiModels.es && !geminiModels.en) {
    return res.status(503).json({ error: 'AI backend not configured — missing GEMINI_API_KEY' });
  }

  var sid = (typeof body.sessionId === 'string' && body.sessionId) ? body.sessionId : 'default';
  // Language of this visitor: Spanish by default, English with
  // the page toggle. It travels with the session so the rule
  // engine and Gemini answer in the same language.
  var lang = (body.lang === 'en') ? 'en' : 'es';
  // The model for THIS request's language — never the other
  // language's model (its system instruction would win).
  var modelForLang = geminiModels[lang] || geminiModels.es;
  if (!modelForLang) {
    return res.status(503).json({ error: 'AI backend not configured — missing GEMINI_API_KEY' });
  }
  var session = getChatSession(sid, lang);
  session.conversation.lang = lang;

  // 1. Rule engine first: advances the booking flow and produces
  //    the confirmation card (if any) with real facts.
  var rule = answerWithRules(session, message);

  // 2. Gemini answers, guided by the rule draft + booking facts.
  var langName = (lang === 'en') ? 'English' : 'Spanish';
  var context = 'Conversation facts (ground truth, do not change them):\n' +
    '- booking step: ' + session.conversation.step + '\n' +
    '- booking so far: ' + JSON.stringify(session.conversation.booking) + '\n' +
    (session.conversation.confirmed
      ? '- confirmed booking: ' + JSON.stringify(session.conversation.confirmed) + '\n'
      : '- no confirmed booking yet\n') +
    '- rule-engine draft answer (same facts, your wording may differ): ' + rule.text + '\n' +
    'Answer the visitor message below in ' + langName + ', keeping every number and fact above exactly.';
  try {
    var chat = modelForLang.startChat({ history: session.geminiHistory });
    var result = await chat.sendMessage(context + '\n\nVisitor message: ' + message);
    var text = result.response.text().trim() || rule.text;
    session.geminiHistory.push({ role: 'user', parts: [{ text: message }] });
    session.geminiHistory.push({ role: 'model', parts: [{ text: text }] });
    saveChatSession(sid, session);
    // Booking state for the browser UI: the tap-to-pick buttons
    // follow `step`, and the time slots follow `bookingDay`.
    // The day is formatted from local calendar parts (never
    // toISOString, which would shift it across timezones).
    var bd = session.conversation.booking.day;
    var bookingDay = null;
    if (bd) {
      var mm = bd.getMonth() + 1;
      var dd = bd.getDate();
      bookingDay = bd.getFullYear() + '-' +
        (mm < 10 ? '0' + mm : '' + mm) + '-' + (dd < 10 ? '0' + dd : '' + dd);
    }
    return res.json({
      text: text,
      reply: text,
      card: rule.card || null,
      intent: rule.intent,
      lang: rule.lang,
      needsHuman: !!rule.needsHuman,
      via: 'gemini',
      step: session.conversation.step,
      bookingDay: bookingDay,
    });
  } catch (err) {
    console.error('[DentalDemo] /api/chat Gemini error:', err.message);
    return res.status(502).json({ error: 'Gemini request failed: ' + err.message });
  }
});

// ── GET /api/catalog ───────────────────────────────────────────

app.get('/api/catalog', function (_req, res) {
  return res.json({
    business: catalog.BUSINESS,
    hours: catalog.HOURS.label.en,
    insurance: catalog.INSURANCE.label.en,
    services: catalog.listServices().map(function (s) {
      return {
        id: s.id, name: s.name, priceUSD: s.priceUSD,
        durationMin: s.durationMin, description: s.description,
      };
    }),
  });
});

// ── GET /api/health ────────────────────────────────────────────

app.get('/api/health', function (_req, res) {
  var hasGemini = !!(geminiModels.es || geminiModels.en);
  res.json({
    status: 'ok',
    gemini: hasGemini,
    model: hasGemini ? GEMINI_MODEL : null,
  });
});

// ── Start ──────────────────────────────────────────────────────

if (require.main === module) {
  app.listen(PORT, function () {
    console.log('[DentalDemo] Server listening on http://localhost:' + PORT);
    if (!geminiModel) {
      console.warn('[DentalDemo] WARNING: Gemini not configured. Add GEMINI_API_KEY to server/.env');
    }
  });
}

module.exports = app;
module.exports.buildSystemPrompt = buildSystemPrompt;
module.exports.answerWithRules = answerWithRules;
module.exports.__setGeminiModel = __setGeminiModel;
module.exports.__setGeminiModelForLang = __setGeminiModelForLang;
module.exports.GEMINI_MODEL = GEMINI_MODEL;
