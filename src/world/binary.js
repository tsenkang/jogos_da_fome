/**
 * Baixa um arquivo binário. Na publicação como artefato .fbx/.glb não são servidos,
 * então sobem como texto base64 (`<arquivo>.b64.txt`) e são decodificados aqui.
 */
export async function fetchBinary(url) {
  if (!import.meta.env?.VITE_MODEL_B64) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.arrayBuffer();
  }
  const text = await (await fetch(`${url}.b64.txt`)).text();
  const bin = atob(text.trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
