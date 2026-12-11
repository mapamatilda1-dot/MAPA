// Datos obligatorios de un comprobante y regla del # de autorización (10 o 49 dígitos).
export function errorAutorizacion(v) {
  const a = String(v || '').trim();
  if (!a) return 'Falta el número de autorización.';
  if (a.length !== 10 && a.length !== 49) return `El número de autorización debe ser igual a 10 o 49 dígitos, Usted Ingresó ${a.length} dígitos, por favor corregir.`;
  if (/\D/.test(a)) return 'El número de autorización solo debe tener números (sin espacios, guiones ni letras).';
  return '';
}

// "No deducible" = gasto sin factura: solo se exige el valor (Subtotal 0%).
export const esNoDeducible = (cat) => String(cat || '').toLowerCase().replace(/\s+/g, ' ').trim().startsWith('no deducible');

// form: valores del formulario (texto). Devuelve la lista de problemas (vacía = completo).
export function erroresForm(form) {
  const e = [];
  const n = (v) => parseFloat(String(v ?? '').replace(',', '.'));
  if (esNoDeducible(form.categoria)) {
    if (!(n(form.total) > 0)) e.push('El total debe ser mayor a $0 (llena el Subtotal 0%).');
    return e;
  }
  if (!form.fecha_factura) e.push('Falta la fecha de la factura.');
  if (!String(form.ruc_proveedor || '').trim()) e.push('Falta el RUC del proveedor.');
  if (!String(form.nombre_proveedor || '').trim()) e.push('Falta el nombre del proveedor.');
  if (!String(form.num_factura || '').trim()) e.push('Falta el número de factura.');
  const ea = errorAutorizacion(form.num_autorizacion); if (ea) e.push(ea);
  if (String(form.subtotal0 ?? '').trim() === '') e.push('Falta el Subtotal 0% (pon 0 si no hay).');
  if (String(form.subtotal15 ?? '').trim() === '') e.push('Falta el Subtotal con IVA (pon 0 si no hay).');
  if (!(n(form.total) > 0)) e.push('El total debe ser mayor a $0.');
  return e;
}
