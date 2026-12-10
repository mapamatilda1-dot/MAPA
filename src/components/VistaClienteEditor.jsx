import { useState, useEffect } from 'react';
import { calcItem, fmt } from '../calc';

// Vista del cliente: lo que se imprime en el PDF del cliente puede diferir de los ítems reales.
// Cada línea recuerda de qué ítems reales viene (origen) para mostrar siempre el valor original al lado.
const nuevoId = () => (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 'l' + Math.random().toString(36).slice(2);
const r2 = n => Math.round(Number(n || 0) * 100) / 100;
const totalLinea = l => calcItem({ cantidad: l.cantidad, dias: l.dias, precio_unit: l.precio_unit }).precio;

const COLS = '26px minmax(220px,1fr) 62px 62px 96px 100px 56px';
const norm = t => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');

export default function VistaClienteEditor({ p, setP }) {
  const lineas = p.items_cliente || [];
  const [sel, setSel] = useState(new Set());

  const reales = (p.items || []).filter(it => !it._type);
  const porId = Object.fromEntries(reales.map(it => [it.id, it]));
  const totalReal = it => calcItem(it).precio;
  const originalDe = l => r2((l.origen || []).reduce((a, id) => a + (porId[id] ? totalReal(porId[id]) : 0), 0));
  // Vistas guardadas antes de existir 'origen': enlazarlas con los ítems reales por nombre (o por posición)
  useEffect(() => {
    if (!lineas.some(l => !Array.isArray(l.origen))) return;
    const libres = new Set(reales.map(it => it.id));
    const ya = new Set(lineas.flatMap(l => l.origen || []));
    ya.forEach(id => libres.delete(id));
    let out = lineas.map(l => {
      if (Array.isArray(l.origen)) return l;
      const m = reales.find(it => libres.has(it.id) && norm(it.item) === norm(l.item));
      if (m) { libres.delete(m.id); return { ...l, origen: [m.id] }; }
      return l;
    });
    if (lineas.length === reales.length) {
      out = out.map((l, i) => { if (Array.isArray(l.origen)) return l; const it = reales[i]; if (it && libres.has(it.id)) { libres.delete(it.id); return { ...l, origen: [it.id] }; } return l; });
    }
    out = out.map(l => Array.isArray(l.origen) ? l : { ...l, origen: [] });
    setP(prev => ({ ...prev, items_cliente: out }));
  }, [lineas.length, reales.length]);
  const usados = new Set(lineas.flatMap(l => l.origen || []));
  const sinLinea = reales.filter(it => !usados.has(it.id));

  const sumaReal = r2(reales.reduce((a, it) => a + totalReal(it), 0));
  const sumaVista = r2(lineas.reduce((a, l) => a + totalLinea(l), 0));
  const dif = r2(sumaVista - sumaReal);
  const cuadra = Math.abs(dif) < 0.005;
  const subcats = [...new Set([...(p.items || []).filter(it => it._type === 'subcat').map(it => it.subcategoria), ...lineas.map(l => l.subcategoria)].filter(Boolean))];

  const set = (arr, activar) => setP(prev => ({ ...prev, items_cliente: arr, ...(activar ? { usar_vista_cliente: true } : {}) }));
  const upd = (id, campo, valor) => set(lineas.map(l => l.id === id ? { ...l, [campo]: valor } : l));
  const num = v => v === '' ? '' : Number(v);
  const lineaDesde = (it, sc) => { const c = calcItem(it); return { id: nuevoId(), origen: [it.id], subcategoria: sc, item: it.item || '', detalle: it.detalle || '', cantidad: c.cantidad, dias: c.dias, precio_unit: c.precioU }; };

  function copiarDesdeItems() {
    if (lineas.length > 0 && !window.confirm('Esto reemplaza la vista actual con una copia de los ítems reales. ¿Continuar?')) return;
    let sc = 'Servicios'; const out = [];
    (p.items || []).forEach(it => {
      if (it._type === 'subcat') { sc = it.subcategoria || 'Servicios'; return; }
      if (it._type) return;
      out.push(lineaDesde(it, sc));
    });
    set(out, true); setSel(new Set());
  }
  function agregarFaltantes() {
    const scDe = {}; let sc = 'Servicios';
    (p.items || []).forEach(it => { if (it._type === 'subcat') sc = it.subcategoria || 'Servicios'; else if (!it._type) scDe[it.id] = sc; });
    set([...lineas, ...sinLinea.map(it => lineaDesde(it, scDe[it.id]))], true);
  }
  function agregar() { set([...lineas, { id: nuevoId(), origen: [], subcategoria: lineas[lineas.length - 1]?.subcategoria || 'Servicios', item: '', detalle: '', cantidad: 1, dias: 1, precio_unit: 0 }], true); }
  function quitar(id) { set(lineas.filter(l => l.id !== id)); setSel(prev => { const n = new Set(prev); n.delete(id); return n; }); }
  function mover(i, d) { const j = i + d; if (j < 0 || j >= lineas.length) return; const a = [...lineas]; [a[i], a[j]] = [a[j], a[i]]; set(a); }
  function renombrarSeccion(desde, hasta, nombre) { set(lineas.map((l, i) => (i >= desde && i <= hasta) ? { ...l, subcategoria: nombre } : l)); }
  function unir() {
    const ids = lineas.filter(l => sel.has(l.id));
    if (ids.length < 2) { alert('Marca al menos 2 líneas para unirlas.'); return; }
    const nombre = window.prompt('¿Cómo se llamará la línea unida? (ej.: Coordinación general)', 'Coordinación general');
    if (!nombre) return;
    const total = r2(ids.reduce((a, l) => a + totalLinea(l), 0));
    const primera = lineas.findIndex(l => sel.has(l.id));
    const nueva = { id: nuevoId(), origen: ids.flatMap(l => l.origen || []), subcategoria: lineas[primera].subcategoria, item: nombre, detalle: '', cantidad: 1, dias: 1, precio_unit: total };
    const resto = lineas.filter(l => !sel.has(l.id));
    const pos = lineas.slice(0, primera).filter(l => !sel.has(l.id)).length;
    resto.splice(pos, 0, nueva);
    set(resto, true); setSel(new Set());
  }

  // Secciones consecutivas
  const secciones = [];
  lineas.forEach((l, i) => {
    const ult = secciones[secciones.length - 1];
    if (ult && ult.nombre === (l.subcategoria || '')) { ult.fin = i; ult.filas.push(i); }
    else secciones.push({ nombre: l.subcategoria || '', ini: i, fin: i, filas: [i] });
  });

  const inp = { padding: '5px 7px', border: '1px solid #c8d8e8', borderRadius: 6, fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box', width: '100%' };
  const gris = { color: '#8a97a5' };
  const btn = (c, dis) => ({ padding: '6px 12px', borderRadius: 8, border: '1px solid ' + c, background: '#fff', color: c, fontSize: 12, fontWeight: 600, cursor: dis ? 'default' : 'pointer', opacity: dis ? .5 : 1 });
  const colorDif = d => Math.abs(d) < 0.005 ? '#8a97a5' : (d > 0 ? '#1d7a43' : '#C3114D');
  const txtDif = d => Math.abs(d) < 0.005 ? '=' : (d > 0 ? '+' : '−') + fmt(Math.abs(d));

  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ minWidth: 820 }}>
        <div style={{ background: '#e8eff4', border: '1px solid #c8d8e8', borderRadius: 10, padding: '10px 14px', marginBottom: 10, fontSize: 12, color: '#013551', lineHeight: 1.5 }}>
          <b>Vista del cliente.</b> Debajo de cada ítem ves en gris su <b>valor original</b> (cantidad, precio unitario y total; solo lo ves tú, no sale en el PDF). Lo que editas arriba es lo que verá el cliente. Los ítems reales no cambian.
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: '#013551', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <input type="checkbox" checked={!!p.usar_vista_cliente} disabled={lineas.length === 0} onChange={e => setP(prev => ({ ...prev, usar_vista_cliente: e.target.checked }))} />
            Usar esta vista en el PDF del cliente
          </label>
          <span style={{ flex: 1 }} />
          <button type="button" onClick={copiarDesdeItems} style={btn('#013551')}>Copiar desde los ítems</button>
          <button type="button" onClick={unir} disabled={sel.size < 2} style={btn('#C3114D', sel.size < 2)}>Unir marcadas ({sel.size})</button>
          <button type="button" onClick={agregar} style={btn('#F39524')}>+ Línea</button>
        </div>

        <div style={{ padding: '10px 14px', borderRadius: 10, marginBottom: 10, fontSize: 13, fontWeight: 600, background: cuadra ? '#e6f6ec' : '#fdeef3', color: cuadra ? '#1d7a43' : '#C3114D', border: '1px solid ' + (cuadra ? '#bfe5cd' : '#f3b6c8') }}>
          Original: {fmt(sumaReal)} · Vista del cliente: {fmt(sumaVista)} · {cuadra ? 'Cuadra ✓' : (dif > 0 ? 'Sobran ' + fmt(dif) : 'Faltan ' + fmt(-dif))}
        </div>

        {sinLinea.length > 0 && lineas.length > 0 && (
          <div style={{ padding: '8px 12px', borderRadius: 8, marginBottom: 10, fontSize: 12, background: '#fff6e8', border: '1px solid #f6d9a8', color: '#8a5a00', display: 'flex', gap: 10, alignItems: 'center' }}>
            <span>Hay {sinLinea.length} ítem(s) real(es) que no están en la vista (ej.: {sinLinea[0].item || 'sin nombre'}).</span>
            <button type="button" onClick={agregarFaltantes} style={btn('#b45309')}>Agregarlos</button>
          </div>
        )}

        {lineas.length === 0 && <div style={{ textAlign: 'center', padding: '2rem', color: '#8aa0b8', fontSize: 13 }}>Todavía no hay vista del cliente. Pulsa "Copiar desde los ítems" para empezar.</div>}

        {lineas.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '0 8px 4px', fontSize: 10, fontWeight: 700, letterSpacing: .4, textTransform: 'uppercase' }}>
            <span />
            <span style={{ color: '#013551' }}>Lo que verá el cliente</span>
            <span style={{ color: '#013551' }}>Cant.</span>
            <span style={{ color: '#013551' }}>Días</span>
            <span style={{ color: '#013551' }}>P. unit. nuevo</span>
            <span style={{ color: '#013551', textAlign: 'right' }}>Total nuevo</span>
            <span />
          </div>
        )}

        {secciones.map(sec => {
          const ori = r2(sec.filas.reduce((a, i) => a + originalDe(lineas[i]), 0));
          const nue = r2(sec.filas.reduce((a, i) => a + totalLinea(lineas[i]), 0));
          return (
            <div key={sec.ini} style={{ border: '1px solid #dde6ef', borderRadius: 10, marginBottom: 12, background: '#fff', overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', background: '#013551' }}>
                <input list="vc-subcats" value={sec.nombre} onChange={e => renombrarSeccion(sec.ini, sec.fin, e.target.value)} placeholder="Sección" style={{ ...inp, width: 240, fontWeight: 700, color: '#013551' }} />
                <span style={{ flex: 1 }} />
                <span style={{ fontSize: 11, color: '#b9c9d6' }}>Original {fmt(ori)}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>Nuevo {fmt(nue)}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: Math.abs(nue - ori) < 0.005 ? '#b9c9d6' : '#F39524' }}>{txtDif(r2(nue - ori))}</span>
              </div>
              {sec.filas.map(i => {
                const l = lineas[i]; const o = originalDe(l); const t = totalLinea(l); const d = r2(t - o);
                return (
                  <div key={l.id} style={{ borderTop: '1px solid #eef2f6', background: sel.has(l.id) ? '#fdeef3' : '#fff' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '8px 8px 4px', alignItems: 'start' }}>
                    <input type="checkbox" style={{ marginTop: 8 }} checked={sel.has(l.id)} onChange={e => setSel(prev => { const n = new Set(prev); e.target.checked ? n.add(l.id) : n.delete(l.id); return n; })} />
                    <div>
                      <input value={l.item || ''} onChange={e => upd(l.id, 'item', e.target.value)} placeholder="Nombre que verá el cliente" style={{ ...inp, fontWeight: 700, marginBottom: 4 }} />
                      <textarea value={l.detalle || ''} onChange={e => upd(l.id, 'detalle', e.target.value)} placeholder="Descripción (opcional)" rows={2} style={{ ...inp, resize: 'vertical' }} />
                      {(l.origen || []).length > 1 && <div style={{ fontSize: 10, color: '#8a97a5', marginTop: 3 }}>Une {(l.origen || []).length} ítems originales</div>}
                    </div>
                    <input type="number" value={l.cantidad ?? ''} onChange={e => upd(l.id, 'cantidad', num(e.target.value))} style={inp} />
                    <input type="number" value={l.dias ?? ''} onChange={e => upd(l.id, 'dias', num(e.target.value))} style={inp} />
                    <input type="number" step="0.01" value={l.precio_unit ?? ''} onChange={e => upd(l.id, 'precio_unit', num(e.target.value))} style={inp} />
                    <div style={{ textAlign: 'right', paddingTop: 3 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#013551' }}>{fmt(t)}</div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: colorDif(d) }}>{(l.origen || []).length ? txtDif(d) : ''}</div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0 }}>
                      <div>
                        <button type="button" onClick={() => mover(i, -1)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#5a7a9a', padding: 2 }}>↑</button>
                        <button type="button" onClick={() => mover(i, 1)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#5a7a9a', padding: 2 }}>↓</button>
                      </div>
                      <button type="button" onClick={() => quitar(l.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#C3114D', fontWeight: 700 }}>✕</button>
                    </div>
                  </div>
                  {(l.origen || []).map(oid => { const it = porId[oid]; if (!it) return null; const c = calcItem(it); return (
                    <div key={oid} style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '3px 8px', margin: '0 8px 4px', background: '#eef1f4', borderRadius: 6, alignItems: 'center', fontSize: 12, ...gris }}>
                      <span />
                      <span style={{ fontWeight: 600 }}>Original · {it.item || 'sin nombre'}</span>
                      <span style={{ padding: '0 7px' }}>{c.cantidad}</span>
                      <span style={{ padding: '0 7px' }}>{c.dias}</span>
                      <span style={{ padding: '0 7px' }}>{fmt(c.precioU)}</span>
                      <span style={{ textAlign: 'right', fontWeight: 700 }}>{fmt(c.precio)}</span>
                      <span />
                    </div>); })}
                  <div style={{ height: 4 }} />
                  </div>
                );
              })}
            </div>
          );
        })}
        <datalist id="vc-subcats">{subcats.map(s => <option key={s} value={s} />)}</datalist>
        <div style={{ fontSize: 11, color: '#8aa0b8', marginTop: 6 }}>Consejo: para repartir un valor exacto usa cantidad 1 y días 1; así el total de la línea es igual al precio unitario. La columna gris "Original" no aparece en el PDF.</div>
      </div>
    </div>
  );
}
