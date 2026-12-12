// Member 2 (Aleena Aqeel): admin books a room on behalf of a department or society.
// Calls POST /api/admin/bookings -> sp_admin_create_booking (saved directly as APPROVED).
import { useState } from 'react'
import { api, useFetch, hm } from './adminApi.js'

const today = () => new Date().toLocaleDateString('en-CA')

export default function BookForGroup({ onDone }) {
  const rooms = useFetch('/admin/rooms')
  const slots = useFetch('/admin/slots')
  const empty = { room_id: '', slot_id: '', booking_date: today(), purpose: '' }
  const [f, setF] = useState(empty)
  const [msg, setMsg] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const ready = f.room_id && f.slot_id && f.booking_date && f.purpose.trim()

  async function submit(e) {
    e.preventDefault()
    try {
      const r = await api('/admin/bookings', 'POST', {
        room_id: Number(f.room_id), slot_id: Number(f.slot_id),
        booking_date: f.booking_date, purpose: f.purpose.trim(),
      })
      setMsg('Booking ' + r.booking_id + ' created and approved.')
      setF(empty)
      if (onDone) onDone()
    } catch (er) { setMsg('Error: ' + er.message) }
  }

  return (
    <>
      <h2 className="adm-sec">Book for a department or society</h2>
      <form className="panel" onSubmit={submit}>
        <p className="muted" style={{ marginTop: 0 }}>For CDC interviews, society events or department sessions. The booking is approved straight away and blocks the slot for students.</p>
        <div className="adm-form">
          <div className="field"><label className="lbl" htmlFor="bg-room">Room</label>
            <select id="bg-room" className="inp" value={f.room_id} onChange={set('room_id')}>
              <option value="">Choose a room</option>
              {(rooms.data || []).filter((r) => r.status === 'active').map((r) => <option key={r.room_id} value={r.room_id}>{r.room_label}</option>)}
            </select></div>
          <div className="field"><label className="lbl" htmlFor="bg-date">Date</label>
            <input id="bg-date" type="date" className="inp" min={today()} value={f.booking_date} onChange={set('booking_date')} /></div>
          <div className="field"><label className="lbl" htmlFor="bg-slot">Slot</label>
            <select id="bg-slot" className="inp" value={f.slot_id} onChange={set('slot_id')}>
              <option value="">Choose a slot</option>
              {(slots.data || []).map((s) => <option key={s.slot_id} value={s.slot_id}>{s.slot_label} ({hm(s.start_time)}–{hm(s.end_time)})</option>)}
            </select></div>
          <div className="field"><label className="lbl" htmlFor="bg-purpose">For (department or society, and purpose)</label>
            <input id="bg-purpose" className="inp" value={f.purpose} onChange={set('purpose')} placeholder="CDC: placement interviews" /></div>
        </div>
        {msg && <div className={'alert ' + (msg.startsWith('Error') ? 'alert-err' : 'alert-ok')} style={{ marginTop: 12 }}>{msg}</div>}
        <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={!ready}>Create booking</button>
      </form>
    </>
  )
}
