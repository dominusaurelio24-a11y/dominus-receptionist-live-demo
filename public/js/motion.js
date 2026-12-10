/* Bright Smile Dental — v4 motion helpers.
   - Marks the page as JS-enabled so [data-reveal] sections can
     fade in on scroll (without JS they stay visible).
   - Gives the hero video a second chance to autoplay if the
     browser blocked the first attempt; one tap anywhere retries.
   - Defensive: no-ops when elements or IntersectionObserver
     are missing. Loaded after chat.js; not part of the test
     harness. */
(function () {
  var root = document.documentElement;
  root.classList.add('js');

  var video = document.querySelector('.hero-video');
  if (video) {
    var tryPlay = function () {
      var p = video.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    };
    tryPlay();
    document.addEventListener('pointerdown', tryPlay, { once: true });
  }

  var items = document.querySelectorAll('[data-reveal]');
  if (!items.length) return;
  if (!('IntersectionObserver' in window)) {
    Array.prototype.forEach.call(items, function (el) { el.classList.add('in'); });
    return;
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  Array.prototype.forEach.call(items, function (el) { io.observe(el); });
  // Safety net: anything already in view must never stay hidden
  // if the observer never fires (odd browsers, screenshot runs).
  setTimeout(function () {
    Array.prototype.forEach.call(items, function (el) {
      if (el.classList.contains('in')) return;
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) el.classList.add('in');
    });
  }, 900);
})();
