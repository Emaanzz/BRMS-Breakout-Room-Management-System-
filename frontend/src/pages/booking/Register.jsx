import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../AuthContext.jsx';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ erp: '', full_name: '', email: '', phone: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try { await register(form); navigate('/rooms'); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <form className="panel center" style={{ textAlign: 'left' }} onSubmit={submit}>
      <div className="eyebrow">IBA Main Campus</div>
      <h1>Create an account</h1>
      <div className="field"><label className="lbl" htmlFor="re">ERP number</label><input id="re" className="inp" value={form.erp} onChange={set('erp')} required /></div>
      <div className="field"><label className="lbl" htmlFor="rn">Full name</label><input id="rn" className="inp" value={form.full_name} onChange={set('full_name')} required /></div>
      <div className="field"><label className="lbl" htmlFor="rm">IBA email</label><input id="rm" className="inp" type="email" value={form.email} onChange={set('email')} required />
        <div className="hint">Students use @khi.iba.edu.pk. Faculty use @iba.edu.pk.</div></div>
      <div className="field"><label className="lbl" htmlFor="rph">Phone (optional)</label><input id="rph" className="inp" value={form.phone} onChange={set('phone')} /></div>
      <div className="field"><label className="lbl" htmlFor="rpw">Password (at least 8 characters)</label><input id="rpw" className="inp" type="password" value={form.password} onChange={set('password')} required minLength={8} /></div>
      {error && <div className="alert alert-err">{error}</div>}
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Creating...' : 'Create account'}</button>
      <p className="muted" style={{ marginTop: 14 }}>Already have an account? <Link to="/login">Log in</Link></p>
    </form>
  );
}
