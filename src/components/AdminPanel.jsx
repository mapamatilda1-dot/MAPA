import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { S, Label, Toast, Modal } from '../styles.jsx';
import { ROLES, ROLES_LABELS } from '../roles';

export default function AdminPanel() {
  const [cfg, setCfg]           = useState({ oh_pct:15, bco_pct:5.5, fee_agencia:0, rebate_pct:2 });
  const [categorias, setCats]   = useState([]);
  const [clientes, setClis]     = useState([]);
  const [equipo, setEquipo]     = useState([]);
  const [newTeam, setNewTeam]   = useState({ nombre:'', email:'', cargo:'', es_productor:false, es_ejecutivo:false, es_creativo:false });
  const [editTeam, setEditTeam] = useState(null);
  const [usuarios, setUsuarios] = useState([]);
  const [toast, setToast]       = useState('');
  const [tab, setTab]           = useState('usuarios');
  const [saving, setSaving]     = useState(false);
  const [logoPreview, setLogoPreview] = useState(null);

  // Forms
  const [newCat,  setNewCat]  = useState('');
  const [newCli,  setNewCli]  = useState({ nombre:'', ruc:'', contacto:'', telefono:'', email:'', notas:'', fee_agencia:0, bco_aplica:false });
  const [editCli, setEditCli] = useState(null);
  const [newUser,  setNewUser]  = useState({ email:'', password:'', role:'ventas' });
  const [editUser, setEditUser] = useState(null);

  useEffect(() => {
    fetchAll();
    fetchUsuarios();
    const saved = localStorage.getItem('matilda_logo');
    if (saved) setLogoPreview(saved);
  }, []);

  async function fetchAll() {
    const [cfgR, catR, cliR, eqR] = await Promise.all([
      supabase.from('config').select('*').single(),
      supabase.from('categorias').select('*').order('nombre'),
      supabase.from('clientes').select('*').order('nombre'),
      supabase.from('equipo').select('*').order('nombre'),
    ]);
    if (cfgR.data)  setCfg(cfgR.data);
    if (catR.data)  setCats(catR.data);
    if (cliR.data)  setClis(cliR.data);
    if (eqR.data)   setEquipo(eqR.data);
  }

  function showToast(m) { setToast(m); setTimeout(() => setToast(''), 2500); }

  // ── Config ─────────────────────────────────────────────────
  async function saveCfg() {
    setSaving(true);
    const { error } = await supabase.from('config').upsert({ id:1, ...cfg });
    setSaving(false);
    if (error) { showToast('Error: ' + error.message); return; }
    showToast('Configuración guardada ✓');
  }

  // ── Categorías ─────────────────────────────────────────────
  async function addCat() {
    if (!newCat.trim()) return;
    const { error } = await supabase.from('categorias').insert({ nombre: newCat.trim().toUpperCase() });
    if (error) { showToast('Error: ' + error.message); return; }
    setNewCat(''); fetchAll(); showToast('Categoría agregada ✓');
  }
  async function deleteCat(id) {
    if (!window.confirm('¿Eliminar categoría?')) return;
    await supabase.from('categorias').delete().eq('id', id); fetchAll();
  }

  // ── Clientes ───────────────────────────────────────────────
  async function saveCli() {
    if (!newCli.nombre.trim()) return;
    const { error } = await supabase.from('clientes').insert(newCli);
    if (error) { showToast('Error: ' + error.message); return; }
    setNewCli({ nombre:'', ruc:'', contacto:'', telefono:'', email:'', notas:'' });
    fetchAll(); showToast('Cliente agregado ✓');
  }
  async function updateCli() {
    const { error } = await supabase.from('clientes').update(editCli).eq('id', editCli.id);
    if (error) { showToast('Error: ' + error.message); return; }
    setEditCli(null); fetchAll(); showToast('Cliente actualizado ✓');
  }
  async function deleteCli(id) {
    if (!window.confirm('¿Eliminar cliente?')) return;
    await supabase.from('clientes').delete().eq('id', id); fetchAll();
  }

  // ── Equipo (reemplaza Productores + Ejecutivos) ─────────────
  // Mantiene sincronizadas las tablas productores/ejecutivos que
  // ya usan Presupuestos.jsx y Briefs.jsx, para no romper nada.
  async function upsertByEmail(table, email, data) {
    if (!email) return supabase.from(table).insert(data);
    const { data: existing } = await supabase.from(table).select('id').eq('email', email).maybeSingle();
    if (existing) return supabase.from(table).update(data).eq('id', existing.id);
    return supabase.from(table).insert(data);
  }
  async function deleteByEmail(table, email) {
    if (!email) return;
    await supabase.from(table).delete().eq('email', email);
  }
  async function syncRosterTables(p, oldEmail) {
    // Si cambió el email, limpiar los registros viejos primero
    if (oldEmail && oldEmail !== p.email) {
      await deleteByEmail('productores', oldEmail);
      await deleteByEmail('ejecutivos', oldEmail);
    }
    const rosterData = { nombre: p.nombre, email: p.email, cargo: p.cargo };
    if (p.es_productor) await upsertByEmail('productores', p.email, rosterData);
    else await deleteByEmail('productores', p.email);
    if (p.es_ejecutivo) await upsertByEmail('ejecutivos', p.email, rosterData);
    else await deleteByEmail('ejecutivos', p.email);
  }

  async function saveTeam() {
    if (!newTeam.nombre.trim()) { showToast('Falta el nombre'); return; }
    if (!newTeam.email.trim()) { showToast('El email es necesario para asignar tareas y notificaciones'); return; }
    if (!newTeam.es_productor && !newTeam.es_ejecutivo && !newTeam.es_creativo) { showToast('Elegí al menos una categoría'); return; }
    const payload = { ...newTeam, nombre:newTeam.nombre.trim(), email:newTeam.email.trim().toLowerCase() };
    const { error } = await supabase.from('equipo').insert(payload);
    if (error) { showToast('Error: ' + error.message); return; }
    await syncRosterTables(payload);
    setNewTeam({ nombre:'', email:'', cargo:'', es_productor:false, es_ejecutivo:false, es_creativo:false });
    fetchAll(); showToast('Persona agregada al equipo ✓');
  }
  async function updateTeam() {
    const oldEmail = equipo.find(e => e.id === editTeam.id)?.email;
    const payload = { ...editTeam, email: (editTeam.email||'').trim().toLowerCase() };
    const { error } = await supabase.from('equipo').update({
      nombre: payload.nombre, email: payload.email, cargo: payload.cargo,
      es_productor: payload.es_productor, es_ejecutivo: payload.es_ejecutivo, es_creativo: payload.es_creativo,
    }).eq('id', editTeam.id);
    if (error) { showToast('Error: ' + error.message); return; }
    await syncRosterTables(payload, oldEmail);
    setEditTeam(null); fetchAll(); showToast('Actualizado ✓');
  }
  async function deleteTeam(id) {
    if (!window.confirm('¿Eliminar esta persona del equipo? También se quitará de Productores/Ejecutivos.')) return;
    const p = equipo.find(e => e.id === id);
    await supabase.from('equipo').delete().eq('id', id);
    if (p?.email) { await deleteByEmail('productores', p.email); await deleteByEmail('ejecutivos', p.email); }
    fetchAll();
  }

  // ── Usuarios (vía edge function admin-usuarios, con service_role) ──
  async function callAdminUsuarios(body) {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-usuarios`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session?.access_token}` },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) throw new Error(json.error || `Error ${res.status}`);
    return json;
  }

  async function fetchUsuarios() {
    try {
      const { usuarios: lista } = await callAdminUsuarios({ action: 'list' });
      setUsuarios(lista || []);
    } catch (e) {
      console.error('No se pudo listar usuarios:', e);
    }
  }

  async function createUser() {
    if (!newUser.email || !newUser.password) { showToast('Email y contraseña requeridos'); return; }
    try {
      await callAdminUsuarios({ action: 'create', email: newUser.email, password: newUser.password, role: newUser.role });
      setNewUser({ email:'', password:'', role:'ventas' });
      showToast('Usuario creado ✓');
      fetchUsuarios();
    } catch (e) { showToast('Error: ' + e.message); }
  }

  async function updateUserRole(userId, role) {
    try {
      await callAdminUsuarios({ action: 'updateRole', userId, role });
      showToast('Rol actualizado ✓');
      setEditUser(null);
      fetchUsuarios();
    } catch (e) { showToast('Error: ' + e.message); }
  }

  async function deleteUser(userId, email) {
    if (!window.confirm(`¿Eliminar el acceso de ${email}? No se puede deshacer.`)) return;
    try {
      await callAdminUsuarios({ action: 'delete', userId });
      showToast('Usuario eliminado ✓');
      fetchUsuarios();
    } catch (e) { showToast('Error: ' + e.message); }
  }

  // ── Logo ───────────────────────────────────────────────────
  function handleLogo(e) {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const data = ev.target.result;
      setLogoPreview(data);
      localStorage.setItem('matilda_logo', data);
    };
    reader.readAsDataURL(file);
  }

  // ── Backup ─────────────────────────────────────────────────
  async function downloadBackup() {
    showToast('Generando backup…');
    try {
      const [ppR, cliR, catR, eqR, liqR, cfgR, brR, prR] = await Promise.all([
        supabase.from('presupuestos').select('*'),
        supabase.from('clientes').select('*'),
        supabase.from('categorias').select('*'),
        supabase.from('equipo').select('*'),
        supabase.from('liquidaciones').select('*'),
        supabase.from('config').select('*'),
        supabase.from('briefs').select('*'),
        supabase.from('propuestas').select('*'),
      ]);
      const backup = {
        fecha: new Date().toISOString(), version: '2.0',
        tablas: {
          presupuestos:  ppR.data  || [],
          clientes:      cliR.data || [],
          categorias:    catR.data || [],
          equipo:        eqR.data  || [],
          liquidaciones: liqR.data || [],
          config:        cfgR.data || [],
          briefs:        brR.data  || [],
          propuestas:    prR.data  || [],
        }
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type:'application/json' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = `matilda_hub_backup_${new Date().toISOString().slice(0,10)}.json`;
      a.click(); URL.revokeObjectURL(url);
      showToast(`Backup descargado ✓`);
    } catch(e) { showToast('Error: ' + e.message); }
  }

  const TABS = [
    ['usuarios',    '👥 Usuarios'],
    ['equipo',      '🧩 Equipo'],
    ['clientes',    '🏢 Clientes'],
    ['categorias',  '🏷️ Categorías'],
    ['config',      '⚙️ Config'],
    ['logo',        '🖼️ Logo'],
    ['backup',      '💾 Backup'],
  ];

  const ROLES_LIST = [
    { id:'admin',      label:'Admin',       desc:'Acceso total al sistema' },
    { id:'ventas',     label:'Ventas',      desc:'CRM, briefs, ver propuestas y presupuestos' },
    { id:'creativo',   label:'Creativo',    desc:'Ver briefs, crear propuestas, calendario' },
    { id:'produccion', label:'Producción',  desc:'Briefs, presupuestos completos, implementaciones' },
    { id:'financiero', label:'Financiero',  desc:'Presupuestos, liquidaciones, aprobar estados' },
    { id:'mensajero',  label:'Mensajero',   desc:'Solo ve la captura de gastos (fotos de facturas) dentro de MAPA. Nada más' },
  ];

  return (
    <div>
      <h2 style={{ fontSize:20, fontWeight:700, color:'#013551', marginBottom:16, borderLeft:'4px solid #F39524', paddingLeft:10}}>Administración</h2>

      {/* Tabs */}
      <div style={{ display:'flex', gap:4, marginBottom:20, borderBottom:'2px solid #dde6ef', flexWrap:'wrap' }}>
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} style={{
            padding:'8px 14px', border:'none',
            borderBottom: tab===k ? '2px solid #C3114D' : '2px solid transparent',
            background:'none', cursor:'pointer', fontSize:13,
            fontWeight: tab===k ? 700 : 400,
            color: tab===k ? '#C3114D' : '#5a7a9a',
            marginBottom: -2,
          }}>{l}</button>
        ))}
      </div>

      {/* ── USUARIOS ── */}
      {tab === 'usuarios' && (
        <div>
          <div style={S.card}>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:6 }}>Crear nuevo usuario</h3>
            <p style={{ fontSize:12, color:'#8aa0b8', marginBottom:16 }}>El usuario recibirá acceso según el rol asignado.</p>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
              <div><Label>Email *</Label><input style={S.input} type="email" value={newUser.email} onChange={e=>setNewUser(p=>({...p,email:e.target.value}))} placeholder="usuario@matilda.agency"/></div>
              <div><Label>Contraseña *</Label><input style={S.input} type="password" value={newUser.password} onChange={e=>setNewUser(p=>({...p,password:e.target.value}))} placeholder="Mínimo 6 caracteres"/></div>
              <div style={{ gridColumn:'1/-1' }}>
                <Label>Rol</Label>
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(160px, 1fr))', gap:8, marginTop:4 }}>
                  {ROLES_LIST.map(r => (
                    <div key={r.id} onClick={() => setNewUser(p=>({...p,role:r.id}))} style={{
                      padding:'10px 12px', borderRadius:9, cursor:'pointer',
                      border: newUser.role===r.id ? '2px solid #013551' : '1px solid #dde6ef',
                      background: newUser.role===r.id ? '#e8eff4' : '#fff',
                    }}>
                      <div style={{ fontSize:13, fontWeight:600, color:'#013551' }}>{r.label}</div>
                      <div style={{ fontSize:11, color:'#8aa0b8', marginTop:2 }}>{r.desc}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <button style={{ ...S.btnPrimary, marginTop:14 }} onClick={createUser}>+ Crear usuario</button>
          </div>

          <div style={S.card}>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:14 }}>Usuarios actuales ({usuarios.length})</h3>
            <table style={S.table}>
              <thead><tr>{['Email','Rol','Creado',''].map(h=><th key={h} style={S.th}>{h}</th>)}</tr></thead>
              <tbody>
                {usuarios.map(u => (
                  <tr key={u.id}>
                    <td style={S.td}>{u.email}</td>
                    <td style={S.td}>
                      <select value={u.role} onChange={e=>updateUserRole(u.id, e.target.value)} style={{ ...S.select, fontSize:12, padding:'5px 8px' }}>
                        <option value="">Sin rol</option>
                        {ROLES_LIST.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                      </select>
                    </td>
                    <td style={S.td}>{u.created_at ? new Date(u.created_at).toLocaleDateString('es-EC') : '—'}</td>
                    <td style={S.td}><button style={S.btnRed} onClick={()=>deleteUser(u.id, u.email)}>🗑</button></td>
                  </tr>
                ))}
                {usuarios.length===0 && <tr><td colSpan={4} style={{ ...S.td, textAlign:'center', color:'#8aa0b8' }}>No se pudo cargar la lista de usuarios</td></tr>}
              </tbody>
            </table>
          </div>

          {/* Tabla de roles por rol */}
          <div style={S.card}>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:14 }}>Permisos por rol</h3>
            <div style={{ overflowX:'auto' }}>
              <table style={{ ...S.table, fontSize:12 }}>
                <thead>
                  <tr>
                    <th style={S.th}>Módulo</th>
                    {ROLES_LIST.map(r=><th key={r.id} style={{ ...S.th, textAlign:'center' }}>{r.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['CRM', '✅','✅','—','—','—','—'],
                    ['Clientes', '✅','✅','—','✅','✅','—'],
                    ['Proyectos/Briefs', '✅','✅','✅','✅','👁','—'],
                    ['Propuestas', '✅','👁','✅','✅','—','—'],
                    ['Calendario', '✅','✅','✅','✅','✅','—'],
                    ['Presupuestos', '✅','—','—','✅','✅','—'],
                    ['Liquidaciones', '✅','—','—','✅','✅','—'],
                    ['Implementaciones', '✅','—','—','✅','✅','—'],
                    ['Admin', '✅','—','—','—','—','—'],
                  ].map(([mod,...vals]) => (
                    <tr key={mod}>
                      <td style={{ ...S.td, fontWeight:500 }}>{mod}</td>
                      {vals.map((v,i) => <td key={i} style={{ ...S.td, textAlign:'center', color:v==='✅'?'#2e8b4e':v==='👁'?'#d97706':'#ccc' }}>{v}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p style={{ fontSize:11, color:'#8aa0b8', marginTop:8 }}>✅ Acceso completo · 👁 Solo lectura · — Sin acceso</p>
            </div>
          </div>
        </div>
      )}

      {/* ── EQUIPO (unifica Productores + Ejecutivos + Creativos) ── */}
      {tab === 'equipo' && (
        <div>
          <div style={S.card}>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:6 }}>Agregar persona al equipo</h3>
            <p style={{ fontSize:12, color:'#8aa0b8', marginBottom:16 }}>Un solo registro por persona. Marcá las categorías que le apliquen — eso decide en qué listas va a aparecer (Responsable de proyectos, asignación de presupuestos, tareas de Tráfico).</p>
            <div style={S.grid2}>
              <div><Label>Nombre completo *</Label><input style={S.input} value={newTeam.nombre} onChange={e=>setNewTeam(p=>({...p,nombre:e.target.value}))} placeholder="Ej: Juan Villao"/></div>
              <div><Label>Cargo</Label><input style={S.input} value={newTeam.cargo} onChange={e=>setNewTeam(p=>({...p,cargo:e.target.value}))} placeholder="Ej: Productor de Eventos"/></div>
              <div style={{ gridColumn:'1/-1' }}>
                <Label>Email * (debe ser el mismo con el que inicia sesión en MAPA)</Label>
                <input style={S.input} type="email" value={newTeam.email} onChange={e=>setNewTeam(p=>({...p,email:e.target.value}))} placeholder="Ej: juan@matilda.agency"/>
              </div>
              <div style={{ gridColumn:'1/-1' }}>
                <Label>Categorías *</Label>
                <div style={{ display:'flex', gap:16, marginTop:6 }}>
                  {[['es_productor','🎯 Productor'],['es_ejecutivo','👤 Ejecutivo'],['es_creativo','🎨 Creativo']].map(([k,l])=>(
                    <label key={k} style={{ display:'flex', alignItems:'center', gap:6, fontSize:13, cursor:'pointer', color:'#333' }}>
                      <input type="checkbox" checked={!!newTeam[k]} onChange={e=>setNewTeam(p=>({...p,[k]:e.target.checked}))} style={{ width:15, height:15, cursor:'pointer' }}/>
                      {l}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <button style={{ ...S.btnPrimary, marginTop:12 }} onClick={saveTeam}>+ Agregar al equipo</button>
          </div>

          {editTeam && (
            <div style={S.card}>
              <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:14 }}>Editar persona</h3>
              <div style={S.grid2}>
                <div><Label>Nombre</Label><input style={S.input} value={editTeam.nombre} onChange={e=>setEditTeam(p=>({...p,nombre:e.target.value}))}/></div>
                <div><Label>Cargo</Label><input style={S.input} value={editTeam.cargo||''} onChange={e=>setEditTeam(p=>({...p,cargo:e.target.value}))}/></div>
                <div style={{ gridColumn:'1/-1' }}><Label>Email</Label><input style={S.input} type="email" value={editTeam.email||''} onChange={e=>setEditTeam(p=>({...p,email:e.target.value}))}/></div>
                <div style={{ gridColumn:'1/-1' }}>
                  <Label>Categorías</Label>
                  <div style={{ display:'flex', gap:16, marginTop:6 }}>
                    {[['es_productor','🎯 Productor'],['es_ejecutivo','👤 Ejecutivo'],['es_creativo','🎨 Creativo']].map(([k,l])=>(
                      <label key={k} style={{ display:'flex', alignItems:'center', gap:6, fontSize:13, cursor:'pointer', color:'#333' }}>
                        <input type="checkbox" checked={!!editTeam[k]} onChange={e=>setEditTeam(p=>({...p,[k]:e.target.checked}))} style={{ width:15, height:15, cursor:'pointer' }}/>
                        {l}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <div style={{ display:'flex', gap:8, marginTop:12 }}>
                <button style={S.btnPrimary} onClick={updateTeam}>Guardar</button>
                <button style={S.btnSecondary} onClick={()=>setEditTeam(null)}>Cancelar</button>
              </div>
            </div>
          )}

          <div style={S.card}>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:14 }}>Equipo ({equipo.length})</h3>
            <table style={S.table}>
              <thead><tr>{['Nombre','Cargo','Email','Categorías',''].map(h=><th key={h} style={S.th}>{h}</th>)}</tr></thead>
              <tbody>
                {equipo.map(p=>(
                  <tr key={p.id}>
                    <td style={S.td}><strong>{p.nombre}</strong></td>
                    <td style={S.td}>{p.cargo}</td>
                    <td style={S.td}>{p.email||'—'}</td>
                    <td style={S.td}>
                      <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
                        {p.es_productor && <span style={{ fontSize:10, padding:'2px 7px', borderRadius:999, background:'#fdf5e8', color:'#C3114D', fontWeight:600 }}>Productor</span>}
                        {p.es_ejecutivo && <span style={{ fontSize:10, padding:'2px 7px', borderRadius:999, background:'#e8eff4', color:'#013551', fontWeight:600 }}>Ejecutivo</span>}
                        {p.es_creativo  && <span style={{ fontSize:10, padding:'2px 7px', borderRadius:999, background:'#f5f3ff', color:'#7c3aed', fontWeight:600 }}>Creativo</span>}
                      </div>
                    </td>
                    <td style={S.td}>
                      <div style={{ display:'flex', gap:4 }}>
                        <button style={S.btnSm} onClick={()=>setEditTeam({...p})}>✏️</button>
                        <button style={S.btnRed} onClick={()=>deleteTeam(p.id)}>🗑</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {equipo.length===0 && <tr><td colSpan={5} style={{ ...S.td, textAlign:'center', color:'#8aa0b8' }}>Sin personas en el equipo</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── CLIENTES ── */}
      {tab === 'clientes' && (
        <div>
          <div style={S.card}>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:14 }}>Agregar cliente</h3>
            <div style={S.grid2}>
              <div><Label>Nombre / Razón social *</Label><input style={S.input} value={newCli.nombre} onChange={e=>setNewCli(p=>({...p,nombre:e.target.value}))}/></div>
              <div><Label>RUC / Cédula</Label><input style={S.input} value={newCli.ruc} onChange={e=>setNewCli(p=>({...p,ruc:e.target.value}))}/></div>
              <div><Label>Contacto</Label><input style={S.input} value={newCli.contacto} onChange={e=>setNewCli(p=>({...p,contacto:e.target.value}))}/></div>
              <div><Label>Teléfono</Label><input style={S.input} value={newCli.telefono} onChange={e=>setNewCli(p=>({...p,telefono:e.target.value}))}/></div>
              <div style={{ gridColumn:'1/-1' }}><Label>Email</Label><input style={S.input} type="email" value={newCli.email} onChange={e=>setNewCli(p=>({...p,email:e.target.value}))}/></div>
              <div>
                <Label>Fee agencia (%)</Label>
                <input type="number" step="0.1" min="0" style={S.input} value={newCli.fee_agencia||0} onChange={e=>setNewCli(p=>({...p,fee_agencia:parseFloat(e.target.value)||0}))}/>
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:10, paddingTop:20 }}>
                <input type="checkbox" id="bco_new" checked={!!newCli.bco_aplica} onChange={e=>setNewCli(p=>({...p,bco_aplica:e.target.checked}))} style={{ width:16, height:16, cursor:'pointer' }}/>
                <label htmlFor="bco_new" style={{ fontSize:13, cursor:'pointer', color:'#333' }}>Aplica BCO</label>
              </div>
              <div style={{ gridColumn:'1/-1' }}><Label>Notas</Label><textarea style={{ ...S.input, minHeight:60, resize:'vertical' }} value={newCli.notas} onChange={e=>setNewCli(p=>({...p,notas:e.target.value}))}/></div>
            </div>
            <button style={{ ...S.btnPrimary, marginTop:12 }} onClick={saveCli}>+ Agregar cliente</button>
          </div>
          <div style={S.card}>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:14 }}>Clientes ({clientes.length})</h3>
            <table style={S.table}>
              <thead><tr>{['Nombre','RUC','Contacto','Email','Fee %','BCO',''].map(h=><th key={h} style={S.th}>{h}</th>)}</tr></thead>
              <tbody>
                {clientes.map(c=>(
                  <tr key={c.id}>
                    <td style={S.td}><strong>{c.nombre}</strong></td>
                    <td style={S.td}>{c.ruc}</td>
                    <td style={S.td}>{c.contacto}</td>
                    <td style={S.td}>{c.email}</td>
                    <td style={S.td}>{c.fee_agencia > 0 ? `${c.fee_agencia}%` : '—'}</td>
                    <td style={S.td}>{c.bco_aplica ? '✅' : '—'}</td>
                    <td style={S.td}>
                      <div style={{ display:'flex', gap:4 }}>
                        <button style={S.btnSm} onClick={()=>setEditCli({...c})}>✏️</button>
                        <button style={S.btnRed} onClick={()=>deleteCli(c.id)}>🗑</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {clientes.length===0 && <tr><td colSpan={7} style={{ ...S.td, textAlign:'center', color:'#8aa0b8' }}>Sin clientes</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── CATEGORÍAS ── */}
      {tab === 'categorias' && (
        <div style={S.card}>
          <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:16 }}>Categorías de ítems</h3>
          <div style={{ display:'flex', gap:8, marginBottom:16 }}>
            <input style={{ ...S.input, flex:1 }} value={newCat} onChange={e=>setNewCat(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addCat()} placeholder="Nueva categoría…"/>
            <button style={S.btnPrimary} onClick={addCat}>+ Agregar</button>
          </div>
          <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
            {categorias.map(c=>(
              <div key={c.id} style={{ display:'flex', alignItems:'center', gap:6, background:'#e8eff4', border:'1px solid #c8d8e8', borderRadius:6, padding:'5px 10px' }}>
                <span style={{ fontSize:13, fontWeight:600, color:'#013551' }}>{c.nombre}</span>
                <button onClick={()=>deleteCat(c.id)} style={{ background:'none', border:'none', cursor:'pointer', color:'#C3114D', fontSize:14 }}>✕</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── CONFIG ── */}
      {tab === 'config' && (
        <div style={S.card}>
          <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:6 }}>Porcentajes globales de presupuestos</h3>
          <p style={{ fontSize:12, color:'#8aa0b8', marginBottom:16 }}>⚠️ Solo aplica a presupuestos nuevos creados después del cambio.</p>
          <div style={S.grid4}>
            {[['OH (%)','oh_pct'],['BCO (%)','bco_pct'],['Fee agencia (%)','fee_agencia'],['Rebate (%)','rebate_pct']].map(([l,k])=>(
              <div key={k}><Label>{l}</Label><input type="number" step="0.1" style={S.input} value={cfg[k]??0} onChange={e=>setCfg(p=>({...p,[k]:parseFloat(e.target.value)??0}))}/></div>
            ))}
          </div>
          <div style={{ marginTop:16 }}>
            <button style={S.btnPrimary} onClick={saveCfg} disabled={saving}>{saving?'Guardando…':'💾 Guardar configuración'}</button>
          </div>
        </div>
      )}

      {/* ── LOGO ── */}
      {tab === 'logo' && (
        <div style={S.card}>
          <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:16 }}>🖼️ Logo de Matilda</h3>
          <p style={{ fontSize:13, color:'#5a7a9a', marginBottom:16 }}>El logo aparece en el header y en todos los PDFs generados.</p>
          <div style={{ display:'flex', alignItems:'flex-start', gap:24 }}>
            <div style={{ flex:1 }}>
              <Label>Subir logo (PNG con fondo transparente ideal)</Label>
              <input type="file" accept="image/*" onChange={handleLogo} style={{ marginTop:8, fontSize:13 }}/>
            </div>
            <div style={{ textAlign:'center' }}>
              <Label>Vista previa</Label>
              <div style={{ marginTop:8, padding:12, background:'#013551', borderRadius:8, minWidth:160, minHeight:80, display:'flex', alignItems:'center', justifyContent:'center' }}>
                {logoPreview
                  ? <img src={logoPreview} alt="logo" style={{ maxHeight:60, maxWidth:140, objectFit:'contain' }}/>
                  : <span style={{ color:'#8ab4d4', fontSize:12 }}>Sin logo</span>
                }
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── BACKUP ── */}
      {tab === 'backup' && (
        <div>
          <div style={S.card}>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:8 }}>💾 Copia de seguridad</h3>
            <p style={{ fontSize:13, color:'#5a7a9a', marginBottom:20, lineHeight:1.6 }}>
              Descargá un archivo JSON con todos los datos: presupuestos, ítems, clientes, equipo, briefs, propuestas, liquidaciones y configuración.
            </p>
            <div style={{ background:'#f0f4f8', borderRadius:10, padding:20, marginBottom:16, display:'flex', alignItems:'center', gap:20 }}>
              <div style={{ fontSize:48 }}>📦</div>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:15, fontWeight:700, color:'#013551', marginBottom:4 }}>Backup completo Matilda Hub</div>
                <div style={{ fontSize:13, color:'#5a7a9a' }}>Presupuestos · Clientes · Briefs · Propuestas · Equipo · Liquidaciones · Config</div>
                <div style={{ fontSize:12, color:'#8aa0b8', marginTop:4 }}>Formato JSON · v2.0</div>
              </div>
              <button style={{ ...S.btnPrimary, padding:'12px 24px', fontSize:15, background:'#2e8b4e' }} onClick={downloadBackup}>
                ⬇ Descargar backup
              </button>
            </div>
            <div style={{ background:'#fff8e6', border:'1px solid #f0d080', borderRadius:8, padding:'12px 16px' }}>
              <div style={{ fontSize:13, fontWeight:700, color:'#7a5500', marginBottom:4 }}>📅 Recomendación</div>
              <div style={{ fontSize:12, color:'#a07020', lineHeight:1.6 }}>
                Hacé un backup <strong>una vez por semana</strong> y guardalo en Google Drive en una carpeta "Backups Matilda". Nombrá cada archivo con la fecha para tener historial.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modales edición */}
      {editCli && (
        <Modal title="Editar cliente" onClose={()=>setEditCli(null)}>
          <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
            <div><Label>Nombre</Label><input style={S.input} value={editCli.nombre} onChange={e=>setEditCli(p=>({...p,nombre:e.target.value}))}/></div>
            <div><Label>RUC</Label><input style={S.input} value={editCli.ruc||''} onChange={e=>setEditCli(p=>({...p,ruc:e.target.value}))}/></div>
            <div><Label>Contacto</Label><input style={S.input} value={editCli.contacto||''} onChange={e=>setEditCli(p=>({...p,contacto:e.target.value}))}/></div>
            <div><Label>Teléfono</Label><input style={S.input} value={editCli.telefono||''} onChange={e=>setEditCli(p=>({...p,telefono:e.target.value}))}/></div>
            <div><Label>Email</Label><input style={S.input} value={editCli.email||''} onChange={e=>setEditCli(p=>({...p,email:e.target.value}))}/></div>
            <div>
              <Label>Fee agencia (%)</Label>
              <input type="number" step="0.1" min="0" style={S.input} value={editCli.fee_agencia||0} onChange={e=>setEditCli(p=>({...p,fee_agencia:parseFloat(e.target.value)||0}))}/>
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:10, paddingTop:8 }}>
              <input type="checkbox" id="bco_edit" checked={!!editCli.bco_aplica} onChange={e=>setEditCli(p=>({...p,bco_aplica:e.target.checked}))} style={{ width:16, height:16, cursor:'pointer' }}/>
              <label htmlFor="bco_edit" style={{ fontSize:13, cursor:'pointer', color:'#333' }}>Aplica BCO</label>
            </div>
            <div style={{ display:'flex', gap:8, justifyContent:'flex-end', marginTop:8 }}>
              <button style={S.btnSecondary} onClick={()=>setEditCli(null)}>Cancelar</button>
              <button style={S.btnPrimary} onClick={updateCli}>Guardar</button>
            </div>
          </div>
        </Modal>
      )}

      <Toast msg={toast}/>
    </div>
  );
}
