// Número de solicitud = número del presupuesto + letra  (ej.: 296-A, 296-B ...).
// Si la solicitud ya tiene `codigo` guardado en la base (SQL 07), se usa ese; si no, se calcula
// por orden de creación dentro de su presupuesto, así la pantalla funciona igual antes y después del SQL.
export function numPpto(nom) {
  const m = String(nom || '').match(/MATILDA-(\d+)/i);
  return m ? m[1] : '';
}
export function letras(n) {
  let r = '';
  while (n > 0) { r = String.fromCharCode(65 + ((n - 1) % 26)) + r; n = Math.floor((n - 1) / 26); }
  return r;
}
// sols: [{id, presupuesto_id, created_at, codigo?}] (de TODOS, no solo los del usuario); presupuestos: [{id, nomenclatura, nombre}]
export function construirCodigos(sols, presupuestos) {
  const pp = new Map((presupuestos || []).map(p => [String(p.id), p]));
  const porPpto = {};
  (sols || []).forEach(s => { const k = String(s.presupuesto_id || ''); (porPpto[k] = porPpto[k] || []).push(s); });
  const out = new Map();
  Object.entries(porPpto).forEach(([k, arr]) => {
    arr.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id)));
    const p = pp.get(k);
    const base = numPpto(p?.nomenclatura) || numPpto(p?.nombre) || numPpto(arr[0]?.presupuesto_nombre);
    const usados = new Set(arr.map(s => s.codigo).filter(Boolean));
    let n = 0;
    arr.forEach(s => {
      if (s.codigo) { out.set(String(s.id), s.codigo); return; }
      let c;
      do { n++; c = (base ? base + '-' : '') + letras(n); } while (usados.has(c));
      usados.add(c); out.set(String(s.id), c);
    });
  });
  return out;
}
