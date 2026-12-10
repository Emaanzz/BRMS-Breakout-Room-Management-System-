import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../AuthContext.jsx';
import './booking.css';

const hhmm = (t) => String(t).slice(0, 5);
const fullDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); };

export default function BookingForm() {
  const { state } = useLocation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [purpose, setPurpose] = useState('');
  const [email, setEmail] = useState('');
  const [erp, setErp] = useState('');
  const [members, setMembers] = useState([]);
  const [lookupMsg, setLookupMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  // Opened without choosing a slot (for example after a page refresh).
  if (!state) return <Navigate to="/rooms" replace />;

  const size = members.length + 1;
  const sizeOk = size >= state.min_group_size && size <= state.capacity;

  async function addMember() {
    setLookupMsg('');
    const e = erp.trim();
    if (!e) return;
    if (e === user.erp_or_staff_id) { setLookupMsg('You are added automatically.'); return; }
    if (members.some((m) => m.erp_or_staff_id === e)) { setLookupMsg('That person is already in the list.'); return; }
    try {
      const found = await api.get('/users/lookup?erp=' + encodeURIComponent(e));
      setMembers([...members, found]); setErp('');
    } catch (err) { setLookupMsg(err.message); }
  }

  async function submit(ev) {
    ev.preventDefault();
    setError(''); setBusy(true);
    try {
      const data = await api.post('/bookings', {
        room_id: state.room_id, slot_id: state.slot_id, booking_date: state.date, purpose,
        supporting_faculty_email: email.trim() || null, member_erps: members.map((m) => m.erp_or_staff_id),
      });
      setResult(data);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  if (result) {
    const ok = result.status === 'APPROVED';
    return (
      <div className="panel center">
        <div className="eyebrow">{ok ? 'Confirmed' : 'Request sent'}</div>
        <h1>{ok ? 'Your room is booked' : 'Waiting for approval'}</h1>
        <p className="muted">{ok ? 'You can see it in My Bookings.' : 'An admin will review your request. You can follow it in My Bookings.'}</p>
        <h2 style={{ marginTop: 12 }}>{state.building_name}, {state.room_label}</h2>
        <p>{fullDate(state.date)}, {hhmm(state.start_time)} to {hhmm(state.end_time)}</p>
        <p className="muted small">Booking number {result.booking_id}</p>
        <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
          <button className="btn btn-primary" onClick={() => navigate('/my-bookings')}>Go to My Bookings</button>
          <button className="btn" onClick={() => navigate('/rooms')}>Book another room</button>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="crumb"><button className="btn btn-sm" onClick={() => navigate(-1)}>&lsaquo; Back to rooms</button><span>Rooms / {state.building_name} / Request</span></div>
      <h1>Request a room</h1>
      <div className="grid2">
        <form className="panel" onSubmit={submit}>
          <div className="field"><label className="lbl" htmlFor="pu">Purpose</label>
            <input id="pu" className="inp" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Group study, project meeting" /></div>
          {state.requires_approval && (
            <div className="field"><label className="lbl" htmlFor="em">Supporting faculty email (optional)</label>
              <input id="em" className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@iba.edu.pk" /></div>
          )}
          <div className="field">
            <label className="lbl" htmlFor="erp">Group members</label>
            <p className="hint" style={{ margin: '0 0 8px' }}>You are added automatically. Add the others by ERP number. This room needs {state.min_group_size} to {state.capacity} people.</p>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input id="erp" className="inp" value={erp} onChange={(e) => setErp(e.target.value)} placeholder="Member ERP" aria-label="Member ERP"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMember(); } }} />
              <button type="button" className="btn" onClick={addMember}>Add</button>
            </div>
            {lookupMsg && <div className="err">{lookupMsg}</div>}
            <ul className="memlist">
              <li><span>{user.full_name} (you)</span><span className="muted">{user.erp_or_staff_id}</span></li>
              {members.map((m) => (
                <li key={m.user_id}><span>{m.full_name} <span className="muted">{m.erp_or_staff_id}</span></span>
                  <button type="button" className="linkbtn" onClick={() => setMembers(members.filter((x) => x.user_id !== m.user_id))}>Remove</button></li>
              ))}
            </ul>
            <div className={sizeOk ? 'okt' : 'err'}>Group size: {size}</div>
          </div>
          {error && <div className="alert alert-err">{error}</div>}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Sending...' : 'Submit request'}</button>
        </form>
        <section className="panel">
          <div className="eyebrow" style={{ marginBottom: 10 }}>Summary</div>
          <h2>{state.building_name}</h2>
          <p>{state.room_label}</p>
          <p>{fullDate(state.date)}</p>
          <p>{hhmm(state.start_time)} to {hhmm(state.end_time)}</p>
          <p className="muted">{state.requires_approval ? 'An admin must approve this request.' : 'Approved instantly.'}</p>
          <p className="muted small">Not the right room? <Link to="/rooms">Choose again</Link></p>
        </section>
      </div>
    </div>
  );
}
