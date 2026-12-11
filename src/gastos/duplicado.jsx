import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';

const num = v => Number(v) || 0;

// Busca el mismo comprobante en capturas de cualquier usuario y en liquidaciones de MAPA (función segura de Supabase).
export async function buscarDuplicado(form, excluirId = null) {
  const ruc = String(form.ruc_proveedor || '').trim();
  const aut = String(form.num_autorizacion || '').trim();
  const fac = String(form.num_factura || '').trim();
  if (!ruc && !aut) return [];
  const { data, error } = await supabase.rpc('buscar_duplicado', {
    p_ruc: ruc, p_factura: fac, p_autorizacion: aut,
    p_fecha: form.fecha_factura || null, p_total: num(form.total) || null, p_excluir: excluirId,
  });
  if (error) { console.warn('buscar_duplicado', error.message); return []; }
  return data || [];
}

// Revisa mientras se escribe/lee el comprobante (espera medio segundo desde el último cambio)
export function useDuplicado(form, excluirId = null) {
  const [dup, setDup] = useState([]);
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(async () => { const r = await buscarDuplicado(form, excluirId); if (vivo) setDup(r); }, 500);
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line
  }, [form.ruc_proveedor, form.num_factura, form.num_autorizacion, form.fecha_factura, form.total, excluirId]);
  return dup;
}

const EST = {
  pendiente: 'capturado, aún no traído a MAPA', subido: 'ya subido a una liquidación',
  enviado: 'ya enviado a Financiero', abierta: 'liquidación abierta', enviada: 'enviada a Financiero', liquidado: 'liquidada',
};

export function textoDuplicado(d) {
  const donde = d.origen === 'captura'
    ? `capturado por ${d.quien || 'otro usuario'}${d.evento ? ' en "' + d.evento + '"' : ''}`
    : `ya está en la liquidación${d.evento ? ' de "' + d.evento + '"' : ''}`;
  return `${donde} (${EST[d.estado] || d.estado}) · ${d.detalle} · coincide: ${d.motivo}`;
}

export function AvisoDuplicado({ dup }) {
  if (!dup?.length) return null;
  return (
    <div className="aviso-dup">
      <b>⚠ Posible comprobante repetido</b>
      {dup.slice(0, 3).map((d, i) => <div key={i}>{textoDuplicado(d)}</div>)}
      <small>Si es el mismo ticket, no lo guardes de nuevo. Si es otro distinto, puedes guardarlo igual.</small>
    </div>
  );
}
