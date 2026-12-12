import { useState } from 'react'
import { api, useFetch } from './adminApi.js'
import { Alert, Dialog, Title } from './ui.jsx'

const empty = { room_label: '', capacity: 6, has_lcd: false }

export default function Rooms() {
  const rooms = useFetch('/admin/rooms')
  const [f, setF] = useState(empty)
  const [msg, setMsg] = useState('')
  const [dlg, setDlg] = useState(null) // { type: 'edit' | 'delete', room, label, capacity }

  async function call(fn, ok) {
    try { await fn(); setMsg(ok) } catch (e) { setMsg('Error: ' + e.message) }
    rooms.reload()
  }
  const add = (e) => {
    e.preventDefault()
    call(async () => { await api('/admin/rooms', 'POST', { ...f, capacity: Number(f.capacity) }); setF(empty) }, 'Room added.')
  }
  const toggle = (r) => call(() => api('/admin/rooms/' + r.room_id, 'PUT',
    { status: r.status === 'active' ? 'out_of_service' : 'active' }), 'Room status updated.')
  const saveEdit = () => {
    const { room, label, capacity } = dlg
    setDlg(null)
    call(() => api('/admin/rooms/' + room.room_id, 'PUT', { room_label: label.trim(), capacity: Number(capacity) }), 'Room updated.')
  }
  const doDelete = () => {
    const { room } = dlg
    setDlg(null)
    call(() => api('/admin/rooms/' + room.room_id, 'DELETE'), 'Room deleted.')
  }

  return (
    <>
      <Title>Manage rooms</Title>
      <Alert msg={msg} />
      <form className="panel" onSubmit={add}>
        <div className="adm-form">
          <div className="field"><label className="lbl" htmlFor="r-name">Room name</label>
            <input id="r-name" className="inp" required value={f.room_label} onChange={(e) => setF({ ...f, room_label: e.target.value })} /></div>
          <div className="field"><label className="lbl" htmlFor="r-cap">Capacity</label>
            <input id="r-cap" className="inp" required type="number" min="1" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></div>
          <div className="field"><label className="check"><input type="checkbox" checked={f.has_lcd} onChange={(e) => setF({ ...f, has_lcd: e.target.checked })} /> Has LCD</label></div>
          <div className="field"><button className="btn btn-primary">Add room</button></div>
        </div>
      </form>

      <div className="panel">
        {rooms.data?.length === 0 && <div className="empty">No rooms yet. Add the first one above.</div>}
        {rooms.data?.length > 0 && (
          <div className="tablewrap"><table className="table">
            <thead><tr><th>Room</th><th>Capacity</th><th>LCD</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {rooms.data.map((r) => (
                <tr key={r.room_id}>
                  <td>{r.room_label}</td><td>{r.capacity}</td><td>{r.has_lcd ? 'Yes' : 'No'}</td>
                  <td><span className={'pill ' + (r.status === 'active' ? 'ok' : 'bad')}>{r.status === 'active' ? 'Active' : 'Out of service'}</span></td>
                  <td className="right nowrap">
                    <button className="btn btn-sm" onClick={() => setDlg({ type: 'edit', room: r, label: r.room_label, capacity: r.capacity })}>Edit</button>{' '}
                    <button className="btn btn-sm" onClick={() => toggle(r)}>{r.status === 'active' ? 'Take out of service' : 'Put back in service'}</button>{' '}
                    <button className="btn btn-sm btn-danger" onClick={() => setDlg({ type: 'delete', room: r })}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>

      {dlg?.type === 'edit' && (
        <Dialog title="Edit room" confirmLabel="Save room" disabled={!dlg.label.trim() || Number(dlg.capacity) < 1}
          onConfirm={saveEdit} onCancel={() => setDlg(null)}>
          <div className="field"><label className="lbl" htmlFor="rl">Room name</label>
            <input id="rl" className="inp" autoFocus value={dlg.label} onChange={(e) => setDlg({ ...dlg, label: e.target.value })} /></div>
          <div className="field"><label className="lbl" htmlFor="rc">Capacity</label>
            <input id="rc" className="inp" type="number" min="1" value={dlg.capacity} onChange={(e) => setDlg({ ...dlg, capacity: e.target.value })} /></div>
        </Dialog>
      )}
      {dlg?.type === 'delete' && (
        <Dialog title={`Delete ${dlg.room.room_label}?`} confirmLabel="Delete room" danger onConfirm={doDelete} onCancel={() => setDlg(null)}>
          <p>Rooms that already have bookings cannot be deleted. Use "Take out of service" for those.</p>
        </Dialog>
      )}
    </>
  )
}