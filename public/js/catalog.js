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
 * Bilingual: every user-facing string has `es` and `en`. The
 * demo speaks Spanish by default (with an English toggle);
 * `lang` picks the language, falling back to English.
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
    tagline: {
      en: 'Your smile, our priority',
      es: 'Tu sonrisa, nuestra prioridad',
    },
    address: '1234 SW 8th Street, Miami, FL 33135',
    phone:   '(305) 555-0147',
    city:    'Miami, FL',
    type:    'dental clinic',
    demoNote: {
      en: 'Live demo — fictional clinic. No real appointment is booked and no payment is taken.',
      es: 'Demo en vivo — clínica ficticia. No se reserva ninguna cita real ni se cobra nada.',
    },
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
      es: 'Lunes a viernes, 8:00 AM – 6:00 PM; sábado, 9:00 AM – 2:00 PM. Domingo cerrado.',
    },
    shortLabel: {
      en: 'Mon–Fri 8 AM–6 PM · Sat 9 AM–2 PM · Sun closed',
      es: 'Lun–Vie 8 AM–6 PM · Sáb 9 AM–2 PM · Dom cerrado',
    },
  };

  // ── Insurance ────────────────────────────────────────────────
  var INSURANCE = {
    label: {
      en: 'We accept most PPO dental insurance plans. Tell us your plan and we will verify your coverage before your visit — no surprises.',
      es: 'Aceptamos la mayoría de los planes dentales PPO. Dinos tu plan y verificamos tu cobertura antes de tu visita — sin sorpresas.',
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
      name: { en: 'Dental Cleaning & Exam', es: 'Limpieza y examen dental' },
      description: {
        en: 'Complete cleaning, exam and X-rays if needed. The best way to keep your smile healthy.',
        es: 'Limpieza completa, examen y radiografías si hacen falta. La mejor forma de mantener tu sonrisa sana.',
      },
      keywords: ['cleaning', 'clean', 'exam', 'checkup', 'check-up', 'check up', 'hygiene',
        'limpieza', 'limpiar', 'examen', 'revision', 'revisión', 'chequeo', 'higiene'],
    },
    {
      id:          'whitening',
      icon:        '✨',
      durationMin: 60,
      priceUSD:    199,
      name: { en: 'Professional Teeth Whitening', es: 'Blanqueamiento dental profesional' },
      description: {
        en: 'One-visit whitening, up to 8 shades brighter. Safe, fast and long-lasting.',
        es: 'Blanqueamiento en una sola visita, hasta 8 tonos más blanco. Seguro, rápido y duradero.',
      },
      keywords: ['whitening', 'whiten', 'white teeth', 'bleaching', 'brighter smile',
        'blanqueamiento', 'blanquear', 'dientes blancos', 'sonrisa más blanca'],
    },
    {
      id:          'filling',
      icon:        '🩹',
      durationMin: 45,
      priceUSD:    150,
      name: { en: 'Tooth Filling', es: 'Empaste dental' },
      description: {
        en: 'Tooth-colored fillings, done in one visit. No more silver, no more pain.',
        es: 'Empastes del color del diente, en una sola visita. Sin plata, sin dolor.',
      },
      keywords: ['filling', 'fillings', 'cavity', 'cavities', 'hole in my tooth',
        'empaste', 'empastes', 'caries', 'cavidad', 'agujero en el diente'],
    },
    {
      id:          'root-canal',
      icon:        '💊',
      durationMin: 90,
      priceUSD:    850,
      name: { en: 'Root Canal Treatment', es: 'Tratamiento de conducto' },
      description: {
        en: 'Gentle root canal treatment with same-week appointments. We take the pain away, not your tooth.',
        es: 'Tratamiento de conducto suave con citas en la misma semana. Quitamos el dolor, no tu diente.',
      },
      keywords: ['root canal', 'root-canal', 'nerve', 'tooth pain', 'toothache', 'tooth ache',
        'conducto', 'endodoncia', 'nervio', 'dolor de muela', 'dolor de diente', 'me duele la muela'],
    },
    {
      id:          'crown',
      icon:        '👑',
      durationMin: 60,
      priceUSD:    950,
      name: { en: 'Dental Crown', es: 'Corona dental' },
      description: {
        en: 'Custom ceramic crowns with a natural look and fit. Two visits, a tooth for years.',
        es: 'Coronas de cerámica a medida, con aspecto y ajuste naturales. Dos visitas, un diente para años.',
      },
      keywords: ['crown', 'crowns', 'cap', 'broken tooth', 'cracked tooth',
        'corona', 'coronas', 'funda', 'diente roto', 'diente quebrado'],
    },
    {
      id:          'implant-consult',
      icon:        '🔩',
      durationMin: 30,
      priceUSD:    0,
      name: { en: 'Dental Implant Consultation', es: 'Consulta de implantes dentales' },
      description: {
        en: 'Free consultation: your options, timeline and exact price for dental implants.',
        es: 'Consulta gratis: tus opciones, plazos y el precio exacto de los implantes dentales.',
      },
      keywords: ['implant', 'implants', 'missing tooth', 'replace a tooth', 'false tooth',
        'implante', 'implantes', 'me falta un diente', 'reemplazar un diente', 'diente postizo'],
    },
    {
      id:          'emergency',
      icon:        '🚨',
      durationMin: 45,
      priceUSD:    120,
      name: { en: 'Emergency Dental Visit', es: 'Visita dental de urgencia' },
      description: {
        en: 'Same-day care for pain, broken teeth or lost fillings. Call us and we fit you in today.',
        es: 'Atención el mismo día para dolor, dientes rotos o empastes perdidos. Llámanos y te atendemos hoy.',
      },
      keywords: ['emergency', 'urgent', 'pain', 'hurts', 'broken', 'accident', 'same day', 'today',
        'urgencia', 'urgente', 'emergencia', 'dolor', 'duele', 'roto', 'accidente', 'hoy mismo'],
    },
    {
      id:          'orthodontics-consult',
      icon:        '😁',
      durationMin: 30,
      priceUSD:    0,
      name: { en: 'Orthodontics Consultation', es: 'Consulta de ortodoncia' },
      description: {
        en: 'Free consultation for braces and clear aligners. Payment plans available.',
        es: 'Consulta gratis para brackets y alineadores transparentes. Planes de pago disponibles.',
      },
      keywords: ['braces', 'orthodontics', 'aligners', 'invisalign', 'straighten', 'crooked teeth',
        'brackets', 'ortodoncia', 'alineadores', 'invisalign', 'enderezar', 'dientes torcidos', 'frenillos'],
    },
  ];

  // ── Helpers ──────────────────────────────────────────────────

  // Pick the string for `lang` ('es' | 'en'), falling back to
  // English. `localized` is a { en, es } object or a plain string.
  function t(localized, lang) {
    if (typeof localized === 'string') return localized;
    if (!localized) return '';
    return localized[lang] || localized.en || localized.es || '';
  }

  // Accent-insensitive lowercase, so "revisión" matches "revision".
  function stripAccents(text) {
    return (text || '').toLowerCase()
      .replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e')
      .replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o')
      .replace(/[úùü]/g, 'u').replace(/ñ/g, 'n');
  }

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
  // Matching is accent-insensitive and works in both languages.
  function findService(text) {
    var tNorm = stripAccents(text);
    var best = null;
    var bestLen = 0;
    for (var i = 0; i < SERVICES.length; i++) {
      var s = SERVICES[i];
      if (tNorm.indexOf(s.id) !== -1) return s;
      for (var k = 0; k < s.keywords.length; k++) {
        var kw = stripAccents(s.keywords[k]);
        if (tNorm.indexOf(kw) !== -1 && kw.length > bestLen) {
          best = s;
          bestLen = kw.length;
        }
      }
    }
    return best;
  }

  function serviceName(service, lang) {
    if (!service) return '';
    return t(service.name, lang || 'en');
  }

  function serviceDescription(service, lang) {
    if (!service) return '';
    return t(service.description, lang || 'en');
  }

  // `lang` defaults to English so the original callers keep
  // working; the UI passes 'es' explicitly.
  function priceLabel(service, lang) {
    if (!service) return '';
    if (service.priceUSD === 0) return (lang === 'es') ? 'Consulta gratis' : 'Free consultation';
    return (lang === 'es') ? 'desde $' + service.priceUSD : 'from $' + service.priceUSD;
  }

  function hoursLabel(lang) {
    return t(HOURS.label, lang || 'en');
  }

  function shortHoursLabel(lang) {
    return t(HOURS.shortLabel, lang || 'en');
  }

  function insuranceLabel(lang) {
    return t(INSURANCE.label, lang || 'en');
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
    t: t,
    listServices: listServices,
    getService: getService,
    findService: findService,
    serviceName: serviceName,
    serviceDescription: serviceDescription,
    priceLabel: priceLabel,
    hoursLabel: hoursLabel,
    shortHoursLabel: shortHoursLabel,
    insuranceLabel: insuranceLabel,
    isOpenDay: isOpenDay,
    hoursForDay: hoursForDay,
  };
}));
