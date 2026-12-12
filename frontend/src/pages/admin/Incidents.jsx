import { useState } from 'react'
import { api, useFetch, fmt, day } from './adminApi.js'
import { Alert, Dialog, Title } from './ui.jsx'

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
      <Alert msg={msg} />
      <form className="panel" onSubmit={add}>
        <div className="adm-form">
          <div className="field"><label className="lbl" htmlFor="i-id">Booking ID</label>
            <input id="i-id" className="inp" required type="number" min="1" value={f.booking_id} onChange={set('booking_id')} /></div>
          <div className="field"><label className="lbl" htmlFor="i-type">Type</label>
            <select id="i-type" className="inp" value={f.incident_type} onChange={set('incident_type')}>
              <option value="noise">Noise</option><option value="over_capacity">Over capacity</option>
              <option value="late_release">Late release</option><option value="misconduct">Misconduct</option>
            </select></div>
          <div className="field"><label className="lbl" htmlFor="i-what">What happened</label>
            <input id="i-what" className="inp" value={f.description} onChange={set('description')} /></div>
          <div className="field"><label className="lbl" htmlFor="i-act">Action taken</label>
            <input id="i-act" className="inp" value={f.action_taken} onChange={set('action_taken')} /></div>
          <div className="field"><button className="btn btn-primary">Log incident</button></div>
        </div>
      </form>

      <div className="panel">
        {inc.data?.length === 0 && <div className="empty">No incidents logged.</div>}
        {inc.data?.length > 0 && (
          <div className="tablewrap"><table className="table">
            <thead><tr><th>Logged</th><th>Room</th><th>Booking date</th><th>Booked by</th><th>Type</th><th>What happened</th><th>Action taken</th><th></th></tr></thead>
            <tbody>
              {inc.data.map((i) => (
                <tr key={i.incident_id}>
                  <td className="nowrap">{fmt(i.created_at)}</td><td>{i.room_label}</td><td className="nowrap">{day(i.booking_date)}</td>
                  <td>{i.booked_by_name}</td><td>{i.incident_type.replace('_', ' ')}</td>
                  <td>{i.description}</td><td>{i.action_taken}</td>
                  <td className="right nowrap"><button className="btn btn-sm" onClick={() => { setAction(i.action_taken || ''); setEditing(i) }}>Edit action</button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>

      {editing && (
        <Dialog title="Action taken" confirmLabel="Save action" onConfirm={saveAction} onCancel={() => setEditing(null)}>
          <div className="field">
            <label className="lbl" htmlFor="act">Action taken</label>
            <textarea id="act" className="inp" rows="3" autoFocus value={action} onChange={(e) => setAction(e.target.value)} />
          </div>
        </Dialog>
      )}
    </>
  )
}