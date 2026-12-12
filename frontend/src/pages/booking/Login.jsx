import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../AuthContext.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const user = await login(email, password);
      const from = location.state && location.state.from;
      navigate(from ? from.pathname + (from.search || '') : (user.role === 'admin' ? '/admin' : '/rooms'), { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <form className="panel center" style={{ textAlign: 'left' }} onSubmit={submit}>
      <div className="eyebrow">IBA Main Campus</div>
      <h1>Log in</h1>
      <p className="muted">Sign in with your IBA email to book a breakout room.</p>
      <div className="field"><label className="lbl" htmlFor="le">IBA email</label>
        <input id="le" className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      <div className="field"><label className="lbl" htmlFor="lp">Password</label>
        <input id="lp" className="inp" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
      {error && <div className="alert alert-err">{error}</div>}
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
      <p className="muted" style={{ marginTop: 14 }}>New here? <Link to="/register">Create an account</Link></p>
    </form>
  );
}
