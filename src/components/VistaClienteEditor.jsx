import { useState } from 'react';
import { calcItem, fmt } from '../calc';

// Vista del cliente: lo que se imprime en el PDF del cliente puede diferir de los ítems reales.
// Los ítems reales (proveedores, costos, liquidaciones, solicitudes) NO cambian nunca.
const nuevoId = () => (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 'l' + Math.random().toString(36).slice(2);
const r2 = n => Math.round(Number(n || 0) * 100) / 100;
const totalLinea = l => calcItem({ cantidad: l.cantidad, dias: l.dias, precio_unit: l.precio_unit }).precio;

export default function VistaClienteEditor({ p, setP }) {
  const lineas = p.items_cliente || [];
  const [sel, setSel] = useState(new Set());

  const itemsReales = (p.items || []).filter(it => !it._type);
  const sumaReal = r2(itemsReales.reduce((a, it) => a + calcItem(it).precio, 0));
  const sumaVista = r2(lineas.reduce((a, l) => a + totalLinea(l), 0));
  const dif = r2(sumaVista - sumaReal);
  const subcats = [...new Set([...(p.items || []).filter(it => it._type === 'subcat').map(it => it.subcategoria), ...lineas.map(l => l.subcategoria)].filter(Boolean))];

  const set = (arr, activar) => setP(prev => ({ ...prev, items_cliente: arr, ...(activar ? { usar_vista_cliente: true } : {}) }));
  const upd = (id, campo, valor) => set(lineas.map(l => l.id === id ? { ...l, [campo]: valor } : l));
  const num = v => v === '' ? '' : Number(v);

  function copiarDesdeItems() {
    if (lineas.length > 0 && !window.confirm('Esto reemplaza la vista actual con una copia de los ítems reales. ¿Continuar?')) return;
    let sc = 'Servicios'; const out = [];
    (p.items || []).forEach(it => {
      if (it._type === 'subcat') { sc = it.subcategoria || 'Servicios'; return; }
      if (it._type) return;
      const c = calcItem(it);
      out.push({ id: nuevoId(), subcategoria: sc, item: it.item || '', detalle: it.detalle || '', cantidad: c.cantidad, dias: c.dias, precio_unit: c.precioU });
    });
    set(out, true); setSel(new Set());
  }
  function agregar() { set([...lineas, { id: nuevoId(), subcategoria: lineas[lineas.length - 1]?.subcategoria || 'Servicios', item: '', detalle: '', cantidad: 1, dias: 1, precio_unit: 0 }], true); }
  function quitar(id) { set(lineas.filter(l => l.id !== id)); setSel(prev => { const n = new Set(prev); n.delete(id); return n; }); }
  function mover(i, d) { const j = i + d; if (j < 0 || j >= lineas.length) return; const a = [...lineas]; [a[i], a[j]] = [a[j], a[i]]; set(a); }
  function unir() {
    const ids = lineas.filter(l => sel.has(l.id));
    if (ids.length < 2) { alert('Marca al menos 2 líneas para unirlas.'); return; }
    const nombre = window.prompt('¿Cómo se llamará la línea unida? (ej.: Coordinación general)', 'Coordinación general');
    if (!nombre) return;
    const total = r2(ids.reduce((a, l) => a + totalLinea(l), 0));
    const primera = lineas.findIndex(l => sel.has(l.id));
    const nueva = { id: nuevoId(), subcategoria: lineas[primera].subcategoria, item: nombre, detalle: '', cantidad: 1, dias: 1, precio_unit: total };
    const resto = lineas.filter(l => !sel.has(l.id));
    const pos = lineas.slice(0, primera).filter(l => !sel.has(l.id)).length;
    resto.splice(pos, 0, nueva);
    set(resto, true); setSel(new Set());
  }

  const inp = { padding: '5px 7px', border: '1px solid #c8d8e8', borderRadius: 6, fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box', width: '100%' };
  const cuadra = Math.abs(dif) < 0.005;

  return (
    <div>
      <div style={{ background: '#e8eff4', border: '1px solid #c8d8e8', borderRadius: 10, padding: '12px 14px', marginBottom: 12, fontSize: 12, color: '#013551', lineHeight: 1.5 }}>
        <b>Vista del cliente.</b> Aquí armas lo que el cliente verá en el PDF: puedes cambiar nombres y descripciones, unir líneas o repartir un valor. Los ítems reales (proveedores, costos, liquidaciones) no cambian.
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: '#013551', cursor: 'pointer' }}>
          <input type="checkbox" checked={!!p.usar_vista_cliente} disabled={lineas.length === 0} onChange={e => setP(prev => ({ ...prev, usar_vista_cliente: e.target.checked }))} />
          Usar esta vista en el PDF del cliente
        </label>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={copiarDesdeItems} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #013551', background: '#fff', color: '#013551', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Copiar desde los ítems</button>
        <button type="button" onClick={unir} disabled={sel.size < 2} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #C3114D', background: '#fff', color: '#C3114D', fontSize: 12, fontWeight: 600, cursor: sel.size < 2 ? 'default' : 'pointer', opacity: sel.size < 2 ? .5 : 1 }}>Unir marcadas ({sel.size})</button>
        <button type="button" onClick={agregar} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #F39524', background: '#fff', color: '#b45309', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>+ Línea</button>
      </div>

      <div style={{ padding: '10px 14px', borderRadius: 10, marginBottom: 12, fontSize: 13, fontWeight: 600, background: cuadra ? '#e6f6ec' : '#fdeef3', color: cuadra ? '#1d7a43' : '#C3114D', border: '1px solid ' + (cuadra ? '#bfe5cd' : '#f3b6c8') }}>
        Suma de la vista: {fmt(sumaVista)} · Presupuesto real: {fmt(sumaReal)} ·{' '}
        {cuadra ? 'Cuadra ✓' : (dif > 0 ? 'La vista tiene ' + fmt(dif) + ' de MÁS' : 'A la vista le faltan ' + fmt(-dif))}
      </div>

      {lineas.length === 0 && <div style={{ textAlign: 'center', padding: '2rem', color: '#8aa0b8', fontSize: 13 }}>Todavía no hay vista del cliente. Pulsa "Copiar desde los ítems" para empezar.</div>}

      {lineas.map((l, i) => (
        <div key={l.id} style={{ border: '1px solid #dde6ef', borderLeft: '4px solid ' + (sel.has(l.id) ? '#C3114D' : '#F39524'), borderRadius: 10, padding: 10, marginBottom: 8, background: '#fff' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
            <input type="checkbox" checked={sel.has(l.id)} onChange={e => setSel(prev => { const n = new Set(prev); e.target.checked ? n.add(l.id) : n.delete(l.id); return n; })} />
            <input list="vc-subcats" value={l.subcategoria || ''} onChange={e => upd(l.id, 'subcategoria', e.target.value)} placeholder="Sección (ej. Logística)" style={{ ...inp, width: 200, fontWeight: 700, color: '#013551' }} />
            <span style={{ flex: 1 }} />
            <button type="button" onClick={() => mover(i, -1)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#5a7a9a' }}>↑</button>
            <button type="button" onClick={() => mover(i, 1)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#5a7a9a' }}>↓</button>
            <button type="button" onClick={() => quitar(l.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#C3114D', fontWeight: 700 }}>✕</button>
          </div>
          <input value={l.item || ''} onChange={e => upd(l.id, 'item', e.target.value)} placeholder="Nombre que verá el cliente" style={{ ...inp, fontWeight: 700, marginBottom: 6 }} />
          <textarea value={l.detalle || ''} onChange={e => upd(l.id, 'detalle', e.target.value)} placeholder="Descripción (opcional)" rows={2} style={{ ...inp, resize: 'vertical', marginBottom: 6 }} />
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <label style={{ width: 70, fontSize: 10, color: '#7a8b99' }}>Cant.<input type="number" value={l.cantidad ?? ''} onChange={e => upd(l.id, 'cantidad', num(e.target.value))} style={inp} /></label>
            <label style={{ width: 70, fontSize: 10, color: '#7a8b99' }}>Días<input type="number" value={l.dias ?? ''} onChange={e => upd(l.id, 'dias', num(e.target.value))} style={inp} /></label>
            <label style={{ width: 120, fontSize: 10, color: '#7a8b99' }}>P. unitario<input type="number" step="0.01" value={l.precio_unit ?? ''} onChange={e => upd(l.id, 'precio_unit', num(e.target.value))} style={inp} /></label>
            <div style={{ marginLeft: 'auto', textAlign: 'right' }}><div style={{ fontSize: 10, color: '#7a8b99' }}>Total línea</div><div style={{ fontSize: 15, fontWeight: 700, color: '#013551' }}>{fmt(totalLinea(l))}</div></div>
          </div>
        </div>
      ))}
      <datalist id="vc-subcats">{subcats.map(s => <option key={s} value={s} />)}</datalist>
      <div style={{ fontSize: 11, color: '#8aa0b8', marginTop: 6 }}>Consejo: para repartir un valor exacto, usa cantidad 1 y días 1, así el total de la línea es igual al precio unitario.</div>
    </div>
  );
}
