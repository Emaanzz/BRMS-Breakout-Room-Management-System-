// Member 3 (Waniya Jabeen): join the waitlist for a booked room and slot.
// Opened from the Rooms grid when a student selects a booked room.
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../AuthContext.jsx';
import { fullDate, hhmm } from './shared.js';
import '../booking/booking.css';

export default function JoinWaitlist() {
  const { state } = useLocation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [purpose, setPurpose] = useState('');
  const [erp, setErp] = useState('');
  const [members, setMembers] = useState([]);
  const [lookupMsg, setLookupMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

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
      await api.post('/waitlist', {
        room_id: state.room_id, slot_id: state.slot_id, booking_date: state.date,
        purpose: purpose.trim() || null, member_erps: members.map((m) => m.erp_or_staff_id),
      });
      setDone(true);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className="panel center">
        <div className="eyebrow">On the waitlist</div>
        <h1>You are in the queue</h1>
        <p className="muted">If the booked group does not check in before the grace period ends, the first group in the queue gets the room for the rest of the slot. You will get an email either way.</p>
        <h2 style={{ marginTop: 12 }}>{state.building_name}, {state.room_label}</h2>
        <p>{fullDate(state.date)}, {hhmm(state.start_time)} to {hhmm(state.end_time)}</p>
        <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
          <button className="btn btn-primary" onClick={() => navigate('/waitlist')}>See my waitlist</button>
          <button className="btn" onClick={() => navigate('/rooms')}>Back to rooms</button>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="crumb"><button className="btn btn-sm" onClick={() => navigate(-1)}>&lsaquo; Back to rooms</button><span>Rooms / {state.building_name} / Waitlist</span></div>
      <h1>Join the waitlist</h1>
      <div className="grid2">
        <form className="panel" onSubmit={submit}>
          <div className="alert alert-info">This slot is already booked. Your group waits in line and is promoted only if the booked group is a no-show.</div>
          <div className="field"><label className="lbl" htmlFor="wpu">Purpose</label>
            <input id="wpu" className="inp" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Group study, project meeting" /></div>
          <div className="field">
            <label className="lbl" htmlFor="werp">Group members</label>
            <p className="hint" style={{ margin: '0 0 8px' }}>You are added automatically. Add the others by ERP number. This room needs {state.min_group_size} to {state.capacity} people.</p>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input id="werp" className="inp" value={erp} onChange={(e) => setErp(e.target.value)} placeholder="Member ERP" aria-label="Member ERP"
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
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Joining...' : 'Join the waitlist'}</button>
        </form>
        <section className="panel">
          <div className="eyebrow" style={{ marginBottom: 10 }}>Summary</div>
          <h2>{state.building_name}</h2>
          <p>{state.room_label}</p>
          <p>{fullDate(state.date)}</p>
          <p>{hhmm(state.start_time)} to {hhmm(state.end_time)}</p>
          <p className="muted">Queue order is first come, first served.</p>
          <p className="muted small">Not the right room? <Link to="/rooms">Choose again</Link></p>
        </section>
      </div>
    </div>
  );
}
