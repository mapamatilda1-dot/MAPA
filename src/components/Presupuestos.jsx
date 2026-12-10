import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { S, Badge, Toast } from '../styles.jsx';
import { calcPpto, fmt, fmtPct } from '../calc';
import {
  ESTADOS_PPTO, ESTADOS_PPTO_LABELS, ESTADOS_PPTO_COLORS,
  canChangeEstadoPpto, canEditPpto, canMarkEjecutado, canViewPresupuestos,
  canDownloadPdfFinanciero, canDownloadExcel, canDownloadPdfCliente,
} from '../roles';
import EditorPpto from './EditorPpto';
import InformeEditor from './InformeEditor';
import { generatePdfClienteHTML, generatePdfFinancieroHTML } from './PdfCliente';
import ExpedientePanel from './ExpedientePanel';

// Colores por estado (marca Matilda). Si hay un estado nuevo, usa su color de roles.js.
const ESTADO_UI = {
  borrador:           { fg:'#4a5a6b', bg:'#eceff3' },
  enviado_cliente:    { fg:'#013551', bg:'#dfe9f3' },
  aprobado:           { fg:'#1b6b3a', bg:'#dcf1e4' },
  pendiente_facturar: { fg:'#8a4b0a', bg:'#fde3bf' },
  facturado:          { fg:'#0b6a66', bg:'#d8f0ef' },
  cancelado:          { fg:'#9b0f3f', bg:'#fbd9e4' },
};
const estadoUI = (e, fallback) => ESTADO_UI[e] || { fg: fallback || '#4a5a6b', bg: (fallback || '#4a5a6b') + '22' };

function GrupoCliente({ cliente, pptos, PptoCard }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ marginBottom:12, border:'1px solid #eadfe5', borderRadius:10, overflow:'hidden', background:'#fff' }}>
      <div onClick={()=>setOpen(v=>!v)} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 16px', background:'#013551', color:'#fff', cursor:'pointer', userSelect:'none' }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <span style={{ fontSize:11, color:'#F39524' }}>{open ? '▼' : '▶'}</span>
          <span style={{ fontSize:14, fontWeight:500, letterSpacing:'.03em' }}>{cliente}</span>
        </div>
        <span style={{ fontSize:11, fontWeight:500, background:'#F39524', color:'#013551', padding:'2px 10px', borderRadius:999 }}>{pptos.length} presupuesto{pptos.length!==1?'s':''}</span>
      </div>
      {open && (
        <div style={{ display:'flex', flexDirection:'column', background:'#fff' }}>
          {pptos.map(p => <PptoCard key={p.id} p={p}/>)}
        </div>
      )}
    </div>
  );
}

export default function Presupuestos({ userRole, userEmail, logoUrl, onNavigate, abrirId, onAbierto }) {
  const [pptos, setPptos]         = useState([]);
  const [categorias, setCats]     = useState([]);
  const [clientes, setClis]       = useState([]);
  const [ejecutivos, setEjecs]    = useState([]);
  const [productores, setProds]   = useState([]);
  const [briefs, setBriefs]       = useState([]);
  const [cfg, setCfg]             = useState({ oh_pct:15, bco_pct:5.5, fee_agencia:0, rebate_pct:2 });
  const [editing, setEditing]     = useState(null);
  const [search, setSearch]       = useState('');
  const [filtroEstado, setFiltro] = useState('todos');
  const [filtroAnio, setFiltroAnio] = useState(String(new Date().getFullYear()));
  const [toast, setToast]         = useState('');
  const [popupPpto, setPopupPpto] = useState(null);
  const [showInformePopup, setShowInformePopup] = useState(false);
  const [expedienteId, setExpedienteId] = useState(null);
  const [expedientePptoId, setExpedientePptoId] = useState(null);
  const [vincularPpto, setVincularPpto] = useState(null);
  const [solicitudPptoId, setSolicitudPptoId] = useState(null);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [exportPeriod, setExportPeriod] = useState({ type:'mes', mes:new Date().getMonth()+1, anio:new Date().getFullYear(), cliente:'todos', estado:'todos' });
  // Filtro por usuario — Producción ve solo los suyos por defecto, Admin ve todos
  const [soloMios, setSoloMios]   = useState(userRole === 'produccion');
  const [loading, setLoading]     = useState(false);
  const [loadError, setLoadError]  = useState('');

  // La lista se recarga al cambiar "mis presupuestos" o el año. Las tablas de referencia
  // (categorías, clientes, config…) se cargan UNA vez: antes se volvían a pedir tras cada cambio.
  useEffect(() => { fetchPptos(); }, [soloMios, filtroAnio]);
  useEffect(() => { cargarReferencias(); }, []);
  // Desde el buscador global: abre ese presupuesto directamente (sin importar el año de la lista)
  useEffect(() => {
    if (!abrirId) return;
    supabase.from('presupuestos').select('*').eq('id', abrirId).single().then(r => {
      if (r.data) setPopupPpto(r.data); else showToast('No se encontró ese presupuesto');
      if (onAbierto) onAbierto();
    });
  }, [abrirId]);

  // Contratos activos (solo admin/financiero) para asignar el presupuesto a un contrato
  const [contratosLista, setContratosLista] = useState([]);
  useEffect(() => {
    if (!['admin','financiero'].includes(userRole)) return;
    supabase.from('contratos').select('id,nombre').eq('estado','activo').order('nombre')
      .then(({ data }) => setContratosLista(data || []));
  }, [userRole]);
  async function asignarContrato(ppto, contrato_id) {
    const val = contrato_id || null;
    const { error } = await supabase.from('presupuestos').update({ contrato_id: val }).eq('id', ppto.id);
    if (error) { showToast('Error: ' + error.message); return; }
    setPopupPpto(prev => prev ? { ...prev, contrato_id: val } : prev);
    showToast(val ? '📑 Presupuesto asignado al contrato' : 'Presupuesto sin contrato');
    fetchAll();
  }

  // Presupuestos: solo el año elegido (si no es "todos los años") — mucho menos datos por carga
  async function fetchPptos() {
    setLoading(true);
    let query = supabase.from('presupuestos').select('*').order('created_at', { ascending: false });
    if (filtroAnio !== 'todos') {
      const y = parseInt(filtroAnio, 10);
      if (y) query = query.or(
        `and(fecha_evento.gte.${y}-01-01,fecha_evento.lte.${y}-12-31),` +
        `and(created_at.gte.${y}-01-01,created_at.lt.${y + 1}-01-01),` +
        `nomenclatura.ilike.%-${String(y).slice(2)}`
      );
    }
    if (soloMios) {
      // Buscar nombre del productor asociado al email del usuario
      const {data: prod} = await supabase.from('productores').select('nombre').eq('email', userEmail).single();
      const nombreUsuario = prod?.nombre || '';
      if (nombreUsuario) {
        // Mis presupuestos = los que creé O los que me asignaron por nombre o email
        query = query.or(
          'created_by.eq.' + userEmail +
          ',productor_email.eq.' + userEmail +
          ',productor_nombre.ilike.%' + nombreUsuario + '%'
        );
      } else {
        // Sin nombre en productores, filtrar solo por email
        query = query.or('created_by.eq.' + userEmail + ',productor_email.eq.' + userEmail);
      }
    }
    setLoadError('');
    try {
      const r = await query;
      if (r.error) setLoadError('No se pudieron cargar los presupuestos: ' + r.error.message);
      else if (r.data) setPptos(r.data);
    } catch (e) {
      setLoadError('Error de conexión: ' + (e?.message || e));
    } finally {
      setLoading(false);
    }
  }

  // Tablas de referencia: cada una actualiza su estado apenas responde, sin bloquear la lista
  async function cargarReferencias() {
    await Promise.allSettled([
      supabase.from('categorias').select('*').order('nombre').then(r => { if (r.data) setCats(r.data); }),
      supabase.from('clientes').select('*').order('nombre').then(r => { if (r.data) setClis(r.data); }),
      supabase.from('config').select('*').single().then(r => { if (r.data) setCfg(r.data); }),
      supabase.from('ejecutivos').select('*').order('nombre').then(r => { if (r.data) setEjecs(r.data); }),
      supabase.from('productores').select('*').order('nombre').then(r => { if (r.data) setProds(r.data); }),
      supabase.from('briefs').select('id, nombre, cliente_nombre, fecha_entrega, fecha_evento, dias_evento, lugar, ciudad, pax, ejecutivo_nombre, ejecutivo_email').order('nombre').then(r => { if (r.data) setBriefs(r.data); })
    ]);
  }

  // fetchAll = solo la lista (lo usan los cambios de estado, borrados, etc.)
  const fetchAll = fetchPptos;

  function showToast(m) { setToast(m); setTimeout(() => setToast(''), 3000); }

  async function changeEstado(id, estado, estadoActual) {
    if (!canChangeEstadoPpto(userRole, estado)) { showToast('⚠️ Sin permiso para este estado'); return; }
    if (!canEditPpto(userRole, estadoActual))   { showToast('⚠️ Presupuesto bloqueado'); return; }
    await supabase.from('presupuestos').update({ estado }).eq('id', id);
    fetchAll();
  }

  async function markEjecutado(ppto) {
    if (!canMarkEjecutado(userRole)) { showToast('Sin permiso'); return; }
    const ejecutado = !ppto.ejecutado;
    await supabase.from('presupuestos').update({ ejecutado }).eq('id', ppto.id);
    if (ejecutado) showToast('✅ Marcado como ejecutado');
    fetchAll();
  }

  // Presupuesto oculto (confidencial): solo el admin lo activa. La base de datos lo hace cumplir.
  async function toggleOculto(ppto) {
    if (userRole !== 'admin') { showToast('Solo el admin puede ocultar presupuestos'); return; }
    const oculto = !ppto.oculto;
    const { error } = await supabase.from('presupuestos').update({ oculto }).eq('id', ppto.id);
    if (error) { showToast('Error: ' + error.message); return; }
    setPopupPpto(prev => prev ? { ...prev, oculto } : prev);
    showToast(oculto ? '🔒 Presupuesto oculto: solo admin, financiero y su creador/productor lo ven' : '🔓 Presupuesto visible para todos');
    fetchAll();
  }

  async function duplicatePpto(ppto) {
    if (!window.confirm(`¿Duplicar "${ppto.nombre || ppto.cliente}"?`)) return;
    if (ppto.oculto && userRole !== 'admin') window.alert('Aviso: el duplicado de un presupuesto oculto queda VISIBLE para todos. Pide al admin que lo oculte.');

    // Mantener todos los ítems con sus costos intactos
    // Solo resetear campos de trazabilidad de ejecución
    const items = (ppto.items || []).map(it => {
      if (it._type === 'subcat') return { ...it, id: crypto.randomUUID() };
      return {
        ...it,
        id:              crypto.randomUUID(),
        costo_real_unit: null,
        bco_real_pct:    null,
        costo_aprobado:  false,
        num_factura_prov: '',
        foto_referencia: null,
        // costo_unit se mantiene igual al original
        // Proveedores: se mantienen razón social y costo (el estimado sigue
        // valiendo), pero la factura queda vacía — es un presupuesto nuevo,
        // no debería arrastrar el número de factura del original.
        proveedores: Array.isArray(it.proveedores)
          ? it.proveedores.map(pr => ({ ...pr, id: crypto.randomUUID(), factura: '' }))
          : it.proveedores,
      };
    });

    const { error } = await supabase.from('presupuestos').insert({
      ...ppto,
      id:           undefined,
      // La nomenclatura (identificador/nombre de archivo central) queda
      // vacía a propósito — como el "Nombre del presupuesto" también se
      // limpia acá abajo, no tiene sentido que arrastre el nombre del
      // presupuesto anterior. Se genera de nuevo, ya con el nombre correcto,
      // la primera vez que se guarde este duplicado (ver EditorPpto.jsx).
      nomenclatura: '',
      nombre:       '',          // título vacío — es un nuevo presupuesto
      fecha_evento: null,        // fecha limpia
      brief_id:     null,        // proyecto vinculado limpio
      estado:       'borrador',
      contrato_id:  null,        // el duplicado no cuenta en ningún contrato hasta asignarlo
      ejecutado:    false,
      created_at:   undefined,
      updated_at:   undefined,
      items,
    });
    if (error) { showToast('Error: ' + error.message); return; }
    showToast('Presupuesto duplicado ✓ — editá el nombre y la fecha');
    fetchAll();
  }

  async function deletePpto(id) {
    if (!window.confirm('¿Eliminar presupuesto?')) return;
    await supabase.from('presupuestos').delete().eq('id', id);
    fetchAll(); showToast('Eliminado');
  }

  // Selección masiva
  function toggleSelect(id) { setSelectedIds(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; }); }
  function selectAll(list)  { setSelectedIds(new Set(list.map(p => p.id))); }
  function clearSelect()    { setSelectedIds(new Set()); }

  async function deleteSelected() {
    if (!selectedIds.size) return;
    if (!window.confirm(`¿Eliminar ${selectedIds.size} presupuesto(s)?`)) return;
    await Promise.all([...selectedIds].map(id => supabase.from('presupuestos').delete().eq('id', id)));
    clearSelect(); fetchAll(); showToast(`${selectedIds.size} eliminados`);
  }
  async function duplicateSelected() {
    const list = pptos.filter(p => selectedIds.has(p.id));
    for (const p of list) await duplicatePpto(p);
    clearSelect();
  }

  async function mergeSelected() {
    const list = pptos.filter(p => selectedIds.has(p.id));
    if (list.length < 2) { showToast('Seleccioná al menos 2 presupuestos para unir'); return; }
    if (!window.confirm(`¿Unir ${list.length} presupuestos en uno solo? Se crea un presupuesto NUEVO con todos los ítems (uno abajo del otro, mismas subcategorías, costos y precios) — los originales no se tocan ni se borran.`)) return;

    // Concatenar los items de cada presupuesto, uno abajo del otro, en el
    // mismo orden en que aparecen en la lista. Se respetan las subcategorías
    // tal cual estaban en cada uno. Se generan IDs nuevos para evitar
    // choques entre ítems que venían de presupuestos distintos.
    const itemsUnidos = list.flatMap(p => (p.items || []).map(it => ({ ...it, id: crypto.randomUUID() })));

    const clientesUnicos = [...new Set(list.map(p => p.cliente).filter(Boolean))];
    const primero = list[0];

    const { error } = await supabase.from('presupuestos').insert({
      nombre:       list.map(p => p.nombre || p.nomenclatura || 'Sin nombre').join(' + '),
      cliente:      clientesUnicos.length === 1 ? clientesUnicos[0] : primero.cliente,
      cliente_id:   clientesUnicos.length === 1 ? primero.cliente_id : null,
      nomenclatura: '', // se genera solo al guardar, con nombre/número propios
      fecha_evento: primero.fecha_evento || null,
      ciudad:       primero.ciudad || '',
      lugar:        primero.lugar || '',
      dias_evento:  primero.dias_evento || 1,
      personas:     list.reduce((a, p) => a + (p.personas || 0), 0) || null,
      oh_pct:       primero.oh_pct,
      bco_pct:      primero.bco_pct,
      fee_agencia:  primero.fee_agencia,
      apply_rebate: primero.apply_rebate,
      rebate_pct:   primero.rebate_pct,
      estado:       'borrador',
      ejecutado:    false,
      brief_id:     null,
      items: itemsUnidos,
    });
    if (error) { showToast('Error: ' + error.message); return; }
    clearSelect(); fetchAll();
    showToast(`✓ Presupuesto unido creado con ${itemsUnidos.length} ítems — revisá el nombre y guardalo`);
  }

  // Año/mes "efectivos" de un presupuesto: usa fecha_evento si existe,
  // si no cae a created_at, y si tampoco hay, intenta sacarlo de la
  // nomenclatura (ej: "...-JUL-26"). Misma lógica que ya usa el filtro
  // de la lista de abajo, para que la exportación nunca quede vacía
  // por presupuestos sin fecha_evento cargada.
  function anioEfectivo(p) {
    const fuente = p.fecha_evento || p.created_at || '';
    if (fuente) {
      const y = parseInt(fuente.slice(0, 4), 10);
      if (!isNaN(y)) return y;
    }
    const m = (p.nomenclatura || '').match(/-(\d{2})$/);
    if (m) return 2000 + parseInt(m[1], 10);
    return null;
  }
  function mesEfectivo(p) {
    const fuente = p.fecha_evento || p.created_at || '';
    if (fuente) {
      const mm = parseInt(fuente.slice(5, 7), 10);
      if (!isNaN(mm)) return mm;
    }
    const MESES_COD = ['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEPT','OCT','NOV','DIC'];
    const m = (p.nomenclatura || '').match(/-([A-ZÁÉÍÓÚ]{3,4})-\d{2}$/);
    if (m) { const idx = MESES_COD.indexOf(m[1]); if (idx >= 0) return idx + 1; }
    return null;
  }

  async function exportExcel() {
    let base = pptos;
    if (filtroAnio !== 'todos' && String(exportPeriod.anio) !== filtroAnio) {
      const y = exportPeriod.anio;
      const { data, error } = await supabase.from('presupuestos').select('*').or(
        `and(fecha_evento.gte.${y}-01-01,fecha_evento.lte.${y}-12-31),` +
        `and(created_at.gte.${y}-01-01,created_at.lt.${y + 1}-01-01),` +
        `nomenclatura.ilike.%-${String(y).slice(2)}`
      );
      if (error) { showToast('Error al cargar ' + y + ': ' + error.message); return; }
      base = data || [];
    }
    const filtrados = base.filter(p => {
      const y = anioEfectivo(p);
      if (y === null) return false;
      if (exportPeriod.cliente !== 'todos' && p.cliente !== exportPeriod.cliente) return false;
      if (exportPeriod.estado !== 'todos' && p.estado !== exportPeriod.estado) return false;
      if (exportPeriod.type === 'anio') return y === exportPeriod.anio;
      const m = mesEfectivo(p);
      return y === exportPeriod.anio && m === exportPeriod.mes;
    });
    const periodoTxt = exportPeriod.type === 'anio' ? `${exportPeriod.anio}` : `${exportPeriod.mes}/${exportPeriod.anio}`;
    const clienteTxt = exportPeriod.cliente !== 'todos' ? ` — Cliente: ${exportPeriod.cliente}` : '';
    const estadoTxt = exportPeriod.estado !== 'todos' ? ` — Estado: ${ESTADOS_PPTO_LABELS[exportPeriod.estado]||exportPeriod.estado}` : '';
    const rows = [
      ['INFORME MATILDA EVENT DESIGNERS'],
      [`Período: ${periodoTxt}${clienteTxt}${estadoTxt}`], [''],
      ['Código','Cliente','Evento','Fecha evento','Estado','Ejecutado','PAX','Subtotal Precio','Fee','Subtotal s/IVA','IVA 15%','Total c/IVA','Subtotal Costo','Margen','% Margen'],
      ...filtrados.map(p => { const t = calcPpto(p); return [p.nomenclatura, p.cliente, p.nombre, p.fecha_evento, ESTADOS_PPTO_LABELS[p.estado]||p.estado, p.ejecutado?'Sí':'No', p.personas, t.subtotalPrecio, t.feeAgencia, t.totalSinIva, t.iva15, t.totalConIva, t.subtotalCosto, t.margenTotal, t.margenPct.toFixed(1)+'%']; }),
      [''], ['TOTALES','','','','','','', filtrados.reduce((a,p)=>a+calcPpto(p).subtotalPrecio,0),'', filtrados.reduce((a,p)=>a+calcPpto(p).totalSinIva,0),'', filtrados.reduce((a,p)=>a+calcPpto(p).totalConIva,0), filtrados.reduce((a,p)=>a+calcPpto(p).subtotalCosto,0), filtrados.reduce((a,p)=>a+calcPpto(p).margenTotal,0),''],
    ];
    const csv = rows.map(r => r.map(c => { const s = String(c ?? '').replace(/"/g, '""'); return s.includes(',') ? `"${s}"` : s; }).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    const clienteSlug = exportPeriod.cliente !== 'todos' ? '_' + exportPeriod.cliente.replace(/[^a-zA-Z0-9]/g,'_') : '';
    const estadoSlug = exportPeriod.estado !== 'todos' ? '_' + exportPeriod.estado : '';
    a.href = url; a.download = `informe_matilda_${exportPeriod.anio}${exportPeriod.type === 'mes' ? '_' + String(exportPeriod.mes).padStart(2,'0') : ''}${clienteSlug}${estadoSlug}.csv`;
    a.click(); URL.revokeObjectURL(url);
  }

  const filtered = pptos.filter(p => {
    const q = search.toLowerCase();
    const ms = !q || (p.nombre||'').toLowerCase().includes(q) || (p.cliente||'').toLowerCase().includes(q) || (p.nomenclatura||'').toLowerCase().includes(q);
    const me = filtroEstado === 'todos' || p.estado === filtroEstado;
    const ma = filtroAnio === 'todos' || (p.fecha_evento||p.created_at||'').startsWith(filtroAnio) || (p.nomenclatura||'').includes(filtroAnio.slice(2));
    return ms && me && ma;
  });

  const anioActual = new Date().getFullYear();

  // Si está editando, mostrar editor
  if (editing !== null) {
    return (
      <EditorPpto
        ppto={editing === 'new' ? null : editing}
        cfg={cfg} categorias={categorias} clientes={clientes}
        ejecutivos={ejecutivos} productores={productores} logoUrl={logoUrl} userRole={userRole}
        briefs={briefs.map(b => ({ ...b, _usado: pptos.some(p => p.brief_id === b.id && p.id !== (editing?.id)) }))}
        onSave={() => { setEditing(null); fetchPptos(); cargarReferencias(); showToast('Presupuesto guardado ✓'); }}
        onCancel={() => setEditing(null)}
      />
    );
  }

  function PptoCard({ p }) {
    const t = calcPpto(p);
    const sel = selectedIds.has(p.id);
    const ui = estadoUI(p.estado, ESTADOS_PPTO_COLORS[p.estado]);
    const franja = t.hasWarning ? '#C3114D' : p.estado === 'pendiente_facturar' ? '#F39524' : ui.fg;
    return (
      <div style={{ borderLeft:`5px solid ${franja}`, borderBottom:'1px solid #f1e8ed', padding:'11px 14px', background: sel ? '#eefafa' : p.estado === 'pendiente_facturar' ? '#fffaf2' : '#fff', cursor:'pointer' }}>
        <div style={{ display:'flex', alignItems:'center', gap:12 }}>
          <input type="checkbox" checked={sel} onChange={e => { e.stopPropagation(); toggleSelect(p.id); }} onClick={e => e.stopPropagation()} style={{ width:18, height:18, cursor:'pointer', accentColor:'#C3114D', flexShrink:0 }}/>
          <div style={{ flex:1, minWidth:0 }} onClick={() => setPopupPpto(p)}>
            {p.nomenclatura && <div style={{ fontSize:11, color:'#C3114D', letterSpacing:'.04em', fontWeight:500, marginBottom:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{p.nomenclatura}</div>}
            <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:3, flexWrap:'wrap' }}>
              <span style={{ fontSize:15, fontWeight:500, color:'#013551' }}>{p.nombre || p.cliente}</span>
              {t.hasWarning && <span style={{ fontSize:11, color:'#fff', fontWeight:600, background:'#C3114D', padding:'2px 8px', borderRadius:999 }}>Costo mayor al precio</span>}
              {p.ejecutado && <span style={{ fontSize:11, background:'#dcf1e4', color:'#1b6b3a', padding:'2px 8px', borderRadius:999, fontWeight:500 }}>Ejecutado</span>}
              {p.oculto && <span title="Solo lo ven admin, financiero y su creador/productor" style={{ fontSize:11, background:'#013551', color:'#fff', padding:'2px 8px', borderRadius:999, fontWeight:500 }}>Oculto</span>}
            </div>
            <div style={{ fontSize:12, color:'#5b6b7d', display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
              {[p.cliente, p.fecha_evento, p.ciudad, `${(p.items||[]).filter(it=>!it._type).length} ítems`].filter(Boolean).map((x,i,arr) => (
                <span key={i}>{x}{i < arr.length-1 ? ' ·' : ''}</span>
              ))}
              {p.brief_id
                ? <span style={{ color:'#C3114D', cursor:'pointer', fontWeight:500 }} onClick={e=>{ e.stopPropagation(); setExpedienteId(p.brief_id); }}>· Ver expediente</span>
                : <span style={{ color:'#C3114D', cursor:'pointer', fontWeight:500 }} onClick={e=>{ e.stopPropagation(); setExpedientePptoId(p.id); }}>· Ver expediente</span>
              }
              {!p.brief_id && <span style={{ color:'#8a97a6', cursor:'pointer', fontSize:11 }} onClick={e=>{ e.stopPropagation(); setVincularPpto(p); }}>· Vincular proyecto</span>}
            </div>
          </div>
          <div style={{ textAlign:'right', whiteSpace:'nowrap' }} onClick={() => setPopupPpto(p)}>
            <span style={{ fontSize:11, padding:'3px 10px', borderRadius:999, background:ui.bg, color:ui.fg, fontWeight:500 }}>{ESTADOS_PPTO_LABELS[p.estado] || p.estado}</span>
            <div style={{ fontSize:16, fontWeight:500, color:'#013551', marginTop:4 }}>{fmt(t.totalSinIva)}</div>
            <div style={{ fontSize:11, color:'#8a97a6' }}>Margen {fmt(t.margenTotal)} ({fmtPct(t.margenPct)})</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Header resumen */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16, flexWrap:'wrap', gap:10 }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}><span style={{ width:6, height:26, borderRadius:3, background:'#F39524', display:'inline-block' }}/><h2 style={{ fontSize:21, fontWeight:500, color:'#013551', margin:0 }}>Presupuestos {anioActual}</h2></div>
        <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
          {/* Toggle mis presupuestos / todos */}
          <button
            onClick={() => setSoloMios(v => !v)}
            style={{
              padding:'7px 14px', borderRadius:8, fontSize:12, fontWeight:500,
              cursor:'pointer', fontFamily:'inherit', border:'1px solid',
              background: soloMios ? '#013551' : '#fff',
              color:      soloMios ? '#fff'    : '#013551',
              borderColor: '#013551',
            }}
          >
            {soloMios ? 'Mis presupuestos' : 'Todos'}
          </button>
          <select style={{ ...S.select, width:'auto' }} value={exportPeriod.type} onChange={e => setExportPeriod(p => ({...p, type:e.target.value}))}>
            <option value="mes">Por mes</option><option value="anio">Por año</option>
          </select>
          {exportPeriod.type === 'mes' && (
            <select style={{ ...S.select, width:'auto' }} value={exportPeriod.mes} onChange={e => setExportPeriod(p => ({...p, mes:parseInt(e.target.value)}))}>
              {[1,2,3,4,5,6,7,8,9,10,11,12].map(m => <option key={m} value={m}>{['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'][m-1]}</option>)}
            </select>
          )}
          <input type="number" style={{ ...S.input, width:80 }} value={exportPeriod.anio} onChange={e => setExportPeriod(p => ({...p, anio:parseInt(e.target.value)||anioActual}))}/>
          {canDownloadExcel(userRole) && (
            <select style={{ ...S.select, width:'auto', maxWidth:180 }} value={exportPeriod.cliente} onChange={e => setExportPeriod(p => ({...p, cliente:e.target.value}))}>
              <option value="todos">Todos los clientes</option>
              {clientes.map(c => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
            </select>
          )}
          {canDownloadExcel(userRole) && (
            <select style={{ ...S.select, width:'auto' }} value={exportPeriod.estado} onChange={e => setExportPeriod(p => ({...p, estado:e.target.value}))}>
              <option value="todos">Todos los estados</option>
              {ESTADOS_PPTO.map(e => <option key={e} value={e}>{ESTADOS_PPTO_LABELS[e]}</option>)}
            </select>
          )}
          {canDownloadExcel(userRole) && <button style={{ ...S.btnPrimary, background:'#fff', color:'#013551', border:'1.5px solid #013551' }} onClick={exportExcel}>Exportar</button>}
          <button style={{ ...S.btnPrimary, background:'#C3114D', border:'1px solid #C3114D' }} onClick={() => setEditing('new')}>+ Nuevo presupuesto</button>
        </div>
      </div>

      {/* Filtros */}
      <div style={{ display:'flex', gap:8, marginBottom:12, flexWrap:'wrap', alignItems:'center' }}>
        <input style={{ ...S.input, maxWidth:260 }} value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar…"/>
        <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
          <button onClick={() => setFiltro('todos')} style={{ ...S.btnSm, background:filtroEstado==='todos'?'#013551':'#eef1f5', color:filtroEstado==='todos'?'#fff':'#013551', border:'none', borderRadius:999, padding:'5px 13px', fontSize:12 }}>Todos</button>
          {ESTADOS_PPTO.map(e => (
            <button key={e} onClick={() => setFiltro(e)} style={{ ...S.btnSm, background:filtroEstado===e?estadoUI(e,ESTADOS_PPTO_COLORS[e]).fg:estadoUI(e,ESTADOS_PPTO_COLORS[e]).bg, color:filtroEstado===e?'#fff':estadoUI(e,ESTADOS_PPTO_COLORS[e]).fg, border:'none', borderRadius:999, padding:'5px 13px', fontSize:12 }}>
              {ESTADOS_PPTO_LABELS[e]}
            </button>
          ))}
          <div style={{width:1,height:20,background:'#dde6ef',margin:'0 4px'}}/>
          {['todos', String(new Date().getFullYear()), String(new Date().getFullYear()-1)].map(a=>(
            <button key={a} onClick={()=>setFiltroAnio(a)} style={{...S.btnSm,background:filtroAnio===a?'#C3114D':'#fdeef3',color:filtroAnio===a?'#fff':'#C3114D',border:'none',borderRadius:999,padding:'5px 13px',fontSize:12}}>
              {a==='todos'?'Todos los años':a}
            </button>
          ))}
        </div>
      </div>

      {/* Acciones masivas */}
      {selectedIds.size > 0 && (
        <div style={{ background:'#013551', borderRadius:8, padding:'10px 16px', marginBottom:12, display:'flex', alignItems:'center', gap:12, flexWrap:'wrap' }}>
          <span style={{ color:'#fff', fontWeight:700, fontSize:13 }}>{selectedIds.size} seleccionado(s)</span>
          <button style={{ ...S.btnSm, background:'#fff', color:'#013551' }} onClick={() => { if (selectedIds.size===1) { const p=pptos.find(x=>selectedIds.has(x.id)); if(p){setEditing(p);clearSelect();} } else showToast('Seleccioná solo 1 para editar'); }}>✏️ Editar</button>
          <button style={{ ...S.btnSm, background:'#F39524', color:'#fff', border:'none' }} onClick={duplicateSelected}>📋 Duplicar</button>
          {selectedIds.size >= 2 && <button style={{ ...S.btnSm, background:'#7c3aed', color:'#fff', border:'none' }} onClick={mergeSelected}>🔗 Unir</button>}
          {userRole === 'admin' && <button style={{ ...S.btnSm, background:'#C3114D', color:'#fff', border:'none' }} onClick={deleteSelected}>🗑 Eliminar</button>}
          <button style={{ ...S.btnSm, background:'none', color:'#8ab4d4', border:'1px solid #4a6a8a' }} onClick={clearSelect}>✕ Cancelar</button>
        </div>
      )}

      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8 }}>
        <input type="checkbox" checked={filtered.length > 0 && filtered.every(p => selectedIds.has(p.id))} onChange={e => e.target.checked ? selectAll(filtered) : clearSelect()} style={{ width:18, height:18, cursor:'pointer', accentColor:'#F39524' }}/>
        <span style={{ fontSize:12, color:'#5a7a9a' }}>Seleccionar todos ({filtered.length})</span>
      </div>

      {loadError && <div style={{ ...S.empty, color:'#C3114D', borderColor:'#C3114D' }}>⚠ {loadError} <button style={{ marginLeft:8 }} onClick={fetchAll}>Reintentar</button></div>}
      {filtered.length === 0 && !loadError && <div style={S.empty}>{loading ? 'Cargando presupuestos…' : (pptos.length === 0 ? 'Sin presupuestos aún.' : 'Sin resultados.')}</div>}

      {/* Agrupado por cliente */}
      {(()=>{
        const grupos = {};
        filtered.forEach(p => {
          const cli = p.cliente || '— Sin cliente —';
          if (!grupos[cli]) grupos[cli] = [];
          grupos[cli].push(p);
        });
        // Sort each group by most recent first
        Object.values(grupos).forEach(g => g.sort((a,b) => (b.updated_at||b.created_at||'').localeCompare(a.updated_at||a.created_at||'')));
        const clientesOrdenados = Object.keys(grupos).sort((a,b) => {
          // Get most recent presupuesto date for each client
          const latestA = grupos[a].reduce((max, p) => {
            const d = p.updated_at || p.created_at || '';
            return d > max ? d : max;
          }, '');
          const latestB = grupos[b].reduce((max, p) => {
            const d = p.updated_at || p.created_at || '';
            return d > max ? d : max;
          }, '');
          return latestB.localeCompare(latestA); // most recent first
        });
        return clientesOrdenados.map(cli => (
          <GrupoCliente key={cli} cliente={cli} pptos={grupos[cli]} PptoCard={PptoCard}/>
        ));
      })()}

      {/* Popup detalle */}
      {popupPpto && (
        <div style={{ position:'fixed', inset:0, background:'rgba(13,59,94,0.6)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
          <div style={{ background:'#fff', borderRadius:14, width:'100%', maxWidth:560, padding:24, boxShadow:'0 8px 40px rgba(13,59,94,0.25)' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:12 }}>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:10, color:'#8aa0b8', fontFamily:'monospace' }}>{popupPpto.nomenclatura}</div>
                <div style={{ fontSize:17, fontWeight:700, color:'#013551' }}>{popupPpto.nombre || popupPpto.cliente}</div>
                <div style={{ marginTop:6, display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
                  <Badge estado={popupPpto.estado}/>
                  {calcPpto(popupPpto).hasWarning && <span style={{ fontSize:12, color:'#fff', fontWeight:700, background:'#C3114D', padding:'2px 8px', borderRadius:4 }}>⚠️ COSTO &gt; PRECIO</span>}
                  {popupPpto.ejecutado && <span style={{ fontSize:11, background:'#edf7ed', color:'#2e8b4e', padding:'2px 8px', borderRadius:4, fontWeight:700 }}>✅ Ejecutado</span>}
                  {popupPpto.oculto && <span style={{ fontSize:11, background:'#1f2937', color:'#fff', padding:'2px 8px', borderRadius:4, fontWeight:700 }}>🔒 Oculto</span>}
                </div>
              </div>
              <button onClick={() => setPopupPpto(null)} style={{ background:'none', border:'none', fontSize:22, cursor:'pointer', color:'#8aa0b8' }}>✕</button>
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:14, fontSize:13 }}>
              {[['Cliente',popupPpto.cliente],['Fecha evento',popupPpto.fecha_evento],['Lugar',popupPpto.lugar],['PAX',popupPpto.personas?popupPpto.personas+' pax':''],['Subtotal s/IVA',fmt(calcPpto(popupPpto).totalSinIva)],['Margen',fmt(calcPpto(popupPpto).margenTotal)]].filter(([,v])=>v).map(([l,v]) => (
                <div key={l} style={{ background:'#f4f8fc', borderRadius:6, padding:'8px 12px' }}>
                  <div style={{ fontSize:10, color:'#F39524', fontWeight:700, letterSpacing:1, textTransform:'uppercase' }}>{l}</div>
                  <div style={{ fontSize:13, fontWeight:600, color:'#013551' }}>{v}</div>
                </div>
              ))}
            </div>
            <div style={{ marginBottom:10 }}>
              <div style={{ fontSize:10, color:'#F39524', fontWeight:700, letterSpacing:1, textTransform:'uppercase', marginBottom:4 }}>Estado</div>
              <select style={{ ...S.select, width:'100%', fontSize:15, fontWeight:700, padding:'10px 12px', color:estadoUI(popupPpto.estado, ESTADOS_PPTO_COLORS[popupPpto.estado]).fg, border:'2px solid '+estadoUI(popupPpto.estado, ESTADOS_PPTO_COLORS[popupPpto.estado]).fg }} value={popupPpto.estado}
                onChange={e => {
                  if (!canChangeEstadoPpto(userRole, e.target.value)) { showToast('⚠️ Sin permiso'); return; }
                  changeEstado(popupPpto.id, e.target.value, popupPpto.estado);
                  setPopupPpto(prev => ({ ...prev, estado: e.target.value }));
                }}>
                {ESTADOS_PPTO.map(e => <option key={e} value={e}>{ESTADOS_PPTO_LABELS[e]}</option>)}
              </select>
            </div>
            <div style={{ display:'flex', gap:6, marginBottom:14, alignItems:'center', flexWrap:'wrap' }}>
              {['admin','financiero'].includes(userRole) && contratosLista.length > 0 && (
                <select title="Contrato público al que descuenta este presupuesto" style={{ ...S.select, flex:'1 1 120px', minWidth:0, maxWidth:200, fontSize:11, padding:'5px 6px', color:'#5a7a9a' }}
                  value={popupPpto.contrato_id || ''} onChange={e => asignarContrato(popupPpto, e.target.value)}>
                  <option value="">Sin contrato</option>
                  {contratosLista.map(c => <option key={c.id} value={c.id}>📑 {c.nombre}</option>)}
                </select>
              )}
              {userRole === 'admin' && (
                <label title="Si está activo, solo lo ven admin, financiero y quien lo creó o tiene asignado" style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, cursor:'pointer', flexShrink:0, padding:'4px 8px', background:popupPpto.oculto?'#1f2937':'#f8fafc', color:popupPpto.oculto?'#fff':'inherit', borderRadius:6, border:'1px solid #dde6ef' }}>
                  <input type="checkbox" checked={!!popupPpto.oculto} onChange={() => toggleOculto(popupPpto)} style={{ cursor:'pointer' }}/>
                  🔒 Oculto
                </label>
              )}
              {canMarkEjecutado(userRole) && (
                <label style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, cursor:'pointer', flexShrink:0, padding:'4px 8px', background:popupPpto.ejecutado?'#edf7ed':'#f8fafc', borderRadius:6, border:'1px solid #dde6ef' }}>
                  <input type="checkbox" checked={!!popupPpto.ejecutado} onChange={() => { markEjecutado(popupPpto); setPopupPpto(prev => ({...prev, ejecutado:!prev.ejecutado})); }} style={{ cursor:'pointer' }}/>
                  Ejecutado
                </label>
              )}
            </div>
            <div style={{ display:'flex', gap:8, justifyContent:'center', flexWrap:'wrap' }}>
              {canDownloadPdfCliente(userRole) && <button style={S.btnPrimary} onClick={() => { const html=generatePdfClienteHTML(popupPpto,logoUrl); const w=window.open('','_blank'); w.document.write(html); w.document.close(); }}>📄 PDF cliente</button>}
              {canDownloadPdfFinanciero(userRole) && <button style={{ ...S.btnSecondary, color:'#C3114D', borderColor:'#C3114D44' }} onClick={() => {
                try {
                  const html=generatePdfFinancieroHTML(popupPpto,logoUrl);
                  const w=window.open('','_blank');
                  if(!w){alert('Permitá ventanas emergentes para ver el PDF');return;}
                  w.document.write(html);w.document.close();
                } catch(e){alert('Error PDF: '+e.message);}
              }}>📊 PDF financiero</button>}
              {['admin','produccion'].includes(userRole) && <button style={{ ...S.btnSecondary, color:'#013551' }} onClick={() => { const id=popupPpto.id; setPopupPpto(null); if(onNavigate) onNavigate('solicitudes', id); }}>📤 Nueva solicitud</button>}
              {popupPpto.estado==='aprobado' && <button style={{ ...S.btnSecondary, color:'#7c3aed', borderColor:'#7c3aed44' }} onClick={() => setShowInformePopup(true)}>📋 Informe</button>}
              <button style={S.btnSecondary} onClick={() => { setEditing(popupPpto); setPopupPpto(null); }}>✏️ Editar</button>
              <button style={S.btnSm} onClick={() => { duplicatePpto(popupPpto); setPopupPpto(null); }}>📋 Duplicar</button>
            </div>
          </div>
        </div>
      )}
      {showInformePopup && popupPpto && <InformeEditor presupuesto={popupPpto} onClose={()=>setShowInformePopup(false)}/>}

      <Toast msg={toast}/>

      {/* Modal vincular proyecto */}
      {vincularPpto && (
        <div onClick={()=>setVincularPpto(null)} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.45)', zIndex:200, display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}>
          <div onClick={e=>e.stopPropagation()} style={{ background:'#fff', borderRadius:14, width:'100%', maxWidth:460, padding:24, boxShadow:'0 4px 24px rgba(0,0,0,.15)' }}>
            <div style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:4 }}>Vincular a proyecto</div>
            <div style={{ fontSize:12, color:'#8aa0b8', marginBottom:16 }}>{vincularPpto.nombre || vincularPpto.cliente}</div>
            <select
              style={{ width:'100%', padding:'9px 12px', border:'1px solid #ddd', borderRadius:9, fontSize:13, fontFamily:'inherit', marginBottom:16 }}
              defaultValue=""
              onChange={async e => {
                if (!e.target.value) return;
                await supabase.from('presupuestos').update({ brief_id: e.target.value }).eq('id', vincularPpto.id);
                setVincularPpto(null);
                showToast('Proyecto vinculado ✓');
                fetchAll();
              }}
            >
              <option value="">Seleccioná un proyecto…</option>
              {briefs.filter(b => !pptos.some(p => p.brief_id === b.id && p.id !== vincularPpto.id)).map(b => (
                <option key={b.id} value={b.id}>{b.nombre}{b.cliente_nombre ? ' — ' + b.cliente_nombre : ''}</option>
              ))}
            </select>
            <button onClick={()=>setVincularPpto(null)} style={{ width:'100%', padding:9, background:'#f0f4f8', border:'1px solid #dde6ef', borderRadius:8, fontSize:13, cursor:'pointer', fontFamily:'inherit' }}>Cancelar</button>
          </div>
        </div>
      )}

      {expedienteId && <ExpedientePanel briefId={expedienteId} userRole={userRole} onClose={()=>setExpedienteId(null)}/>}
      {expedientePptoId && <ExpedientePanel presupuestoId={expedientePptoId} userRole={userRole} onClose={()=>setExpedientePptoId(null)}/>}
    </div>
  );
}
