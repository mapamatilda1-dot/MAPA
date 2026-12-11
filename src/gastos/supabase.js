// La captura de gastos usa la misma conexión que MAPA (misma sesión, sin segundo login)
export { supabase } from '../lib/supabase';
export const configOk = true;
export const BUCKET = 'fotos-referencia';
export const CATEGORIAS = [
  'Alimentación e Hidratación',
  'Materiales / Suministros',
  'Hospedaje',
  'Movilización / Combustible / Transporte',
  'No deducible',
];
