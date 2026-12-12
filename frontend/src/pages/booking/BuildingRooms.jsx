import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../AuthContext.jsx';
import { buildSvg, kindFor } from './art.js';
import './booking.css';

const hhmm = (t) => String(t).slice(0, 5);
const localDate = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString('en-CA'); };
const dayParts = (iso) => { const [y, m, d] = iso.split('-').map(Number); const dt = new Date(y, m - 1, d); return { wd: dt.toLocaleDateString('en-GB', { weekday: 'short' }), day: d, mon: dt.toLocaleDateString('en-GB', { month: 'short' }), full: dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) }; };
const CLS = { AVAILABLE: 'free', BOOKED: 'booked', BLOCKED: 'blocked', PAST: 'past', OUT_OF_SERVICE: 'oos' };
const TXT = { BOOKED: 'Booked', BLOCKED: 'Blocked', PAST: 'Past', OUT_OF_SERVICE: 'Out of service' };

function Art({ kind, name }) {
  const ref = useRef(null);
  useEffect(() => {
    const host = ref.current; host.innerHTML = '';
    host.appendChild(buildSvg(kind, 300, name).svg);
  }, [kind, name]);
  return <div className="bld-art" ref={ref} />;
}

export default function BuildingRooms() {
  const { buildingId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canWait = user && user.role === 'student'; // Member 3: only students join a waitlist
  const [bld, setBld] = useState(null);
  const [dateIdx, setDateIdx] = useState(0);
  const [rows, setRows] = useState([]);
  const [lcd, setLcd] = useState(false);
  const [sel, setSel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const dates = useMemo(() => Array.from({ length: 8 }, (_, i) => localDate(i)), []);

  useEffect(() => {
    api.get('/buildings').then((bs) => setBld(bs.find((b) => String(b.building_id) === String(buildingId)) || false)).catch((e) => setError(e.message));
  }, [buildingId]);

  useEffect(() => {
    let off = false;
    setLoading(true); setError(''); setSel(null);
    api.get('/rooms/availability?date=' + dates[dateIdx] + '&building_id=' + buildingId)
      .then((d) => { if (!off) setRows(d); })
      .catch((e) => { if (!off) setError(e.message); })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [buildingId, dateIdx, dates]);

  const slots = useMemo(() => {
    const m = new Map();
    for (const r of rows) {
      if (lcd && !r.has_lcd) continue;
      if (!m.has(r.slot_id)) m.set(r.slot_id, { id: r.slot_id, label: r.slot_label, start: r.start_time, end: r.end_time, rooms: [] });
      m.get(r.slot_id).rooms.push(r);
    }
    return [...m.values()].sort((a, b) => String(a.start).localeCompare(String(b.start)));
  }, [rows, lcd]);

  // Summary for the header: room count, and free rooms in the next open slot (today) or free slots (other days).
  const roomCount = useMemo(() => new Set(rows.map((r) => r.room_id)).size, [rows]);
  const freeText = useMemo(() => {
    if (!rows.length) return '';
    if (dateIdx === 0) {
      const next = rows.filter((r) => r.availability !== 'PAST').map((r) => r.start_time).sort()[0];
      if (!next) return 'No more slots today';
      const free = rows.filter((r) => r.start_time === next && r.availability === 'AVAILABLE').length;
      return free + ' of ' + roomCount + ' free at ' + hhmm(next);
    }
    const free = rows.filter((r) => r.availability === 'AVAILABLE').length;
    return free + ' of ' + rows.length + ' slots free on ' + dayParts(dates[dateIdx]).full;
  }, [rows, dateIdx, roomCount, dates]);

  const chosen = sel ? rows.find((r) => r.room_id === sel.room_id && r.slot_id === sel.slot_id) : null;
  const name = bld ? bld.name : '';
  const kind = kindFor(name);

  function proceed() {
    navigate(chosen.availability === 'BOOKED' ? '/waitlist/join' : '/book', { state: {
      room_id: chosen.room_id, slot_id: chosen.slot_id, date: dates[dateIdx], room_label: chosen.room_label,
      building_name: chosen.building_name, capacity: chosen.capacity, min_group_size: chosen.min_group_size,
      requires_approval: chosen.requires_approval, slot_label: chosen.slot_label, start_time: chosen.start_time, end_time: chosen.end_time,
    } });
  }

  if (bld === false) return <div className="stack"><div className="alert alert-err">That building was not found.</div><button className="btn" onClick={() => navigate('/rooms')}>Back to buildings</button></div>;

  return (
    <div className="stack">
      <div className="crumb"><button className="btn btn-sm" onClick={() => navigate('/rooms')}>&lsaquo; All buildings</button><span>Rooms / {name}</span></div>
      {bld && (
        <div className="row" style={{ gap: 22, alignItems: 'center' }}>
          <Art kind={kind} name={name} />
          <div className="grow" style={{ minWidth: 240 }}>
            <div className="eyebrow">IBA Main Campus</div>
            <h1>{name}</h1>
            <div className="row" style={{ marginBottom: 10 }}>
              {roomCount > 0 && <span className="pill">{roomCount} {roomCount === 1 ? 'room' : 'rooms'}</span>}
              <span className={'pill ' + (bld.requires_approval ? 'warn' : 'ok')}>{bld.requires_approval ? 'Admin approval' : 'Instant booking'}</span>
              {bld.grace_period_minutes ? <span className="pill">Grace period {bld.grace_period_minutes} min</span> : null}
              <span className="pill">Groups of {bld.min_group_size} or more</span>
              {!loading && freeText && <span className="pill info">{freeText}</span>}
            </div>
          </div>
        </div>
      )}
      {error && <div className="alert alert-err">{error}</div>}

      <div className="panel">
        <div className="eyebrow" style={{ marginBottom: 10 }}>Choose a day</div>
        <div className="dates">
          {dates.map((d, i) => { const p = dayParts(d); return (
            <button key={d} className={'dchip' + (i === dateIdx ? ' on' : '')} onClick={() => setDateIdx(i)}>
              <small>{i === 0 ? 'Today' : p.wd}</small><b>{p.day}</b><small>{p.mon}</small>
            </button>); })}
        </div>
        <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={lcd} onChange={(e) => { setLcd(e.target.checked); setSel(null); }} /> Rooms with LCD only</label>
      </div>

      <div className="panel">
        {loading && <p className="muted">Loading rooms...</p>}
        {!loading && slots.length === 0 && <div className="empty">No rooms match these filters.</div>}
        {!loading && slots.map((s) => (
          <div className="slotrow" key={s.id}>
            <div className="slottime"><b>{s.label}</b><span>{hhmm(s.start)} to {hhmm(s.end)}</span></div>
            <div className="slotrooms">
              {s.rooms.map((r) => {
                const c = CLS[r.availability] || 'past';
                const sub = r.availability === 'AVAILABLE' ? 'Free' : (TXT[r.availability] || '') + (r.availability === 'BOOKED' && r.waitlist_count > 0 ? ', ' + r.waitlist_count + ' waiting' : '');
                const text = <>{r.room_label}<small>{sub}{r.has_lcd ? ', LCD' : ''}</small></>;
                const isSel = sel && sel.room_id === r.room_id && sel.slot_id === r.slot_id;
                if (r.availability === 'BOOKED' && canWait) {
                  return <button key={r.room_id} className={'chip booked' + (isSel ? ' sel' : '')} title="Booked. Select to join the waitlist." onClick={() => setSel({ room_id: r.room_id, slot_id: r.slot_id })}>{text}</button>;
                }
                return r.availability === 'AVAILABLE'
                  ? <button key={r.room_id} className={'chip free' + (sel && sel.room_id === r.room_id && sel.slot_id === r.slot_id ? ' sel' : '')} onClick={() => setSel({ room_id: r.room_id, slot_id: r.slot_id })}>{text}</button>
                  : <span key={r.room_id} className={'chip ' + c}>{text}</span>;
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="legend">
        <span><i style={{ background: '#4cc38a' }} />Free</span><span><i style={{ background: '#e5736b' }} />Booked</span>
        <span><i style={{ background: '#e0b074' }} />Blocked (class or maintenance)</span><span><i style={{ background: '#566176' }} />Past or out of service</span>
      </div>

      <div className="dock">
        {chosen
          ? <><span><strong>{chosen.building_name}</strong>, {chosen.room_label}, {dayParts(dates[dateIdx]).full}, {hhmm(chosen.start_time)} to {hhmm(chosen.end_time)}{chosen.availability === 'BOOKED' && <span className="muted"> (already booked{chosen.waitlist_count > 0 ? ', ' + chosen.waitlist_count + ' waiting' : ''})</span>}</span>
              <button className="btn btn-primary" onClick={proceed}>{chosen.availability === 'BOOKED' ? 'Join the waitlist' : 'Continue to booking'} &rarr;</button></>
          : <><span className="muted">{canWait ? 'Select a free room to book it, or a booked room to join its waitlist.' : 'Select a free room to continue.'}</span><button className="btn btn-primary" disabled>Continue to booking</button></>}
      </div>
    </div>
  );
}
