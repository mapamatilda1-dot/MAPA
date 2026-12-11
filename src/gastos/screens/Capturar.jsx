import Logo from '../Logo.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase, CATEGORIAS } from '../supabase.js';
import { subirFoto, cargarEstados, ESTADO_TXT, money } from '../storage.js';
import EditarGasto from './EditarGasto.jsx';
import { reducirFoto } from '../imagen.js';
import { buscarDuplicado, useDuplicado, AvisoDuplicado, textoDuplicado } from '../duplicado.jsx';
import { erroresForm, errorAutorizacion } from '../obligatorios';
import { validar, normalizarNumFactura, r2 } from '../validar.js';

const num = v => Number(v) || 0;
const vacio = () => ({
  concepto: '', categoria: CATEGORIAS[1], ruc_proveedor: '', nombre_proveedor: '',
  num_factura: '', num_autorizacion: '', fecha_factura: '',
  subtotal15: '', subtotal0: '', iva_pct: '15', iva: '', total: '', notas: '',
});
const s2 = n => (n === null || n === undefined ? '' : String(n));
// nombres de la lectura (IA) → nombres del formulario
const CAMPO_FORM = { subtotal_iva: 'subtotal15', subtotal_0: 'subtotal0' };

export default function Capturar({ user, sol, onCambiar, onSalir, etiquetaCambiar }) {
  const items = sol.items || [];
  const [itemId, setItemId] = useState('');
  const [fase, setFase] = useState('inicio'); // inicio | leyendo | revisar
  const [foto, setFoto] = useState(null);
  const [form, setForm] = useState(vacio());
  const [dudosos, setDudosos] = useState(new Set());
  const [leidoIA, setLeidoIA] = useState(false);
  const [msg, setMsg] = useState(null); // {tipo:'ok'|'err'|'info', texto}
  const [guardando, setGuardando] = useState(false);
  const [capturas, setCapturas] = useState(null);
  const [estados, setEstados] = useState({});
  const [info, setInfo] = useState(null); // saldo actual de la solicitud
  const [editando, setEditando] = useState(null);
  const subida = useRef(null);
  const camara = useRef(null);
  const galeria = useRef(null);

  const nombreItem = useMemo(() => items.find(i => i.id === itemId)?.item || '', [items, itemId]);
  const avisos = useMemo(() => validar(form), [form]);
  const dup = useDuplicado(form);
  const avisoDe = c => avisos.filter(a => a.campo === c);

  async function cargarCapturas() {
    const { data, error } = await supabase.from('gastos_captura').select('*').eq('solicitud_id', sol.id).order('created_at', { ascending: false });
    setCapturas(error ? [] : data || []);
    cargarEstados().then(setEstados);
    const r = await supabase.rpc('solicitud_saldos');
    setInfo((r.data || []).find(x => String(x.id) === String(sol.id)) || null);
  }
  useEffect(() => { cargarCapturas(); /* eslint-disable-next-line */ }, [sol.id]);
  const enviada = !!info?.enviada;

  function cambiarItem(id) {
    setItemId(id);
    const n = items.find(i => i.id === id)?.item || '';
    if (n) setForm(f => ({ ...f, concepto: n }));
  }

  function set(k, v) {
    setForm(f => {
      const u = { ...f, [k]: v };
      if (['subtotal15', 'subtotal0', 'iva_pct'].includes(k)) {
        u.iva = r2(num(u.subtotal15) * num(u.iva_pct) / 100).toFixed(2);
        u.total = r2(num(u.subtotal15) + num(u.subtotal0) + num(u.iva)).toFixed(2);
      }
      return u;
    });
    setDudosos(d => { const n = new Set(d); n.delete(k); return n; });
  }

  async function onFoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMsg(null); setLeidoIA(false); setForm({ ...vacio(), concepto: nombreItem }); setDudosos(new Set());
    setFase('leyendo');
    let f;
    try { f = await reducirFoto(file); }
    catch { setFase('inicio'); setMsg({ tipo: 'err', texto: 'No se pudo abrir la foto. Intenta de nuevo.' }); return; }
    setFoto(f);
    subida.current = subirFoto(f.blob); // se sube mientras se lee

    try {
      const { data, error } = await supabase.functions.invoke('leer-ticket', { body: { image_base64: f.base64, media_type: 'image/jpeg' } });
      if (error || !data?.ok) {
        // La función responde con { error: "..." }: se muestra el motivo real para poder diagnosticar
        let detalle = data?.error || '';
        if (!detalle && error?.context?.json) { try { detalle = (await error.context.json()).error || ''; } catch { /* sin detalle */ } }
        throw new Error(detalle || error?.message || 'sin datos');
      }
      const d = data.datos;
      setForm({
        concepto: nombreItem || d.concepto_sugerido || '',
        categoria: d.categoria_sugerida,
        ruc_proveedor: s2(d.ruc_proveedor),
        nombre_proveedor: s2(d.nombre_proveedor),
        num_factura: normalizarNumFactura(d.num_factura),
        num_autorizacion: s2(d.num_autorizacion),
        fecha_factura: s2(d.fecha_factura),
        subtotal15: s2(d.subtotal_iva), subtotal0: s2(d.subtotal_0),
        iva_pct: s2(d.iva_pct ?? 15), iva: s2(d.iva), total: s2(d.total),
        notas: nombreItem && d.concepto_sugerido ? d.concepto_sugerido : '',
      });
      setDudosos(new Set((d.dudosos || []).map(c => CAMPO_FORM[c] || c)));
      setLeidoIA(true);
      { const ea = errorAutorizacion(s2(d.num_autorizacion)); if (ea) setMsg({ tipo: 'err', texto: 'La lectura automática dejó un dato por corregir: ' + ea }); }
      if (d.legible === false) setMsg({ tipo: 'err', texto: 'La foto no se lee bien. Toma otra más cerca y con buena luz, o completa los datos a mano.' });
    } catch (err) {
      console.error('leer-ticket', err);
      setMsg({ tipo: 'info', texto: `No se pudo leer automáticamente (${err.message}). Completa los datos a mano o toma otra foto.` });
    }
    setFase('revisar');
  }

  function descartar() { setFoto(null); subida.current = null; setFase('inicio'); setMsg(null); setForm(vacio()); }

  async function guardar() {
    setMsg(null);
    { const er = erroresForm(form); if (er.length) { setMsg({ tipo: 'err', texto: 'No se puede guardar: ' + er.join(' ') }); return; } }
    if (!(num(form.total) > 0)) { setMsg({ tipo: 'err', texto: 'Falta el total del comprobante.' }); return; }
    if (!form.concepto.trim()) { setMsg({ tipo: 'err', texto: 'Escribe qué se compró (concepto).' }); return; }
    setGuardando(true);
    try {
      const repetidos = await buscarDuplicado(form);
      if (repetidos.length && !window.confirm(`Este comprobante parece estar repetido:\n\n${textoDuplicado(repetidos[0])}\n\n¿Guardarlo de todas formas?`)) { setGuardando(false); return; }
      let url = subida.current ? await subida.current : null;
      if (!url) url = await subirFoto(foto.blob);
      if (!url) throw new Error('No se pudo subir la foto. Revisa tu conexión e intenta de nuevo.');

      const fila = {
        created_by: user.email,
        created_by_nombre: user.user_metadata?.nombre || user.user_metadata?.name || user.email,
        solicitud_id: String(sol.id), presupuesto_id: sol.presupuesto_id ? String(sol.presupuesto_id) : null,
        solicitud_item_id: itemId || null, solicitud_item_nombre: nombreItem || null,
        concepto: form.concepto.trim(), categoria: form.categoria,
        ruc_proveedor: form.ruc_proveedor.trim(), nombre_proveedor: form.nombre_proveedor.trim(),
        num_factura: form.num_factura.trim(), num_autorizacion: form.num_autorizacion.trim(),
        fecha_factura: form.fecha_factura || null,
        subtotal15: num(form.subtotal15), subtotal0: num(form.subtotal0), iva_pct: num(form.iva_pct),
        iva: num(form.iva), total: num(form.total), notas: form.notas.trim() || null,
        foto_url: url, leido_por_ia: leidoIA, avisos: avisos.map(a => a.msg),
      };
      const { error } = await supabase.from('gastos_captura').insert(fila);
      if (error) throw error;
      descartar();
      setMsg({ tipo: 'ok', texto: `✓ Guardado: ${fila.concepto} · $${fila.total.toFixed(2)}` });
      cargarCapturas();
    } catch (err) {
      setMsg({ tipo: 'err', texto: err.message || String(err) });
    }
    setGuardando(false);
  }

  async function borrar(c) {
    if (!window.confirm(`¿Borrar el gasto "${c.concepto}" de $${Number(c.total).toFixed(2)}?`)) return;
    const { error } = await supabase.from('gastos_captura').delete().eq('id', c.id);
    if (error) setMsg({ tipo: 'err', texto: 'No se pudo borrar: ' + error.message }); else cargarCapturas();
  }

  // Función (no componente): así los inputs no se recrean en cada tecla y no pierden el foco
  const campo = (k, label, { type = 'text', inputMode, children } = {}) => (
    <div key={k} className={dudosos.has(k) ? 'dudoso' : ''}>
      <label>{label}</label>
      {children || <input type={type} inputMode={inputMode} value={form[k]} onChange={e => set(k, e.target.value)} />}
      {dudosos.has(k) && <div className="aviso">⚠ Revisa este dato: la lectura no es segura</div>}
      {avisoDe(k).map((a, i) => <div key={i} className="aviso">⚠ {a.msg}</div>)}
    </div>
  );


  const totalCapturado = (capturas || []).reduce((a, c) => a + Number(c.total || 0), 0);
  const ivas = [0, 5, 8, 15]; if (form.iva_pct && !ivas.includes(num(form.iva_pct))) ivas.push(num(form.iva_pct));

  if (editando) return <EditarGasto captura={editando} onCerrar={ok => { setEditando(null); if (ok) cargarCapturas(); }} />;

  return (
    <>
      <div className="top"><Logo height={26} /><h1>{sol.codigo ? `${sol.codigo} · ` : ''}{sol.presupuesto_nombre || 'Solicitud'}</h1><button onClick={onCambiar}>{etiquetaCambiar || 'Cambiar'}</button>{onSalir && <button onClick={onSalir}>Salir</button>}</div>
      <div className="wrap">
        <div className="card">
          <small className="muted">{sol.codigo ? `Solicitud ${sol.codigo} · ${String(sol.codigo).includes('-') ? 'Presupuesto #' + String(sol.codigo).split('-')[0] + ' · ' : ''}` : ''}{sol.cliente_nombre}{sol.lugar ? ' · ' + sol.lugar : ''}</small>
          <label>¿A qué ítem corresponde esta compra?</label>
          <select value={itemId} onChange={e => cambiarItem(e.target.value)}>
            <option value="">Otro / no sé</option>
            {items.map(i => <option key={i.id} value={i.id}>{i.item} (${Number(i.valor_solicitado || 0).toFixed(2)})</option>)}
          </select>
        </div>

        {info && (
          <div className={'card saldo' + (Number(info.saldo) < 0 ? ' neg' : '')}>
            <div><small className="muted">Saldo de la solicitud</small><br /><small className="muted">Solicitado {money(info.solicitado)}</small></div>
            <b>{money(info.saldo)}</b>
          </div>
        )}
        {enviada && <div className="estado err">Esta solicitud ya fue enviada a Financiero. Cualquier cambio se hace desde MAPA.</div>}

        {msg && <div className={'estado ' + (msg.tipo === 'ok' ? 'ok' : msg.tipo === 'err' ? 'err' : '')}>{msg.texto}</div>}

        {fase === 'inicio' && !enviada && (
          <div className="card">
            <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={onFoto} />
            <input ref={galeria} type="file" accept="image/*" hidden onChange={onFoto} />
            <button className="btn teal" onClick={() => camara.current.click()}>📷 Tomar foto del comprobante</button>
            <div style={{ height: 10 }} />
            <button className="btn ghost" onClick={() => galeria.current.click()}>🖼 Elegir de la galería</button>
            <p className="muted">Procura que se vea completo, derecho y con buena luz. Los números se leen automáticamente y tú los confirmas.</p>
          </div>
        )}

        {fase === 'leyendo' && <div className="estado"><span className="spin" />Leyendo el comprobante…</div>}

        {fase === 'revisar' && foto && (
          <>
            <div className="card"><img className="foto" src={foto.dataUrl} alt="comprobante" /></div>
            <AvisoDuplicado dup={dup} />
            <div className="card">
              <b style={{ color: 'var(--navy)' }}>Revisa los datos</b>
              <p className="muted" style={{ margin: '2px 0 0' }}>{leidoIA ? 'Lectura automática. Los datos en amarillo no son seguros.' : 'Completa los datos del comprobante.'}</p>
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
          </>
        )}

        <div className="card">
          <b style={{ color: 'var(--navy)' }}>Capturado en esta solicitud</b>
          {capturas === null && <p className="muted">Cargando…</p>}
          {capturas && !capturas.length && <p className="muted">Todavía no hay gastos capturados.</p>}
          {(capturas || []).map(c => (
            <div className="row" key={c.id}>
              <div><div>{c.concepto}</div><small className="muted">{c.nombre_proveedor || 'Sin proveedor'} · {c.created_by_nombre || c.created_by}</small><div><span className={'chip ' + (estados[c.id] || 'pendiente')}>{ESTADO_TXT[estados[c.id] || 'pendiente']}</span></div></div>
              <div style={{ textAlign: 'right' }}><b>${Number(c.total).toFixed(2)}</b>{c.created_by === user.email && !estados[c.id] && <div><button className="link" style={{ color: 'var(--navy)' }} onClick={() => setEditando(c)}>Editar</button> <button className="link" onClick={() => borrar(c)}>Borrar</button></div>}</div>
            </div>
          ))}
          {!!capturas?.length && <div className="row"><b>Total capturado</b><b>${totalCapturado.toFixed(2)}</b></div>}
        </div>
      </div>

      {fase === 'revisar' && (
        <div className="sticky"><div>
          <button className="btn ghost" style={{ flex: 1 }} onClick={descartar} disabled={guardando}>Descartar</button>
          <button className="btn" style={{ flex: 2 }} onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar gasto'}</button>
        </div></div>
      )}
    </>
  );
}
