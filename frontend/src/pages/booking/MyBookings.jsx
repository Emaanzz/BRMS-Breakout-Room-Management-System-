import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../AuthContext.jsx';
import './booking.css';

const hhmm = (t) => String(t).slice(0, 5);
const fullDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); };
const CANCELLABLE = ['PENDING', 'APPROVED', 'WAITLISTED'];

export default function MyBookings() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(null);

  async function load() {
    try { setBookings(await api.get('/bookings/mine')); setError(''); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function cancel(id) {
    try { await api.post('/bookings/' + id + '/cancel'); setAsking(null); await load(); }
    catch (err) { setError(err.message); setAsking(null); }
  }

  return (
    <div className="stack">
      <div><div className="eyebrow">Your reservations</div><h1>My bookings</h1></div>
      {error && <div className="alert alert-err">{error}</div>}
      {loading && <p className="muted">Loading...</p>}
      {!loading && bookings.length === 0 && <div className="empty">You have no bookings yet.</div>}
      {bookings.map((b) => (
        <div className="panel" key={b.booking_id}>
          <div className="row between" style={{ alignItems: 'flex-start' }}>
            <div>
              <h2 style={{ marginBottom: 4 }}>{b.building_name}, {b.room_label}</h2>
              <div>{fullDate(b.booking_date)}, {hhmm(b.start_time)} to {hhmm(b.end_time)} <span className="muted">({b.slot_label})</span></div>
              {b.purpose && <div className="muted">Purpose: {b.purpose}</div>}
              <div className="muted">Group of {b.group_size}: {(b.members || []).join(', ')}</div>
              {b.decision_note && <div className="alert alert-info" style={{ marginTop: 8 }}>Admin note: {b.decision_note}</div>}
            </div>
            <span className={'st st-' + b.status}>{b.status.replace('_', ' ')}</span>
          </div>
          {b.requested_by === user.user_id && CANCELLABLE.includes(b.status) && (
            asking === b.booking_id
              ? <div className="row" style={{ marginTop: 10 }}><span>Cancel this booking?</span>
                  <button className="btn btn-danger btn-sm" onClick={() => cancel(b.booking_id)}>Yes, cancel it</button>
                  <button className="btn btn-sm" onClick={() => setAsking(null)}>Keep it</button></div>
              : <button className="btn btn-danger btn-sm" style={{ marginTop: 10 }} onClick={() => setAsking(b.booking_id)}>Cancel booking</button>
          )}
        </div>
      ))}
    </div>
  );
}
