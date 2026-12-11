import { useEffect, useState } from 'react';
import Solicitudes from './screens/Solicitudes.jsx';
import Capturar from './screens/Capturar.jsx';
import MisGastos from './screens/MisGastos.jsx';
import './gastos.css';

const KEY = 'gastos.solicitud';

// Captura de comprobantes (fotos de facturas) dentro de MAPA.
// - embebido: se muestra como una pestaña más de MAPA.
// - sin embebido (mensajero): pantalla completa, con botón Salir.
export default function GastosApp({ user, onSalir, embebido = false }) {
  const [sol, setSol] = useState(null);
  const [verGastos, setVerGastos] = useState(false);

  // Recordar la última solicitud para no volver a elegirla en cada compra
  useEffect(() => {
    try { const s = localStorage.getItem(KEY); if (s) setSol(JSON.parse(s)); } catch { /* sin almacenamiento */ }
  }, []);
  function elegir(s) {
    setSol(s);
    try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* ok */ }
  }
  const salir = embebido ? undefined : () => { elegir(null); setVerGastos(false); onSalir && onSalir(); };

  return (
    <div className={'gx' + (embebido ? ' emb' : '')}>
      {verGastos
        ? <MisGastos user={user} onVolver={() => setVerGastos(false)} onSalir={salir} />
        : sol
          ? <Capturar user={user} sol={sol} onCambiar={() => elegir(null)} onSalir={salir} />
          : <Solicitudes user={user} onElegir={elegir} onMisGastos={() => setVerGastos(true)} onSalir={salir} />}
    </div>
  );
}
