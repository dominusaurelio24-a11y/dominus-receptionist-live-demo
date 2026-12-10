/**
 * catalog.js — Bright Smile Dental (Miami) data
 *
 * This is the ONLY file that changes when the template is used
 * for a different business. The agent, booking flow and server
 * never import business-specific data from anywhere else.
 *
 * All data here is FICTIONAL demo data for the fictional clinic
 * "Bright Smile Dental" (Miami, FL). Services, prices, hours,
 * address and phone are invented but realistic. Nothing here is
 * real-business data. The demo books NO real appointment and
 * takes NO payment: every confirmation is a demo confirmation
 * with a demo reference.
 *
 * Used by: browser (script tag) and Node backend (require).
 * No ES module syntax — classic script for GitHub Pages compatibility.
 */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();          // Node / tests
  } else {
    root.DentalCatalog = factory();      // Browser
  }
}(typeof self !== 'undefined' ? self : this, function () {

  'use strict';

  // ── Business info ────────────────────────────────────────────
  // Fictional clinic (demo). Address and phone are fictional
  // (555 number range, invented street number).
  var BUSINESS = {
    name:    'Bright Smile Dental',
    tagline: 'Your smile, our priority',
    address: '1234 SW 8th Street, Miami, FL 33135',
    phone:   '(305) 555-0147',
    city:    'Miami, FL',
    type:    'dental clinic',
    demoNote: 'Live demo — fictional clinic. No real appointment is booked and no payment is taken.',
  };

  // ── Hours ────────────────────────────────────────────────────
  // openDays: 0=Sun,1=Mon,2=Tue,3=Wed,4=Thu,5=Fri,6=Sat
  var HOURS = {
    openDays:  [1, 2, 3, 4, 5, 6],   // Mon–Sat
    closedDays:[0],                   // Sun
    // Per-day opening hours (24h). Saturday is shorter.
    dayHours: {
      1: { open: '08:00', close: '18:00' },
      2: { open: '08:00', close: '18:00' },
      3: { open: '08:00', close: '18:00' },
      4: { open: '08:00', close: '18:00' },
      5: { open: '08:00', close: '18:00' },
      6: { open: '09:00', close: '14:00' },
    },
    label: {
      en: 'Monday – Friday, 8:00 AM – 6:00 PM; Saturday, 9:00 AM – 2:00 PM. Closed Sunday.',
    },
    shortLabel: {
      en: 'Mon–Fri 8 AM–6 PM · Sat 9 AM–2 PM · Sun closed',
    },
  };

  // ── Insurance ────────────────────────────────────────────────
  var INSURANCE = {
    label: {
      en: 'We accept most PPO dental insurance plans. Tell us your plan and we will verify your coverage before your visit — no surprises.',
    },
  };

  // ── Services ─────────────────────────────────────────────────
  // priceUSD is the demo "from" price shown on the site and
  // quoted by the receptionist. A price of 0 means a free
  // consultation.
  var SERVICES = [
    {
      id:          'cleaning-exam',
      icon:        '🦷',
      durationMin: 60,
      priceUSD:    89,
      name: { en: 'Dental Cleaning & Exam' },
      description: { en: 'Complete cleaning, exam and X-rays if needed. The best way to keep your smile healthy.' },
      keywords: ['cleaning', 'clean', 'exam', 'checkup', 'check-up', 'check up', 'hygiene'],
    },
    {
      id:          'whitening',
      icon:        '✨',
      durationMin: 60,
      priceUSD:    199,
      name: { en: 'Professional Teeth Whitening' },
      description: { en: 'One-visit whitening, up to 8 shades brighter. Safe, fast and long-lasting.' },
      keywords: ['whitening', 'whiten', 'white teeth', 'bleaching', 'brighter smile'],
    },
    {
      id:          'filling',
      icon:        '🩹',
      durationMin: 45,
      priceUSD:    150,
      name: { en: 'Tooth Filling' },
      description: { en: 'Tooth-colored fillings, done in one visit. No more silver, no more pain.' },
      keywords: ['filling', 'fillings', 'cavity', 'cavities', 'hole in my tooth'],
    },
    {
      id:          'root-canal',
      icon:        '💊',
      durationMin: 90,
      priceUSD:    850,
      name: { en: 'Root Canal Treatment' },
      description: { en: 'Gentle root canal treatment with same-week appointments. We take the pain away, not your tooth.' },
      keywords: ['root canal', 'root-canal', 'nerve', 'tooth pain', 'toothache', 'tooth ache'],
    },
    {
      id:          'crown',
      icon:        '👑',
      durationMin: 60,
      priceUSD:    950,
      name: { en: 'Dental Crown' },
      description: { en: 'Custom ceramic crowns with a natural look and fit. Two visits, a tooth for years.' },
      keywords: ['crown', 'crowns', 'cap', 'broken tooth', 'cracked tooth'],
    },
    {
      id:          'implant-consult',
      icon:        '🔩',
      durationMin: 30,
      priceUSD:    0,
      name: { en: 'Dental Implant Consultation' },
      description: { en: 'Free consultation: your options, timeline and exact price for dental implants.' },
      keywords: ['implant', 'implants', 'missing tooth', 'replace a tooth', 'false tooth'],
    },
    {
      id:          'emergency',
      icon:        '🚨',
      durationMin: 45,
      priceUSD:    120,
      name: { en: 'Emergency Dental Visit' },
      description: { en: 'Same-day care for pain, broken teeth or lost fillings. Call us and we fit you in today.' },
      keywords: ['emergency', 'urgent', 'pain', 'hurts', 'broken', 'accident', 'same day', 'today'],
    },
    {
      id:          'orthodontics-consult',
      icon:        '😁',
      durationMin: 30,
      priceUSD:    0,
      name: { en: 'Orthodontics Consultation' },
      description: { en: 'Free consultation for braces and clear aligners. Payment plans available.' },
      keywords: ['braces', 'orthodontics', 'aligners', 'invisalign', 'straighten', 'crooked teeth'],
    },
  ];

  // ── Helpers ──────────────────────────────────────────────────

  function listServices() {
    return SERVICES.slice();
  }

  function getService(id) {
    for (var i = 0; i < SERVICES.length; i++) {
      if (SERVICES[i].id === id) return SERVICES[i];
    }
    return null;
  }

  // Find a service from free text: exact id first, then keyword
  // match (longest keyword wins so "root canal" beats "pain").
  function findService(text) {
    var t = (text || '').toLowerCase();
    var best = null;
    var bestLen = 0;
    for (var i = 0; i < SERVICES.length; i++) {
      var s = SERVICES[i];
      if (t.indexOf(s.id) !== -1) return s;
      for (var k = 0; k < s.keywords.length; k++) {
        var kw = s.keywords[k];
        if (t.indexOf(kw) !== -1 && kw.length > bestLen) {
          best = s;
          bestLen = kw.length;
        }
      }
    }
    return best;
  }

  function priceLabel(service) {
    if (!service) return '';
    if (service.priceUSD === 0) return 'Free consultation';
    return 'from $' + service.priceUSD;
  }

  function isOpenDay(dayIndex) {
    return HOURS.openDays.indexOf(dayIndex) !== -1;
  }

  function hoursForDay(dayIndex) {
    return HOURS.dayHours[dayIndex] || null;
  }

  return {
    BUSINESS: BUSINESS,
    HOURS: HOURS,
    INSURANCE: INSURANCE,
    SERVICES: SERVICES,
    listServices: listServices,
    getService: getService,
    findService: findService,
    priceLabel: priceLabel,
    isOpenDay: isOpenDay,
    hoursForDay: hoursForDay,
  };
}));
