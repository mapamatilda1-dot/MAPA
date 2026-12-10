import { useState, useEffect } from 'react';
import { supabase } from './lib/supabase';
import { getNavTabs, ROLES_LABELS, canAccessAdmin } from './roles';
import Login from './components/Login';
import CRM from './components/CRM';
import Briefs from './components/Briefs';
import Propuestas from './components/Propuestas';
import BuscadorGlobal from './components/BuscadorGlobal';
import Trafico from './components/Trafico';
import Calendario from './components/Calendario';
import Presupuestos from './components/Presupuestos';
import Contratos from './components/Contratos';
import LOGO_BASE64 from './logoBase64';
import LiquidacionesTab from './components/LiquidacionesTab';
import Implementaciones from './components/Implementaciones';
import AdminPanel from './components/AdminPanel';
import Proformas from './components/Proformas';
import Solicitudes from './components/Solicitudes';
import Dashboard from './components/Dashboard';
import Notificaciones from './components/Notificaciones';
import ActaPublica from './components/ActaPublica';
import ActasEntrega from './components/ActasEntrega';
import ScoutingPublico from './components/ScoutingPublico';
import ScoutingTab from './components/ScoutingTab';
import InformePublico from './components/InformePublico';
import AsistenteIA from './AsistenteIA';


// Estilos globales de marca (Brand Book 2026): azul #013551, magenta #C3114D, naranja #F39524
const ESTILO_MARCA = `
@import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600&display=swap');
:root { --m-azul:#013551; --m-magenta:#C3114D; --m-naranja:#F39524; --m-fondo:#f6f1f4; }
body { font-family: 'Outfit', 'Neulis Alt', system-ui, -apple-system, 'Segoe UI', sans-serif; background: var(--m-fondo); }
button, input, select, textarea { font-family: inherit; }
`;

// Placeholders — se reemplazarán en las fases siguientes
const Placeholder = ({ nombre }) => (
  <div style={{ padding: '2rem', color: '#888', fontSize: 15, textAlign: 'center' }}>
    <div style={{ fontSize: 32, marginBottom: 12 }}>🚧</div>
    <div style={{ fontWeight: 500 }}>{nombre}</div>
    <div style={{ fontSize: 13, marginTop: 6 }}>En construcción — Fase siguiente</div>
  </div>
);

// Tab labels y orden visual
const TAB_CONFIG = {
  notificaciones:   { label: 'Notificaciones', icon: '🔔' },
  crm:              { label: 'CRM',            icon: '◎' },
  briefs:           { label: 'Proyectos',       icon: '◇' },
  propuestas:       { label: 'Propuestas',      icon: '◈' },
  trafico:          { label: 'Tráfico',         icon: '🗂️' },
  proformas:        { label: 'Proformas',       icon: '📋' },
  presupuestos:     { label: 'Presupuestos',    icon: '💰' },
  contratos:        { label: 'Contratos',       icon: '📑' },
  solicitudes:      { label: 'Solicitudes',     icon: '📤' },
  liquidaciones:    { label: 'Liquidaciones',   icon: '🧾' },
  calendario:       { label: 'Calendario',      icon: '📅' },
  implementaciones: { label: 'Implementac.',    icon: '⚙️' },
  actas:            { label: 'Actas entrega',   icon: '📝' },
  scouting:         { label: 'Scouting',         icon: '📍' },
  dashboard:        { label: 'Dashboard',       icon: '📊' },
  admin_panel:      { label: 'Admin',           icon: '⚙' },
};

// 8 grupos principales de navegación. Los que tienen 'tabs' con más de 1 elemento
// muestran una segunda fila con sub-pestañas cuando están activos.
const NAV_GROUPS = [
  { id: 'notificaciones',   label: 'Notificaciones', icon: '🔔', tabs: ['notificaciones'] },
  { id: 'calendario',       label: 'Calendario',     icon: '📅', tabs: ['calendario'] },
  { id: 'trafico',          label: 'Tráfico',        icon: '🗂️', tabs: ['trafico'] },
  { id: 'crm',              label: 'CRM',             icon: '◎', tabs: ['crm'] },
  { id: 'creatividad',      label: 'Creatividad',    icon: '◈', tabs: ['briefs'] },
  { id: 'produccion',       label: 'Producción',     icon: '💰', tabs: ['presupuestos', 'contratos', 'proformas', 'scouting', 'solicitudes', 'liquidaciones', 'actas'] },
  { id: 'implementaciones', label: 'Implementac.',   icon: '⚙️', tabs: ['implementaciones'] },
  { id: 'dashboard',        label: 'Dashboard',      icon: '📊', tabs: ['dashboard'] },
  { id: 'admin_panel',      label: 'Admin',          icon: '⚙', tabs: ['admin_panel'] },
];

// Ruta pública sin login: /acta/{token}, /scouting/{token}, /informe/{token}
function checkPublicRoute() {
  const path = window.location.pathname;
  let match = path.match(/^\/acta\/([a-zA-Z0-9]+)/);
  if (match) return { type: 'acta', token: match[1] };
  match = path.match(/^\/scouting\/([a-zA-Z0-9]+)/);
  if (match) return { type: 'scouting', token: match[1] };
  match = path.match(/^\/informe\/([a-zA-Z0-9]+)/);
  if (match) return { type: 'informe', token: match[1] };
  return null;
}

export default function App() {
  const publicRoute = checkPublicRoute();
  const [session, setSession]   = useState(null);
  const [loading, setLoading]   = useState(true);
  const [activeTab, setActiveTab] = useState(null);
  const [pptoInicial, setPptoInicial] = useState(null);
  const [abrir, setAbrir] = useState(null); // {tab,id,texto} desde el buscador global
  const [liqInicial, setLiqInicial]   = useState(null); // desde el botón "Liquidar" de una solicitud

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, s) => {
      setSession(s);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Cuando cambia el usuario, setear tab inicial según su rol
  useEffect(() => {
    if (!session) { setActiveTab(null); return; }
    const role = session.user?.app_metadata?.role || 'produccion';
    const userEmail = session.user?.email || '';
    const tabs = getNavTabs(role);
    if (userEmail === 'mariajose@matilda.agency') {
      setActiveTab('notificaciones');
    } else {
      setActiveTab(role === 'admin' ? 'calendario' : (tabs[0] || 'briefs'));
    }
  }, [session?.user?.id]);

  // Ruta pública sin login: proveedor/externo accede sin pasar por auth
  if (publicRoute) {
    if (publicRoute.type === 'acta')     return <ActaPublica token={publicRoute.token} />;
    if (publicRoute.type === 'scouting') return <ScoutingPublico token={publicRoute.token} />;
    if (publicRoute.type === 'informe')  return <InformePublico token={publicRoute.token} />;
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#888' }}>
      Cargando...
    </div>
  );

  if (!session) return <Login />;

  // Mensajero: su cuenta es solo para la app Matilda · Gastos, no para MAPA
  if (session.user?.app_metadata?.role === 'mensajero') {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#013551', padding: 20 }}>
        <div style={{ background: '#fff', borderRadius: 12, padding: 24, maxWidth: 380, textAlign: 'center' }}>
          <h2 style={{ margin: '0 0 8px', color: '#013551' }}>Cuenta solo para Gastos</h2>
          <p style={{ color: '#5a7a9a', fontSize: 14 }}>Tu usuario es para la app <b>Matilda · Gastos</b> (captura de comprobantes). No tiene acceso a MAPA.</p>
          <button onClick={() => supabase.auth.signOut()} style={{ marginTop: 12, padding: '10px 18px', borderRadius: 8, border: 'none', background: '#C3114D', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Salir</button>
        </div>
      </div>
    );
  }

  const role     = session.user?.app_metadata?.role || 'produccion';
  const email    = session.user?.email || '';
  const initials = email.slice(0, 2).toUpperCase();
  // Contratos: solo admin y financiero (la base de datos también lo hace cumplir)
  const tabs     = [...getNavTabs(role), ...(['admin', 'financiero'].includes(role) ? ['contratos'] : [])];

  function irDesdeBuscador(r) { setAbrir({ ...r, n: Date.now() }); setActiveTab(r.tab); }

  async function logout() {
    await supabase.auth.signOut();
  }

  function renderContent() {
    switch (activeTab) {
      case 'notificaciones':   return <Notificaciones userEmail={email} userRole={role} onNavigate={({tab, id}) => { if(id && tab==='presupuestos') setPptoInicial(id); setActiveTab(tab); }}/>;
      case 'crm':              return <CRM userRole={role} />;
      case 'briefs':           return <Briefs userRole={role} userEmail={email} abrirId={abrir?.tab==='briefs'?abrir.id:null} onAbierto={()=>setAbrir(null)} />;
      case 'propuestas':       return <Propuestas userRole={role} userEmail={email} />;
      case 'trafico':          return <Trafico userRole={role} userEmail={email} />;
      case 'proformas':        return <Proformas userRole={role} userEmail={email} />;
      case 'presupuestos':     return <Presupuestos userRole={role} userEmail={email} logoUrl={null} abrirId={abrir?.tab==='presupuestos'?abrir.id:null} onAbierto={()=>setAbrir(null)} onNavigate={(tab,pptoId)=>{if(pptoId)setPptoInicial(pptoId);setActiveTab(tab);}} />;
      case 'solicitudes':      return <Solicitudes userRole={role} userEmail={email} userName={email.split('@')[0]} busquedaInicial={abrir?.tab==='solicitudes'?abrir.texto:null} onBusquedaUsada={()=>setAbrir(null)} presupuesto_id_inicial={pptoInicial} onClearPptoInicial={()=>setPptoInicial(null)} onLiquidar={x=>{setLiqInicial(x);setActiveTab('liquidaciones');}}/>;
      case 'contratos':        return <Contratos userRole={role} userEmail={email} abrirId={abrir?.tab==='contratos'?abrir.id:null} onAbierto={()=>setAbrir(null)} />;
      case 'liquidaciones':    return <LiquidacionesTab userRole={role} userEmail={email} inicial={liqInicial} onClearInicial={()=>setLiqInicial(null)} />;
      case 'actas':            return <ActasEntrega userEmail={email} />;
      case 'scouting':         return <ScoutingTab userEmail={email} />;
      case 'calendario':       return <Calendario />;
      case 'implementaciones': return <Implementaciones userRole={role} />;
      case 'dashboard':        return <Dashboard />;
      case 'admin_panel':      return <AdminPanel />;
      default:                 return <Placeholder nombre="Seleccioná una sección" />;
    }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#f6f1f4' }}>
      <style>{ESTILO_MARCA}</style>
      {/* Header + franja de marca */}
      <div style={{ position: 'sticky', top: 0, zIndex: 100 }}>
      <header style={{
        background: '#013551', color: '#fff',
        display: 'flex', alignItems: 'center',
        padding: '0 1.5rem', height: 56, gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
          <img src={LOGO_BASE64} alt="Matilda Event Designers" style={{ height: 44, width: 'auto', display: 'block' }} />
          <div style={{ width: 1, height: 28, background: 'rgba(255,255,255,.25)' }} />
          <div style={{ fontSize: 15, fontWeight: 600, letterSpacing: '.2em', color: '#F39524' }}>MAPA</div>
        </div>

        <BuscadorGlobal role={role} email={email} tabs={tabs} onIr={irDesdeBuscador} />

        {/* Rol badge */}
        <div style={{
          background: '#C3114D', borderRadius: 20,
          padding: '3px 11px', fontSize: 11, fontWeight: 500,
          textTransform: 'uppercase', letterSpacing: '.06em',
        }}>
          {ROLES_LABELS[role] || role}
        </div>

        {/* User chip */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{
            width: 30, height: 30, borderRadius: '50%',
            background: '#F39524', color: '#013551',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 12, fontWeight: 600,
          }}>{initials}</div>
          <span style={{ fontSize: 12, opacity: 0.9 }}>{email}</span>
        </div>

        <button onClick={logout} style={{
          background: 'transparent', border: '1px solid rgba(255,255,255,0.45)',
          color: '#fff', borderRadius: 8, padding: '4px 12px',
          fontSize: 12, cursor: 'pointer',
        }}>
          Salir
        </button>
      </header>
      <div style={{ height: 4, background: 'linear-gradient(90deg,#C3114D 0%,#C3114D 50%,#F39524 50%,#F39524 100%)' }} />
      </div>

      {/* Navigation — fila 1: grupos principales */}
      <nav style={{
        background: '#fff', borderBottom: '1px solid #eadfe5',
        display: 'flex', padding: '0 1.5rem', overflowX: 'auto',
        gap: 2,
      }}>
        {NAV_GROUPS.map(group => {
          const visibleSubTabs = group.tabs.filter(t => tabs.includes(t));
          if (visibleSubTabs.length === 0) return null;
          const isActiveGroup = visibleSubTabs.includes(activeTab);
          return (
            <button
              key={group.id}
              onClick={() => setActiveTab(visibleSubTabs.includes(activeTab) ? activeTab : visibleSubTabs[0])}
              style={{
                display: 'flex', alignItems: 'center', gap: 5,
                padding: '13px 14px', background: 'transparent',
                border: 'none', borderBottom: isActiveGroup ? '3px solid #C3114D' : '3px solid transparent',
                fontSize: 13, fontWeight: isActiveGroup ? 600 : 400,
                color: isActiveGroup ? '#C3114D' : '#5b6b7d',
                cursor: 'pointer', whiteSpace: 'nowrap',
                transition: 'color .15s, border-color .15s',
              }}
            >
              {group.label}
            </button>
          );
        })}
      </nav>

      {/* Navigation — fila 2: sub-pestañas del grupo activo (solo si tiene más de 1) */}
      {(() => {
        const activeGroup = NAV_GROUPS.find(g => g.tabs.includes(activeTab));
        const visibleSubTabs = activeGroup ? activeGroup.tabs.filter(t => tabs.includes(t)) : [];
        if (!activeGroup || visibleSubTabs.length <= 1) return null;
        return (
          <nav style={{
            background: '#fdeef3', borderBottom: '1px solid #f3d3df',
            display: 'flex', padding: '8px 1.5rem', overflowX: 'auto',
            gap: 6,
          }}>
            {visibleSubTabs.map(tab => {
              const cfg = TAB_CONFIG[tab] || { label: tab, icon: '' };
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 5,
                    padding: '5px 14px', borderRadius: 999,
                    border: 'none', background: isActive ? '#013551' : 'transparent',
                    fontSize: 12, fontWeight: isActive ? 500 : 400,
                    color: isActive ? '#fff' : '#013551',
                    cursor: 'pointer', whiteSpace: 'nowrap',
                    transition: 'color .15s, border-color .15s',
                  }}
                >
                  {cfg.label}
                </button>
              );
            })}
          </nav>
        );
      })()}

      {/* Content */}
      <main style={{ flex: 1, padding: '1.5rem', maxWidth: 1200, width: '100%', margin: '0 auto' }}>
        {renderContent()}
      </main>

      <AsistenteIA/>
    </div>
  );
}
