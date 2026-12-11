import Logo from '../Logo.jsx';
import { useMemo, useRef, useState } from 'react';
import { supabase, CATEGORIAS } from '../supabase.js';
import { reducirFoto } from '../imagen.js';
import { validar, r2 } from '../validar.js';
import { subirFoto } from '../storage.js';
import { buscarDuplicado, useDuplicado, AvisoDuplicado, textoDuplicado } from '../duplicado.jsx';
import { erroresForm, errorAutorizacion } from '../obligatorios';

const num = v => Number(v) || 0;
const s2 = v => (v === null || v === undefined ? '' : String(v));

// Edita una captura propia que todavía no se ha traído a MAPA
export default function EditarGasto({ captura, onCerrar }) {
  const [form, setForm] = useState({
    concepto: s2(captura.concepto), categoria: captura.categoria || CATEGORIAS[1],
    ruc_proveedor: s2(captura.ruc_proveedor), nombre_proveedor: s2(captura.nombre_proveedor),
    num_factura: s2(captura.num_factura), num_autorizacion: s2(captura.num_autorizacion),
    fecha_factura: s2(captura.fecha_factura), subtotal15: s2(captura.subtotal15), subtotal0: s2(captura.subtotal0),
    iva_pct: s2(captura.iva_pct ?? 15), iva: s2(captura.iva), total: s2(captura.total), notas: s2(captura.notas),
  });
  const [foto, setFoto] = useState(null); // foto nueva {blob, dataUrl}
  const [msg, setMsg] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const galeria = useRef(null);
  const camara = useRef(null);
  const avisos = useMemo(() => validar(form), [form]);
  const dup = useDuplicado(form, captura.id);
  const avisoDe = c => avisos.filter(a => a.campo === c);

  function set(k, v) {
    setForm(f => {
      const u = { ...f, [k]: v };
      if (['subtotal15', 'subtotal0', 'iva_pct'].includes(k)) {
        u.iva = r2(num(u.subtotal15) * num(u.iva_pct) / 100).toFixed(2);
        u.total = r2(num(u.subtotal15) + num(u.subtotal0) + num(u.iva)).toFixed(2);
      }
      return u;
    });
  }
  async function nuevaFoto(e) {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    try { setFoto(await reducirFoto(file)); } catch { setMsg({ tipo: 'err', texto: 'No se pudo abrir la foto.' }); }
  }

  async function guardar() {
    setMsg(null);
    { const er = erroresForm(form); if (er.length) { setMsg({ tipo: 'err', texto: 'No se puede guardar: ' + er.join(' ') }); return; } }
    if (!(num(form.total) > 0)) { setMsg({ tipo: 'err', texto: 'Falta el total del comprobante.' }); return; }
    if (!form.concepto.trim()) { setMsg({ tipo: 'err', texto: 'Escribe el concepto.' }); return; }
    setGuardando(true);
    try {
      const repetidos = await buscarDuplicado(form, captura.id);
      if (repetidos.length && !window.confirm(`Este comprobante parece estar repetido:\n\n${textoDuplicado(repetidos[0])}\n\n¿Guardar los cambios de todas formas?`)) { setGuardando(false); return; }
      let foto_url = captura.foto_url;
      if (foto) {
        foto_url = await subirFoto(foto.blob);
        if (!foto_url) throw new Error('No se pudo subir la foto. Revisa tu conexión.');
      }
      const cambios = {
        concepto: form.concepto.trim(), categoria: form.categoria,
        ruc_proveedor: form.ruc_proveedor.trim(), nombre_proveedor: form.nombre_proveedor.trim(),
        num_factura: form.num_factura.trim(), num_autorizacion: form.num_autorizacion.trim(),
        fecha_factura: form.fecha_factura || null,
        subtotal15: num(form.subtotal15), subtotal0: num(form.subtotal0), iva_pct: num(form.iva_pct),
        iva: num(form.iva), total: num(form.total), notas: form.notas.trim() || null,
        foto_url, avisos: avisos.map(a => a.msg),
      };
      const { data, error } = await supabase.from('gastos_captura').update(cambios).eq('id', captura.id).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Este gasto ya fue traído a MAPA y no se puede editar aquí. Cualquier cambio se hace desde MAPA.');
      onCerrar(true);
    } catch (err) { setMsg({ tipo: 'err', texto: err.message || String(err) }); }
    setGuardando(false);
  }

  const campo = (k, label, { type = 'text', inputMode, children } = {}) => (
    <div key={k}>
      <label>{label}</label>
      {children || <input type={type} inputMode={inputMode} value={form[k]} onChange={e => set(k, e.target.value)} />}
      {avisoDe(k).map((a, i) => <div key={i} className="aviso">⚠ {a.msg}</div>)}
    </div>
  );
  const ivas = [0, 5, 8, 15]; if (form.iva_pct && !ivas.includes(num(form.iva_pct))) ivas.push(num(form.iva_pct));

  return (
    <>
      <div className="top"><Logo height={26} /><h1>Editar gasto</h1><button onClick={() => onCerrar(false)}>Cancelar</button></div>
      <div className="wrap">
        {msg && <div className={'estado ' + (msg.tipo === 'err' ? 'err' : '')}>{msg.texto}</div>}
        <AvisoDuplicado dup={dup} />
        <div className="card">
          {(foto?.dataUrl || captura.foto_url) && <img className="foto" src={foto?.dataUrl || captura.foto_url} alt="comprobante" />}
          <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={nuevaFoto} />
          <input ref={galeria} type="file" accept="image/*" hidden onChange={nuevaFoto} />
          <div className="grid2" style={{ marginTop: 10 }}>
            <button className="btn ghost" onClick={() => camara.current.click()}>📷 Nueva foto</button>
            <button className="btn ghost" onClick={() => galeria.current.click()}>🖼 Galería</button>
          </div>
          {foto && <p className="muted">La nueva foto reemplazará a la anterior al guardar. Los datos no se vuelven a leer: corrígelos a mano si hace falta.</p>}
        </div>
        <div className="card">
          {campo('concepto', 'Concepto')}
          {campo('categoria', 'Categoría', { children: (
            <select value={form.categoria} onChange={e => set('categoria', e.target.value)}>{CATEGORIAS.map(c => <option key={c}>{c}</option>)}</select>
          ) })}
          {campo('nombre_proveedor', 'Proveedor')}
          {campo('ruc_proveedor', 'RUC del proveedor', { inputMode: 'numeric' })}
          {campo('num_factura', 'N.º factura')}
          {campo('fecha_factura', 'Fecha', { type: 'date' })}
          {campo('num_autorizacion', 'N.º de autorización', { inputMode: 'numeric' })}
          <div className="grid2">
            {campo('subtotal15', 'Subtotal con IVA', { inputMode: 'decimal' })}
            {campo('subtotal0', 'Subtotal 0%', { inputMode: 'decimal' })}
          </div>
          <div className="grid2">
            {campo('iva_pct', '% IVA', { children: (
              <select value={form.iva_pct} onChange={e => set('iva_pct', e.target.value)}>{ivas.map(p => <option key={p} value={p}>{p}%</option>)}</select>
            ) })}
            {campo('iva', 'IVA $', { inputMode: 'decimal' })}
          </div>
          {campo('total', 'Total $', { inputMode: 'decimal' })}
          {campo('notas', 'Notas (opcional)')}
        </div>
      </div>
      <div className="sticky"><div>
        <button className="btn ghost" style={{ flex: 1 }} onClick={() => onCerrar(false)} disabled={guardando}>Cancelar</button>
        <button className="btn" style={{ flex: 2 }} onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
      </div></div>
    </>
  );
}
