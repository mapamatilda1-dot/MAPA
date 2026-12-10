import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { notifyBriefNuevo, notifyBriefCambio } from '../notifyHelper';
import { canViewPropuestas, canCreateBrief, canEditBrief, canDeleteBrief, ESTADOS_BRIEF, ESTADOS_BRIEF_LABELS, ESTADOS_BRIEF_COLORS } from '../roles';
import ExpedientePanel from './ExpedientePanel';
import ListadoProduccion from './ListadoProduccion';
import Propuestas from './Propuestas';
import LOGO_BASE64 from '../logoBase64';

const TIPOS_EVENTO = ['Corporativo', 'Lanzamiento', 'Fiesta', 'Congreso', 'Capacitación', 'Otro'];

function fmtDate(s) {
  if (!s) return '—';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}
function getDays(dateStr) {
  if (!dateStr) return 999;
  const t = new Date(); t.setHours(0,0,0,0);
  const [y,m,d] = dateStr.split('-').map(Number);
  return Math.ceil((new Date(y,m-1,d) - t) / 86400000);
}

// null si no es urgente; si no, los días que faltan (negativo = vencido)
function urgencia(b) {
  if (b.estado === 'entregado') return null;
  const d = getDays(b.fecha_entrega);
  return d <= 3 ? d : null;
}

function generatePdfBriefHTML(brief) {
  const logoTag = `<img src="${LOGO_BASE64}" style="height:90px;object-fit:contain;background:transparent;" alt="Matilda Event Designers" />`;

  const infoFields = [
    ['Cliente', brief.cliente_nombre],
    ['Estado', ESTADOS_BRIEF_LABELS[brief.estado] || brief.estado],
    ['Tipo de evento', brief.tipo_evento],
    ['Fecha de entrega', fmtDate(brief.fecha_entrega)],
    ['Fecha del evento', fmtDate(brief.fecha_evento)],
    ['Ciudad', brief.ciudad],
    ['Lugar', brief.lugar],
    ['PAX', brief.pax ? brief.pax + ' personas' : ''],
    ['Días', brief.dias_evento ? brief.dias_evento + ' días' : ''],
    ['Ejecutivo', brief.ejecutivo_nombre],
  ].filter(([,v]) => v).map(([l,v]) => `
    <div>
      <div style="font-size:9px;color:#F39524;font-weight:700;letter-spacing:2px;text-transform:uppercase;margin-bottom:3px;">${l}</div>
      <div style="font-size:13px;font-weight:700;color:#013551;">${v}</div>
    </div>`).join('');

  const descripcionBlock = brief.descripcion ? `
    <div style="padding:20px 36px;border-bottom:1px solid #eef2f7;">
      <div style="font-size:10px;color:#8aa0b8;font-weight:700;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px;">Descripción / Objetivos</div>
      <div style="font-size:13px;color:#333;line-height:1.7;white-space:pre-wrap;">${brief.descripcion}</div>
    </div>` : '';

  const canvaBlock = brief.link_canva ? `
    <div style="padding:20px 36px;border-bottom:1px solid #eef2f7;">
      <div style="font-size:10px;color:#8aa0b8;font-weight:700;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px;">Propuesta creativa</div>
      <a href="${brief.link_canva}" style="font-size:13px;color:#7c3aed;word-break:break-all;">◈ ${brief.link_canva}</a>
    </div>` : '';

  const archivoBlock = brief.archivo_url ? `
    <div style="padding:20px 36px;border-bottom:1px solid #eef2f7;">
      <div style="font-size:10px;color:#8aa0b8;font-weight:700;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px;">Brief adjunto</div>
      <a href="${brief.archivo_url}" style="font-size:13px;color:#2563eb;word-break:break-all;">📎 ${brief.archivo_nombre || 'Ver archivo'}</a>
    </div>` : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8"/>
<title>${brief.nombre || 'Brief'}</title>
<style>
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:Arial,sans-serif; background:#fff; color:#1a1a2e; font-size:13px; }
  @media print {
    body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .no-print { display:none; }
  }
</style>
</head>
<body style="padding:0;">
<button class="no-print" onclick="window.print()"
  style="position:fixed;top:16px;right:16px;background:#C3114D;color:#fff;border:none;padding:10px 20px;border-radius:6px;font-size:14px;font-weight:700;cursor:pointer;z-index:999;">
  ⬇ Descargar PDF
</button>
<div style="max-width:800px;margin:0 auto;padding:0;">
  <!-- HEADER -->
  <div style="background:#013551;padding:22px 36px;display:flex;justify-content:space-between;align-items:center;">
    <div style="background:#013551;">${logoTag}</div>
    <div style="text-align:right;">
      <div style="color:#F39524;font-size:9px;letter-spacing:2px;font-weight:700;text-transform:uppercase;margin-bottom:5px;">Brief de Proyecto</div>
      <div style="color:#fff;font-size:14px;font-weight:700;">${brief.nombre || ''}</div>
      <div style="color:#8ab4d4;font-size:11px;margin-top:4px;">Guayaquil, ${fmtDate(new Date().toISOString().slice(0,10))}</div>
    </div>
  </div>
  <div style="background:#C3114D;height:3px;"></div>
  <!-- INFO -->
  <div style="padding:18px 36px 14px;background:#f8fafc;border-bottom:1px solid #dde6ef;">
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;">${infoFields}</div>
  </div>
  ${descripcionBlock}
  ${canvaBlock}
  ${archivoBlock}
  <!-- FOOTER -->
  <div style="background:#013551;padding:16px 36px;text-align:center;margin-top:10px;">
    <div style="font-size:10px;color:#F39524;letter-spacing:1px;font-style:italic;">"Donde la estrategia se convierte en experiencia."</div>
  </div>
</div>
</body>
</html>`;
}

const lbl = { fontSize:12, fontWeight:500, color:'#666', textTransform:'uppercase', letterSpacing:'.04em', marginBottom:5, display:'block' };
const inp = { fontFamily:'inherit', fontSize:13, padding:'9px 12px', border:'1px solid #ddd', borderRadius:9, width:'100%', outline:'none', color:'#1a1a1a' };
const sel = { ...inp };

function StatusChip({ estado }) {
  const color = ESTADOS_BRIEF_COLORS[estado] || '#888';
  const label = ESTADOS_BRIEF_LABELS[estado] || estado;
  const bgs = { '#8aa0b8':'#eef2f7', '#e8a020':'#fdf5e8', '#C3114D':'#fde8ec', '#2e8b4e':'#e8f5ee' };
  const bg = bgs[color] || '#f3f4f6';
  return (
    <span style={{ fontSize:11, padding:'2px 9px', borderRadius:999, fontWeight:500, background:bg, color }}>{label}</span>
  );
}

function DaysChip({ days, estado }) {
  if (estado === 'entregado') return null;
  if (days < 0)  return <span style={{ fontSize:11, padding:'2px 8px', borderRadius:999, background:'#fee2e2', color:'#991b1b', fontWeight:500 }}>Venció hace {Math.abs(days)}d</span>;
  if (days === 0) return <span style={{ fontSize:11, padding:'2px 8px', borderRadius:999, background:'#fef9c3', color:'#854d0e', fontWeight:500 }}>Vence hoy</span>;
  if (days <= 3)  return <span style={{ fontSize:11, padding:'2px 8px', borderRadius:999, background:'#fef9c3', color:'#854d0e', fontWeight:500 }}>En {days}d</span>;
  return null;
}

// ── Modal ────────────────────────────────────────────────────
function Modal({ open, onClose, title, children, footer }) {
  if (!open) return null;
  return (
    <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.45)', zIndex:200, display:'flex', alignItems:'center', justifyContent:'center', padding:20, backdropFilter:'blur(2px)' }}>
      <div onClick={e=>e.stopPropagation()} style={{ background:'#fff', borderRadius:14, width:'100%', maxWidth:620, maxHeight:'90vh', overflowY:'auto', boxShadow:'0 4px 24px rgba(0,0,0,.15)', border:'1px solid #e5e5e5' }}>
        <div style={{ padding:'18px 22px 14px', borderBottom:'1px solid #eee', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <div style={{ fontSize:15, fontWeight:600 }}>{title}</div>
          <button onClick={onClose} style={{ background:'none', border:'none', fontSize:20, cursor:'pointer', color:'#aaa' }}>×</button>
        </div>
        <div style={{ padding:'18px 22px' }}>{children}</div>
        {footer && <div style={{ padding:'13px 22px', borderTop:'1px solid #eee', display:'flex', justifyContent:'flex-end', gap:8 }}>{footer}</div>}
      </div>
    </div>
  );
}

function Btn({ onClick, variant='primary', size='md', disabled, children }) {
  const base = { display:'inline-flex', alignItems:'center', gap:6, borderRadius:9, fontFamily:'inherit', fontWeight:500, cursor:disabled?'not-allowed':'pointer', border:'1px solid transparent', transition:'all .15s', opacity:disabled?.6:1 };
  const variants = { primary:{ background:'#013551', color:'#fff' }, secondary:{ background:'#fff', color:'#333', borderColor:'#ddd' }, danger:{ background:'#fee2e2', color:'#991b1b', borderColor:'#fca5a5' } };
  const sizes = { sm:{ padding:'5px 12px', fontSize:12 }, md:{ padding:'8px 16px', fontSize:13 }, xs:{ padding:'3px 9px', fontSize:11 } };
  return <button onClick={onClick} disabled={disabled} style={{...base,...variants[variant],...sizes[size]}}>{children}</button>;
}

// ── Formulario Brief ─────────────────────────────────────────
function BriefForm({ clientes, ejecutivos, onSave, onCancel, initial = {}, isEdit = false }) {
  const [form, setForm] = useState({
    nombre: '', cliente_id: '', cliente_nombre: '', tipo_evento: '',
    fecha_entrega: '', fecha_evento: '', ciudad: 'Guayaquil', lugar: '',
    horario: '', pax: '', dias_evento: 1, descripcion: '', notas: '',
    responsable: '', estado: 'pendiente', presupuesto_estimado: '',
    archivo_nombre: '', archivo_url: '', link_canva: '',
    ...initial,
  });
  const [uploading, setUploading] = useState(false);
  const [uploadedFile, setUploadedFile] = useState(initial.archivo_nombre || null);
  const [saving, setSaving] = useState(false);

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  async function handleFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    const safeName = file.name
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // quitar tildes
      .replace(/ñ/gi, 'n').replace(/ü/gi, 'u')          // ñ → n
      .replace(/[^a-zA-Z0-9._-]/g, '_');                // resto → _
    const fileName = `${Date.now()}-${safeName}`;
    const { error } = await supabase.storage.from('project-files').upload(fileName, file);
    if (error) { alert('Error al subir: ' + error.message); setUploading(false); return; }
    const { data: urlData } = supabase.storage.from('project-files').getPublicUrl(fileName);
    set('archivo_nombre', file.name);
    set('archivo_url', urlData.publicUrl);
    setUploadedFile(file.name);
    setUploading(false);
  }

  async function handleSubmit() {
    if (!form.nombre.trim()) { alert('El nombre es obligatorio'); return; }
    if (!form.cliente_id)    { alert('Seleccioná un cliente'); return; }
    if (!form.fecha_entrega) { alert('La fecha de entrega es obligatoria'); return; }
    setSaving(true);
    const cl = clientes.find(c => c.id === form.cliente_id);
    await onSave({
      ...form,
      cliente_nombre:       cl?.nombre || form.cliente_nombre,
      pax:                  form.pax ? Number(form.pax) : 0,
      presupuesto_estimado: form.presupuesto_estimado ? Number(form.presupuesto_estimado) : null,
      fecha_evento:         form.fecha_evento || null,
    });
    setSaving(false);
  }

  return (
    <div>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'1rem' }}>
        <div style={{ gridColumn:'1/-1' }}>
          <label style={lbl}>Nombre del proyecto <span style={{color:'#dc2626'}}>*</span></label>
          <input value={form.nombre} onChange={e=>set('nombre',e.target.value)} style={inp} placeholder="Ej: Lanzamiento Acme 2026"/>
        </div>
        <div>
          <label style={lbl}>Cliente <span style={{color:'#dc2626'}}>*</span></label>
          <select value={form.cliente_id} onChange={e=>set('cliente_id',e.target.value)} style={sel}>
            <option value="">Seleccioná...</option>
            {clientes.map(c=><option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </div>
        <div>
          <label style={lbl}>Presupuesto estimado (USD)</label>
          <input type="number" value={form.presupuesto_estimado||''} onChange={e=>set('presupuesto_estimado',e.target.value)} style={inp} min="0" placeholder="0"/>
        </div>
        <div>
          <label style={lbl}>Responsable</label>
          <select value={form.responsable} onChange={e=>set('responsable',e.target.value)} style={sel}>
            <option value="">Sin asignar</option>
            {ejecutivos.map(u=><option key={u.id} value={u.nombre}>{u.nombre}</option>)}
          </select>
        </div>
        <div>
          <label style={lbl}>Estado</label>
          <select value={form.estado} onChange={e=>set('estado',e.target.value)} style={sel}>
            {ESTADOS_BRIEF.map(e=><option key={e} value={e}>{ESTADOS_BRIEF_LABELS[e]}</option>)}
          </select>
        </div>
        <div>
          <label style={lbl}>Fecha de entrega <span style={{color:'#dc2626'}}>*</span></label>
          <input type="date" value={form.fecha_entrega} onChange={e=>set('fecha_entrega',e.target.value)} style={inp}/>
        </div>
        <div>
          <label style={lbl}>Fecha del evento</label>
          <input type="date" value={form.fecha_evento} onChange={e=>set('fecha_evento',e.target.value)} style={inp}/>
        </div>
        <div>
          <label style={lbl}>Ciudad</label>
          <input value={form.ciudad} onChange={e=>set('ciudad',e.target.value)} style={inp} placeholder="Guayaquil"/>
        </div>
        <div>
          <label style={lbl}>Lugar / Venue</label>
          <input value={form.lugar} onChange={e=>set('lugar',e.target.value)} style={inp} placeholder="Ej: Hotel Wyndham"/>
        </div>
        <div>
          <label style={lbl}>PAX estimado</label>
          <input type="number" value={form.pax} onChange={e=>set('pax',e.target.value)} style={inp} min="0" placeholder="0"/>
        </div>
        <div>
          <label style={lbl}>Días de evento</label>
          <input type="number" value={form.dias_evento} onChange={e=>set('dias_evento',e.target.value)} style={inp} min="1"/>
        </div>
        <div style={{ gridColumn:'1/-1' }}>
          <label style={lbl}>Descripción / Objetivos</label>
          <textarea value={form.descripcion} onChange={e=>set('descripcion',e.target.value)} style={{...inp, minHeight:80, resize:'vertical'}} placeholder="Objetivos del evento, contexto, referencias..."/>
        </div>
        <div style={{ gridColumn:'1/-1' }}>
          <label style={lbl}>Notas internas</label>
          <textarea value={form.notas} onChange={e=>set('notas',e.target.value)} style={{...inp, minHeight:60, resize:'vertical'}} placeholder="Observaciones del equipo..."/>
        </div>
        <div style={{ gridColumn:'1/-1' }}>
          <label style={lbl}>Link de Canva (opcional)</label>
          <input value={form.link_canva} onChange={e=>set('link_canva',e.target.value)} style={inp} placeholder="https://www.canva.com/design/..."/>
        </div>
        <div style={{ gridColumn:'1/-1' }}>
          <label style={lbl}>Adjuntar brief (PDF / PPT)</label>
          <label style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:'1.25rem', border:'1.5px dashed #ddd', borderRadius:10, cursor:uploading?'not-allowed':'pointer', background:'#fafafa' }}>
            <input type="file" accept=".pdf,.ppt,.pptx,.doc,.docx" onChange={handleFile} style={{ display:'none' }} disabled={uploading}/>
            {uploading ? <div style={{ fontSize:13, color:'#888' }}>⏳ Subiendo...</div>
              : uploadedFile
                ? <div style={{ textAlign:'center' }}><div style={{ fontSize:20, marginBottom:4 }}>✅</div><div style={{ fontSize:13, color:'#166534', fontWeight:500 }}>{uploadedFile}</div><div style={{ fontSize:11, color:'#888', marginTop:2 }}>Clic para cambiar</div></div>
                : <div style={{ textAlign:'center' }}><div style={{ fontSize:20, marginBottom:4 }}>📎</div><div style={{ fontSize:13, color:'#555' }}>Clic para adjuntar</div><div style={{ fontSize:11, color:'#aaa', marginTop:2 }}>PDF, PPT, DOC</div></div>
            }
          </label>
        </div>
      </div>
      <div style={{ display:'flex', gap:8, marginTop:'1.25rem', justifyContent:'flex-end' }}>
        <Btn variant="secondary" onClick={onCancel}>Cancelar</Btn>
        <Btn onClick={handleSubmit} disabled={saving||uploading}>{saving?'Guardando...':isEdit?'Guardar cambios':'Crear proyecto'}</Btn>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// COMPONENTE PRINCIPAL BRIEFS
// ══════════════════════════════════════════════════════════════
export default function Briefs({ userRole, userEmail, abrirId, onAbierto }) {
  const [briefs, setBriefs]         = useState([]);
  const [clientes, setClientes]     = useState([]);
  const [ejecutivos, setEjecutivos] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [view, setView]             = useState('list'); // list | form | detail
  const [editBrief, setEditBrief]   = useState(null);
  const [detailBrief, setDetailBrief] = useState(null);
  const [detailTab, setDetailTab]   = useState('info'); // info | listado
  const [propCount, setPropCount]   = useState({});
  const [cerrados, setCerrados]      = useState(() => { try { return JSON.parse(localStorage.getItem('briefs_grupos_cerrados') || '[]'); } catch (e) { return []; } });
  function guardarCerrados(arr) { setCerrados(arr); try { localStorage.setItem('briefs_grupos_cerrados', JSON.stringify(arr)); } catch (e) {} }
  function toggleGrupo(c) { guardarCerrados(cerrados.includes(c) ? cerrados.filter(x => x !== c) : [...cerrados, c]); }
  const [detalle, setDetalle]       = useState(null);
  const [expedienteId, setExpedienteId] = useState(null);
  const [modalCambios, setModalCambios] = useState(null); // { brief, nuevoEstado }
  const [notasCambio, setNotasCambio] = useState('');
  const [filter, setFilter]         = useState('todos');
  const [clientFilter, setClientFilter] = useState('');
  const [search, setSearch]         = useState('');

  const canCreate = canCreateBrief(userRole);
  const canEdit   = canEditBrief(userRole);
  const canDelete = canDeleteBrief(userRole);

  useEffect(() => { loadAll(); }, []);

  // Desde el buscador global: abre ese brief
  useEffect(() => {
    if (!abrirId || loading) return;
    const b = briefs.find(x => x.id === abrirId);
    if (b) { setDetailBrief(b); setDetailTab('info'); setView('detail'); }
    if (onAbierto) onAbierto();
  }, [abrirId, loading]);

  async function loadAll() {
    setLoading(true);
    const [{ data: br }, { data: cl }, { data: ej }, { data: pr }] = await Promise.all([
      supabase.from('briefs').select('*').order('created_at', { ascending: false }),
      supabase.from('clientes').select('*').eq('activo', true).order('nombre'),
      supabase.from('ejecutivos').select('*').order('nombre'),
      supabase.from('propuestas').select('brief_id'),
    ]);
    const cuentas = {}; (pr || []).forEach(x => { if (x.brief_id) cuentas[x.brief_id] = (cuentas[x.brief_id] || 0) + 1; });
    setPropCount(cuentas);
    setBriefs(br || []);
    setClientes(cl || []);
    setEjecutivos(ej || []);
    setLoading(false);
  }

  async function saveBrief(data) {
    if (editBrief) {
      await supabase.from('briefs').update(data).eq('id', editBrief.id);
      setEditBrief(prev => ({ ...prev, ...data }));
    } else {
      const { data: newBrief } = await supabase.from('briefs').insert({ ...data, created_by: userEmail }).select().single();
      if (newBrief) {
        setEditBrief(newBrief);
        notifyBriefNuevo({ ...newBrief, creado_por: userEmail });
      }
    }
    // Nos quedamos en el formulario para seguir editando
    loadAll();
  }

  async function updateEstado(id, estado, estadoAnterior) {
    if (estado === 'con_cambios' && estadoAnterior === 'entregado') {
      const brief = briefs.find(b => b.id === id);
      setModalCambios({ brief, nuevoEstado: estado });
      setNotasCambio('');
      return;
    }
    await supabase.from('briefs').update({ estado }).eq('id', id);
    setBriefs(prev => prev.map(b => b.id === id ? { ...b, estado } : b));
  }

  async function confirmarCambios() {
    if (!modalCambios) return;
    const { brief, nuevoEstado } = modalCambios;
    await supabase.from('briefs').update({ estado: nuevoEstado }).eq('id', brief.id);
    // Guardar registro del cambio
    await supabase.from('cambios_brief').insert({
      brief_id: brief.id,
      estado_anterior: brief.estado,
      estado_nuevo: nuevoEstado,
      notas_cambio: notasCambio,
      created_by: userEmail,
    });
    setBriefs(prev => prev.map(b => b.id === brief.id ? { ...b, estado: nuevoEstado } : b));
    setModalCambios(null);
    setNotasCambio('');
  }

  async function deleteBrief(id) {
    if (!confirm('¿Eliminar este proyecto?')) return;
    await supabase.from('briefs').delete().eq('id', id);
    setBriefs(prev => prev.filter(b => b.id !== id));
  }

  // Filtrado
  const overdue = briefs.filter(b => b.estado !== 'entregado' && getDays(b.fecha_entrega) < 0);
  const soon    = briefs.filter(b => b.estado !== 'entregado' && getDays(b.fecha_entrega) >= 0 && getDays(b.fecha_entrega) <= 3);
  const done    = briefs.filter(b => b.estado === 'entregado');

  const uniqueClients = [...new Set(briefs.map(b => b.cliente_nombre).filter(Boolean))].sort();

  const filtered = briefs.filter(b => {
    const s = search.toLowerCase();
    const matchSearch = !s || b.nombre.toLowerCase().includes(s) || (b.cliente_nombre||'').toLowerCase().includes(s);
    const matchClient = !clientFilter || b.cliente_nombre === clientFilter;
    if (!matchSearch || !matchClient) return false;
    if (filter === 'todos') return true;
    if (filter === 'vencido') return b.estado !== 'entregado' && getDays(b.fecha_entrega) < 0;
    if (filter === 'vence_pronto') { const d = getDays(b.fecha_entrega); return b.estado !== 'entregado' && d >= 0 && d <= 3; }
    return b.estado === filter;
  }).sort((a, b) => {
    // 1) vencidos y por vencer (hasta 3 días) primero, el más atrasado arriba; 2) el resto, del más reciente al más antiguo
    const ua = urgencia(a), ub = urgencia(b);
    if (ua !== null && ub !== null) return ua - ub;
    if (ua !== null) return -1;
    if (ub !== null) return 1;
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });

  // Agrupar por cliente: primero los clientes con briefs urgentes; luego, por brief más reciente
  const grupos = [];
  { const mapa = new Map();
    filtered.forEach(b => {
      const k = b.cliente_nombre || 'Sin cliente';
      if (!mapa.has(k)) { const g = { cliente: k, briefs: [], vencidos: 0, porVencer: 0 }; mapa.set(k, g); grupos.push(g); }
      const g = mapa.get(k); g.briefs.push(b);
      const u = urgencia(b); if (u !== null) { if (u < 0) g.vencidos++; else g.porVencer++; }
    }); }
  const todosCerrados = grupos.length > 0 && grupos.every(g => cerrados.includes(g.cliente));

  if (loading) return <div style={{ padding:'2rem', textAlign:'center', color:'#888' }}>Cargando proyectos…</div>;

  // ── Formulario ────────────────────────────────────────────
  if (view === 'detail' && detailBrief) {
    const subTabs = [
      { id:'info',      label:'📋 Info del proyecto' },
      { id:'listado',   label:'🔧 Listado de producción' },
    ];
    return (
      <div>
        {/* Header */}
        <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:16 }}>
          <button onClick={()=>{ setView('list'); setDetailBrief(null); }} style={{ background:'none', border:'none', cursor:'pointer', color:'#013551', fontSize:20, padding:4 }}>←</button>
          <div>
            <div style={{ fontSize:18, fontWeight:700, color:'#013551' }}>{detailBrief.nombre}</div>
            <div style={{ fontSize:12, color:'#8aa0b8' }}>{detailBrief.cliente_nombre} · {ESTADOS_BRIEF_LABELS[detailBrief.estado] || detailBrief.estado}</div>
          </div>
          <div style={{ marginLeft:'auto', display:'flex', gap:8 }}>
            <button onClick={()=>{
              const html = generatePdfBriefHTML(detailBrief);
              const w = window.open('', '_blank');
              if (!w) { alert('El navegador bloqueó la ventana emergente. Permitila para ver el PDF.'); return; }
              w.document.write(html); w.document.close();
            }} style={{ padding:'6px 14px', borderRadius:8, border:'1px solid #ddd', background:'#fff', fontSize:13, cursor:'pointer', fontFamily:'inherit' }}>📄 Descargar PDF</button>
            {canEdit && <button onClick={()=>{ setEditBrief(detailBrief); setView('form'); }} style={{ padding:'6px 14px', borderRadius:8, border:'1px solid #ddd', background:'#fff', fontSize:13, cursor:'pointer', fontFamily:'inherit' }}>✏️ Editar</button>}
          </div>
        </div>

        {/* Sub-tabs */}
        <div style={{ display:'flex', gap:2, borderBottom:'2px solid #eef2f7', marginBottom:20 }}>
          {subTabs.map(t => (
            <button key={t.id} onClick={()=>setDetailTab(t.id)} style={{
              padding:'9px 16px', background:'transparent', border:'none',
              borderBottom: detailTab===t.id ? '2px solid #7c3aed' : '2px solid transparent',
              fontSize:13, fontWeight: detailTab===t.id ? 600 : 400,
              color: detailTab===t.id ? '#7c3aed' : '#666',
              cursor:'pointer', marginBottom:-2, whiteSpace:'nowrap',
              transition:'color .15s, border-color .15s',
            }}>{t.label}</button>
          ))}
        </div>

        {/* Tab content */}
        {detailTab === 'info' && (
          <div style={{ background:'#fff', border:'1px solid #dde6ef', borderRadius:12, padding:20 }}>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:16 }}>
              {[
                ['Cliente', detailBrief.cliente_nombre],
                ['Estado', ESTADOS_BRIEF_LABELS[detailBrief.estado] || detailBrief.estado],
                ['Fecha entrega', detailBrief.fecha_entrega],
                ['Fecha evento', detailBrief.fecha_evento],
                ['Lugar', detailBrief.lugar],
                ['Ciudad', detailBrief.ciudad],
                ['PAX', detailBrief.pax],
                ['Ejecutivo', detailBrief.ejecutivo_nombre],
              ].map(([label, value]) => value ? (
                <div key={label}>
                  <div style={{ fontSize:10, fontWeight:700, color:'#8aa0b8', textTransform:'uppercase', letterSpacing:.5, marginBottom:3 }}>{label}</div>
                  <div style={{ fontSize:14, color:'#013551', fontWeight:500 }}>{value}</div>
                </div>
              ) : null)}
            </div>
            {detailBrief.descripcion && (
              <div style={{ marginTop:16, paddingTop:16, borderTop:'1px solid #eef2f7' }}>
                <div style={{ fontSize:10, fontWeight:700, color:'#8aa0b8', textTransform:'uppercase', letterSpacing:.5, marginBottom:6 }}>Descripción</div>
                <div style={{ fontSize:13, color:'#333', lineHeight:1.7, whiteSpace:'pre-wrap' }}>{detailBrief.descripcion}</div>
              </div>
            )}
            {detailBrief.link_canva && (
              <div style={{ marginTop:16, paddingTop:16, borderTop:'1px solid #eef2f7' }}>
                <div style={{ fontSize:10, fontWeight:700, color:'#8aa0b8', textTransform:'uppercase', letterSpacing:.5, marginBottom:6 }}>Link de Canva</div>
                <a href={detailBrief.link_canva} target="_blank" rel="noopener noreferrer" style={{ fontSize:13, color:'#7c3aed', wordBreak:'break-all' }}>◈ {detailBrief.link_canva}</a>
              </div>
            )}
          </div>
        )}

        {detailTab === 'info' && canViewPropuestas(userRole) && (
          <div style={{ background:'#fff', border:'1px solid #e8e8e8', borderRadius:12, padding:20, marginTop:14 }}>
            <div style={{ fontSize:15, fontWeight:700, color:'#013551', borderLeft:'4px solid #F39524', paddingLeft:10, marginBottom:14 }}>Propuestas creativas</div>
            <Propuestas embedded briefFiltroId={detailBrief.id} userRole={userRole} userEmail={userEmail} />
          </div>
        )}

        {detailTab === 'listado' && (
          <ListadoProduccion
            briefId={detailBrief.id}
            briefNombre={detailBrief.nombre}
            clienteNombre={detailBrief.cliente_nombre}
          />
        )}
      </div>
    );
  }

  if (view === 'form') return (
    <div>
      <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:'1rem', flexWrap:'wrap' }}>
        <div style={{ fontSize:16, fontWeight:500, flex:1 }}>{editBrief ? 'Editar proyecto' : 'Nuevo proyecto'}</div>
        {editBrief && (
          <button type="button" onClick={() => {
              const w = window.open('', '_blank');
              if (!w) { alert('El navegador bloqueó la ventana emergente. Permítela para ver el PDF.'); return; }
              w.document.write(generatePdfBriefHTML({ ...editBrief })); w.document.close();
            }}
            style={{ padding:'7px 14px', borderRadius:8, border:'1.5px solid #013551', background:'#fff', color:'#013551', fontWeight:600, fontSize:13, cursor:'pointer' }}>
            📄 Descargar PDF
          </button>
        )}
        {editBrief && (
          <button type="button" title="Guarda primero los cambios y luego pulsa este botón para avisar al equipo por correo"
            onClick={async () => {
              const cambio = window.prompt('¿Qué cambió? (opcional, saldrá en el correo)', '');
              if (cambio === null) return;
              const r = await notifyBriefCambio(editBrief, cambio, userEmail);
              alert(r?.ok ? 'Correo enviado al equipo ✓' : 'No se pudo enviar el correo');
            }}
            style={{ padding:'7px 14px', borderRadius:8, border:'1.5px solid #C3114D', background:'#fff', color:'#C3114D', fontWeight:600, fontSize:13, cursor:'pointer' }}>
            ✉️ Enviar cambio al equipo
          </button>
        )}
      </div>
      <BriefForm
        clientes={clientes} ejecutivos={ejecutivos}
        initial={editBrief || {}}
        isEdit={!!editBrief}
        onSave={saveBrief}
        onCancel={() => { setView('list'); setEditBrief(null); }}
      />
    </div>
  );

  // ── Lista ─────────────────────────────────────────────────
  return (
    <div>
      {/* Stat cards */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10, marginBottom:'1.25rem' }}>
        {[
          { label:'Total', value:briefs.length, color:'#1a1a1a', id:'todos' },
          { label:'Vencidos', value:overdue.length, color:'#dc2626', id:'vencido' },
          { label:'Vence pronto', value:soon.length, color:'#d97706', id:'vence_pronto' },
          { label:'Entregados', value:done.length, color:'#16a34a', id:'entregado' },
        ].map(s => (
          <div key={s.id} onClick={()=>setFilter(f=>f===s.id?'todos':s.id)} style={{ background:filter===s.id?'#1a1a1a':'#fff', border:filter===s.id?'2px solid #1a1a1a':'1px solid #e8e8e8', borderRadius:10, padding:'12px 14px', cursor:'pointer', transition:'all .15s' }}>
            <div style={{ fontSize:11, color:filter===s.id?'#ccc':'#888', textTransform:'uppercase', letterSpacing:'.04em', marginBottom:4 }}>{s.label}</div>
            <div style={{ fontSize:22, fontWeight:500, color:filter===s.id?'#fff':s.color }}>{s.value}</div>
            {filter===s.id && <div style={{ fontSize:10, color:'#999', marginTop:3 }}>Clic para quitar filtro</div>}
          </div>
        ))}
      </div>

      {overdue.length > 0 && filter !== 'entregado' && (
        <div style={{ background:'#fee2e2', border:'1px solid #fca5a5', borderRadius:9, padding:'10px 14px', marginBottom:'1rem', fontSize:13, color:'#991b1b' }}>
          ⚠ {overdue.length} proyecto{overdue.length>1?'s':''} vencido{overdue.length>1?'s':''}. Actualizá el estado si ya fueron entregados.
        </div>
      )}

      {/* Filtros */}
      <div style={{ display:'flex', gap:6, marginBottom:'1rem', flexWrap:'wrap', alignItems:'center' }}>
        {['todos','pendiente','en_progreso','con_cambios','entregado','vence_pronto'].map(f => (
          <button key={f} onClick={()=>setFilter(f)} style={{ padding:'4px 12px', borderRadius:999, border:'1px solid', fontSize:12, cursor:'pointer', fontFamily:'inherit', background:filter===f?'#1a1a1a':'transparent', color:filter===f?'#fff':'#666', borderColor:filter===f?'#1a1a1a':'#ddd' }}>
            {f==='todos'?'Todos':f==='vence_pronto'?'Vence pronto':ESTADOS_BRIEF_LABELS[f]||f}
          </button>
        ))}
        <select value={clientFilter} onChange={e=>setClientFilter(e.target.value)} style={{ padding:'4px 10px', fontSize:12, border:'1px solid #ddd', borderRadius:999, background:clientFilter?'#1a1a1a':'#fff', color:clientFilter?'#fff':'#666', cursor:'pointer', fontFamily:'inherit' }}>
          <option value="">Todos los clientes</option>
          {uniqueClients.map(c=><option key={c} value={c}>{c}</option>)}
        </select>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar..." style={{ marginLeft:'auto', width:160, padding:'5px 10px', border:'1px solid #ddd', borderRadius:8, fontSize:13, fontFamily:'inherit' }}/>
        {grupos.length > 1 && (
          <button onClick={()=>guardarCerrados(todosCerrados ? [] : grupos.map(g => g.cliente))} style={{ padding:'4px 12px', borderRadius:999, border:'1px solid #013551', background:'#fff', color:'#013551', fontSize:12, fontWeight:600, cursor:'pointer', fontFamily:'inherit' }}>
            {todosCerrados ? 'Expandir todos' : 'Contraer todos'}
          </button>
        )}
        {canCreate && <Btn size="sm" onClick={()=>setView('form')}>+ Nuevo proyecto</Btn>}
      </div>

      {/* Lista */}
      <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
        {filtered.length === 0 && <div style={{ textAlign:'center', padding:'3rem', color:'#aaa', fontSize:14 }}>No hay proyectos para mostrar</div>}
        {grupos.map(g => (
          <div key={g.cliente} style={{ marginBottom:6 }}>
            <div onClick={()=>toggleGrupo(g.cliente)} style={{ background:'#013551', color:'#fff', padding:'9px 14px', borderRadius: cerrados.includes(g.cliente) ? 10 : '10px 10px 0 0', display:'flex', alignItems:'center', gap:10, borderBottom:'3px solid #C3114D', cursor:'pointer', userSelect:'none' }}>
              <span style={{ fontSize:12, width:14, display:'inline-block' }}>{cerrados.includes(g.cliente) ? '▶' : '▼'}</span>
              <span style={{ fontWeight:700, fontSize:14, letterSpacing:'.04em', textTransform:'uppercase' }}>{g.cliente}</span>
              <span style={{ background:'#F39524', color:'#fff', borderRadius:99, fontSize:11, fontWeight:700, padding:'1px 9px' }}>{g.briefs.length}</span>
              {g.vencidos > 0 && <span style={{ background:'#C3114D', color:'#fff', borderRadius:99, fontSize:11, fontWeight:700, padding:'1px 9px' }}>{g.vencidos} vencido{g.vencidos>1?'s':''}</span>}
              {g.porVencer > 0 && <span style={{ background:'#fff', color:'#b45309', borderRadius:99, fontSize:11, fontWeight:700, padding:'1px 9px' }}>{g.porVencer} por vencer</span>}
            </div>
            {!cerrados.includes(g.cliente) && <div style={{ display:'flex', flexDirection:'column', gap:8, padding:'8px 0 0' }}>
        {g.briefs.map(b => {
          const days = getDays(b.fecha_entrega);
          const borderColor = b.estado==='entregado'?'#86efac':days<0?'#fca5a5':days<=3?'#fcd34d':'#86efac';
          return (
            <div key={b.id} style={{ background:'#fff', border:'1px solid #e8e8e8', borderLeft:`4px solid ${borderColor}`, borderRadius:'0 10px 10px 0', padding:'14px 16px' }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:8 }}>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                    <span onClick={()=>{ setDetailBrief(b); setDetailTab('info'); setView('detail'); }}
                      style={{ fontWeight:500, fontSize:15, cursor:'pointer', color:'#013551', textDecoration:'underline', textDecorationColor:'#c8d4e0' }}>
                      {b.nombre}
                    </span>
                    <StatusChip estado={b.estado}/>
                    <DaysChip days={days} estado={b.estado}/>
                  </div>
                  <div style={{ display:'flex', gap:12, flexWrap:'wrap', marginTop:5 }}>
                    {b.responsable    && <span style={{ fontSize:12, color:'#777' }}>👤 {b.responsable}</span>}
                    {canViewPropuestas(userRole) && (
                      <span onClick={()=>{ setDetailBrief(b); setDetailTab('info'); setView('detail'); }} style={{ fontSize:12, color:'#7c3aed', cursor:'pointer', fontWeight:600 }}>
                        ◈ {propCount[b.id] || 0} propuesta{(propCount[b.id] || 0) === 1 ? '' : 's'}
                      </span>
                    )}
                    {b.fecha_entrega  && <span style={{ fontSize:12, color:'#777' }}>📅 {fmtDate(b.fecha_entrega)}</span>}
                    {b.tipo_evento    && <span style={{ fontSize:12, color:'#777' }}>🎯 {b.tipo_evento}</span>}
                    {b.pax > 0        && <span style={{ fontSize:12, color:'#777' }}>👥 {b.pax} PAX</span>}
                  </div>
                  {b.notas && <div style={{ fontSize:12, color:'#888', marginTop:4, fontStyle:'italic' }}>"{b.notas}"</div>}
                  <div style={{ display:'flex', gap:10, marginTop:4, flexWrap:'wrap' }}>
                    {b.descripcion && (
                      <span style={{ fontSize:12, color:'#2563eb', cursor:'pointer' }} onClick={()=>setDetalle(b)}>Ver brief</span>
                    )}
                    {b.archivo_url && (
                      <a href={b.archivo_url} target="_blank" rel="noreferrer" style={{ fontSize:12, color:'#2563eb', textDecoration:'none' }}>📎 {b.archivo_nombre} ↗</a>
                    )}
                    {b.link_canva && (
                      <a href={b.link_canva} target="_blank" rel="noreferrer" style={{ fontSize:12, color:'#7c3aed', textDecoration:'none' }}>◈ Ver Canva ↗</a>
                    )}
                    <span style={{ fontSize:12, color:'#C3114D', cursor:'pointer', fontWeight:700, border:'1px solid #C3114D', borderRadius:6, padding:'1px 8px' }} onClick={()=>{
                      const html = generatePdfBriefHTML(b);
                      const w = window.open('', '_blank');
                      if (!w) { alert('El navegador bloqueó la ventana emergente. Permitila para ver el PDF.'); return; }
                      w.document.write(html); w.document.close();
                    }}>📄 Descargar PDF</span>
                    <span style={{ fontSize:12, color:'#7c3aed', cursor:'pointer', fontWeight:500 }} onClick={()=>setExpedienteId(b.id)}>📁 Ver expediente</span>
                  </div>
                </div>
                <div style={{ display:'flex', gap:6, alignItems:'center', flexShrink:0 }}>
                  {canEdit ? (
                    <>
                      <select value={b.estado} onChange={e=>updateEstado(b.id,e.target.value,b.estado)} style={{ fontSize:12, padding:'4px 8px', border:'1px solid #ddd', borderRadius:7, background:'#fff', color:'#1a1a1a', width:'auto', fontFamily:'inherit' }}>
                        {ESTADOS_BRIEF.map(e=><option key={e} value={e}>{ESTADOS_BRIEF_LABELS[e]}</option>)}
                      </select>
                      <button onClick={()=>{ setEditBrief(b); setView('form'); }} style={{ padding:'4px 10px', fontSize:12, borderRadius:7, border:'1px solid #ddd', background:'transparent', color:'#555', cursor:'pointer', fontFamily:'inherit' }}>Editar</button>
                      {canDelete && <button onClick={()=>deleteBrief(b.id)} style={{ padding:'4px 10px', fontSize:12, borderRadius:7, border:'1px solid #ddd', background:'transparent', color:'#dc2626', cursor:'pointer', fontFamily:'inherit' }}>✕</button>}
                    </>
                  ) : (
                    <StatusChip estado={b.estado}/>
                  )}
                </div>
              </div>
            </div>
          );
        })}
            </div>}
          </div>
        ))}
      </div>

      {/* Modal detalle brief */}
      <Modal open={!!detalle} onClose={()=>setDetalle(null)} title={detalle?.nombre || ''} footer={<Btn variant="secondary" onClick={()=>setDetalle(null)}>Cerrar</Btn>}>
        {detalle && (
          <div>
            <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginBottom:14 }}>
              <StatusChip estado={detalle.estado}/>
              {detalle.tipo_evento && <span style={{ fontSize:11, padding:'2px 9px', borderRadius:999, background:'#e0f2fe', color:'#0369a1', fontWeight:500 }}>{detalle.tipo_evento}</span>}
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginBottom:14 }}>
              {[
                ['Cliente', detalle.cliente_nombre],
                ['Responsable', detalle.responsable],
                ['Entrega', fmtDate(detalle.fecha_entrega)],
                ['Evento', fmtDate(detalle.fecha_evento)],
                ['Ciudad', detalle.ciudad],
                ['Lugar', detalle.lugar],
                ['PAX', detalle.pax],
                ['Días', detalle.dias_evento],
              ].map(([k,v])=>v ? <div key={k}><div style={{ fontSize:11, color:'#888', marginBottom:3 }}>{k}</div><div style={{ fontSize:13, fontWeight:500 }}>{v}</div></div> : null)}
            </div>
            {detalle.descripcion && <>
              <div style={{ height:1, background:'#eee', margin:'12px 0' }}/>
              <div style={{ fontSize:11, color:'#888', marginBottom:5 }}>Descripción / Objetivos</div>
              <div style={{ fontSize:13, lineHeight:1.7, whiteSpace:'pre-wrap' }}>{detalle.descripcion}</div>
            </>}
            {detalle.notas && <>
              <div style={{ height:1, background:'#eee', margin:'12px 0' }}/>
              <div style={{ fontSize:11, color:'#888', marginBottom:5 }}>Notas internas</div>
              <div style={{ fontSize:13, lineHeight:1.7 }}>{detalle.notas}</div>
            </>}
            {detalle.archivo_url && <>
              <div style={{ height:1, background:'#eee', margin:'12px 0' }}/>
              <a href={detalle.archivo_url} target="_blank" rel="noreferrer" style={{ fontSize:13, color:'#2563eb' }}>📎 {detalle.archivo_nombre} ↗</a>
            </>}
            {detalle.link_canva && <>
              <div style={{ height:1, background:'#eee', margin:'12px 0' }}/>
              <div style={{ fontSize:11, color:'#888', marginBottom:5 }}>Propuesta creativa</div>
              <a href={detalle.link_canva} target="_blank" rel="noreferrer" style={{ fontSize:13, color:'#7c3aed' }}>◈ Ver Canva ↗</a>
            </>}
          </div>
        )}
      </Modal>

      {expedienteId && <ExpedientePanel briefId={expedienteId} userRole={userRole} onClose={()=>setExpedienteId(null)}/>}

      {/* Modal cambios solicitados */}
      {modalCambios && (
        <div onClick={()=>setModalCambios(null)} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.45)', zIndex:400, display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}>
          <div onClick={e=>e.stopPropagation()} style={{ background:'#fff', borderRadius:14, width:'100%', maxWidth:480, padding:24, boxShadow:'0 4px 24px rgba(0,0,0,.15)' }}>
            <div style={{ fontSize:15, fontWeight:700, color:'#C3114D', marginBottom:4 }}>📝 Cambios solicitados</div>
            <div style={{ fontSize:13, color:'#666', marginBottom:16 }}>
              El proyecto <strong>{modalCambios.brief?.nombre}</strong> pasará de "Entregado" a "Con cambios". Anotá qué cambios se solicitaron:
            </div>
            <textarea
              value={notasCambio}
              onChange={e=>setNotasCambio(e.target.value)}
              placeholder="Describí los cambios solicitados por el cliente..."
              style={{ width:'100%', minHeight:100, padding:'10px 12px', border:'1px solid #ddd', borderRadius:9, fontSize:13, fontFamily:'inherit', resize:'vertical', outline:'none', boxSizing:'border-box' }}
              autoFocus
            />
            <div style={{ display:'flex', gap:8, justifyContent:'flex-end', marginTop:14 }}>
              <Btn variant="secondary" onClick={()=>setModalCambios(null)}>Cancelar</Btn>
              <Btn onClick={confirmarCambios}>Confirmar cambios</Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
