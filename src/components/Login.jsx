import { useState } from 'react';
import { supabase } from '../lib/supabase';
import LOGO_BASE64 from '../logoBase64';

export default function Login() {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  async function handleLogin(e) {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Ingresa tu email y contraseña.');
      return;
    }
    setLoading(true);
    setError('');
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err) setError('Email o contraseña incorrectos.');
    setLoading(false);
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', background: '#f3f5f8',
    }}>
      <div style={{
        background: '#fff', borderRadius: 16, overflow: 'hidden',
        width: '100%', maxWidth: 380, boxShadow: '0 2px 16px rgba(1,53,81,0.12)',
      }}>
        {/* Banda de marca */}
        <div style={{ background: '#013551', padding: '2rem 1.5rem 1.5rem', textAlign: 'center', borderBottom: '4px solid #F39524' }}>
          <img src={LOGO_BASE64} alt="Matilda" style={{ width: 220, maxWidth: '80%', height: 'auto', display: 'block', margin: '0 auto' }} />
          <div style={{ fontSize: 13, letterSpacing: '.18em', color: '#F39524', marginTop: 14, fontWeight: 600 }}>MAPA</div>
        </div>
        <div style={{ padding: '1.75rem 2rem 2.25rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div style={{ fontSize: 14, color: '#5a7a9a' }}>Ingresa a tu cuenta</div>
        </div>

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={labelStyle}>Email</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="tu@matilda.agency"
              style={inputStyle}
              autoComplete="email"
            />
          </div>
          <div>
            <label style={labelStyle}>Contraseña</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              style={inputStyle}
              autoComplete="current-password"
            />
          </div>

          {error && (
            <div style={{
              background: '#fef2f2', border: '1px solid #fecaca',
              borderRadius: 8, padding: '8px 12px',
              fontSize: 13, color: '#dc2626',
            }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              marginTop: 4, padding: '11px', background: '#013551',
              color: '#fff', border: 'none', borderRadius: 10,
              fontSize: 14, fontWeight: 500, cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1, transition: 'opacity .15s',
            }}
          >
            {loading ? 'Ingresando...' : 'Ingresar'}
          </button>
        </form>
        </div>
      </div>
    </div>
  );
}

const labelStyle = {
  display: 'block', fontSize: 12, fontWeight: 500,
  color: '#555', textTransform: 'uppercase',
  letterSpacing: '.04em', marginBottom: 5,
};
const inputStyle = {
  width: '100%', padding: '9px 12px', borderRadius: 8,
  border: '1px solid #ddd', fontSize: 14, color: '#1a1a1a',
  outline: 'none', boxSizing: 'border-box',
};
