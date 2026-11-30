import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchBinary } from './binary.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const base = `${import.meta.env?.BASE_URL ?? '/'}assets/models/`;

function tex(url, srgb = true) {
  const t = new THREE.TextureLoader().load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Junta as malhas de um grupo, no referencial do grupo (sem uv2/cores para poder mesclar). */
function collect(root, test) {
  const list = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !test(o)) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    list.push(g.index ? g.toNonIndexed() : g);
  });
  return list.length ? mergeGeometries(list, false) : null;
}

/**
 * Carrega as árvores do pacote do mapa (acácia e carvalhos .glb). Cada variante vira
 * { bark, leaf } com o pé do tronco em y = 0 e centrado em x/z.
 * @returns {{ acacia: object[], broadleaf: object[], materials: object }}
 */
export async function loadTreeModels() {
  const loader = new GLTFLoader();
  const parse = async (rel) => loader.parseAsync(await fetchBinary(`${base}${rel}`), `${base}${rel.split('/')[0]}/`);
  const [ac, ok] = await Promise.all([parse('acacia/acacia.glb'), parse('oak/oaks.glb')]);

  const materials = {
    acaciaBark: new THREE.MeshStandardMaterial({ map: tex(`${base}acacia/bark.jpg`), roughness: 0.95 }),
    acaciaLeaf: new THREE.MeshStandardMaterial({ map: tex(`${base}acacia/leaves.webp`), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 }),
    oakBark: new THREE.MeshStandardMaterial({ map: tex(`${base}oak/bark.jpg`), normalMap: tex(`${base}oak/bark_normal.jpg`, false), roughness: 0.95 }),
    oakLeaf: new THREE.MeshStandardMaterial({ map: tex(`${base}oak/leaves.webp`), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 }),
  };

  const isBark = (o) => /bark/i.test(o.name) || /bark/i.test(o.material?.name ?? '');
  const variant = (scene, prefix, lod, trunk, mat) => {
    const nodes = scene.children.filter((c) => c.name.startsWith(prefix) && (!lod || c.name.includes(lod)));
    if (!nodes.length) return null;
    const holder = new THREE.Group();
    nodes.forEach((n) => holder.add(n.clone()));
    const bark = collect(holder, (o) => isBark(o) && !/billboard/i.test(o.name));
    const leaf = collect(holder, (o) => !isBark(o) && !/billboard/i.test(o.name) && !/billboard/i.test(o.parent?.name ?? ''));
    if (!bark || !leaf) return null;
    bark.computeBoundingBox();
    const bb = bark.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    for (const g of [bark, leaf]) g.translate(-cx, -bb.min.y, -cz);
    return { bark, leaf, trunk, mat };
  };

  const acacia = ['Acacia_001', 'Acacia_002', 'Acacia_003'].map((p) => variant(ac.scene, p, null, 0.55, 'acacia')).filter(Boolean);
  const broadleaf = ['Medium_oak_tree__001', 'Medium_oak_tree__002', 'Medium_oak_tree__003', 'Big_oak_tree__001', 'Big_oak_tree__002']
    .map((p) => variant(ok.scene, p, 'LOD1', 0.7, 'oak')).filter(Boolean);
  return { acacia, broadleaf, materials };
}
