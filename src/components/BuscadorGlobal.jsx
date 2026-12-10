import { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { ESTADOS_PPTO_LABELS } from '../roles';

// Buscador global. Respeta lo que cada rol puede ver:
//  - Presupuestos: admin / producción / financiero (los ocultos los filtra la base de datos). Solo se muestran
//    nombre, código, cliente y estado — nunca montos.
//  - Solicitudes: admin y financiero ven todas; los demás solo las que ellos crearon (igual que la pantalla de Solicitudes).
//  - Briefs: todos los roles.
//  - Contratos: solo admin y financiero (la base de datos también lo exige).
export default function BuscadorGlobal({ role, email, tabs, onIr }) {
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [res, setRes] = useState(null);
  const caja = useRef(null);
  const turno = useRef(0);

  useEffect(() => {
    const t = q.trim().replace(/[,()%*]/g, ' ').trim();
    if (t.length < 2) { setRes(null); setCargando(false); return; }
    const mi = ++turno.current;
    setCargando(true);
    const h = setTimeout(async () => {
      const like = `%${t}%`;
      const adminFin = ['admin', 'financiero'].includes(role);
      const out = { presupuestos: [], solicitudes: [], briefs: [], contratos: [] };
      const tareas = [];

      if (tabs.includes('presupuestos')) tareas.push(
        supabase.from('presupuestos').select('id,nombre,nomenclatura,cliente,estado,fecha_evento')
          .or(`nombre.ilike.${like},nomenclatura.ilike.${like},cliente.ilike.${like}`)
          .order('created_at', { ascending: false }).limit(6)
          .then(r => { out.presupuestos = r.data || []; }));

      if (tabs.includes('solicitudes')) {
        let qs = supabase.from('solicitudes').select('id,codigo,presupuesto_nombre,cliente_nombre,estado,created_by')
          .or(`codigo.ilike.${like},presupuesto_nombre.ilike.${like},cliente_nombre.ilike.${like}`)
          .order('created_at', { ascending: false }).limit(6);
        if (!adminFin) qs = qs.eq('created_by', email);
        tareas.push(qs.then(r => { out.solicitudes = r.data || []; }));
      }

      if (tabs.includes('briefs')) tareas.push(
        supabase.from('briefs').select('id,nombre,cliente_nombre,estado,fecha_entrega')
          .or(`nombre.ilike.${like},cliente_nombre.ilike.${like}`)
          .order('created_at', { ascending: false }).limit(6)
          .then(r => { out.briefs = r.data || []; }));

      if (tabs.includes('contratos') && adminFin) tareas.push(
        supabase.from('contratos').select('id,nombre,cliente,estado')
          .or(`nombre.ilike.${like},cliente.ilike.${like}`).limit(5)
          .then(r => { out.contratos = r.data || []; }));

      try { await Promise.allSettled(tareas); } catch (e) { /* se muestra lo que haya llegado */ }
      if (mi === turno.current) { setRes(out); setCargando(false); }
    }, 300);
    return () => clearTimeout(h);
  }, [q, role, email]);

  useEffect(() => {
    function fuera(e) { if (caja.current && !caja.current.contains(e.target)) setAbierto(false); }
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);

  function ir(tab, id, texto) { setAbierto(false); setQ(''); setRes(null); onIr({ tab, id, texto }); }

  const total = res ? res.presupuestos.length + res.solicitudes.length + res.briefs.length + res.contratos.length : 0;
  const Seccion = ({ titulo, children }) => (
    <div>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: '#F39524', padding: '8px 12px 4px' }}>{titulo}</div>
      {children}
    </div>
  );
  const Fila = ({ onClick, principal, secundario, chip }) => (
    <div onClick={onClick} style={{ padding: '7px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid #f3edf0' }}
      onMouseEnter={e => e.currentTarget.style.background = '#fdeef3'} onMouseLeave={e => e.currentTarget.style.background = '#fff'}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#013551', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{principal}</div>
        {secundario && <div style={{ fontSize: 11, color: '#7a8b99', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{secundario}</div>}
      </div>
      {chip && <span style={{ fontSize: 10, fontWeight: 700, color: '#013551', background: '#e8eff4', borderRadius: 99, padding: '2px 8px', whiteSpace: 'nowrap' }}>{chip}</span>}
    </div>
  );

  return (
    <div ref={caja} style={{ position: 'relative', width: 'min(300px, 32vw)', minWidth: 140 }}>
      <input value={q} onChange={e => { setQ(e.target.value); setAbierto(true); }} onFocus={() => setAbierto(true)}
        onKeyDown={e => { if (e.key === 'Escape') { setAbierto(false); e.target.blur(); } }}
        placeholder="Buscar presupuesto, cliente, N.º…"
        style={{ width: '100%', boxSizing: 'border-box', padding: '7px 12px', borderRadius: 20, border: '1px solid rgba(255,255,255,.35)', background: 'rgba(255,255,255,.12)', color: '#fff', fontSize: 13, outline: 'none', fontFamily: 'inherit' }} />
      {abierto && q.trim().length >= 2 && (
        <div style={{ position: 'absolute', top: 'calc(100% + 6px)', right: 0, width: 'min(420px, 92vw)', maxHeight: '70vh', overflowY: 'auto', background: '#fff', color: '#12202b', borderRadius: 12, boxShadow: '0 8px 28px rgba(1,53,81,.28)', borderTop: '3px solid #C3114D', zIndex: 300 }}>
          {cargando && !res && <div style={{ padding: 14, fontSize: 13, color: '#7a8b99' }}>Buscando…</div>}
          {res && total === 0 && !cargando && <div style={{ padding: 14, fontSize: 13, color: '#7a8b99' }}>Sin resultados para “{q.trim()}”</div>}
          {res && res.presupuestos.length > 0 && <Seccion titulo="Presupuestos">
            {res.presupuestos.map(p => <Fila key={p.id} onClick={() => ir('presupuestos', p.id, p.nomenclatura)}
              principal={`${p.nomenclatura ? p.nomenclatura.split('-').slice(0, 2).join('-') + ' · ' : ''}${p.nombre || ''}`} secundario={p.cliente} chip={ESTADOS_PPTO_LABELS[p.estado] || p.estado} />)}
          </Seccion>}
          {res && res.solicitudes.length > 0 && <Seccion titulo="Solicitudes de valores">
            {res.solicitudes.map(s => <Fila key={s.id} onClick={() => ir('solicitudes', s.id, s.presupuesto_nombre)}
              principal={`${s.codigo ? 'N.º ' + s.codigo + ' · ' : ''}${s.presupuesto_nombre || ''}`} secundario={s.cliente_nombre} chip={s.estado} />)}
          </Seccion>}
          {res && res.briefs.length > 0 && <Seccion titulo="Briefs">
            {res.briefs.map(b => <Fila key={b.id} onClick={() => ir('briefs', b.id)} principal={b.nombre} secundario={b.cliente_nombre} chip={b.estado} />)}
          </Seccion>}
          {res && res.contratos.length > 0 && <Seccion titulo="Contratos">
            {res.contratos.map(c => <Fila key={c.id} onClick={() => ir('contratos', c.id)} principal={c.nombre} secundario={c.cliente} chip={c.estado} />)}
          </Seccion>}
        </div>
      )}
    </div>
  );
}
