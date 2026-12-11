import Logo from '../Logo.jsx';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabase.js';
import { money } from '../storage.js';

const fmtFecha = f => (f ? f.slice(0, 10).split('-').reverse().join('/') : '');

export default function Solicitudes({ user, onElegir, onMisGastos, onSalir }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState('');
  const [vista, setVista] = useState('mias');
  const [q, setQ] = useState('');
  const [codigos, setCodigos] = useState({}); // id de solicitud → número (ej. 296-A)

  async function cargar() {
    setError('');
    // Función segura de la base: solicitudes con su saldo (sin costos internos del presupuesto)
    const { data, error } = await supabase.rpc('solicitud_saldos');
    if (error) { setError('No se pudieron cargar las solicitudes: ' + error.message); setLista([]); return; }
    // Solo las que NO tienen liquidación enviada a Financiero
    // Número de cada solicitud (presupuesto + letra). Si la función aún no existe en la base, simplemente no se muestra.
    try {
      const c = await supabase.rpc('solicitud_codigos');
      if (!c.error && Array.isArray(c.data)) setCodigos(Object.fromEntries(c.data.map(r => [String(r.solicitud_id), r.codigo])));
    } catch { /* sin números */ }
    const abiertas = (data || []).filter(s => !s.enviada);
    setLista(abiertas);
    // Si no tiene solicitudes propias, mostrar todas
    if (!abiertas.some(s => s.es_mia)) setVista('todas');
  }
  useEffect(() => { cargar(); /* eslint-disable-next-line */ }, []);

  const filtradas = useMemo(() => {
    let l = lista || [];
    if (vista === 'mias') l = l.filter(s => s.es_mia);
    const t = q.trim().toLowerCase();
    if (t) l = l.filter(s => [codigos[String(s.id)], s.presupuesto_nombre, s.cliente_nombre, s.lugar, s.created_by_nombre].join(' ').toLowerCase().includes(t));
    return l;
  }, [lista, vista, q, codigos]);

  return (
    <>
      <div className="top"><Logo height={26} /><h1>¿Para qué solicitud compras?</h1><button onClick={onMisGastos}>Mis gastos</button>{onSalir && <button onClick={onSalir}>Salir</button>}</div>
      <div className="wrap">
        <div className="tabs">
          <button className={vista === 'mias' ? 'on' : ''} onClick={() => setVista('mias')}>Mis solicitudes</button>
          <button className={vista === 'todas' ? 'on' : ''} onClick={() => setVista('todas')}>Todas</button>
        </div>
        <input placeholder="Buscar por número (ej. 296 o 296-A), evento, cliente o lugar…" value={q} onChange={e => setQ(e.target.value)} style={{ marginBottom: 12 }} />
        {error && <div className="estado err">{error} <button className="link" onClick={cargar}>Reintentar</button></div>}
        {lista === null && <div className="estado"><span className="spin" />Cargando solicitudes…</div>}
        {lista && !filtradas.length && !error && (
          <div className="estado">No hay solicitudes pendientes de justificar{q ? ' con ese texto' : ''}. {vista === 'mias' && 'Prueba en "Todas".'}</div>
        )}
        {filtradas.map(s => (
          <button key={s.id} className="sol" onClick={() => onElegir({ ...s, codigo: codigos[String(s.id)] || '' })}>
            <b>{codigos[String(s.id)] && <span style={{ background: '#C3114D', color: '#fff', borderRadius: 6, padding: '1px 8px', fontSize: 12, marginRight: 8 }}>{codigos[String(s.id)]}</span>}{s.presupuesto_nombre || 'Sin nombre'}<span className={'badge ' + s.estado}>{s.estado === 'pagado' ? 'Pagada' : 'Enviada'}</span></b>
            <small>{s.cliente_nombre}{s.lugar ? ' · ' + s.lugar : ''}</small><br />
            <small>Solicitud del {fmtFecha(s.created_at)} · {s.created_by_nombre || ''}</small>
            <div className={'saldo' + (Number(s.saldo) < 0 ? ' neg' : '')}><small>Saldo de {money(s.solicitado)}</small><b>{money(s.saldo)}</b></div>
          </button>
        ))}
      </div>
    </>
  );
}
