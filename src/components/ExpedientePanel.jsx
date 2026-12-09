import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { calcPpto, fmt } from '../calc';
import { ESTADOS_BRIEF_LABELS, ESTADOS_BRIEF_COLORS, ESTADOS_PROPUESTA_LABELS, ESTADOS_PROPUESTA_COLORS, ESTADOS_PPTO_LABELS, ESTADOS_PPTO_COLORS } from '../roles';
import { generatePdfClienteHTML, generatePdfFinancieroHTML } from './PdfCliente';
import { buildPDFHtml as buildProformaPdfHtml } from './Proformas';
import { generateActaPdfHTML } from './ActaPdfGenerator';
import { generateScoutingPdfHTML } from './ScoutingPdfGenerator';
import { generateInformePdfHTML } from './InformePdfGenerator';

function abrirPdf(html) {
  const w = window.open('', '_blank');
  if (!w) { alert('Permití ventanas emergentes para ver el PDF'); return; }
  w.document.write(html);
  w.document.close();
}

function fmtDate(s) {
  if (!s) return '—';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

function StatusBadge({ estado, tipo }) {
  const labels = tipo === 'brief' ? ESTADOS_BRIEF_LABELS : tipo === 'propuesta' ? ESTADOS_PROPUESTA_LABELS : ESTADOS_PPTO_LABELS;
  const colors = tipo === 'brief' ? ESTADOS_BRIEF_COLORS : tipo === 'propuesta' ? ESTADOS_PROPUESTA_COLORS : ESTADOS_PPTO_COLORS;
  const color = colors[estado] || '#888';
  const label = labels[estado] || estado;
  const bgs = { '#8aa0b8':'#eef2f7','#e8a020':'#fdf5e8','#c8264a':'#fde8ec','#2e8b4e':'#e8f5ee','#0d3b5e':'#e8f0f8','#8aa0b8':'#f3f4f6' };
  const bg = bgs[color] || '#f3f4f6';
  return <span style={{ fontSize:11, padding:'2px 9px', borderRadius:999, fontWeight:500, background:bg, color, whiteSpace:'nowrap' }}>{label}</span>;
}

function Section({ icon, title, children, count }) {
  return (
    <div style={{ marginBottom:20 }}>
      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10, paddingBottom:8, borderBottom:'1px solid #eee' }}>
        <span style={{ fontSize:16 }}>{icon}</span>
        <span style={{ fontSize:13, fontWeight:700, color:'#0d3b5e' }}>{title}</span>
        {count !== undefined && <span style={{ fontSize:11, background:'#eef4fb', color:'#0d3b5e', padding:'1px 7px', borderRadius:999, fontWeight:600 }}>{count}</span>}
      </div>
      {children}
    </div>
  );
}

function EmptyMsg({ msg }) {
  return <div style={{ fontSize:12, color:'#aaa', padding:'8px 0', fontStyle:'italic' }}>{msg}</div>;
}

export default function ExpedientePanel({ briefId, presupuestoId, userRole, onClose }) {
  const [brief, setBrief]           = useState(null);
  const [propuestas, setPropuestas] = useState([]);
  const [presupuestos, setPresupuestos] = useState([]);
  const [liquidaciones, setLiquidaciones] = useState([]);
  const [implementaciones, setImplementaciones] = useState([]);
  const [versiones, setVersiones]   = useState([]);
  const [cambiosBrief, setCambiosBrief] = useState([]);
  const [proformas, setProformas]   = useState([]);
  const [solicitudes, setSolicitudes] = useState([]);
  const [actas, setActas]           = useState([]);
  const [scoutings, setScoutings]   = useState([]);
  const [informes, setInformes]     = useState([]);
  const [loading, setLoading]       = useState(true);
  const [historial, setHistorial]   = useState([]);
  const puedeHistorial = ['admin','financiero'].includes(userRole);

  useEffect(() => {
    if (!briefId && !presupuestoId) return;
    loadAll();
  }, [briefId, presupuestoId]);

  async function loadAll() {
    setLoading(true);

    if (!briefId && presupuestoId) {
      // Expediente abierto directamente desde un presupuesto sin proyecto vinculado
      const { data: pp } = await supabase.from('presupuestos').select('*').eq('id', presupuestoId).single();
      setBrief(null); setPropuestas([]); setImplementaciones([]); setCambiosBrief([]); setProformas([]);
      setPresupuestos(pp ? [pp] : []);
      if (pp) {
        const ppIds = [pp.id];
        const [{ data: liqData }, { data: verData }, { data: solData }, { data: actData }, { data: scoutData }, { data: infData }] = await Promise.all([
          supabase.from('liquidaciones').select('*').in('presupuesto_id', ppIds),
          supabase.from('versiones_ppto').select('*').in('presupuesto_id', ppIds).order('created_at', { ascending: true }),
          supabase.from('solicitudes').select('*').in('presupuesto_id', ppIds).order('created_at', { ascending: false }),
          supabase.from('actas_entrega').select('*').in('presupuesto_id', ppIds).order('created_at', { ascending: false }),
          supabase.from('scoutings').select('*').in('presupuesto_id', ppIds).order('created_at', { ascending: false }),
          supabase.from('informes').select('*').in('presupuesto_id', ppIds).order('created_at', { ascending: false }),
        ]);
        setLiquidaciones(liqData || []);
        setVersiones(verData || []);
        setSolicitudes(solData || []);
        setActas(actData || []);
        setScoutings(scoutData || []);
        setInformes(infData || []);
      } else {
        setLiquidaciones([]); setVersiones([]); setSolicitudes([]); setActas([]); setScoutings([]); setInformes([]);
      }
      setLoading(false);
      return;
    }
    const [brR, prR, ppR, implR, cambR, pfR] = await Promise.all([
      supabase.from('briefs').select('*').eq('id', briefId).single(),
      supabase.from('propuestas').select('*').eq('brief_id', briefId).order('created_at', { ascending: false }),
      supabase.from('presupuestos').select('*').eq('brief_id', briefId).order('created_at', { ascending: false }),
      supabase.from('implementaciones').select('*').eq('brief_id', briefId).order('fecha_evento'),
      supabase.from('cambios_brief').select('*').eq('brief_id', briefId).order('created_at', { ascending: true }),
      supabase.from('proformas').select('*').eq('brief_id', briefId).order('created_at', { ascending: false }),
    ]);
    if (brR.data)   setBrief(brR.data);
    if (prR.data)   setPropuestas(prR.data);
    if (ppR.data)   setPresupuestos(ppR.data);
    if (implR.data) setImplementaciones(implR.data);
    if (cambR.data) setCambiosBrief(cambR.data);
    if (pfR.data)   setProformas(pfR.data);

    // Versiones, liquidaciones, solicitudes, actas, scoutings e informes vinculados a presupuestos
    if (ppR.data?.length) {
      const ppIds = ppR.data.map(p => p.id);
      const [{ data: liqData }, { data: verData }, { data: solData }, { data: actData }, { data: scoutData }, { data: infData }] = await Promise.all([
        supabase.from('liquidaciones').select('*').in('presupuesto_id', ppIds),
        supabase.from('versiones_ppto').select('*').in('presupuesto_id', ppIds).order('created_at', { ascending: true }),
        supabase.from('solicitudes').select('*').in('presupuesto_id', ppIds).order('created_at', { ascending: false }),
        supabase.from('actas_entrega').select('*').in('presupuesto_id', ppIds).order('created_at', { ascending: false }),
        supabase.from('scoutings').select('*').in('presupuesto_id', ppIds).order('created_at', { ascending: false }),
        supabase.from('informes').select('*').in('presupuesto_id', ppIds).order('created_at', { ascending: false }),
      ]);
      setLiquidaciones(liqData || []);
      setVersiones(verData || []);
      setSolicitudes(solData || []);
      setActas(actData || []);
      setScoutings(scoutData || []);
      setInformes(infData || []);
    } else {
      setLiquidaciones([]);
      setVersiones([]);
      setSolicitudes([]);
      setActas([]);
      setScoutings([]);
      setInformes([]);
    }
    setLoading(false);
  }

  async function cargarHistorial(ids) {
    if (!puedeHistorial || !ids?.length) { setHistorial([]); return; }
    const { data } = await supabase.from('presupuesto_historial')
      .select('id,presupuesto_id,creado_en,motivo,estado,nomenclatura,nombre,cambiado_por')
      .in('presupuesto_id', ids).order('creado_en', { ascending: false }).limit(60);
    setHistorial(data || []);
  }
  useEffect(() => { cargarHistorial(presupuestos.map(p => p.id)); }, [presupuestos, userRole]);

  async function traerCopia(id) {
    const { data, error } = await supabase.from('presupuesto_historial').select('*').eq('id', id).single();
    if (error || !data) { alert('No se pudo leer la copia: ' + (error?.message || '')); return null; }
    return data;
  }
  async function verCostosCopia(h) {
    const c = await traerCopia(h.id); if (!c) return;
    const pseudo = { ...(c.datos || {}), id: c.presupuesto_id, items: c.items || [], opciones_adicionales: c.opciones_adicionales || [] };
    try { abrirPdf(generatePdfFinancieroHTML(pseudo, null)); } catch (e) { alert('No se pudo generar el PDF: ' + e.message); }
  }
  async function restaurarCopia(h) {
    if (!window.confirm('¿Restaurar los ítems de esta copia (' + new Date(h.creado_en).toLocaleString('es-EC') + ')?\n\nLa versión actual también se guarda en el historial, así que podrás volver atrás.')) return;
    const { error } = await supabase.rpc('restaurar_version_presupuesto', { p_historial_id: h.id });
    if (error) { alert('No se pudo restaurar: ' + error.message); return; }
    alert('Restaurado ✓');
    loadAll();
  }

  if (!briefId && !presupuestoId) return null;

  const pptoSolo = !briefId && presupuestos[0];

  return (
    <>
      {/* Overlay */}
      <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.4)', zIndex:300, backdropFilter:'blur(2px)' }}/>

      {/* Panel lateral */}
      <div style={{
        position:'fixed', top:0, right:0, height:'100vh', width:'100%', maxWidth:520,
        background:'#fff', zIndex:301, display:'flex', flexDirection:'column',
        boxShadow:'-4px 0 24px rgba(0,0,0,.15)',
        animation: 'slideIn .2s ease',
      }}>
        <style>{`@keyframes slideIn { from { transform: translateX(100%) } to { transform: translateX(0) } }`}</style>

        {/* Header */}
        <div style={{ padding:'18px 20px 14px', borderBottom:'1px solid #eee', background:'#0d3b5e', color:'#fff', flexShrink:0 }}>
          <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:8 }}>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:11, color:'rgba(255,255,255,.6)', marginBottom:4, textTransform:'uppercase', letterSpacing:'.06em' }}>{briefId ? 'Expediente del proyecto' : 'Expediente del presupuesto'}</div>
              {loading
                ? <div style={{ fontSize:16, fontWeight:700 }}>Cargando…</div>
                : <div style={{ fontSize:17, fontWeight:700, lineHeight:1.3 }}>{brief?.nombre || pptoSolo?.nombre || '—'}</div>
              }
              {brief && <div style={{ fontSize:12, color:'rgba(255,255,255,.7)', marginTop:4 }}>🏢 {brief.cliente_nombre}</div>}
              {!brief && pptoSolo?.cliente && <div style={{ fontSize:12, color:'rgba(255,255,255,.7)', marginTop:4 }}>🏢 {pptoSolo.cliente}</div>}
              {!brief && pptoSolo?.nomenclatura && <div style={{ fontSize:11, color:'rgba(255,255,255,.5)', marginTop:2, fontFamily:'monospace' }}>{pptoSolo.nomenclatura}</div>}
            </div>
            <button onClick={onClose} style={{ background:'rgba(255,255,255,.15)', border:'none', borderRadius:8, color:'#fff', fontSize:18, cursor:'pointer', padding:'4px 10px', flexShrink:0 }}>✕</button>
          </div>
          {brief && (
            <div style={{ display:'flex', gap:8, marginTop:10, flexWrap:'wrap' }}>
              <StatusBadge estado={brief.estado} tipo="brief"/>
              {brief.fecha_entrega && <span style={{ fontSize:11, color:'rgba(255,255,255,.7)' }}>📅 Entrega: {fmtDate(brief.fecha_entrega)}</span>}
              {brief.fecha_evento  && <span style={{ fontSize:11, color:'rgba(255,255,255,.7)' }}>🎯 Evento: {fmtDate(brief.fecha_evento)}</span>}
              {brief.pax > 0       && <span style={{ fontSize:11, color:'rgba(255,255,255,.7)' }}>👥 {brief.pax} PAX</span>}
            </div>
          )}
          {!briefId && !loading && (
            <div style={{ marginTop:10, fontSize:11, color:'rgba(255,255,255,.6)', fontStyle:'italic' }}>
              Este presupuesto no está vinculado a un proyecto — se muestra su información directamente.
            </div>
          )}
        </div>

        {/* Contenido scrollable */}
        <div style={{ flex:1, overflowY:'auto', padding:'18px 20px' }}>
          {loading ? (
            <div style={{ textAlign:'center', padding:'3rem', color:'#888' }}>Cargando expediente…</div>
          ) : (
            <>
              {/* Datos del proyecto */}
              {brief && (
              <Section icon="◇" title="Datos del proyecto">
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                  {[
                    ['Responsable', brief?.responsable],
                    ['Ciudad',      brief?.ciudad],
                    ['Lugar',       brief?.lugar],
                    ['Días',        brief?.dias_evento],
                    ['Presupuesto est.', brief?.presupuesto_estimado ? fmt(brief.presupuesto_estimado) : null],
                  ].filter(([,v]) => v).map(([l, v]) => (
                    <div key={l} style={{ background:'#f8fafc', borderRadius:7, padding:'8px 10px' }}>
                      <div style={{ fontSize:10, color:'#8aa0b8', textTransform:'uppercase', letterSpacing:'.04em', marginBottom:2 }}>{l}</div>
                      <div style={{ fontSize:13, fontWeight:500, color:'#0d3b5e' }}>{v}</div>
                    </div>
                  ))}
                </div>
                {brief?.descripcion && (
                  <div style={{ marginTop:10, background:'#f8fafc', borderRadius:7, padding:'10px 12px', fontSize:13, color:'#555', lineHeight:1.6 }}>
                    {brief.descripcion}
                  </div>
                )}
                {brief?.archivo_url && (
                  <a href={brief.archivo_url} target="_blank" rel="noreferrer" style={{ display:'inline-flex', alignItems:'center', gap:5, marginTop:8, fontSize:12, color:'#2563eb', textDecoration:'none' }}>
                    📎 {brief.archivo_nombre || 'Ver brief adjunto'} ↗
                  </a>
                )}
                {brief?.link_canva && (
                  <a href={brief.link_canva} target="_blank" rel="noreferrer" style={{ display:'inline-flex', alignItems:'center', gap:5, marginTop:8, marginLeft:14, fontSize:12, color:'#7c3aed', textDecoration:'none' }}>
                    ◈ Ver Canva ↗
                  </a>
                )}
              </Section>
              )}

              {/* Propuestas */}
              {briefId && (
              <Section icon="🎨" title="Propuesta creativa" count={propuestas.length}>
                {propuestas.length === 0
                  ? <EmptyMsg msg="Sin propuesta creativa aún"/>
                  : propuestas.map(p => (
                    <div key={p.id} style={{ background:'#f8fafc', border:'1px solid #eee', borderRadius:9, padding:'10px 12px', marginBottom:8 }}>
                      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
                        <span style={{ fontSize:13, fontWeight:600, color:'#0d3b5e', flex:1 }}>{p.titulo}</span>
                        <StatusBadge estado={p.estado} tipo="propuesta"/>
                      </div>
                      {p.canva_url && (
                        <a href={p.canva_url} target="_blank" rel="noreferrer" style={{ fontSize:12, color:'#7c3aed', fontWeight:500, textDecoration:'none' }}>
                          🎨 Abrir en Canva ↗
                        </a>
                      )}
                      {p.notas && <div style={{ fontSize:12, color:'#888', marginTop:6, lineHeight:1.5 }}>{p.notas}</div>}
                    </div>
                  ))
                }
              </Section>
              )}

              {/* Presupuestos */}
              <Section icon="💰" title="Presupuestos" count={presupuestos.length}>
                {presupuestos.length === 0
                  ? <EmptyMsg msg="Sin presupuestos vinculados"/>
                  : presupuestos.map(p => {
                    const t = calcPpto(p);
                    return (
                      <div key={p.id} style={{ background:'#f8fafc', border:'1px solid #eee', borderLeft:`3px solid ${ESTADOS_PPTO_COLORS[p.estado]||'#ddd'}`, borderRadius:'0 9px 9px 0', padding:'10px 12px', marginBottom:8 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
                          <span style={{ fontSize:13, fontWeight:600, color:'#0d3b5e', flex:1, minWidth:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{p.nombre || p.cliente}</span>
                          <StatusBadge estado={p.estado} tipo="ppto"/>
                        </div>
                        {p.nomenclatura && <div style={{ fontSize:10, color:'#8aa0b8', fontFamily:'monospace', marginBottom:4 }}>{p.nomenclatura}</div>}
                        <div style={{ display:'flex', gap:12, fontSize:12, color:'#555', alignItems:'center' }}>
                          <span>💵 {fmt(t.totalSinIva)} s/IVA</span>
                          <span style={{ color: t.margenPct >= 20 ? '#2e8b4e' : '#c8264a' }}>
                            Margen: {t.margenPct.toFixed(1)}%
                          </span>
                          {p.ejecutado && <span style={{ color:'#2e8b4e' }}>✅ Ejecutado</span>}
                          <button onClick={()=>abrirPdf(generatePdfClienteHTML(p, null))} style={{ marginLeft:'auto', fontSize:11, padding:'3px 9px', borderRadius:6, border:'1px solid #ddd', background:'#fff', cursor:'pointer', color:'#0d3b5e' }}>
                            📄 PDF cliente
                          </button>
                        </div>
                      </div>
                    );
                  })
                }
                {/* Totales si hay varios presupuestos */}
                {presupuestos.length > 1 && (() => {
                  const totalGeneral = presupuestos.reduce((a, p) => a + calcPpto(p).totalSinIva, 0);
                  return (
                    <div style={{ background:'#0d3b5e', borderRadius:9, padding:'10px 14px', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                      <span style={{ fontSize:12, color:'rgba(255,255,255,.7)' }}>Total {presupuestos.length} presupuestos</span>
                      <span style={{ fontSize:15, fontWeight:700, color:'#fff' }}>{fmt(totalGeneral)}</span>
                    </div>
                  );
                })()}
              </Section>

              {/* Liquidaciones */}
              <Section icon="🧾" title="Liquidaciones" count={liquidaciones.length}>
                {liquidaciones.length === 0
                  ? <EmptyMsg msg="Sin liquidaciones"/>
                  : liquidaciones.map(l => {
                    const gastos = (l.gastos || []).reduce((a, g) => a + Number(g.monto || 0), 0);
                    const estadoColor = { abierta:'#e8a020', enviada:'#0d3b5e', liquidado:'#2e8b4e' }[l.estado] || '#888';
                    return (
                      <div key={l.id} style={{ background:'#f8fafc', border:'1px solid #eee', borderRadius:9, padding:'10px 12px', marginBottom:8 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
                          <span style={{ fontSize:13, fontWeight:600, color:'#0d3b5e', flex:1 }}>{l.evento || l.presupuesto_nombre}</span>
                          <span style={{ fontSize:11, padding:'2px 9px', borderRadius:999, fontWeight:500, background:estadoColor+'22', color:estadoColor }}>
                            {l.estado}
                          </span>
                        </div>
                        <div style={{ fontSize:12, color:'#555' }}>
                          {l.responsable && <span>👤 {l.responsable} · </span>}
                          <span>💵 {fmt(gastos)} en gastos</span>
                        </div>
                      </div>
                    );
                  })
                }
              </Section>

              {/* Actas de entrega */}
              <Section icon="📝" title="Actas de entrega" count={actas.length}>
                {actas.length === 0
                  ? <EmptyMsg msg="Sin actas de entrega"/>
                  : actas.map(a => {
                    const estadoColor = a.estado === 'firmada' ? '#2e8b4e' : '#e8a020';
                    return (
                      <div key={a.id} style={{ background:'#f8fafc', border:'1px solid #eee', borderRadius:9, padding:'10px 12px', marginBottom:8 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
                          <span style={{ fontSize:13, fontWeight:600, color:'#0d3b5e', flex:1 }}>{a.evento_nombre || a.presupuesto_nombre}</span>
                          <span style={{ fontSize:11, padding:'2px 9px', borderRadius:999, fontWeight:500, background:estadoColor+'22', color:estadoColor }}>
                            {a.estado === 'firmada' ? '✓ Firmada' : 'Pendiente de firma'}
                          </span>
                        </div>
                        <div style={{ fontSize:12, color:'#555', display:'flex', flexWrap:'wrap', gap:8 }}>
                          {a.persona_entrega && <span>👤 Entrega: {a.persona_entrega}</span>}
                          {a.persona_recibe && <span>👤 Recibe: {a.persona_recibe}</span>}
                        </div>
                        {a.estado === 'firmada' && a.fecha_firma && (
                          <div style={{ fontSize:11, color:'#2e8b4e', marginTop:4 }}>
                            Firmada el {new Date(a.fecha_firma).toLocaleString('es-EC')}
                          </div>
                        )}
                        {a.estado === 'firmada' && (a.firma_entrega_url || a.firma_recibe_url) ? (
                          <div style={{ display:'flex', gap:8, marginTop:8, alignItems:'center' }}>
                            {a.firma_entrega_url && <img src={a.firma_entrega_url} alt="" style={{ height:42, border:'1px solid #ddd', borderRadius:5 }}/>}
                            {a.firma_recibe_url && <img src={a.firma_recibe_url} alt="" style={{ height:42, border:'1px solid #ddd', borderRadius:5 }}/>}
                            {(a.fotos||[]).slice(0,3).map((f,i) => <img key={i} src={f} alt="" style={{ height:42, width:42, objectFit:'cover', border:'1px solid #ddd', borderRadius:5 }}/>)}
                            <button onClick={()=>abrirPdf(generateActaPdfHTML(a))} style={{ marginLeft:'auto', fontSize:11, padding:'3px 9px', borderRadius:6, border:'1px solid #ddd', background:'#fff', cursor:'pointer', color:'#0d3b5e' }}>
                              📄 PDF
                            </button>
                          </div>
                        ) : (
                          <button onClick={()=>{
                            const url = `${window.location.origin}/acta/${a.token}`;
                            navigator.clipboard.writeText(url);
                          }} style={{ marginTop:6, fontSize:11, padding:'4px 10px', borderRadius:7, border:'1px solid #ddd', background:'#fff', cursor:'pointer', color:'#0d3b5e' }}>
                            🔗 Copiar link para firmar
                          </button>
                        )}
                      </div>
                    );
                  })
                }
              </Section>

              {/* Scouting */}
              <Section icon="📍" title="Scouting" count={scoutings.length}>
                {scoutings.length === 0
                  ? <EmptyMsg msg="Sin scoutings registrados"/>
                  : scoutings.map(s => {
                    const estadoColor = s.estado === 'completado' ? '#2e8b4e' : '#e8a020';
                    return (
                      <div key={s.id} style={{ background:'#f8fafc', border:'1px solid #eee', borderRadius:9, padding:'10px 12px', marginBottom:8 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
                          <span style={{ fontSize:13, fontWeight:600, color:'#0d3b5e', flex:1 }}>{s.lugar}</span>
                          <span style={{ fontSize:11, padding:'2px 9px', borderRadius:999, fontWeight:500, background:estadoColor+'22', color:estadoColor }}>
                            {s.estado === 'completado' ? '✓ Completado' : 'En proceso'}
                          </span>
                        </div>
                        <div style={{ fontSize:12, color:'#555' }}>📷 {(s.fotos||[]).length} fotos</div>
                        {(s.fotos||[]).length > 0 ? (
                          <div style={{ display:'flex', gap:6, marginTop:8, flexWrap:'wrap', alignItems:'center' }}>
                            {s.fotos.slice(0,4).map((f,i) => <img key={i} src={f.url} alt="" style={{ height:42, width:42, objectFit:'cover', border:'1px solid #ddd', borderRadius:5 }}/>)}
                            {s.estado === 'completado' && (
                              <button onClick={()=>abrirPdf(generateScoutingPdfHTML(s))} style={{ marginLeft:'auto', fontSize:11, padding:'3px 9px', borderRadius:6, border:'1px solid #ddd', background:'#fff', cursor:'pointer', color:'#0d3b5e' }}>
                                📄 PDF
                              </button>
                            )}
                          </div>
                        ) : (
                          <button onClick={()=>{
                            const url = window.location.origin + '/scouting/' + s.token;
                            navigator.clipboard.writeText(url);
                          }} style={{ marginTop:6, fontSize:11, padding:'4px 10px', borderRadius:7, border:'1px solid #ddd', background:'#fff', cursor:'pointer', color:'#0d3b5e' }}>
                            🔗 Copiar link
                          </button>
                        )}
                      </div>
                    );
                  })
                }
              </Section>

              {/* Informes */}
              <Section icon="📋" title="Informes" count={informes.length}>
                {informes.length === 0
                  ? <EmptyMsg msg="Sin informes generados"/>
                  : informes.map(inf => {
                    const incluidos = (inf.items||[]).filter(it => it.incluido).length;
                    const estadoColor = inf.estado === 'generado' ? '#2e8b4e' : '#e8a020';
                    return (
                      <div key={inf.id} style={{ background:'#f8fafc', border:'1px solid #eee', borderRadius:9, padding:'10px 12px', marginBottom:8 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
                          <span style={{ fontSize:13, fontWeight:600, color:'#0d3b5e', flex:1 }}>{inf.evento_nombre}</span>
                          <span style={{ fontSize:11, padding:'2px 9px', borderRadius:999, fontWeight:500, background:estadoColor+'22', color:estadoColor }}>
                            {inf.estado === 'generado' ? '✓ Generado' : 'En borrador'}
                          </span>
                        </div>
                        <div style={{ fontSize:12, color:'#555', display:'flex', alignItems:'center', gap:8 }}>
                          <span>{incluidos} ítem(s) incluido(s)</span>
                          {inf.estado === 'generado' && (
                            <button onClick={()=>abrirPdf(generateInformePdfHTML(inf))} style={{ marginLeft:'auto', fontSize:11, padding:'3px 9px', borderRadius:6, border:'1px solid #ddd', background:'#fff', cursor:'pointer', color:'#0d3b5e' }}>
                              📄 PDF
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                }
              </Section>
              {briefId && (
              <Section icon="🎯" title="Implementaciones" count={implementaciones.length}>
                {implementaciones.length === 0
                  ? <EmptyMsg msg="Sin implementaciones vinculadas"/>
                  : implementaciones.map(i => {
                    const days = (() => {
                      if (!i.fecha_evento) return null;
                      const t = new Date(); t.setHours(0,0,0,0);
                      const [y,m,d] = i.fecha_evento.split('-').map(Number);
                      return Math.ceil((new Date(y,m-1,d) - t) / 86400000);
                    })();
                    return (
                      <div key={i.id} style={{ background:'#f5f3ff', border:'1px solid #ede9fe', borderRadius:9, padding:'10px 12px', marginBottom:8 }}>
                        <div style={{ fontSize:13, fontWeight:600, color:'#5b21b6', marginBottom:4 }}>🎯 {i.nombre}</div>
                        <div style={{ fontSize:12, color:'#555', display:'flex', gap:10, flexWrap:'wrap' }}>
                          {i.ciudad && <span>📍 {i.ciudad}</span>}
                          {i.fecha_montaje && <span>🔧 Montaje: {fmtDate(i.fecha_montaje)}</span>}
                          <span>📅 Evento: {fmtDate(i.fecha_evento)}</span>
                          {days !== null && (
                            <span style={{ fontWeight:600, color: days < 0 ? '#991b1b' : days <= 7 ? '#5b21b6' : '#555' }}>
                              {days < 0 ? `Finalizado hace ${Math.abs(days)}d` : days === 0 ? '¡Hoy!' : `En ${days}d`}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                }
              </Section>
              )}

              {/* Proformas */}
              {proformas.length > 0 && (
                <Section icon="📋" title="Proformas" count={proformas.length}>
                  {proformas.map(pf => {
                    const totalOpciones = (pf.opciones||[]).length;
                    const ESTADO_COLORS = {borrador:'#888',enviada:'#0d3b5e',aprobada:'#2e8b4e',cancelada:'#dc2626'};
                    const color = ESTADO_COLORS[pf.estado]||'#888';
                    return (
                      <div key={pf.id} style={{padding:'8px 10px',borderRadius:8,border:'1px solid #e8e8e8',marginBottom:6,borderLeft:`3px solid ${color}`}}>
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start'}}>
                          <div>
                            <div style={{fontSize:13,fontWeight:600,color:'#0d3b5e'}}>{pf.nombre}</div>
                            {pf.nomenclatura&&<div style={{fontSize:10,color:'#aaa',fontFamily:'monospace'}}>{pf.nomenclatura}</div>}
                            <div style={{fontSize:11,color:'#888',marginTop:2}}>{totalOpciones} opción(es)</div>
                          </div>
                          <span style={{fontSize:11,padding:'2px 8px',borderRadius:999,background:color+'22',color,fontWeight:600}}>{pf.estado}</span>
                        </div>
                        <button onClick={()=>abrirPdf(buildProformaPdfHtml(pf))} style={{ marginTop:6, fontSize:11, padding:'3px 9px', borderRadius:6, border:'1px solid #ddd', background:'#fff', cursor:'pointer', color:'#0d3b5e' }}>
                          📄 PDF cliente
                        </button>
                      </div>
                    );
                  })}
                </Section>
              )}

              {/* Solicitudes */}
              {solicitudes.length > 0 && (
                <Section icon="📤" title="Solicitudes de valores" count={solicitudes.length}>
                  {(() => {
                    const ESTADOS = {borrador:{color:'#888',label:'Borrador'},enviada:{color:'#1e40af',label:'Enviada'},pagado:{color:'#166534',label:'Pagado'},rechazada:{color:'#991b1b',label:'Rechazada'}};
                    // Agrupar por presupuesto
                    const grupos = {};
                    solicitudes.forEach(s=>{
                      const key=s.presupuesto_id||'sin';
                      if(!grupos[key])grupos[key]={nombre:s.presupuesto_nombre||'Sin presupuesto',sols:[]};
                      grupos[key].sols.push(s);
                    });
                    return Object.entries(grupos).map(([pptoId,g])=>(
                      <div key={pptoId} style={{marginBottom:10}}>
                        <div style={{fontSize:12,fontWeight:700,color:'#0d3b5e',marginBottom:4,paddingBottom:4,borderBottom:'1px solid #f0f0f0'}}>{g.nombre}</div>
                        {g.sols.map(s=>{
                          const e=ESTADOS[s.estado]||ESTADOS.borrador;
                          const total=(s.items||[]).reduce((a,it)=>a+Number(it.valor_solicitado||0),0);
                          return(
                            <div key={s.id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 8px',borderRadius:6,background:'#f8fafc',marginBottom:4,borderLeft:`3px solid ${e.color}`}}>
                              <div>
                                <span style={{fontSize:11,padding:'1px 7px',borderRadius:999,background:e.color+'22',color:e.color,fontWeight:600,marginRight:6}}>{e.label}</span>
                                {s.tiene_exceso&&<span style={{fontSize:12}} title="Supera presupuesto">⚠️</span>}
                                <span style={{fontSize:11,color:'#888'}}>{new Date(s.created_at).toLocaleDateString('es-EC')}</span>
                                {s.created_by_nombre&&<span style={{fontSize:11,color:'#888'}}> · {s.created_by_nombre}</span>}
                              </div>
                              <span style={{fontSize:13,fontWeight:700,color:'#0d3b5e'}}>${(total).toLocaleString('en-US',{minimumFractionDigits:2})}</span>
                            </div>
                          );
                        })}
                      </div>
                    ));
                  })()}
                </Section>
              )}
              {cambiosBrief.length > 0 && (
                <Section icon="📝" title="Historial de cambios" count={cambiosBrief.length}>
                  <div style={{ position:'relative', paddingLeft:16 }}>
                    <div style={{ position:'absolute', left:6, top:0, bottom:0, width:2, background:'#e8e8e8', borderRadius:2 }}/>
                    {cambiosBrief.map((c, i) => (
                      <div key={c.id} style={{ position:'relative', marginBottom:12, paddingLeft:12 }}>
                        <div style={{ position:'absolute', left:-10, top:4, width:10, height:10, borderRadius:'50%', background:'#c8264a', border:'2px solid #fff' }}/>
                        <div style={{ fontSize:11, color:'#888', marginBottom:3 }}>
                          {fmtDate(c.created_at?.slice(0,10))} · {c.created_by}
                        </div>
                        <div style={{ fontSize:12, color:'#555' }}>
                          <span style={{ background:'#e8f5ee', color:'#2e8b4e', padding:'1px 6px', borderRadius:4, fontSize:11 }}>{c.estado_anterior}</span>
                          {' → '}
                          <span style={{ background:'#fde8ec', color:'#c8264a', padding:'1px 6px', borderRadius:4, fontSize:11 }}>{c.estado_nuevo}</span>
                        </div>
                        {c.notas_cambio && (
                          <div style={{ marginTop:5, background:'#fdf8ee', border:'1px solid #e8d8a0', borderRadius:6, padding:'7px 10px', fontSize:12, color:'#7a5500', lineHeight:1.5 }}>
                            {c.notas_cambio}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {/* Versiones de presupuestos — las guardadas con "Nueva versión" (en cualquier estado) */}
              {versiones.length > 0 && (
                <Section icon="🗂️" title="Versiones guardadas" count={versiones.length}>
                  <div style={{ position:'relative', paddingLeft:16 }}>
                    <div style={{ position:'absolute', left:6, top:0, bottom:0, width:2, background:'#e8e8e8', borderRadius:2 }}/>
                    {versiones.map((v, i) => {
                      const ppto = presupuestos.find(p => p.id === v.presupuesto_id);
                      return (
                        <div key={v.id} style={{ position:'relative', marginBottom:12, paddingLeft:12 }}>
                          <div style={{ position:'absolute', left:-10, top:4, width:10, height:10, borderRadius:'50%', background:'#0d3b5e', border:'2px solid #fff' }}/>
                          <div style={{ fontSize:11, color:'#888', marginBottom:3 }}>
                            v{v.version_num} · {fmtDate(v.created_at?.slice(0,10))} · {ESTADOS_PPTO_LABELS[v.estado] || v.estado} · {v.created_by}
                          </div>
                          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                            <span style={{ fontSize:12, color:'#555' }}>{ppto?.nomenclatura || 'Presupuesto'}</span>
                            {v.pdf_url && (
                              <button onClick={async()=>{
                                try {
                                  const res = await fetch(v.pdf_url);
                                  const html = await res.text();
                                  const w = window.open('','_blank');
                                  w.document.write(html);
                                  w.document.close();
                                } catch(e) {
                                  window.open(v.pdf_url,'_blank');
                                }
                              }} style={{fontSize:11,color:'#c8264a',fontWeight:500,background:'none',border:'none',cursor:'pointer',padding:0,fontFamily:'inherit'}}>
                                📄 Ver PDF →
                              </button>
                            )}
                            {v.pdf_financiero_path && userRole === 'admin' && (
                              <button onClick={async()=>{
                                try {
                                  const { data, error } = await supabase.storage.from('versiones-pdf-financiero').createSignedUrl(v.pdf_financiero_path, 120);
                                  if (error || !data?.signedUrl) { alert('No se pudo abrir el PDF financiero: ' + (error?.message||'')); return; }
                                  const res = await fetch(data.signedUrl);
                                  const html = await res.text();
                                  const w = window.open('','_blank');
                                  w.document.write(html);
                                  w.document.close();
                                } catch(e) {
                                  alert('No se pudo abrir el PDF financiero: ' + e.message);
                                }
                              }} style={{fontSize:11,color:'#0d3b5e',fontWeight:500,background:'none',border:'none',cursor:'pointer',padding:0,fontFamily:'inherit'}}>
                                💰 Ver PDF financiero (admin) →
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Section>
              )}
              {/* Historial automático (copias de seguridad con costos) — solo admin y financiero */}
              {puedeHistorial && historial.length > 0 && (
                <Section icon="🛟" title="Historial automático (copias de seguridad)" count={historial.length}>
                  <div style={{ fontSize:11, color:'#8aa0b8', marginBottom:8 }}>Se guarda sola una copia antes de cada cambio de estado o edición de ítems. Solo la ven admin y financiero.</div>
                  {historial.map(h => (
                    <div key={h.id} style={{ background:'#f8fafc', border:'1px solid #eee', borderRadius:8, padding:'8px 10px', marginBottom:6 }}>
                      <div style={{ fontSize:12, color:'#013551', fontWeight:600 }}>{new Date(h.creado_en).toLocaleString('es-EC')}</div>
                      <div style={{ fontSize:11, color:'#555', marginTop:2 }}>{h.motivo}{h.cambiado_por ? ' · ' + h.cambiado_por : ''}</div>
                      <div style={{ display:'flex', gap:8, marginTop:6 }}>
                        <button onClick={() => verCostosCopia(h)} style={{ fontSize:11, padding:'3px 9px', borderRadius:6, border:'1px solid #ddd', background:'#fff', cursor:'pointer', color:'#013551' }}>💰 Ver costos</button>
                        <button onClick={() => restaurarCopia(h)} style={{ fontSize:11, padding:'3px 9px', borderRadius:6, border:'1px solid #C3114D55', background:'#fff', cursor:'pointer', color:'#C3114D' }}>↩ Restaurar</button>
                      </div>
                    </div>
                  ))}
                </Section>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding:'12px 20px', borderTop:'1px solid #eee', display:'flex', justifyContent:'flex-end', flexShrink:0 }}>
          <button onClick={onClose} style={{ padding:'8px 20px', background:'#f0f4f8', border:'1px solid #dde6ef', borderRadius:8, fontSize:13, cursor:'pointer', color:'#0d3b5e', fontFamily:'inherit', fontWeight:500 }}>
            Cerrar
          </button>
        </div>
      </div>
    </>
  );
}
