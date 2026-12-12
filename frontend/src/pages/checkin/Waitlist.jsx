// Member 3 (Waniya Jabeen): a student's waitlist entries, their place in the queue,
// promotions and expiries, with a Leave button.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../AuthContext.jsx';
import { fullDate, hhmm } from './shared.js';

const ordinal = (n) => { const t = n % 100; if (t >= 11 && t <= 13) return n + 'th'; return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); };

function Line({ w }) {
  if (w.status === 'WAITLISTED') return <div><b className="okt">{ordinal(w.queue_position || 1)} in line</b> <span className="muted">for this room and slot</span></div>;
  if (w.promoted_at && ['APPROVED', 'CHECKED_IN', 'COMPLETED'].includes(w.status)) {
    return <div className="alert alert-ok" style={{ margin: '8px 0 0' }}>Promoted from the waitlist. The room is yours for the rest of the slot{w.status === 'APPROVED' ? ', so check in now.' : '.'}</div>;
  }
  if (w.status === 'EXPIRED') return <div className="muted">The booked group checked in, so this waitlist entry closed.</div>;
  return null;
}

export default function Waitlist() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [asking, setAsking] = useState(null);

  async function load() {
    try { setRows(await api.get('/waitlist/mine')); setError(''); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function leave(id) {
    setAsking(null);
    try { setMsg((await api.post('/waitlist/' + id + '/leave')).message); await load(); }
    catch (err) { setError(err.message); }
  }

  const waiting = rows.filter((r) => r.status === 'WAITLISTED');
  const history = rows.filter((r) => r.status !== 'WAITLISTED');

  const card = (w) => (
    <div className="panel" key={w.booking_id}>
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div>
          <h2 style={{ marginBottom: 4 }}>{w.building_name}, {w.room_label}</h2>
          <div>{fullDate(w.booking_date)}, {hhmm(w.start_time)} to {hhmm(w.end_time)} <span className="muted">({w.slot_label})</span></div>
          {w.purpose && <div className="muted">Purpose: {w.purpose}</div>}
          <Line w={w} />
        </div>
        <span className={'st st-' + w.status}>{w.status.replace('_', ' ')}</span>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        {w.promoted_at && w.status === 'APPROVED' && <Link className="btn btn-primary btn-sm" to="/checkin">Go to check-in</Link>}
        {w.status === 'WAITLISTED' && w.requested_by === user.user_id && (
          asking === w.booking_id
            ? <><span>Leave this waitlist?</span>
                <button className="btn btn-danger btn-sm" onClick={() => leave(w.booking_id)}>Yes, leave</button>
                <button className="btn btn-sm" onClick={() => setAsking(null)}>Stay in line</button></>
            : <button className="btn btn-danger btn-sm" onClick={() => setAsking(w.booking_id)}>Leave waitlist</button>
        )}
      </div>
    </div>
  );

  return (
    <div className="stack">
      <div><div className="eyebrow">Waiting for a room</div><h1>My waitlist</h1></div>
      <p className="muted">To join a waitlist, open <Link to="/rooms">Rooms</Link>, pick a day and select a red (booked) room.</p>
      {error && <div className="alert alert-err">{error}</div>}
      {msg && <div className="alert alert-ok">{msg}</div>}
      {loading && <p className="muted">Loading...</p>}
      {!loading && rows.length === 0 && <div className="empty">You are not on any waitlist.</div>}
      {waiting.length > 0 && <><h2>In line now</h2>{waiting.map(card)}</>}
      {history.length > 0 && <><h2 style={{ marginTop: 18 }}>Earlier</h2>{history.map(card)}</>}
    </div>
  );
}
