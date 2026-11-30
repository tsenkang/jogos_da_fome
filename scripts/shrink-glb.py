#!/usr/bin/env python3
"""Reduz as texturas de um .glb (redimensiona as imagens embutidas) para ele pesar menos no jogo.
Uso: python3 scripts/shrink-glb.py entrada.glb saida.glb [lado_máximo=512]"""
import io, json, struct, sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
side = int(sys.argv[3]) if len(sys.argv) > 3 else 512
d = open(src, 'rb').read()
jl = struct.unpack_from('<I', d, 12)[0]
j = json.loads(d[20:20 + jl])
bl = struct.unpack_from('<I', d, 20 + jl)[0]
binb = d[20 + jl + 8: 20 + jl + 8 + bl]
views = j['bufferViews']
images = {im['bufferView']: im for im in j.get('images', []) if 'bufferView' in im}
blobs = []
for i, v in enumerate(views):
    data = binb[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]
    if i in images:
        im = Image.open(io.BytesIO(data))
        im.thumbnail((side, side), Image.LANCZOS)
        out = io.BytesIO()
        if images[i].get('mimeType') == 'image/png' and im.mode in ('RGBA', 'LA'):
            im.save(out, 'PNG', optimize=True)
        else:
            im.convert('RGB').save(out, 'JPEG', quality=82)
            images[i]['mimeType'] = 'image/jpeg'
        data = out.getvalue()
    blobs.append(data)
newbin = b''
for v, data in zip(views, blobs):
    while len(newbin) % 4: newbin += b'\0'
    v['byteOffset'] = len(newbin); v['byteLength'] = len(data); newbin += data
while len(newbin) % 4: newbin += b'\0'
j['buffers'][0]['byteLength'] = len(newbin)
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(newbin)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(newbin), b'BIN\0') + newbin
open(dst, 'wb').write(out)
print(src.split('/')[-1], len(d) // 1024, 'KB ->', len(out) // 1024, 'KB')
