import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { calcPpto } from '../calc';

// Estados de presupuesto que cuentan como "aprobado" (descuentan del contrato)
const APROBADOS = ['aprobado', 'pendiente_facturar', 'facturado'];
// Estados que se muestran aparte como "en propuesta" (todavía no descuentan)
const EN_PROPUESTA = ['enviado_cliente'];

const $ = n => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? 0 : n; };
const norm = s => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();

const C = { navy: '#013551', border: '#dde6ef', soft: '#f8fafc', amber: '#e8a020', red: '#C3114D', green: '#2e8b4e', blue: '#2563eb' };
const inp = { width: '100%', padding: '7px 9px', border: '1px solid ' + C.border, borderRadius: 7, fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' };
const btn = { padding: '7px 14px', borderRadius: 7, border: '1px solid ' + C.border, background: '#fff', fontSize: 13, cursor: 'pointer', color: C.navy, fontFamily: 'inherit' };
const btnP = { ...btn, background: C.navy, color: '#fff', border: '1px solid ' + C.navy };
const btnS = { ...btn, padding: '3px 9px', fontSize: 12 };

// ── Reparte el total (sin IVA, con fee) de un presupuesto entre los rubros del contrato, según la categoría de cada ítem
function desglosar(p, rubros) {
  const items = (p.items || []).filter(it => it._type !== 'subcat');
  const bases = items.map(it => (num(it.cantidad)) * (num(it.dias) || 1) * num(it.precio_unit));
  const sumBase = bases.reduce((a, b) => a + b, 0);
  let total = 0;
  try { total = calcPpto(p).totalSinIva; } catch (e) { total = sumBase * (1 + num(p.fee_agencia) / 100); }
  const factor = sumBase > 0 ? total / sumBase : 0;
  const out = { _sin: 0 };
  rubros.forEach(r => { out[r.id] = 0; });
  items.forEach((it, i) => {
    const v = bases[i] * factor;
    if (!v) return;
    const cat = norm(it.categoria), sub = norm(it.subcategoria);
    let r = cat ? rubros.find(x => (x.categorias || []).map(norm).includes(cat)) : null;
    if (!r && sub) r = rubros.find(x => (x.categorias || []).map(norm).includes(sub));
    if (r) out[r.id] += v; else out._sin += v;
  });
  return { total, porRubro: out };
}

function Modal({ titulo, onClose, children, ancho = 520 }) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', zIndex: 400, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '4vh 12px', overflowY: 'auto' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 12, width: '100%', maxWidth: ancho, padding: '18px 20px', boxShadow: '0 8px 32px rgba(0,0,0,.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: C.navy }}>{titulo}</div>
          <button onClick={onClose} style={{ ...btnS, border: 'none', fontSize: 16 }}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Campo({ label, children, flex = 1 }) {
  return (
    <label style={{ display: 'block', flex, minWidth: 120 }}>
      <div style={{ fontSize: 11, color: '#8aa0b8', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 3 }}>{label}</div>
      {children}
    </label>
  );
}

function Barra({ pct, alerta }) {
  const color = pct >= 100 ? C.red : pct >= alerta ? C.amber : C.blue;
  return (
    <div style={{ height: 8, background: '#eef2f7', borderRadius: 4, overflow: 'hidden' }}>
      <div style={{ width: Math.min(100, Math.max(0, pct)) + '%', height: 8, background: color }} />
    </div>
  );
}

export default function Contratos({ userRole, userEmail, abrirId, onAbierto }) {
  const permitido = ['admin', 'financiero'].includes(userRole);
  const [contratos, setContratos] = useState([]);
  const [rubros, setRubros] = useState([]);
  const [facturas, setFacturas] = useState([]);
  const [ejecs, setEjecs] = useState([]);
  const [pptos, setPptos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errCarga, setErrCarga] = useState('');
  const [selId, setSelId] = useState(null);
  const [modal, setModal] = useState(null); // {tipo, datos}
  const [toast, setToast] = useState('');
  const [buscaP, setBuscaP] = useState('');
  const [libres, setLibres] = useState([]);

  function avisar(m) { setToast(m); setTimeout(() => setToast(''), 3500); }

  useEffect(() => { if (permitido) cargar(); }, []);
  useEffect(() => { if (abrirId && !loading) { setSelId(abrirId); if (onAbierto) onAbierto(); } }, [abrirId, loading]);

  async function cargar() {
    setLoading(true); setErrCarga('');
    const [c, r, f, e, p] = await Promise.all([
      supabase.from('contratos').select('*').order('created_at', { ascending: false }),
      supabase.from('contrato_rubros').select('*').order('orden').order('created_at'),
      supabase.from('contrato_facturas').select('*').order('fecha', { ascending: false }),
      supabase.from('contrato_ejecuciones').select('*').order('fecha', { ascending: false }),
      supabase.from('presupuestos').select('*').not('contrato_id', 'is', null),
    ]);
    const err = [c, r, f, e, p].find(x => x.error);
    if (err) setErrCarga(err.error.message + ' — ¿ya corriste el SQL 09_contratos.sql?');
    setContratos(c.data || []); setRubros(r.data || []); setFacturas(f.data || []); setEjecs(e.data || []); setPptos(p.data || []);
    setLoading(false);
  }

  // ── Cálculos por contrato
  const resumen = useMemo(() => {
    const out = {};
    contratos.forEach(c => {
      const rs = rubros.filter(r => r.contrato_id === c.id);
      const ps = pptos.filter(p => p.contrato_id === c.id);
      const fs = facturas.filter(f => f.contrato_id === c.id && f.estado !== 'anulada');
      const es = ejecs.filter(x => x.contrato_id === c.id);
      const porRubro = {}; rs.forEach(r => { porRubro[r.id] = { comp: 0, prop: 0, fact: 0 }; });
      let sinRubro = 0, comp = 0, prop = 0;
      const detallePptos = ps.map(p => {
        const d = desglosar(p, rs);
        const aprobado = APROBADOS.includes(p.estado);
        const enProp = EN_PROPUESTA.includes(p.estado);
        if (c.base === 'aprobado') {
          if (aprobado) { comp += d.total; sinRubro += d.porRubro._sin; rs.forEach(r => { porRubro[r.id].comp += d.porRubro[r.id]; }); }
          else if (enProp) { prop += d.total; rs.forEach(r => { porRubro[r.id].prop += d.porRubro[r.id]; }); }
        }
        return { p, total: d.total, aprobado, enProp };
      });
      if (c.base === 'ejecutado_fee') comp = es.reduce((a, x) => a + num(x.monto), 0) * (1 + num(c.fee_pct) / 100);
      let facturado = 0;
      fs.forEach(f => { facturado += num(f.monto); if (f.rubro_id && porRubro[f.rubro_id]) porRubro[f.rubro_id].fact += num(f.monto); });
      const alertas = [];
      const pctTotal = c.monto_total > 0 ? (comp / c.monto_total) * 100 : 0;
      if (c.monto_total > 0 && pctTotal >= num(c.alerta_pct)) alertas.push({ txt: `Contrato al ${pctTotal.toFixed(0)}%`, rojo: pctTotal >= 100 });
      if (c.base === 'aprobado') rs.forEach(r => {
        const lim = r.alerta_pct != null ? num(r.alerta_pct) : num(c.alerta_pct);
        const pc = r.monto > 0 ? (porRubro[r.id].comp / r.monto) * 100 : 0;
        if (r.monto > 0 && pc >= lim) alertas.push({ txt: `${r.nombre} al ${pc.toFixed(0)}%`, rojo: pc >= 100 });
      });
      out[c.id] = { rs, ps, fs, es, porRubro, sinRubro, comp, prop, facturado, saldo: num(c.monto_total) - comp, porFacturar: comp - facturado, pctTotal, alertas, detallePptos };
    });
    return out;
  }, [contratos, rubros, facturas, ejecs, pptos]);

  const todasAlertas = contratos.flatMap(c => (resumen[c.id]?.alertas || []).map(a => ({ ...a, contrato: c.nombre, id: c.id })));

  // ── Guardados
  async function guardarContrato(d) {
    if (!d.nombre?.trim()) { avisar('Falta el nombre del contrato'); return; }
    const fila = {
      nombre: d.nombre.trim(), cliente: d.cliente || null, monto_total: num(d.monto_total),
      fecha_inicio: d.fecha_inicio || null, fecha_fin: d.fecha_fin || null, base: d.base || 'aprobado',
      fee_pct: num(d.fee_pct), alerta_pct: d.alerta_pct === '' || d.alerta_pct == null ? 80 : num(d.alerta_pct),
      estado: d.estado || 'activo', notas: d.notas || null,
    };
    const q = d.id ? supabase.from('contratos').update(fila).eq('id', d.id).select().single()
                   : supabase.from('contratos').insert({ ...fila, created_by: userEmail }).select().single();
    const { data, error } = await q;
    if (error) { avisar('Error: ' + error.message); return; }
    setModal(null); await cargar(); if (!d.id) setSelId(data.id); avisar('Contrato guardado ✓');
  }
  async function borrarContrato(c) {
    if (!window.confirm(`¿Borrar el contrato "${c.nombre}" con sus rubros, facturas y ejecuciones? Los presupuestos NO se borran, solo quedan sin contrato.`)) return;
    const { error } = await supabase.from('contratos').delete().eq('id', c.id);
    if (error) { avisar('Error: ' + error.message); return; }
    setSelId(null); await cargar(); avisar('Contrato borrado');
  }
  async function guardarRubro(d) {
    if (!d.nombre?.trim()) { avisar('Falta el nombre del rubro'); return; }
    const fila = {
      contrato_id: d.contrato_id, nombre: d.nombre.trim(), monto: num(d.monto),
      categorias: String(d.categorias || '').split(',').map(s => s.trim()).filter(Boolean),
      alerta_pct: d.alerta_pct === '' || d.alerta_pct == null ? null : num(d.alerta_pct),
    };
    const { error } = d.id ? await supabase.from('contrato_rubros').update(fila).eq('id', d.id)
                           : await supabase.from('contrato_rubros').insert(fila);
    if (error) { avisar('Error: ' + error.message); return; }
    setModal(null); await cargar(); avisar('Rubro guardado ✓');
  }
  async function borrarRubro(r) {
    if (!window.confirm(`¿Borrar el rubro "${r.nombre}"? Las facturas de este rubro quedan sin rubro.`)) return;
    const { error } = await supabase.from('contrato_rubros').delete().eq('id', r.id);
    if (error) { avisar('Error: ' + error.message); return; }
    await cargar();
  }
  async function guardarFactura(d) {
    if (!d.numero?.trim()) { avisar('Falta el número de factura'); return; }
    if (num(d.monto) <= 0) { avisar('El monto debe ser mayor a 0'); return; }
    const fila = {
      contrato_id: d.contrato_id, numero: d.numero.trim(), fecha: d.fecha || null, monto: num(d.monto),
      rubro_id: d.rubro_id || null, presupuesto_ids: d.presupuesto_ids || [], estado: d.estado || 'emitida', notas: d.notas || null,
    };
    const { error } = d.id ? await supabase.from('contrato_facturas').update(fila).eq('id', d.id)
                           : await supabase.from('contrato_facturas').insert({ ...fila, created_by: userEmail });
    if (error) { avisar('Error: ' + error.message); return; }
    setModal(null); await cargar(); avisar('Factura guardada ✓');
  }
  async function borrarFactura(f) {
    if (!window.confirm(`¿Borrar la factura ${f.numero}?`)) return;
    const { error } = await supabase.from('contrato_facturas').delete().eq('id', f.id);
    if (error) { avisar('Error: ' + error.message); return; }
    await cargar();
  }
  async function cambiarEstadoFactura(f, estado) {
    const { error } = await supabase.from('contrato_facturas').update({ estado }).eq('id', f.id);
    if (error) { avisar('Error: ' + error.message); return; }
    await cargar();
  }
  async function guardarEjec(d) {
    if (num(d.monto) <= 0) { avisar('El monto debe ser mayor a 0'); return; }
    const fila = { contrato_id: d.contrato_id, fecha: d.fecha || null, plataforma: d.plataforma || null, descripcion: d.descripcion || null, monto: num(d.monto) };
    const { error } = d.id ? await supabase.from('contrato_ejecuciones').update(fila).eq('id', d.id)
                           : await supabase.from('contrato_ejecuciones').insert({ ...fila, created_by: userEmail });
    if (error) { avisar('Error: ' + error.message); return; }
    setModal(null); await cargar(); avisar('Ejecución guardada ✓');
  }
  async function borrarEjec(x) {
    if (!window.confirm('¿Borrar esta ejecución?')) return;
    const { error } = await supabase.from('contrato_ejecuciones').delete().eq('id', x.id);
    if (error) { avisar('Error: ' + error.message); return; }
    await cargar();
  }
  async function vincularPpto(p, contratoId) {
    const { error } = await supabase.from('presupuestos').update({ contrato_id: contratoId }).eq('id', p.id);
    if (error) { avisar('Error: ' + error.message); return; }
    await cargar(); if (contratoId) setLibres(l => l.filter(x => x.id !== p.id));
  }
  async function abrirVincular() {
    setBuscaP('');
    const { data } = await supabase.from('presupuestos').select('id,nombre,nomenclatura,cliente,estado,fecha_evento')
      .is('contrato_id', null).order('created_at', { ascending: false }).limit(400);
    setLibres(data || []);
    setModal({ tipo: 'vincular' });
  }

  if (!permitido) return <div style={{ padding: '2rem', color: '#888', textAlign: 'center' }}>Esta sección es solo para admin y financiero.</div>;

  const sel = contratos.find(c => c.id === selId);
  const R = sel ? resumen[sel.id] : null;

  return (
    <div style={{ padding: '1.2rem 1.5rem', maxWidth: 1100, margin: '0 auto' }}>
      {toast && <div style={{ position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)', background: C.navy, color: '#fff', padding: '10px 18px', borderRadius: 8, fontSize: 13, zIndex: 500 }}>{toast}</div>}

      {errCarga && <div style={{ background: '#fde8ec', color: C.red, padding: '10px 14px', borderRadius: 8, fontSize: 13, marginBottom: 12 }}>{errCarga}</div>}

      {!sel && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: 18, fontWeight: 700, color: C.navy }}>📑 Contratos</div>
              <div style={{ fontSize: 12, color: '#8aa0b8' }}>Contratos públicos y marco: lo aprobado se descuenta solo; las facturas se registran aquí. Montos sin IVA.</div>
            </div>
            <button style={btnP} onClick={() => setModal({ tipo: 'contrato', datos: { base: 'aprobado', alerta_pct: 80, estado: 'activo' } })}>+ Nuevo contrato</button>
          </div>

          {todasAlertas.length > 0 && (
            <div style={{ background: '#fdf5e8', border: '1px solid #e8d8a0', borderRadius: 9, padding: '10px 14px', marginBottom: 14, fontSize: 13, color: '#7a5500' }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>⚠️ Alertas de presupuesto del contrato</div>
              {todasAlertas.map((a, i) => (
                <div key={i} style={{ cursor: 'pointer', color: a.rojo ? C.red : '#7a5500' }} onClick={() => setSelId(a.id)}>
                  {a.rojo ? '🔴' : '🟡'} {a.contrato}: {a.txt}
                </div>
              ))}
            </div>
          )}

          {loading ? <div style={{ color: '#888', padding: '2rem', textAlign: 'center' }}>Cargando…</div>
            : contratos.length === 0 ? <div style={{ color: '#8aa0b8', padding: '2rem', textAlign: 'center', border: '1px dashed ' + C.border, borderRadius: 10 }}>Aún no hay contratos. Crea el primero con “+ Nuevo contrato”.</div>
            : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))', gap: 12 }}>
                {contratos.map(c => {
                  const x = resumen[c.id];
                  return (
                    <div key={c.id} onClick={() => setSelId(c.id)} style={{ background: '#fff', border: '1px solid ' + C.border, borderRadius: 11, padding: '14px 16px', cursor: 'pointer', opacity: c.estado === 'cerrado' ? .6 : 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: C.navy }}>{c.nombre}</div>
                        {x.alertas.length > 0 && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: x.alertas.some(a => a.rojo) ? '#fde8ec' : '#fdf5e8', color: x.alertas.some(a => a.rojo) ? C.red : '#7a5500', fontWeight: 600, whiteSpace: 'nowrap' }}>⚠️ {x.alertas.length}</span>}
                      </div>
                      <div style={{ fontSize: 12, color: '#8aa0b8', marginBottom: 10 }}>{c.cliente || '—'} · {c.base === 'aprobado' ? 'Presupuesto aprobado' : `Ejecutado + fee ${num(c.fee_pct)}%`}{c.estado === 'cerrado' ? ' · cerrado' : ''}</div>
                      <Barra pct={x.pctTotal} alerta={num(c.alerta_pct)} />
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 6, color: '#555' }}>
                        <span>{$(x.comp)} de {$(c.monto_total)}</span><span style={{ fontWeight: 600 }}>Saldo {$(x.saldo)}</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#555', marginTop: 4 }}>Facturado {$(x.facturado)} · Por facturar {$(x.porFacturar)}</div>
                    </div>
                  );
                })}
              </div>
            )}
        </>
      )}

      {sel && R && (
        <>
          <button style={{ ...btnS, marginBottom: 10 }} onClick={() => setSelId(null)}>← Todos los contratos</button>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 18, fontWeight: 700, color: C.navy }}>{sel.nombre}</div>
              <div style={{ fontSize: 12, color: '#8aa0b8' }}>
                {sel.cliente || '—'} · {sel.base === 'aprobado' ? 'Se descuenta el presupuesto aprobado' : `Ejecutado + fee ${num(sel.fee_pct)}%`}
                {sel.fecha_inicio && ` · ${sel.fecha_inicio} → ${sel.fecha_fin || '…'}`} · alerta al {num(sel.alerta_pct)}%
              </div>
              {sel.notas && <div style={{ fontSize: 12, color: '#555', marginTop: 4 }}>{sel.notas}</div>}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button style={btn} onClick={() => setModal({ tipo: 'contrato', datos: { ...sel } })}>Editar</button>
              <button style={{ ...btn, color: C.red }} onClick={() => borrarContrato(sel)}>Borrar</button>
            </div>
          </div>

          {R.alertas.length > 0 && (
            <div style={{ background: '#fdf5e8', border: '1px solid #e8d8a0', borderRadius: 9, padding: '8px 14px', marginBottom: 12, fontSize: 13 }}>
              {R.alertas.map((a, i) => <div key={i} style={{ color: a.rojo ? C.red : '#7a5500' }}>{a.rojo ? '🔴' : '🟡'} {a.txt}</div>)}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginBottom: 16 }}>
            {[
              ['Contrato', $(sel.monto_total)],
              [sel.base === 'aprobado' ? 'Aprobado' : 'Ejecutado + fee', $(R.comp)],
              ...(sel.base === 'aprobado' ? [['En propuesta', $(R.prop)]] : []),
              ['Facturado', $(R.facturado)],
              ['Por facturar', $(R.porFacturar)],
              ['Saldo del contrato', $(R.saldo)],
            ].map(([l, v]) => (
              <div key={l} style={{ background: C.soft, borderRadius: 9, padding: '10px 12px' }}>
                <div style={{ fontSize: 11, color: '#8aa0b8', textTransform: 'uppercase', letterSpacing: '.04em' }}>{l}</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: l === 'Saldo del contrato' && R.saldo < 0 ? C.red : C.navy }}>{v}</div>
              </div>
            ))}
          </div>

          {/* Rubros */}
          {sel.base === 'aprobado' && (
            <Seccion titulo="Rubros / partidas" accion={<button style={btnS} onClick={() => setModal({ tipo: 'rubro', datos: { contrato_id: sel.id } })}>+ Rubro</button>}>
              {R.rs.length === 0 ? <Vacio t="Sin rubros. Agrega las partidas del contrato (ej. Logística, Souvenirs) con su tope." /> : R.rs.map(r => {
                const x = R.porRubro[r.id]; const lim = r.alerta_pct != null ? num(r.alerta_pct) : num(sel.alerta_pct);
                const pc = r.monto > 0 ? (x.comp / r.monto) * 100 : 0;
                return (
                  <div key={r.id} style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, gap: 8 }}>
                      <span style={{ fontWeight: 600, color: C.navy }}>{r.nombre} <span style={{ fontWeight: 400, color: '#8aa0b8', fontSize: 11 }}>({(r.categorias || []).join(', ') || 'sin categorías'})</span></span>
                      <span style={{ color: pc >= 100 ? C.red : pc >= lim ? '#7a5500' : '#555' }}>{$(x.comp)} de {$(r.monto)} · {pc.toFixed(0)}%</span>
                    </div>
                    <Barra pct={pc} alerta={lim} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#8aa0b8', marginTop: 3 }}>
                      <span>Facturado {$(x.fact)} · Por facturar {$(x.comp - x.fact)}{x.prop > 0 ? ` · En propuesta ${$(x.prop)}` : ''}</span>
                      <span>
                        <a style={{ cursor: 'pointer', color: C.blue }} onClick={() => setModal({ tipo: 'rubro', datos: { ...r, categorias: (r.categorias || []).join(', ') } })}>editar</a>{' · '}
                        <a style={{ cursor: 'pointer', color: C.red }} onClick={() => borrarRubro(r)}>borrar</a>
                      </span>
                    </div>
                  </div>
                );
              })}
              {R.sinRubro > 0 && <div style={{ fontSize: 12, color: '#7a5500', background: '#fdf5e8', borderRadius: 7, padding: '6px 10px' }}>{$(R.sinRubro)} de ítems aprobados no coinciden con ningún rubro (su categoría no está en la lista de “categorías” de ningún rubro). Cuentan en el total del contrato pero no en un rubro.</div>}
            </Seccion>
          )}

          {/* Presupuestos vinculados */}
          {sel.base === 'aprobado' && (
            <Seccion titulo={`Presupuestos del contrato (${R.ps.length})`} accion={<button style={btnS} onClick={abrirVincular}>+ Vincular presupuesto</button>}>
              {R.ps.length === 0 ? <Vacio t="Ningún presupuesto vinculado. También puedes asignar el contrato desde el presupuesto." /> : R.detallePptos.map(({ p, total, aprobado, enProp }) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: 13 }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: C.navy }}>{p.nomenclatura || p.nombre || p.cliente}</span>
                  <span style={{ fontSize: 11, padding: '1px 8px', borderRadius: 999, background: aprobado ? '#e8f5ee' : enProp ? '#e8eff4' : '#f3f4f6', color: aprobado ? C.green : enProp ? C.blue : '#888' }}>{p.estado}{!aprobado && !enProp ? ' (no cuenta)' : ''}</span>
                  <span style={{ width: 90, textAlign: 'right' }}>{$(total)}</span>
                  <a style={{ cursor: 'pointer', color: C.red, fontSize: 12 }} onClick={() => vincularPpto(p, null)}>quitar</a>
                </div>
              ))}
            </Seccion>
          )}

          {/* Ejecución de pauta */}
          {sel.base === 'ejecutado_fee' && (
            <Seccion titulo="Ejecución de pauta" accion={<button style={btnS} onClick={() => setModal({ tipo: 'ejec', datos: { contrato_id: sel.id } })}>+ Ejecución</button>}>
              {R.es.length === 0 ? <Vacio t="Sin ejecuciones. Registra lo ejecutado en Meta, LinkedIn, etc.; el fee se suma solo." /> : R.es.map(x => (
                <div key={x.id} style={{ display: 'flex', gap: 8, padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: 13, alignItems: 'center' }}>
                  <span style={{ width: 90 }}>{x.fecha || '—'}</span>
                  <span style={{ flex: 1 }}>{x.plataforma || '—'}{x.descripcion ? ` · ${x.descripcion}` : ''}</span>
                  <span>{$(x.monto)} <span style={{ color: '#8aa0b8', fontSize: 11 }}>→ {$(num(x.monto) * (1 + num(sel.fee_pct) / 100))} con fee</span></span>
                  <a style={{ cursor: 'pointer', color: C.blue, fontSize: 12 }} onClick={() => setModal({ tipo: 'ejec', datos: { ...x } })}>editar</a>
                  <a style={{ cursor: 'pointer', color: C.red, fontSize: 12 }} onClick={() => borrarEjec(x)}>borrar</a>
                </div>
              ))}
            </Seccion>
          )}

          {/* Facturas */}
          <Seccion titulo={`Facturas (${R.fs.length})`} accion={<button style={btnS} onClick={() => setModal({ tipo: 'factura', datos: { contrato_id: sel.id, estado: 'emitida', presupuesto_ids: [] } })}>+ Factura</button>}>
            {R.fs.length === 0 ? <Vacio t="Sin facturas registradas." /> : R.fs.map(f => {
              const rb = R.rs.find(r => r.id === f.rubro_id);
              const cubre = (f.presupuesto_ids || []).map(id => { const p = pptos.find(x => x.id === id); return p ? (p.nomenclatura || p.nombre) : null; }).filter(Boolean);
              return (
                <div key={f.id} style={{ display: 'flex', gap: 8, padding: '7px 0', borderBottom: '1px solid #f0f0f0', fontSize: 13, alignItems: 'center', flexWrap: 'wrap', opacity: f.estado === 'anulada' ? .5 : 1 }}>
                  <span style={{ width: 120, fontWeight: 600, color: C.navy }}>{f.numero}</span>
                  <span style={{ width: 86 }}>{f.fecha || '—'}</span>
                  <span style={{ flex: 1, minWidth: 140, fontSize: 12, color: '#555' }}>{rb ? `Rubro: ${rb.nombre}` : ''}{rb && cubre.length ? ' · ' : ''}{cubre.join(', ')}{f.notas ? ` · ${f.notas}` : ''}</span>
                  <span style={{ width: 90, textAlign: 'right', fontWeight: 600 }}>{$(f.monto)}</span>
                  <select value={f.estado} onChange={e => cambiarEstadoFactura(f, e.target.value)} style={{ ...inp, width: 100, padding: '3px 6px', fontSize: 12 }}>
                    <option value="emitida">Emitida</option><option value="cobrada">Cobrada</option><option value="anulada">Anulada</option>
                  </select>
                  <a style={{ cursor: 'pointer', color: C.blue, fontSize: 12 }} onClick={() => setModal({ tipo: 'factura', datos: { ...f } })}>editar</a>
                  <a style={{ cursor: 'pointer', color: C.red, fontSize: 12 }} onClick={() => borrarFactura(f)}>borrar</a>
                </div>
              );
            })}
          </Seccion>
        </>
      )}

      {/* ── Modales ── */}
      {modal?.tipo === 'contrato' && <FormContrato datos={modal.datos} onSave={guardarContrato} onClose={() => setModal(null)} />}
      {modal?.tipo === 'rubro' && <FormRubro datos={modal.datos} onSave={guardarRubro} onClose={() => setModal(null)} />}
      {modal?.tipo === 'ejec' && <FormEjec datos={modal.datos} onSave={guardarEjec} onClose={() => setModal(null)} />}
      {modal?.tipo === 'factura' && sel && <FormFactura datos={modal.datos} rubros={R.rs} pptosInfo={R.detallePptos} facturas={R.fs} onSave={guardarFactura} onClose={() => setModal(null)} />}
      {modal?.tipo === 'vincular' && sel && (
        <Modal titulo="Vincular presupuesto al contrato" onClose={() => setModal(null)} ancho={620}>
          <input style={{ ...inp, marginBottom: 10 }} placeholder="Buscar por nombre, número o cliente…" value={buscaP} onChange={e => setBuscaP(e.target.value)} />
          <div style={{ maxHeight: '55vh', overflowY: 'auto' }}>
            {libres.filter(p => norm(`${p.nomenclatura} ${p.nombre} ${p.cliente}`).includes(norm(buscaP))).slice(0, 80).map(p => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: 13 }}>
                <span style={{ flex: 1, minWidth: 0 }}>{p.nomenclatura || p.nombre}<span style={{ color: '#8aa0b8', fontSize: 11 }}> · {p.cliente || '—'} · {p.estado}</span></span>
                <button style={btnS} onClick={() => vincularPpto(p, sel.id)}>Vincular</button>
              </div>
            ))}
            {libres.length === 0 && <Vacio t="No hay presupuestos sin contrato." />}
          </div>
        </Modal>
      )}
    </div>
  );
}

function Seccion({ titulo, accion, children }) {
  return (
    <div style={{ background: '#fff', border: '1px solid ' + C.border, borderRadius: 11, padding: '12px 16px', marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid #eee' }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: C.navy }}>{titulo}</span>{accion}
      </div>
      {children}
    </div>
  );
}
const Vacio = ({ t }) => <div style={{ fontSize: 12, color: '#aaa', fontStyle: 'italic', padding: '4px 0' }}>{t}</div>;

function useForm(inicial) {
  const [d, setD] = useState(inicial);
  return [d, k => e => setD(p => ({ ...p, [k]: e.target.value })), setD];
}

function FormContrato({ datos, onSave, onClose }) {
  const [d, set] = useForm(datos);
  return (
    <Modal titulo={d.id ? 'Editar contrato' : 'Nuevo contrato'} onClose={onClose}>
      <div style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Campo label="Nombre del contrato" flex={2}><input style={inp} value={d.nombre || ''} onChange={set('nombre')} placeholder="ESPOL 2026" /></Campo>
          <Campo label="Cliente"><input style={inp} value={d.cliente || ''} onChange={set('cliente')} placeholder="ESPOL" /></Campo>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Campo label="Monto total (sin IVA)"><input style={inp} inputMode="decimal" value={d.monto_total ?? ''} onChange={set('monto_total')} /></Campo>
          <Campo label="Alerta general (%)"><input style={inp} inputMode="decimal" value={d.alerta_pct ?? 80} onChange={set('alerta_pct')} /></Campo>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Campo label="Inicio"><input type="date" style={inp} value={d.fecha_inicio || ''} onChange={set('fecha_inicio')} /></Campo>
          <Campo label="Fin"><input type="date" style={inp} value={d.fecha_fin || ''} onChange={set('fecha_fin')} /></Campo>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Campo label="Qué se descuenta del contrato">
            <select style={inp} value={d.base || 'aprobado'} onChange={set('base')}>
              <option value="aprobado">Presupuesto aprobado</option>
              <option value="ejecutado_fee">Ejecutado + fee (pauta)</option>
            </select>
          </Campo>
          {d.base === 'ejecutado_fee' && <Campo label="Fee (%)"><input style={inp} inputMode="decimal" value={d.fee_pct ?? ''} onChange={set('fee_pct')} /></Campo>}
          <Campo label="Estado">
            <select style={inp} value={d.estado || 'activo'} onChange={set('estado')}><option value="activo">Activo</option><option value="cerrado">Cerrado</option></select>
          </Campo>
        </div>
        <Campo label="Notas"><textarea style={{ ...inp, minHeight: 60 }} value={d.notas || ''} onChange={set('notas')} /></Campo>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button style={btn} onClick={onClose}>Cancelar</button><button style={btnP} onClick={() => onSave(d)}>Guardar</button></div>
      </div>
    </Modal>
  );
}

function FormRubro({ datos, onSave, onClose }) {
  const [d, set] = useForm(datos);
  return (
    <Modal titulo={d.id ? 'Editar rubro' : 'Nuevo rubro'} onClose={onClose}>
      <div style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Campo label="Nombre del rubro" flex={2}><input style={inp} value={d.nombre || ''} onChange={set('nombre')} placeholder="Logística" /></Campo>
          <Campo label="Monto tope (sin IVA)"><input style={inp} inputMode="decimal" value={d.monto ?? ''} onChange={set('monto')} /></Campo>
        </div>
        <Campo label="Categorías de ítems que descuentan de este rubro (separadas por coma)">
          <input style={inp} value={d.categorias || ''} onChange={set('categorias')} placeholder="LOGISTICA, ALIMENTACION" />
        </Campo>
        <div style={{ fontSize: 11, color: '#8aa0b8' }}>Usa los mismos nombres de categoría (o subcategoría) que tienen los ítems del presupuesto. No importan mayúsculas ni tildes.</div>
        <Campo label="Alerta de este rubro (%) — vacío = la del contrato"><input style={inp} inputMode="decimal" value={d.alerta_pct ?? ''} onChange={set('alerta_pct')} /></Campo>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button style={btn} onClick={onClose}>Cancelar</button><button style={btnP} onClick={() => onSave(d)}>Guardar</button></div>
      </div>
    </Modal>
  );
}

function FormEjec({ datos, onSave, onClose }) {
  const [d, set] = useForm(datos);
  return (
    <Modal titulo={d.id ? 'Editar ejecución' : 'Nueva ejecución de pauta'} onClose={onClose}>
      <div style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Campo label="Fecha"><input type="date" style={inp} value={d.fecha || ''} onChange={set('fecha')} /></Campo>
          <Campo label="Plataforma"><input style={inp} value={d.plataforma || ''} onChange={set('plataforma')} placeholder="Meta, LinkedIn…" /></Campo>
          <Campo label="Monto ejecutado (sin fee)"><input style={inp} inputMode="decimal" value={d.monto ?? ''} onChange={set('monto')} /></Campo>
        </div>
        <Campo label="Descripción"><input style={inp} value={d.descripcion || ''} onChange={set('descripcion')} /></Campo>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button style={btn} onClick={onClose}>Cancelar</button><button style={btnP} onClick={() => onSave(d)}>Guardar</button></div>
      </div>
    </Modal>
  );
}

function FormFactura({ datos, rubros, pptosInfo, facturas, onSave, onClose }) {
  const [d, set, setD] = useForm(datos);
  const [verTodos, setVerTodos] = useState(false);
  const [auto, setAuto] = useState(!datos.id);
  const ids = d.presupuesto_ids || [];

  // Lo ya facturado por presupuesto (sin contar la factura que se está editando).
  // Si una factura cubre varios presupuestos, su monto se reparte en proporción al total de cada uno.
  const info = useMemo(() => {
    const tot = {}; pptosInfo.forEach(x => { tot[x.p.id] = x.total; });
    const fact = {}; pptosInfo.forEach(x => { fact[x.p.id] = 0; });
    facturas.filter(f => f.id !== d.id).forEach(f => {
      const cub = (f.presupuesto_ids || []).filter(id => tot[id] !== undefined);
      const suma = cub.reduce((a, id) => a + tot[id], 0);
      cub.forEach(id => { fact[id] += suma > 0 ? num(f.monto) * tot[id] / suma : num(f.monto) / cub.length; });
    });
    return pptosInfo.map(x => ({ ...x, facturado: fact[x.p.id], pendiente: Math.max(0, x.total - fact[x.p.id]) }));
  }, [pptosInfo, facturas, d.id]);

  const visibles = info.filter(x => verTodos || x.pendiente > 0.009 || ids.includes(x.p.id));
  const ocultos = info.length - visibles.length;

  const alternar = id => {
    const nuevos = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
    setD(p => {
      const sug = info.filter(x => nuevos.includes(x.p.id)).reduce((a, x) => a + x.pendiente, 0);
      return { ...p, presupuesto_ids: nuevos, monto: auto && nuevos.length ? String(Math.round(sug * 100) / 100) : p.monto };
    });
  };
  return (
    <Modal titulo={d.id ? 'Editar factura' : 'Nueva factura'} onClose={onClose} ancho={580}>
      <div style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Campo label="N.º de factura"><input style={inp} value={d.numero || ''} onChange={set('numero')} placeholder="001-001-000000123" /></Campo>
          <Campo label="Fecha"><input type="date" style={inp} value={d.fecha || ''} onChange={set('fecha')} /></Campo>
          <Campo label="Monto (sin IVA)"><input style={inp} inputMode="decimal" value={d.monto ?? ''} onChange={e => { setAuto(false); set('monto')(e); }} /></Campo>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Campo label="Rubro (opcional)">
            <select style={inp} value={d.rubro_id || ''} onChange={set('rubro_id')}>
              <option value="">— toda la factura / sin rubro —</option>
              {rubros.map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}
            </select>
          </Campo>
          <Campo label="Estado">
            <select style={inp} value={d.estado || 'emitida'} onChange={set('estado')}><option value="emitida">Emitida</option><option value="cobrada">Cobrada</option><option value="anulada">Anulada</option></select>
          </Campo>
        </div>
        {info.length > 0 && (
          <div>
            <div style={{ fontSize: 11, color: '#8aa0b8', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 4 }}>Presupuestos que cubre esta factura (solo con saldo por facturar)</div>
            <div style={{ maxHeight: 190, overflowY: 'auto', border: '1px solid ' + C.border, borderRadius: 7, padding: '4px 10px' }}>
              {visibles.length === 0 && <Vacio t="Todos los presupuestos de este contrato ya están facturados completos." />}
              {visibles.map(x => (
                <label key={x.p.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, padding: '5px 0', cursor: 'pointer' }}>
                  <input type="checkbox" checked={ids.includes(x.p.id)} onChange={() => alternar(x.p.id)} style={{ width: 16, height: 16, margin: '2px 0 0', flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    {x.p.nomenclatura || x.p.nombre}
                    <span style={{ display: 'block', fontSize: 11, color: x.pendiente > 0.009 ? '#7a5500' : C.green }}>
                      {x.pendiente > 0.009 ? `Por facturar ${$(x.pendiente)} de ${$(x.total)}` : `Facturado completo (${$(x.total)})`}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {(ocultos > 0 || verTodos) && (
              <a style={{ cursor: 'pointer', color: C.blue, fontSize: 12 }} onClick={() => setVerTodos(v => !v)}>
                {verTodos ? 'Ocultar los ya facturados' : `Mostrar también los ya facturados (${ocultos})`}
              </a>
            )}
          </div>
        )}
        <Campo label="Notas"><input style={inp} value={d.notas || ''} onChange={set('notas')} /></Campo>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button style={btn} onClick={onClose}>Cancelar</button><button style={btnP} onClick={() => onSave(d)}>Guardar</button></div>
      </div>
    </Modal>
  );
}
