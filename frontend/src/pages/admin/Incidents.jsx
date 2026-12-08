import { useState } from 'react'
import { api, useFetch, fmt, day } from './adminApi.js'
import { Dialog, Title } from './ui.jsx'

const empty = { booking_id: '', incident_type: 'noise', description: '', action_taken: '' }

export default function Incidents() {
  const inc = useFetch('/admin/incidents')
  const [f, setF] = useState(empty)
  const [msg, setMsg] = useState('')
  const [editing, setEditing] = useState(null)
  const [action, setAction] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function add(e) {
    e.preventDefault()
    try {
      await api('/admin/incidents', 'POST', { ...f, booking_id: Number(f.booking_id) })
      setMsg('Incident logged.'); setF(empty); inc.reload()
    } catch (er) { setMsg('Error: ' + er.message) }
  }
  async function saveAction() {
    const id = editing.incident_id
    setEditing(null)
    try { await api('/admin/incidents/' + id, 'PUT', { action_taken: action.trim() }); setMsg('Action saved.') } catch (er) { setMsg('Error: ' + er.message) }
    inc.reload()
  }

  return (
    <>
      <Title>Incidents</Title>
      {msg && <p className={msg.startsWith('Error') ? 'err' : 'ok'}>{msg}</p>}
      <form className="form" onSubmit={add}>
        <input required type="number" min="1" placeholder="Booking ID" value={f.booking_id} onChange={set('booking_id')} />
        <select value={f.incident_type} onChange={set('incident_type')}>
          <option value="noise">Noise</option><option value="over_capacity">Over capacity</option>
          <option value="late_release">Late release</option><option value="misconduct">Misconduct</option>
        </select>
        <input placeholder="What happened" value={f.description} onChange={set('description')} />
        <input placeholder="Action taken" value={f.action_taken} onChange={set('action_taken')} />
        <button>Log incident</button>
      </form>
      <table>
        <thead><tr><th>Logged</th><th>Room</th><th>Booking date</th><th>Booked by</th><th>Type</th><th>What happened</th><th>Action taken</th><th></th></tr></thead>
        <tbody>
          {inc.data?.map((i) => (
            <tr key={i.incident_id}>
              <td>{fmt(i.created_at)}</td><td>{i.room_label}</td><td>{day(i.booking_date)}</td>
              <td>{i.booked_by_name}</td><td>{i.incident_type}</td>
              <td>{i.description}</td><td>{i.action_taken}</td>
              <td className="acts"><button onClick={() => { setAction(i.action_taken || ''); setEditing(i) }}>Edit action</button></td>
            </tr>
          ))}
          {inc.data?.length === 0 && <tr><td colSpan="8" className="empty">No incidents logged.</td></tr>}
        </tbody>
      </table>
      {editing && (
        <Dialog title="Action taken" confirmLabel="Save action" onConfirm={saveAction} onCancel={() => setEditing(null)}>
          <p className="sub dlg-sub">{editing.room_label} · {editing.incident_type} · booked by {editing.booked_by_name}</p>
          <textarea rows="3" autoFocus value={action} onChange={(e) => setAction(e.target.value)} />
        </Dialog>
      )}
    </>
  )
}