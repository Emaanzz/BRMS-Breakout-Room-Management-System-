import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../AuthContext.jsx';

const hhmm = (t) => t.slice(0, 5);
const CANCELLABLE = ['PENDING', 'APPROVED', 'WAITLISTED'];

export default function MyBookings() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    try {
      setBookings(await api.get('/bookings/mine'));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function cancel(id) {
    if (!window.confirm('Cancel this booking?')) return;
    try {
      await api.post('/bookings/' + id + '/cancel');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <h1>My bookings</h1>
      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">Loading...</p>}
      {!loading && bookings.length === 0 && <p className="muted">You have no bookings yet.</p>}

      <div className="list">
        {bookings.map((b) => (
          <div className="card booking" key={b.booking_id}>
            <div className="booking-head">
              <strong>{b.building_name}, {b.room_label}</strong>
              <span className={'badge status ' + b.status.toLowerCase()}>{b.status.replace('_', ' ')}</span>
            </div>
            <div>{b.booking_date}, {hhmm(b.start_time)} to {hhmm(b.end_time)} ({b.slot_label})</div>
            {b.purpose && <div className="muted">Purpose: {b.purpose}</div>}
            <div className="muted">
              Group of {b.group_size}: {(b.members || []).join(', ')}
            </div>
            {b.decision_note && <div className="note">Admin note: {b.decision_note}</div>}
            {b.requested_by === user.user_id && CANCELLABLE.includes(b.status) && (
              <button className="danger" onClick={() => cancel(b.booking_id)}>Cancel booking</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
