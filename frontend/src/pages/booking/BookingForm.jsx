import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../AuthContext.jsx';

const hhmm = (t) => t.slice(0, 5);

export default function BookingForm() {
  const { state } = useLocation();
  const { user } = useAuth();
  const [purpose, setPurpose] = useState('');
  const [facultyEmail, setFacultyEmail] = useState('');
  const [erpInput, setErpInput] = useState('');
  const [members, setMembers] = useState([]);
  const [lookupMsg, setLookupMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  // Opened without choosing a slot (for example after a page refresh).
  if (!state) return <Navigate to="/rooms" replace />;

  const groupSize = members.length + 1; // the requester counts too
  const sizeOk = groupSize >= state.min_group_size && groupSize <= state.capacity;

  async function addMember() {
    setLookupMsg('');
    const erp = erpInput.trim();
    if (!erp) return;
    if (erp === user.erp_or_staff_id) {
      setLookupMsg('You are added automatically.');
      return;
    }
    if (members.some((m) => m.erp_or_staff_id === erp)) {
      setLookupMsg('That person is already in the list.');
      return;
    }
    try {
      const found = await api.get('/users/lookup?erp=' + encodeURIComponent(erp));
      setMembers([...members, found]);
      setErpInput('');
    } catch (err) {
      setLookupMsg(err.message);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await api.post('/bookings', {
        room_id: state.room_id,
        slot_id: state.slot_id,
        booking_date: state.date,
        purpose,
        supporting_faculty_email: facultyEmail.trim() || null,
        member_erps: members.map((m) => m.erp_or_staff_id),
      });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="card narrow">
        <h1>{result.status === 'APPROVED' ? 'Booking confirmed' : 'Request sent'}</h1>
        <p>
          {result.status === 'APPROVED'
            ? 'Your room is booked. You can see it in My Bookings.'
            : 'Your request is waiting for admin approval. You can follow it in My Bookings.'}
        </p>
        <p className="muted">Booking number {result.booking_id}</p>
        <Link className="button primary" to="/my-bookings">Go to My Bookings</Link>
      </div>
    );
  }

  return (
    <div className="card narrow">
      <h1>Request a room</h1>
      <div className="summary">
        <div><strong>{state.building_name}</strong>, {state.room_label}</div>
        <div>{state.date}, {hhmm(state.start_time)} to {hhmm(state.end_time)}</div>
        <div className="muted">
          {state.requires_approval ? 'An admin must approve this request.' : 'Approved instantly.'}
        </div>
      </div>

      <form onSubmit={submit}>
        <label>
          Purpose
          <input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Group study, project meeting..." />
        </label>

        {state.requires_approval && (
          <label>
            Supporting faculty email (optional)
            <input type="email" value={facultyEmail} onChange={(e) => setFacultyEmail(e.target.value)} />
          </label>
        )}

        <fieldset>
          <legend>Group members</legend>
          <p className="hint">
            You are added automatically. Add the others by ERP number.
            This room needs {state.min_group_size} to {state.capacity} people.
          </p>
          <div className="row">
            <input
              value={erpInput}
              onChange={(e) => setErpInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addMember();
                }
              }}
              placeholder="Member ERP"
              aria-label="Member ERP"
            />
            <button type="button" onClick={addMember}>Add</button>
          </div>
          {lookupMsg && <p className="error">{lookupMsg}</p>}
          <ul className="members">
            <li>{user.full_name} (you)</li>
            {members.map((m) => (
              <li key={m.user_id}>
                {m.full_name} ({m.erp_or_staff_id})
                <button
                  type="button"
                  className="link"
                  onClick={() => setMembers(members.filter((x) => x.user_id !== m.user_id))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <p className={sizeOk ? 'ok-text' : 'error'}>Group size: {groupSize}</p>
        </fieldset>

        {error && <p className="error">{error}</p>}
        <div className="row">
          <button className="primary" disabled={busy}>{busy ? 'Sending...' : 'Submit request'}</button>
          <Link className="button" to="/rooms">Back to rooms</Link>
        </div>
      </form>
    </div>
  );
}
