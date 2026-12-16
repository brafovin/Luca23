// STRYKE – Landingpage: Navigation, Scroll-Animationen, Funken-Effekt und Anbindung an das Konto-System (/api/status, /api/me).
(() => {
  'use strict';
  document.documentElement.classList.add('js');
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Jahreszahl im Footer
  const yr = $('#yr'); if (yr) yr.textContent = new Date().getFullYear();

  // Navigation: Hintergrund beim Scrollen, aktiver Abschnitt, Mobilmenü
  const nav = $('#nav'), links = $('#links'), burger = $('#burger');
  const onScroll = () => nav.classList.toggle('solid', scrollY > 24);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const setMenu = open => { links.classList.toggle('open', open); burger.setAttribute('aria-expanded', String(open)); burger.setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen'); };
  burger.addEventListener('click', () => setMenu(!links.classList.contains('open')));
  $$('a', links).forEach(a => a.addEventListener('click', () => setMenu(false)));
  addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
  addEventListener('resize', () => { if (innerWidth > 860) setMenu(false); });
  const secs = ['top', 'spiel', 'features', 'news', 'community'].map(id => [id, document.getElementById(id === 'top' ? 'hero' : id)]).filter(x => x[1]);
  const anchors = new Map($$('a[href^="#"]', links).map(a => [a.getAttribute('href').slice(1), a]));
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { const id = secs.find(s => s[1] === e.target)[0]; anchors.forEach((a, k) => a.classList.toggle('on', k === id)); } }, { rootMargin: '-45% 0px -50% 0px' });
    secs.forEach(s => io.observe(s[1]));
  }

  // Einblenden beim Scrollen (leicht gestaffelt)
  const rv = $$('.rv');
  rv.forEach((el, i) => { const sib = [...el.parentElement.children].filter(c => c.classList.contains('rv')); el.style.setProperty('--d', Math.min(sib.indexOf(el), 5) * 0.09 + 's'); });
  if ('IntersectionObserver' in window && !reduce) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    rv.forEach(el => io.observe(el));
  } else rv.forEach(el => el.classList.add('in'));

  // Hero: Parallax per Maus/Neigung und Funken
  const bg = $('#heroBg'), hero = $('#hero');
  if (bg && !reduce && matchMedia('(hover: hover)').matches) {
    hero.addEventListener('mousemove', e => { const x = (e.clientX / innerWidth - .5) * -22, y = (e.clientY / innerHeight - .5) * -14; bg.style.setProperty('--px', x + 'px'); bg.style.setProperty('--py', y + 'px'); });
  }
  const cv = $('#embers');
  if (cv && !reduce) {
    const ctx = cv.getContext('2d'); let w = 0, h = 0, dpr = 1, on = true, P = [];
    const size = () => { dpr = Math.min(devicePixelRatio || 1, 2); w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr; };
    const mk = init => ({ x: Math.random() * w, y: init ? Math.random() * h : h + 10, r: 0.8 + Math.random() * 2.2, vy: 0.25 + Math.random() * 0.9, vx: (Math.random() - .5) * 0.35, a: 0.25 + Math.random() * 0.6, ph: Math.random() * 6.28 });
    size(); P = Array.from({ length: innerWidth < 700 ? 26 : 56 }, () => mk(true));
    addEventListener('resize', size);
    new IntersectionObserver(es => { on = es[0].isIntersecting; if (on) loop(); }).observe(hero);
    let last = 0;
    function loop(t = 0) {
      if (!on) return; requestAnimationFrame(loop); if (t - last < 30) return; last = t;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
      for (const p of P) {
        p.y -= p.vy; p.x += p.vx + Math.sin(t / 900 + p.ph) * 0.25; if (p.y < -10) Object.assign(p, mk(false));
        const al = p.a * Math.min(1, (h - p.y) / (h * 0.25)) * Math.min(1, p.y / (h * 0.2) + 0.2);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5); g.addColorStop(0, `rgba(255,190,70,${al})`); g.addColorStop(1, 'rgba(255,106,19,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 5, 0, 6.283); ctx.fill();
      }
    }
    loop();
  }

  // Konto-Anbindung: Spielserver erreichbar? Angemeldet? (Es werden nur die vorhandenen Endpunkte des Spiels genutzt.)
  const loginEls = $$('.js-login'), regEls = $$('.js-register'), playEls = [$('#playBtn'), ...$$('.js-play')].filter(Boolean), joinBox = $('#joinbox');
  let serverOk = false;
  (async () => {
    try {
      const st = await fetch('/api/status', { cache: 'no-store' }).then(r => r.json());
      if (!st || st.ok !== true) throw 0; serverOk = true;
      const r = await fetch('/api/me', { cache: 'no-store', credentials: 'same-origin' });
      if (r.ok) {
        const me = await r.json(), name = String(me.name || 'Spieler');
        loginEls.forEach(a => { a.textContent = name.slice(0, 16) + ' · Profil'; a.href = '/play'; });
        regEls.forEach(a => { a.textContent = 'Zum Spiel'; a.href = '/play'; });
      }
    } catch {
      // Kein Spielserver (z. B. statisches Hosting): Das Spiel läuft dort lokal, Konten gibt es nicht.
      loginEls.forEach(a => { a.textContent = 'Spielen'; a.href = '/play'; });
      regEls.forEach(a => { a.style.display = 'none'; });
      if (joinBox) { $('#joinForm').style.display = 'none'; $('#joinHint').textContent = 'Gruppen brauchen den Spielserver und sind in dieser Version nicht verfügbar.'; }
    }
  })();

  // Gruppen-Code → direkt ins Spiel (/play?join=CODE); der Spiel-Client tritt nach der Anmeldung automatisch bei
  const form = $('#joinForm');
  if (form) form.addEventListener('submit', e => {
    e.preventDefault(); const inp = $('#joinCode'), hint = $('#joinHint'), code = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 4) { hint.textContent = 'Der Code hat 4 Zeichen (Buchstaben/Ziffern).'; hint.classList.add('err'); inp.focus(); return; }
    hint.classList.remove('err'); hint.textContent = 'Weiterleitung …'; location.href = '/play?join=' + encodeURIComponent(code);
  });
  const ji = $('#joinCode'); if (ji) ji.addEventListener('input', () => { ji.value = ji.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  void serverOk; void playEls;
})();
