// Reduce la foto del celular (12 MP ≈ 4 MB) a ~1600 px: se sube y se lee más rápido y barato.
export async function reducirFoto(file, max = 1600, calidad = 0.82) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bmp = await new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = URL.createObjectURL(file);
    });
  }
  const w0 = bmp.width, h0 = bmp.height;
  const esc = Math.min(1, max / Math.max(w0, h0));
  const w = Math.round(w0 * esc), h = Math.round(h0 * esc);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', calidad));
  const dataUrl = c.toDataURL('image/jpeg', calidad);
  return { blob, dataUrl, base64: dataUrl.split(',')[1] };
}
