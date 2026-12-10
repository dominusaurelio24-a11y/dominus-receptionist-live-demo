/**
 * tests/catalog.test.js
 *
 * Tests for the Bright Smile Dental catalogue (catalog.js): the
 * business data, hours, services, prices, insurance and the
 * lookup helpers. Every fact the receptionist quotes comes from
 * here, so every fact is pinned by a test.
 *
 * Run: node --test tests/catalog.test.js
 */

'use strict';

var test = require('node:test').test;
var describe = require('node:test').describe;
var assert = require('node:assert/strict');
var catalog = require('../public/js/catalog.js');

// ── Business ─────────────────────────────────────────────────

describe('Business', function () {
  test('names the fictional Miami dental clinic', function () {
    assert.equal(catalog.BUSINESS.name, 'Bright Smile Dental');
    assert.ok(catalog.BUSINESS.address.indexOf('Miami, FL') !== -1);
    assert.ok(catalog.BUSINESS.address.indexOf('SW 8th Street') !== -1);
  });

  test('phone is a fictional 555 number', function () {
    assert.ok(catalog.BUSINESS.phone.indexOf('555') !== -1);
  });

  test('demo note says no real appointment is booked, in both languages', function () {
    assert.ok(catalog.BUSINESS.demoNote.en.indexOf('No real appointment') !== -1);
    assert.ok(catalog.BUSINESS.demoNote.es.indexOf('No se reserva ninguna cita real') !== -1);
  });
});

// ── Hours ────────────────────────────────────────────────────

describe('Hours', function () {
  test('open Monday–Friday 8–18 and Saturday 9–14, closed Sunday', function () {
    assert.deepEqual(catalog.HOURS.openDays, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(catalog.HOURS.closedDays, [0]);
    assert.deepEqual(catalog.hoursForDay(1), { open: '08:00', close: '18:00' });
    assert.deepEqual(catalog.hoursForDay(5), { open: '08:00', close: '18:00' });
    assert.deepEqual(catalog.hoursForDay(6), { open: '09:00', close: '14:00' });
    assert.equal(catalog.hoursForDay(0), null);
  });

  test('label states the hours in English and Spanish', function () {
    assert.ok(catalog.HOURS.label.en.indexOf('Monday') !== -1);
    assert.ok(catalog.HOURS.label.en.indexOf('Saturday') !== -1);
    assert.ok(catalog.HOURS.label.en.indexOf('Closed Sunday') !== -1);
    assert.ok(catalog.HOURS.label.es.indexOf('Lunes') !== -1);
    assert.ok(catalog.HOURS.label.es.indexOf('Domingo cerrado') !== -1);
  });

  test('hoursLabel and shortHoursLabel follow the language', function () {
    assert.ok(catalog.hoursLabel('es').indexOf('Lunes') !== -1);
    assert.ok(catalog.hoursLabel('en').indexOf('Monday') !== -1);
    assert.ok(catalog.shortHoursLabel('es').indexOf('Lun') !== -1);
    assert.ok(catalog.shortHoursLabel('en').indexOf('Mon') !== -1);
  });

  test('isOpenDay is false only on Sunday', function () {
    for (var d = 1; d <= 6; d++) assert.equal(catalog.isOpenDay(d), true, 'day ' + d);
    assert.equal(catalog.isOpenDay(0), false);
  });
});

// ── Services ─────────────────────────────────────────────────

describe('Services', function () {
  test('lists 8 services', function () {
    assert.equal(catalog.listServices().length, 8);
  });

  test('every service has id, English and Spanish name, price and duration', function () {
    catalog.listServices().forEach(function (s) {
      assert.ok(s.id, 'missing id');
      assert.ok(s.name.en, 'missing English name for ' + s.id);
      assert.ok(s.name.es, 'missing Spanish name for ' + s.id);
      assert.equal(typeof s.priceUSD, 'number', 'missing price for ' + s.id);
      assert.ok(s.durationMin > 0, 'missing duration for ' + s.id);
      assert.ok(s.description.en, 'missing English description for ' + s.id);
      assert.ok(s.description.es, 'missing Spanish description for ' + s.id);
      assert.ok(s.keywords.length > 0, 'missing keywords for ' + s.id);
    });
  });

  test('cleaning is $89 for 60 minutes', function () {
    var s = catalog.getService('cleaning-exam');
    assert.equal(s.name.en, 'Dental Cleaning & Exam');
    assert.equal(s.priceUSD, 89);
    assert.equal(s.durationMin, 60);
  });

  test('whitening is $199, filling $150, root canal $850, crown $950', function () {
    assert.equal(catalog.getService('whitening').priceUSD, 199);
    assert.equal(catalog.getService('filling').priceUSD, 150);
    assert.equal(catalog.getService('root-canal').priceUSD, 850);
    assert.equal(catalog.getService('crown').priceUSD, 950);
  });

  test('the two consultations are free', function () {
    assert.equal(catalog.getService('implant-consult').priceUSD, 0);
    assert.equal(catalog.getService('orthodontics-consult').priceUSD, 0);
    assert.equal(catalog.priceLabel(catalog.getService('implant-consult')), 'Free consultation');
  });

  test('emergency visit is $120', function () {
    assert.equal(catalog.getService('emergency').priceUSD, 120);
  });

  test('priceLabel shows "from $" for paid services and follows the language', function () {
    assert.equal(catalog.priceLabel(catalog.getService('cleaning-exam')), 'from $89');
    assert.equal(catalog.priceLabel(catalog.getService('whitening')), 'from $199');
    assert.equal(catalog.priceLabel(catalog.getService('cleaning-exam'), 'es'), 'desde $89');
    assert.equal(catalog.priceLabel(catalog.getService('implant-consult'), 'es'), 'Consulta gratis');
  });

  test('serviceName and serviceDescription follow the language', function () {
    var s = catalog.getService('cleaning-exam');
    assert.equal(catalog.serviceName(s, 'es'), 'Limpieza y examen dental');
    assert.equal(catalog.serviceName(s, 'en'), 'Dental Cleaning & Exam');
    assert.ok(catalog.serviceDescription(s, 'es').indexOf('Limpieza completa') !== -1);
    assert.ok(catalog.serviceDescription(s, 'en').indexOf('Complete cleaning') !== -1);
  });

  test('getService returns null for an unknown id', function () {
    assert.equal(catalog.getService('no-such-service'), null);
  });
});

// ── Service lookup from free text ────────────────────────────

describe('findService', function () {
  test('finds cleaning from "cleaning", "checkup" and "exam"', function () {
    assert.equal(catalog.findService('how much is a cleaning?').id, 'cleaning-exam');
    assert.equal(catalog.findService('I need a checkup').id, 'cleaning-exam');
    assert.equal(catalog.findService('dental exam').id, 'cleaning-exam');
  });

  test('finds whitening, filling, root canal and crown', function () {
    assert.equal(catalog.findService('teeth whitening price').id, 'whitening');
    assert.equal(catalog.findService('I have a cavity').id, 'filling');
    assert.equal(catalog.findService('I need a root canal').id, 'root-canal');
    assert.equal(catalog.findService('my crown broke').id, 'crown');
  });

  test('longest keyword wins: "root canal" beats "pain"', function () {
    assert.equal(catalog.findService('I have pain and need a root canal').id, 'root-canal');
  });

  test('finds emergency from "emergency" and "same day"', function () {
    assert.equal(catalog.findService('this is an emergency').id, 'emergency');
    assert.equal(catalog.findService('I need to be seen today').id, 'emergency');
  });

  test('finds implants and orthodontics', function () {
    assert.equal(catalog.findService('dental implants').id, 'implant-consult');
    assert.equal(catalog.findService('braces for my son').id, 'orthodontics-consult');
    assert.equal(catalog.findService('invisalign').id, 'orthodontics-consult');
  });

  test('finds services from Spanish text', function () {
    assert.equal(catalog.findService('¿Cuánto cuesta una limpieza?').id, 'cleaning-exam');
    assert.equal(catalog.findService('Quiero un blanqueamiento').id, 'whitening');
    assert.equal(catalog.findService('Me duele la muela').id, 'root-canal');
    assert.equal(catalog.findService('Necesito brackets').id, 'orthodontics-consult');
    assert.equal(catalog.findService('Es una urgencia, me duele mucho').id, 'emergency');
    assert.equal(catalog.findService('Quiero una revisión').id, 'cleaning-exam');
  });

  test('returns null when no service matches', function () {
    assert.equal(catalog.findService('hello there'), null);
    assert.equal(catalog.findService('what time do you close?'), null);
  });
});

// ── Insurance ────────────────────────────────────────────────

describe('Insurance', function () {
  test('says most PPO plans are accepted and coverage is verified first', function () {
    assert.ok(catalog.INSURANCE.label.en.indexOf('PPO') !== -1);
    assert.ok(catalog.INSURANCE.label.en.indexOf('verify your coverage') !== -1);
    assert.ok(catalog.INSURANCE.label.es.indexOf('PPO') !== -1);
    assert.ok(catalog.INSURANCE.label.es.indexOf('verificamos tu cobertura') !== -1);
    assert.ok(catalog.insuranceLabel('es').indexOf('Aceptamos') !== -1);
  });
});
