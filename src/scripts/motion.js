// One rAF loop drives every scroll effect on the page. Lenis smooths the wheel;
// each effect reads its element's position and writes transforms directly.
import Lenis from 'lenis';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const range = (v, a, b) => clamp((v - a) / (b - a));
const easeOut = (t) => 1 - (1 - t) ** 3;

export function startMotion() {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) root.classList.add('reduced');

  let lenis = null;
  if (!reduced) {
    lenis = new Lenis({ lerp: 0.09, smoothWheel: true, wheelMultiplier: 0.95 });
  }

  const subs = [];
  const onFrame = (fn) => subs.push(fn);
  let vh = innerHeight;
  addEventListener('resize', () => { vh = innerHeight; });

  const loop = (t) => {
    lenis?.raf(t);
    for (const fn of subs) fn(t);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // in-page anchors glide
  document.querySelectorAll('a[href^="#"]').forEach((a) =>
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href');
      if (id.length < 2) return;
      const el = document.querySelector(id);
      if (!el) return;
      e.preventDefault();
      lenis ? lenis.scrollTo(el, { offset: -90, duration: 1.4 }) : el.scrollIntoView();
    }),
  );

  /* ---------- nav: solid after the top, hides going down, returns going up */
  const nav = document.querySelector('.nav');
  if (nav) {
    let lastY = scrollY, solid = null, hidden = null;
    onFrame(() => {
      const y = scrollY;
      const s = y > 30;
      const h = y > 400 && y > lastY + 2 && !nav.matches(':focus-within');
      const show = y < lastY - 2;
      if (s !== solid) { solid = s; nav.classList.toggle('is-solid', s); }
      if (h && hidden !== true) { hidden = true; nav.classList.add('is-hidden'); }
      else if ((show || y < 400) && hidden !== false) { hidden = false; nav.classList.remove('is-hidden'); }
      lastY = y;
    });
  }

  /* ---------- reveals */
  const reveal = (el) => {
    el.classList.add('is-in');
    el.querySelectorAll('[data-count]').forEach(countUp);
    if (el.hasAttribute('data-count')) countUp(el);
  };
  const io = new IntersectionObserver(
    (es) => es.forEach((e) => { if (e.isIntersecting) { reveal(e.target); io.unobserve(e.target); } }),
    { rootMargin: '0px 0px -8% 0px' },
  );
  document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
  setTimeout(() => document.querySelectorAll('[data-reveal]:not(.is-in)').forEach((el) => {
    if (el.getBoundingClientRect().top < vh) reveal(el);
  }), 1800);

  function countUp(el) {
    if (el.dataset.done) return; el.dataset.done = 1;
    const to = parseFloat(el.dataset.count);
    if (reduced) { el.textContent = to; return; }
    const t0 = performance.now(), dur = 1600;
    const step = (t) => { const k = easeOut(clamp((t - t0) / dur)); el.textContent = Math.round(to * k); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  if (reduced) return; // everything below only moves things

  /* ---------- parallax: [data-parallax="0.15"] drifts relative to the viewport centre */
  const para = [...document.querySelectorAll('[data-parallax]')].map((el) => ({ el, s: parseFloat(el.dataset.parallax) || 0.15, last: null }));
  onFrame(() => {
    for (const p of para) {
      const r = p.el.parentElement.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) continue;
      const off = (r.top + r.height / 2 - vh / 2) * -p.s;
      const v = Math.round(off * 10) / 10;
      if (v !== p.last) { p.last = v; p.el.style.transform = `translate3d(0, ${v}px, 0)`; }
    }
  });

  /* ---------- hero: the render scales and drifts, the copy lifts away */
  const hero = document.querySelector('[data-hero]');
  if (hero) {
    const img = hero.querySelector('[data-hero-img]');
    const copy = hero.querySelector('[data-hero-copy]');
    const chips = [...hero.querySelectorAll('[data-chip]')];
    let last = -1;
    onFrame((t) => {
      const r = hero.getBoundingClientRect();
      if (r.bottom < 0) return;
      const p = clamp(-r.top / r.height);
      // ambient float on the chips keeps the hero alive even at rest
      chips.forEach((c, i) => {
        const f = Math.sin(t / 1400 + i * 1.7) * 6;
        c.style.transform = `translate3d(0, ${f - p * (60 + i * 40)}px, 0)`;
      });
      if (Math.abs(p - last) < 0.0005) return; last = p;
      if (img) img.style.transform = `translate3d(0, ${p * 120}px, 0) scale(${1.04 + p * 0.16})`;
      if (copy) { copy.style.transform = `translate3d(0, ${-p * 140}px, 0)`; copy.style.opacity = String(1 - range(p, 0.2, 0.75)); }
    });
  }

  /* ---------- zoom-in media: [data-zoom] opens from an inset frame to full bleed */
  const zooms = [...document.querySelectorAll('[data-zoom]')].map((el) => ({ el, img: el.querySelector('img'), last: -1 }));
  onFrame(() => {
    for (const z of zooms) {
      const r = z.el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) continue;
      const p = clamp((vh - r.top) / (vh + r.height * 0.5));
      if (Math.abs(p - z.last) < 0.0008) continue; z.last = p;
      const k = easeOut(range(p, 0, 0.7));
      const inset = (1 - k) * 9;
      const rad = 28 + (1 - k) * 12;
      z.el.style.clipPath = `inset(${inset}% ${inset * 1.4}% ${inset}% ${inset * 1.4}% round ${rad}px)`;
      if (z.img) z.img.style.transform = `scale(${1.28 - k * 0.2}) translate3d(0, ${(p - 0.5) * -6}%, 0)`;
    }
  });

  /* ---------- tilt: [data-tilt] stands up as it arrives */
  const tilts = [...document.querySelectorAll('[data-tilt]')].map((el) => ({ el, last: -1 }));
  onFrame(() => {
    for (const tl of tilts) {
      const r = tl.el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) continue;
      const p = clamp((vh - r.top) / (vh * 0.9));
      if (Math.abs(p - tl.last) < 0.001) continue; tl.last = p;
      const k = easeOut(p);
      tl.el.style.transform = `perspective(1600px) rotateX(${(1 - k) * 28}deg) scale(${0.86 + k * 0.14}) translate3d(0, ${(1 - k) * 40}px, 0)`;
      tl.el.style.opacity = String(0.25 + k * 0.75);
    }
  });

  /* ---------- statement that fills word by word as it scrolls past */
  document.querySelectorAll('[data-fill]').forEach((el) => {
    const words = el.textContent.trim().split(/\s+/);
    el.innerHTML = words.map((w) => `<span class="w">${w}</span>`).join(' ');
    const spans = [...el.querySelectorAll('.w')];
    let lastN = -1;
    onFrame(() => {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      const p = range(vh * 0.85 - r.top, 0, r.height + vh * 0.35);
      const n = Math.round(p * spans.length);
      if (n === lastN) return; lastN = n;
      spans.forEach((s, i) => { s.style.opacity = i < n ? '1' : '0.16'; });
    });
  });

  /* ---------- stacked cards: each card shrinks back as the next slides over it */
  document.querySelectorAll('[data-stack]').forEach((stack) => {
    const cards = [...stack.querySelectorAll('[data-stack-card]')];
    onFrame(() => {
      const sr = stack.getBoundingClientRect();
      if (sr.bottom < 0 || sr.top > vh) return;
      const rects = cards.map((c) => c.getBoundingClientRect());
      cards.forEach((c, i) => {
        const next = rects[i + 1];
        if (!next) { c.style.transform = ''; c.style.filter = ''; return; }
        const k = clamp((rects[i].bottom - next.top) / rects[i].height);
        c.style.transform = `scale(${1 - k * 0.06}) translate3d(0, ${-k * 18}px, 0)`;
        c.style.filter = `brightness(${1 - k * 0.45})`;
      });
    });
  });

  /* ---------- sideways drift: [data-drift="-0.2"] moves along x with scroll */
  const drifts = [...document.querySelectorAll('[data-drift]')].map((el) => ({ el, s: parseFloat(el.dataset.drift) }));
  onFrame(() => {
    for (const d of drifts) {
      const r = d.el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) continue;
      d.el.style.transform = `translate3d(${(r.top - vh / 2) * d.s}px, 0, 0)`;
    }
  });

  return { onFrame, lenis };
}

/* ---------- the speed-to-lead demo: the phone sits beside steps that scroll past;
   whichever step crosses the middle of the screen sets what the phone shows. */
export function startDemo() {
  const demo = document.querySelector('[data-demo]');
  if (!demo) return;
  const steps = [...demo.querySelectorAll('[data-step]')];
  const phone = demo.querySelector('[data-phone]');
  const clock = demo.querySelector('[data-clock]');
  const bar = demo.querySelector('[data-demo-bar]');
  const SECS = [0, 4, 22, 46, 71];
  let active = -1, shown = 0, clockAnim = 0;

  const setStep = (i) => {
    if (i === active) return;
    active = i;
    phone.dataset.state = String(i);
    phone.querySelectorAll('[data-show]').forEach((b) => {
      const on = i >= +b.dataset.show && (b.dataset.hide == null || i < +b.dataset.hide);
      b.classList.toggle('on', on);
    });
    steps.forEach((s, j) => s.classList.toggle('is-active', j === i));
    // the clock runs to the new value instead of jumping
    const from = shown, to = SECS[i], t0 = performance.now();
    cancelAnimationFrame(clockAnim);
    const run = (t) => {
      const k = Math.min(1, (t - t0) / 700);
      shown = from + (to - from) * (1 - (1 - k) ** 3);
      const s = Math.round(shown);
      if (clock) clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if (k < 1) clockAnim = requestAnimationFrame(run);
    };
    clockAnim = requestAnimationFrame(run);
  };

  const tick = () => {
    const vh = innerHeight;
    let best = 0;
    // a step takes over only once its heading reaches the middle of the screen,
    // so the phone stays on the search screen until the reader is actually there
    steps.forEach((s, i) => {
      const h = s.querySelector('h3') || s;
      if (i > 0 && h.getBoundingClientRect().top < vh * 0.5) best = i;
    });
    setStep(best);
    if (bar) {
      const r = demo.getBoundingClientRect();
      bar.style.transform = `scaleY(${clamp((vh * 0.55 - r.top) / r.height)})`;
    }
    requestAnimationFrame(tick);
  };
  setStep(0);
  requestAnimationFrame(tick);
}
