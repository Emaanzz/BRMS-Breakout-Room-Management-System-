import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../AuthContext.jsx';
import { api } from '../../api.js';
import { buildSvg, kindFor, showStudents } from './art.js';
import './booking.css';

const mod = (n, m) => ((n % m) + m) % m;

/* The rotating building carousel. One building in front, the rest smaller behind it. */
function Carousel({ items, onOpen }) {
  const wrapRef = useRef(null);
  const belowRef = useRef(null);
  const scaleRef = useRef(null);
  const stageRef = useRef(null);
  const S = useRef({ pos: 0, tgt: 0, from: 0, t0: 0, raf: 0, idle: 0, els: [], step: () => {}, rel: () => 0 });
  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  const [focus, setFocus] = useState(0);
  const n = items.length;

  useEffect(() => {
    const st = S.current, stage = stageRef.current, DUR = 650;
    stage.innerHTML = '';
    const floor = document.createElement('div'); floor.className = 'car-floor'; stage.appendChild(floor);
    st.pos = 0; st.tgt = 0; setFocus(0);

    const rel = (i) => { let d = mod(i - st.pos, n); if (d > n / 2) d -= n; return d; };
    const layout = (p) => {
      st.els.forEach((it, i) => {
        let d = mod(i - p, n); if (d > n / 2) d -= n;
        const a = d * 2 * Math.PI / 3, t = (Math.cos(a) + 1) / 2, x = 410 * Math.sin(a), y = -90 * (1 - t), sc = 0.36 + 0.64 * Math.pow(t, 1.3);
        it.d.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) scale(' + sc.toFixed(3) + ')';
        it.d.style.opacity = (0.5 + 0.5 * t).toFixed(2);
        // Only the building in front is sharp; the others sit softly out of focus.
        const blur = (1 - t) * 4.5;
        it.d.style.filter = blur > 0.05 ? 'blur(' + blur.toFixed(2) + 'px) saturate(' + (0.75 + 0.25 * t).toFixed(2) + ')' : 'none';
        it.d.style.zIndex = String(Math.round(t * 100));
        it.lb.style.left = (500 + x).toFixed(1) + 'px';
        it.lb.style.top = (400 + y + 14).toFixed(1) + 'px';
        it.lb.style.opacity = t > 0.9 ? '0' : '0.75';
      });
    };
    const armIdle = () => { clearTimeout(st.idle); st.idle = setTimeout(() => showStudents(stage), 2000); };
    const tick = (now) => {
      const t = Math.min(1, (now - st.t0) / DUR), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      st.pos = st.from + (st.tgt - st.from) * e; layout(st.pos);
      if (t < 1) st.raf = requestAnimationFrame(tick);
      else { st.raf = 0; st.tgt = mod(st.tgt, n); st.pos = st.tgt; layout(st.pos); setFocus(st.tgt); armIdle(); }
    };
    const step = (dir) => {
      if (n < 2) return;
      st.tgt = Math.round(st.tgt) + dir; st.from = st.pos; st.t0 = performance.now();
      if (!st.raf) st.raf = requestAnimationFrame(tick);
    };
    st.step = step; st.rel = rel;

    st.els = items.map((it, i) => {
      const b = buildSvg(it.kind, 580, it.name);
      const d = document.createElement('div'); d.className = 'car-i';
      d.style.width = b.W + 'px'; d.style.height = b.H + 'px'; d.style.left = (500 - b.W / 2) + 'px'; d.style.top = (400 - b.gOff) + 'px'; d.style.transformOrigin = '50% ' + b.gOff + 'px';
      d.appendChild(b.svg); stage.appendChild(d);
      const lb = document.createElement('div'); lb.className = 'car-l'; lb.textContent = it.name; stage.appendChild(lb);
      d.addEventListener('click', () => { const o = rel(i); if (Math.abs(o) < 0.5) openRef.current(it); else step(o > 0 ? 1 : -1); });
      return { d, lb };
    });
    layout(0); armIdle();

    // Only the band of the 1000x500 stage that holds the buildings, labels and walkers is shown.
    const cropTop = Math.max(0, Math.min(...st.els.map((it) => parseFloat(it.d.style.top))) - 14);
    const cropH = 474 - cropTop;
    const fit = () => {
      const wrap = wrapRef.current, inner = scaleRef.current;
      if (!wrap || !inner) return;
      const w = wrap.clientWidth || 1000;
      // Height left on screen once the text under the carousel and the page padding are counted.
      const top = wrap.getBoundingClientRect().top + window.scrollY - (parseFloat(wrap.style.marginTop) || 0);
      const below = belowRef.current ? belowRef.current.offsetHeight : 0;
      const avail = window.innerHeight - top - below - 44;
      const h = Math.max(200, Math.min(avail, cropH * w / 1000));
      const s = Math.min(w / 1000, h / cropH);
      wrap.style.height = h + 'px';
      // Spare height (wide screens) goes above the carousel so the page sits balanced, not top-heavy.
      wrap.style.marginTop = Math.max(0, (avail - h) * 0.4).toFixed(0) + 'px';
      inner.style.transform = 'translate(' + ((w - 1000 * s) / 2).toFixed(1) + 'px,' + (-cropTop * s).toFixed(1) + 'px) scale(' + s + ')';
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('resize', fit);

    const onKey = (e) => {
      const tag = e.target && e.target.tagName;
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'Enter' && !/BUTTON|INPUT|SELECT|TEXTAREA|A/.test(tag || '')) openRef.current(items[mod(Math.round(st.tgt), n)]);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', fit);
      cancelAnimationFrame(st.raf); st.raf = 0; clearTimeout(st.idle);
      if (ro) ro.disconnect();
    };
  }, [items, n]);

  const cur = items[focus] || items[0];
  return (
    <div>
      <div className="car-w" ref={wrapRef} aria-label="Building carousel. Use the left and right arrow keys.">
        <div className="car-s" ref={scaleRef}><div ref={stageRef} style={{ position: 'absolute', inset: 0 }} /></div>
        {n > 1 && <button className="car-arr l" aria-label="Previous building" onClick={() => S.current.step(-1)}>&lsaquo;</button>}
        {n > 1 && <button className="car-arr r" aria-label="Next building" onClick={() => S.current.step(1)}>&rsaquo;</button>}
      </div>
      <div ref={belowRef}>
      <div className="car-fp" key={cur.id}>
        <div className="car-fn">{cur.name}</div>
        <div className="rule car-rule" />
        <button className="btn btn-primary" onClick={() => onOpen(cur)}>View rooms &rarr;</button>
      </div>
      {n > 1 && (
        <div className="car-dots">
          {items.map((it, i) => (
            <button key={it.id} className={'car-dot' + (i === focus ? ' on' : '')} aria-label={it.name}
              onClick={() => { const o = Math.round(S.current.rel(i)); if (o) S.current.step(o); }} />
          ))}
        </div>
      )}
      {n > 1 && <div className="car-hint">Use the arrow keys or the buttons to look around campus</div>}
      </div>
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Rooms() {
  const { user } = useAuth();
  const first = user ? user.full_name.split(/\s+/)[0] : '';
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let off = false;
    Promise.all([api.get('/buildings'), api.get('/rooms/availability')])
      .then(([bs, av]) => {
        if (off) return;
        const list = bs.map((b) => {
          const rows = av.filter((r) => r.building_id === b.building_id);
          const rooms = new Set(rows.map((r) => r.room_id)).size;
          return { id: b.building_id, name: b.name, kind: kindFor(b.name), rooms };
        }).filter((x) => x.rooms > 0);
        setItems(list);
      })
      .catch((e) => !off && setError(e.message));
    return () => { off = true; };
  }, []);

  return (
    <div className="rooms-home">
      <div className="hello">
        <div className="eyebrow">{greeting()}{first ? ', ' + first : ''}</div>
        <h1>{user && user.role === 'faculty' ? 'Where are we meeting today?' : 'Where are we studying today?'}</h1>
        <p className="muted">Pick a building and we will find your group a room.</p>
      </div>
      {error && <div className="alert alert-err">{error}</div>}
      {!items && !error && <p className="muted">Loading buildings...</p>}
      {items && items.length === 0 && <div className="empty">No buildings are available to you right now.</div>}
      {items && items.length > 0 && <Carousel items={items} onOpen={(it) => navigate('/rooms/' + it.id)} />}
    </div>
  );
}

