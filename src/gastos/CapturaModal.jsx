import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import Capturar from './screens/Capturar.jsx';
import './gastos.css';

// Captura de una factura (foto + lectura automática) para una solicitud concreta,
// abierta desde la liquidación. Al cerrar, la liquidación trae sola lo capturado.
export default function CapturaModal({ sol, onCerrar }) {
  const [user, setUser] = useState(null);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setUser(data?.user || null)); }, []);
  return (
    <div className="gx" style={{ position: 'fixed', inset: 0, zIndex: 400, overflow: 'auto' }}>
      {user
        ? <Capturar user={user} sol={sol} onCambiar={onCerrar} etiquetaCambiar="Cerrar y traer a la liquidación" />
        : <div className="center"><div className="card"><span className="spin" />Cargando…</div></div>}
    </div>
  );
}
