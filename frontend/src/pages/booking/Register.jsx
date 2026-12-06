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
    setError('');
    setBusy(true);
    try {
      await register(form);
      navigate('/rooms');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card narrow">
      <h1>Create an account</h1>
      <form onSubmit={submit}>
        <label>
          ERP number
          <input value={form.erp} onChange={set('erp')} required />
        </label>
        <label>
          Full name
          <input value={form.full_name} onChange={set('full_name')} required />
        </label>
        <label>
          IBA email
          <input type="email" value={form.email} onChange={set('email')} required />
        </label>
        <p className="hint">Students use @khi.iba.edu.pk. Faculty use @iba.edu.pk.</p>
        <label>
          Phone (optional)
          <input value={form.phone} onChange={set('phone')} />
        </label>
        <label>
          Password (at least 8 characters)
          <input type="password" value={form.password} onChange={set('password')} required minLength={8} />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Creating...' : 'Create account'}</button>
      </form>
      <p className="muted">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </div>
  );
}
