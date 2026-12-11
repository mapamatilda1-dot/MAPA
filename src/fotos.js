// Un ítem puede tener varias fotos. 'fotos' es la lista; foto_referencia / imagen_url
// (la foto de antes) se mantiene como la primera para no romper nada existente.
export function fotosDe(it) {
  if (!it) return [];
  if (Array.isArray(it.fotos) && it.fotos.length) return it.fotos.filter(Boolean);
  const una = it.foto_referencia || it.imagen_url;
  return una ? [una] : [];
}
