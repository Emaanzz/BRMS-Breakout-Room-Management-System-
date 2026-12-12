// Member 3 (Waniya Jabeen): printable QR codes, one per room in the admin's building.
// Each QR links to <app>/checkin/<qr_token>; the room code is printed underneath as a fallback.
import { useEffect, useState } from 'react';
import { api } from '../../api.js';

export default function RoomQRCodes() {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const rooms = await api.get('/admin/rooms');
        const qrs = await Promise.all(rooms.map((r) => api.get('/rooms/' + r.room_id + '/qr').then((q) => ({ ...q, status: r.status }))));
        setCards(qrs);
      } catch (err) { setError(err.message); } finally { setLoading(false); }
    })();
  }, []);

  return (
    <div className="stack">
      <div className="row between">
        <div><div className="eyebrow">Room check-in codes</div><h1 style={{ margin: 0 }}>QR codes</h1></div>
        <button className="btn btn-primary noprint" onClick={() => window.print()} disabled={!cards.length}>Print all</button>
      </div>
      <p className="muted noprint">Print these and stick one on each room door. Students scan with their phone camera to open the check-in page for that room.</p>
      {error && <div className="alert alert-err">{error}</div>}
      {loading && <p className="muted">Generating codes...</p>}
      <div className="qrgrid">
        {cards.map((c) => (
          <div className="qrcard" key={c.room_id}>
            <h3>{c.room_label}</h3>
            <div className="qrbox"><img src={c.qr_image} width="170" height="170" alt={'QR code for ' + c.room_label} /></div>
            <div className="small muted" style={{ marginTop: 8, wordBreak: 'break-all' }}>Room code: {c.qr_token}</div>
            {c.status !== 'active' && <span className="pill bad" style={{ marginTop: 6 }}>Out of service</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
