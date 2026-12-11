import Logo from '../Logo.jsx';
import { useEffect, useState } from 'react';
import { supabase } from '../supabase.js';
import { cargarEstados, ESTADO_TXT, money } from '../storage.js';
import EditarGasto from './EditarGasto.jsx';

const fmtFecha = f => (f ? f.slice(0, 10).split('-').reverse().join('/') : '');

export default function MisGastos({ user, onVolver, onSalir }) {
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState('');
  const [editando, setEditando] = useState(null);

  async function cargar() {
    setError('');
    const [c, e, s] = await Promise.all([
      supabase.from('gastos_captura').select('*').eq('created_by', user.email).order('created_at', { ascending: false }).limit(300),
      cargarEstados(),
      supabase.rpc('solicitud_saldos'),
    ]);
    if (c.error) { setError('No se pudieron cargar tus gastos: ' + c.error.message); setFilas([]); return; }
    const nombres = {};
    (s.data || []).forEach(x => { nombres[x.id] = x.presupuesto_nombre; });
    setFilas((c.data || []).map(g => ({ ...g, estado: e[g.id] || 'pendiente', solicitud_nombre: nombres[g.solicitud_id] || 'Solicitud' })));
  }
  useEffect(() => { cargar(); /* eslint-disable-next-line */ }, []);

  if (editando) return <EditarGasto captura={editando} onCerrar={ok => { setEditando(null); if (ok) cargar(); }} />;

  return (
    <>
      <div className="top"><Logo height={26} /><h1>Mis gastos</h1><button onClick={onVolver}>Volver</button>{onSalir && <button onClick={onSalir}>Salir</button>}</div>
      <div className="wrap">
        {error && <div className="estado err">{error} <button className="link" onClick={cargar}>Reintentar</button></div>}
        {filas === null && <div className="estado"><span className="spin" />Cargando…</div>}
        {filas && !filas.length && !error && <div className="estado">Todavía no has capturado gastos.</div>}
        {(filas || []).map(g => (
          <div className="card" key={g.id}>
            <div className="row" style={{ borderBottom: 0, padding: 0 }}>
              <div>
                <b>{g.concepto}</b><br />
                <small className="muted">{g.solicitud_nombre} · {g.nombre_proveedor || 'Sin proveedor'} · {fmtFecha(g.fecha_factura || g.created_at)}</small>
              </div>
              <b>{money(g.total)}</b>
            </div>
            <div className="row" style={{ borderBottom: 0, paddingBottom: 0 }}>
              <span className={'chip ' + g.estado}>{ESTADO_TXT[g.estado]}</span>
              {g.estado === 'pendiente'
                ? <button className="btn ghost" style={{ width: 'auto', padding: '8px 16px', fontSize: 14 }} onClick={() => setEditando(g)}>Editar</button>
                : <small className="muted">Cambios solo desde MAPA</small>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
