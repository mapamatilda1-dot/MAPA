import { supabase, BUCKET } from './supabase.js';

export async function subirFoto(blob) {
  const ruta = `tickets/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(ruta, blob, { contentType: 'image/jpeg' });
  if (error) { console.error('subir foto', error.message); return null; }
  return supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;
}

export const ESTADO_TXT = { pendiente: 'Pendiente', subido: 'Subido', enviado: 'Enviado a Financiero' };
export const money = n => '$' + Number(n || 0).toFixed(2);

// Estados de las capturas ya traídas a MAPA: { [id]: 'subido' | 'enviado' }  (las demás son 'pendiente')
export async function cargarEstados() {
  const { data } = await supabase.rpc('captura_estados');
  const m = {};
  (data || []).forEach(r => { m[r.id] = r.estado; });
  return m;
}
