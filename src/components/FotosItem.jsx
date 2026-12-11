import { useState } from 'react';
import { supabase } from '../lib/supabase';

// Subida de varias fotos para un ítem. onChange recibe la lista completa de URLs.
export default function FotosItem({ fotos, bucket, onChange, titulo = '📸 Fotos de referencia (aparecen en PDF y vista cliente)' }) {
  const [subiendo, setSubiendo] = useState(false);

  async function subir(e) {
    const archivos = Array.from(e.target.files || []);
    e.target.value = '';
    if (!archivos.length) return;
    setSubiendo(true);
    const nuevas = [];
    for (const file of archivos) {
      const nombre = `${crypto.randomUUID()}_${file.name}`.replace(/[^a-zA-Z0-9._-]/g, '_');
      const { error } = await supabase.storage.from(bucket).upload(nombre, file);
      if (error) { alert('No se pudo subir "' + file.name + '": ' + error.message); continue; }
      nuevas.push(supabase.storage.from(bucket).getPublicUrl(nombre).data.publicUrl);
    }
    setSubiendo(false);
    if (nuevas.length) onChange([...fotos, ...nuevas]);
  }
  const quitar = i => onChange(fotos.filter((_, j) => j !== i));
  const aPrimera = i => onChange([fotos[i], ...fotos.filter((_, j) => j !== i)]);

  return (
    <div style={{ background: '#f8fafc', borderRadius: 8, padding: '10px 12px', border: '1px dashed #c8d8e8' }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#666', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 6 }}>{titulo}</div>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: subiendo ? 'default' : 'pointer', padding: '6px 12px', border: '1px solid #ddd', borderRadius: 8, background: '#fff', fontSize: 12 }}>
        <input type="file" accept="image/*" multiple onChange={subir} disabled={subiendo} style={{ display: 'none' }} />
        {subiendo ? '⏳ Subiendo...' : '📷 Agregar fotos (puedes elegir varias)'}
      </label>
      {fotos.length > 0 && (
        <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {fotos.map((u, i) => (
            <div key={u + i} style={{ position: 'relative' }}>
              <img src={u} alt="ref" style={{ height: 80, width: 110, borderRadius: 6, border: '1px solid #dde6ef', objectFit: 'cover', display: 'block' }} />
              <button type="button" onClick={() => quitar(i)} title="Quitar foto" style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, border: 'none', background: '#C3114D', color: '#fff', fontSize: 11, cursor: 'pointer', lineHeight: '20px', padding: 0 }}>✕</button>
              {i > 0 && <button type="button" onClick={() => aPrimera(i)} style={{ marginTop: 3, fontSize: 10, border: 'none', background: 'none', color: '#5a7a9a', cursor: 'pointer', padding: 0 }}>Hacer principal</button>}
              {i === 0 && fotos.length > 1 && <div style={{ marginTop: 3, fontSize: 10, color: '#8aa0b8' }}>Principal</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
