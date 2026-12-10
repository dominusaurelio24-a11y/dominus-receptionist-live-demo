/**
 * tests/hero-video.test.js
 *
 * v4 regression tests for the hero background video: the page
 * must reference a muted autoplay looped playsinline video with
 * a poster fallback, the asset files must exist on disk, and the
 * video must stay light. The motion helper must be referenced
 * too. No browser needed — plain file reads.
 *
 * Run: node --test tests/hero-video.test.js
 */

'use strict';

var test = require('node:test').test;
var describe = require('node:test').describe;
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');

var base = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(base, 'public', 'index.html'), 'utf8');
var css = fs.readFileSync(path.join(base, 'public', 'css', 'main.css'), 'utf8');

describe('Hero background video (v4)', function () {
  test('index.html has a hero video: autoplay, muted, loop, playsinline, poster', function () {
    var m = html.match(/<video[^>]*>/);
    assert.ok(m, 'no <video> tag in index.html');
    var tag = m[0];
    assert.ok(/\bautoplay\b/.test(tag), tag);
    assert.ok(/\bmuted\b/.test(tag), tag);
    assert.ok(/\bloop\b/.test(tag), tag);
    assert.ok(/\bplaysinline\b/.test(tag), tag);
    assert.ok(/poster="media\/hero-clinic-poster\.jpg"/.test(tag), tag);
    assert.ok(/<source src="media\/hero-clinic\.mp4" type="video\/mp4"/.test(html), 'missing mp4 source');
  });

  test('video asset exists and stays light (under 1 MB)', function () {
    var p = path.join(base, 'public', 'media', 'hero-clinic.mp4');
    var stat = fs.statSync(p);
    assert.ok(stat.size > 10000, 'video file suspiciously small: ' + stat.size);
    assert.ok(stat.size < 1024 * 1024, 'video too heavy: ' + stat.size + ' bytes');
  });

  test('poster asset exists', function () {
    var p = path.join(base, 'public', 'media', 'hero-clinic-poster.jpg');
    assert.ok(fs.statSync(p).size > 1000, 'poster missing or empty');
  });

  test('motion helper is referenced and exists', function () {
    assert.ok(html.indexOf('js/motion.js') !== -1, 'motion.js not referenced in index.html');
    assert.ok(fs.existsSync(path.join(base, 'public', 'js', 'motion.js')), 'motion.js missing');
  });

  test('CSS respects prefers-reduced-motion', function () {
    assert.ok(css.indexOf('prefers-reduced-motion') !== -1, 'no reduced-motion rule in main.css');
  });

  test('hero video layer styles exist', function () {
    assert.ok(css.indexOf('.hero-media') !== -1, 'no .hero-media styles');
    assert.ok(css.indexOf('.hero-video') !== -1, 'no .hero-video styles');
    assert.ok(css.indexOf('.hero-scrim') !== -1, 'no .hero-scrim styles');
  });
});
