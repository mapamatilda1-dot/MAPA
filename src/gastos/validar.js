// Validaciones del comprobante. Devuelven avisos { campo, msg }; nunca bloquean el guardado.
export const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

export function normalizarNumFactura(v) {
  const d = String(v || '').replace(/\D/g, '');
  return d.length === 15 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : String(v || '').trim();
}

export function validar(f, hoy = new Date()) {
  const av = [];
  const ruc = String(f.ruc_proveedor || '');
  if (ruc && !/^\d{13}$/.test(ruc)) av.push({ campo: 'ruc_proveedor', msg: 'El RUC debe tener 13 dígitos' });
  else if (ruc && !/^(0[1-9]|1\d|2[0-4]|30)/.test(ruc)) av.push({ campo: 'ruc_proveedor', msg: 'Los 2 primeros dígitos del RUC no son de una provincia válida' });
  if (!ruc) av.push({ campo: 'ruc_proveedor', msg: 'Falta el RUC' });

  const nf = String(f.num_factura || '');
  if (nf && !/^\d{3}-\d{3}-\d{9}$/.test(nf)) av.push({ campo: 'num_factura', msg: 'Formato esperado 001-001-000000123' });

  const au = String(f.num_autorizacion || '').trim();
  if (!au) av.push({ campo: 'num_autorizacion', msg: 'Falta el número de autorización' });
  else if (au.length !== 10 && au.length !== 49) av.push({ campo: 'num_autorizacion', msg: `El número de autorización debe ser igual a 10 o 49 dígitos, Usted Ingresó ${au.length} dígitos, por favor corregir.` });
  else if (/\D/.test(au)) av.push({ campo: 'num_autorizacion', msg: 'El número de autorización solo debe tener números' });

  if (f.fecha_factura) {
    const d = new Date(f.fecha_factura + 'T12:00:00');
    if (isNaN(d)) av.push({ campo: 'fecha_factura', msg: 'Fecha no válida' });
    else if (d > new Date(hoy.getTime() + 86400000)) av.push({ campo: 'fecha_factura', msg: 'La fecha es futura' });
  } else av.push({ campo: 'fecha_factura', msg: 'Falta la fecha' });

  const s15 = Number(f.subtotal15) || 0, s0 = Number(f.subtotal0) || 0;
  const iva = Number(f.iva) || 0, total = Number(f.total) || 0, pct = Number(f.iva_pct) || 0;
  if (!(total > 0)) av.push({ campo: 'total', msg: 'Falta el total' });
  else {
    if (Math.abs(r2(s15 + s0 + iva) - total) > 0.02)
      av.push({ campo: 'total', msg: `Los valores no cuadran: subtotales + IVA = ${r2(s15 + s0 + iva).toFixed(2)} y el total es ${total.toFixed(2)}` });
    if (s15 > 0 && Math.abs(r2(s15 * pct / 100) - iva) > 0.02)
      av.push({ campo: 'iva', msg: `El IVA debería ser ${r2(s15 * pct / 100).toFixed(2)} (${pct}% de ${s15.toFixed(2)})` });
  }
  return av;
}
