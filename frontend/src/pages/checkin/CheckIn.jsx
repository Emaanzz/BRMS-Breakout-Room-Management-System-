// Member 3 (Waniya Jabeen): QR check-in.
// The QR in each room links to /checkin/<qr_token>. Scanning it opens this page with the
// room's code filled in, and each listed member presses Check in during the allowed window
// (slot start to the end of the building's grace period). The database checks everything again.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { clock, fullDate, hhmm, slotStart } from './shared.js';

function windowFor(b, now) {
  const open = slotStart(b.booking_date, b.start_time);
  const close = new Date(open.getTime() + (b.grace_period_minutes || 0) * 60000);
  if (now < open) return { state: 'early', open, close };
  if (now > close) return { state: 'closed', open, close };
  return { state: 'open', open, close };
}

export default function CheckIn() {
  const { token } = useParams();
  const [code, setCode] = useState(token || '');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(null);
  const [now, setNow] = useState(new Date());

  async function load() {
    try { setRows(await api.get('/checkin/mine')); setError(''); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { if (token) setCode(token); }, [token]);

  async function checkIn(b) {
    setError(''); setMsg(''); setBusy(b.booking_id);
    try {
      const r = await api.post('/checkin', { booking_id: b.booking_id, qr_token: code.trim() });
      setMsg(r.message + ' ' + b.room_label + ' is yours until ' + hhmm(b.end_time) + '.');
      await load();
    } catch (err) { setError(err.message); } finally { setBusy(null); }
  }

  const today = new Date().toLocaleDateString('en-CA');
  const todays = rows.filter((b) => String(b.booking_date).slice(0, 10) === today);
  const later = rows.filter((b) => String(b.booking_date).slice(0, 10) > today);

  const card = (b) => {
    const w = windowFor(b, now);
    const mine = Boolean(b.checked_in_at);
    return (
      <div className="panel" key={b.booking_id}>
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div>
            <h2 style={{ marginBottom: 4 }}>{b.building_name}, {b.room_label}</h2>
            <div>{fullDate(b.booking_date)}, {hhmm(b.start_time)} to {hhmm(b.end_time)} <span className="muted">({b.slot_label})</span></div>
            <div className="muted small">Check-in window: {clock(w.open)} to {clock(w.close)} ({b.grace_period_minutes} min grace period)</div>
            {b.promoted_at && <div className="okt small">Promoted from the waitlist</div>}
          </div>
          <span className={'st st-' + b.status}>{b.status.replace('_', ' ')}</span>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          {mine
            ? <span className="pill ok">You checked in at {clock(new Date(b.checked_in_at))}</span>
            : w.state === 'open'
              ? <button className="btn btn-primary" disabled={!code.trim() || busy === b.booking_id} onClick={() => checkIn(b)}>{busy === b.booking_id ? 'Checking in...' : 'Check in'}</button>
              : <span className={'pill ' + (w.state === 'early' ? 'info' : 'bad')}>{w.state === 'early' ? 'Opens at ' + clock(w.open) : 'Check-in window has closed'}</span>}
          {!mine && w.state === 'open' && !code.trim() && <span className="hint">Scan the room's QR code first, or type the room code above.</span>}
        </div>
      </div>
    );
  };

  return (
    <div className="stack">
      <div><div className="eyebrow">QR check-in</div><h1>Check in to your room</h1></div>
      <div className="panel">
        {token
          ? <div className="alert alert-ok" style={{ marginBottom: 0 }}>Room code scanned. Press Check in on your booking below.</div>
          : <>
              <p className="muted">Scan the QR code on the room door with your phone camera. It opens this page with the room code filled in. You can also type the code printed under the QR.</p>
              <div className="field" style={{ marginBottom: 0, maxWidth: 420 }}>
                <label className="lbl" htmlFor="qrc">Room code</label>
                <input id="qrc" className="inp" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code printed under the QR" />
              </div>
            </>}
      </div>
      {error && <div className="alert alert-err">{error}</div>}
      {msg && <div className="alert alert-ok">{msg}</div>}
      {loading && <p className="muted">Loading...</p>}
      {!loading && rows.length === 0 && <div className="empty">You have no approved bookings to check in to. <Link to="/rooms">Book a room</Link></div>}
      {todays.length > 0 && <><h2>Today</h2>{todays.map(card)}</>}
      {!loading && rows.length > 0 && todays.length === 0 && <div className="empty">Nothing to check in to today.</div>}
      {later.length > 0 && <><h2 style={{ marginTop: 18 }}>Coming up</h2>{later.map(card)}</>}
    </div>
  );
}
