import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { buildSvg, kindFor, showStudents } from './art.js';
import './booking.css';

const mod = (n, m) => ((n % m) + m) % m;
const hhmm = (t) => String(t).slice(0, 5);

/* The rotating building carousel. One building in front, the rest smaller behind it. */
function Carousel({ items, onOpen }) {
  const wrapRef = useRef(null);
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
        it.d.style.opacity = (0.42 + 0.58 * t).toFixed(2);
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

    const fit = () => {
      const w = wrapRef.current && wrapRef.current.clientWidth, s = (w || 1000) / 1000;
      if (scaleRef.current) scaleRef.current.style.transform = 'scale(' + s + ')';
      if (wrapRef.current) wrapRef.current.style.height = (500 * s) + 'px';
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);

    const onKey = (e) => {
      const tag = e.target && e.target.tagName;
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'Enter' && !/BUTTON|INPUT|SELECT|TEXTAREA|A/.test(tag || '')) openRef.current(items[mod(Math.round(st.tgt), n)]);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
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
      <div className="car-fp" key={cur.id}>
        <div className="car-fn">{cur.name}</div>
        <div className="rule car-rule" />
        <div className="car-pills">
          <span className="pill">{cur.rooms} {cur.rooms === 1 ? 'room' : 'rooms'}</span>
          <span className={'pill ' + (cur.approval ? 'warn' : 'ok')}>{cur.approval ? 'Admin approval' : 'Instant booking'}</span>
          {cur.grace ? <span className="pill">Grace period {cur.grace} min</span> : null}
          <span className="pill">{cur.free === null ? 'No more slots today' : cur.free + ' of ' + cur.rooms + ' free at ' + cur.slotLabel}</span>
        </div>
        <div style={{ marginTop: 18 }}><button className="btn btn-primary" onClick={() => onOpen(cur)}>View rooms &rarr;</button></div>
        {n > 1 && <div className="car-hint">Use the left and right arrow keys, or the buttons, to browse</div>}
      </div>
      {n > 1 && (
        <div className="car-dots">
          {items.map((it, i) => (
            <button key={it.id} className={'car-dot' + (i === focus ? ' on' : '')} aria-label={it.name}
              onClick={() => { const o = Math.round(S.current.rel(i)); if (o) S.current.step(o); }} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Rooms() {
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
          // The next slot of today that is not over yet, and how many rooms are free in it.
          const open = rows.filter((r) => r.availability !== 'PAST').map((r) => r.start_time).sort();
          const next = open[0];
          const free = next ? rows.filter((r) => r.start_time === next && r.availability === 'AVAILABLE').length : null;
          return { id: b.building_id, name: b.name, kind: kindFor(b.name), rooms, approval: b.requires_approval, grace: b.grace_period_minutes, min: b.min_group_size, free, slotLabel: next ? hhmm(next) : '' };
        }).filter((x) => x.rooms > 0);
        setItems(list);
      })
      .catch((e) => !off && setError(e.message));
    return () => { off = true; };
  }, []);

  return (
    <div className="stack">
      <div>
        <div className="eyebrow">IBA Main Campus</div>
        <h1>Choose a building</h1>
        <p className="muted">Select a building to see its breakout rooms, time slots and availability for the week.</p>
      </div>
      {error && <div className="alert alert-err">{error}</div>}
      {!items && !error && <p className="muted">Loading buildings...</p>}
      {items && items.length === 0 && <div className="empty">No buildings are available to you right now.</div>}
      {items && items.length > 0 && <Carousel items={items} onOpen={(it) => navigate('/rooms/' + it.id)} />}
    </div>
  );
}

