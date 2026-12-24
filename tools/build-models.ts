/**
 * Builds assets/models/library.glb: every prop, weapon and soldier in the game, modelled in code,
 * sharing one texture atlas and compressed with meshopt.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Document, NodeIO, type Material, type Node } from '@gltf-transform/core';
import { EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { buildAtlas } from './models/atlas';
import { bakeAo } from './models/ao';
import { cached } from './models/cache';
import type { Mesh, Model } from './models/kit';
import { buildProps } from './models/props';
import { BONES, buildBodyHands, buildSoldiers, buildViewArms } from './models/soldiers';
import { buildWeapons } from './models/weapons';

await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('library');
const { color, orm, normal } = await buildAtlas(); doc.createExtension(EXTTextureWebP).setRequired(true);
const tex = (name: string, data: Uint8Array) => doc.createTexture(name).setMimeType('image/webp').setImage(new Uint8Array(data));
const colorTex = tex('atlas-color', color);
const atlas = doc.createMaterial('atlas').setBaseColorTexture(colorTex).setMetallicRoughnessTexture(tex('atlas-orm', orm)).setNormalTexture(tex('atlas-normal', normal)).setRoughnessFactor(1).setMetallicFactor(1);
const foliage = doc.createMaterial('foliage').setBaseColorTexture(colorTex).setRoughnessFactor(1).setMetallicFactor(0).setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true);

function mesh(name: string, m: Mesh, material: Material) {
  const acc = (type: 'VEC2' | 'VEC3' | 'VEC4' | 'SCALAR', a: Float32Array | Uint32Array | Uint16Array | Uint8Array) => doc.createAccessor().setType(type).setArray(a as Float32Array<ArrayBuffer>).setBuffer(buffer);
  const prim = doc.createPrimitive().setMaterial(material).setIndices(acc('SCALAR', new Uint32Array(m.idx)))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(m.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(m.nor)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(m.uv))).setAttribute('COLOR_0', acc('VEC3', new Float32Array(m.col)));
  if (m.skinned) prim.setAttribute('JOINTS_0', acc('VEC4', new Uint8Array(m.joints))).setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(m.weights)));
  return doc.createMesh(name).addPrimitive(prim);
}
let tris = 0;
function model(kind: string, m: Model) {
  const root = doc.createNode(`${kind}_${m.name}`); scene.addChild(root);
  for (const [name, p] of m.parts) { if (!p.mesh.idx.length) continue; tris += p.mesh.idx.length / 3; root.addChild(doc.createNode(name).setTranslation(p.at).setMesh(mesh(`${m.name}-${name}`, p.mesh, p.material === 'foliage' ? foliage : atlas))); }
  for (const [name, at] of Object.entries(m.sockets)) root.addChild(doc.createNode(`s-${name}`).setTranslation(at));
}
const solid = (m: Model) => [...m.parts.values()].filter((p) => p.material === 'atlas').map((p) => p.mesh);
for (const m of buildProps()) { bakeAo(solid(m), 0.9, 0.75, 14); model('prop', m); }
for (const m of buildWeapons()) { bakeAo(solid(m), 0.055, 0.85, 26); model('weapon', m); }
const M = 'tools/models/', deps = [`${M}sdf.ts`, `${M}kit.ts`, `${M}atlas.ts`, `${M}ao.ts`, `${M}hands.ts`, `${M}helmets.ts`, `${M}soldiers.ts`, 'characters/src/grips.ts', 'tools/build-models.ts'];
type Flat = { name: string; parts: [string, { mesh: Mesh; material: 'atlas' | 'foliage'; at: [number, number, number] }][] };
for (const m of cached<Flat[]>('arms', deps, () => [...buildViewArms(), ...buildBodyHands()].map((a) => { bakeAo(solid(a), 0.05, 0.8, 26); return { name: a.name, parts: [...a.parts].map(([n, p]) => [n, { ...p, mesh: { ...p.mesh } as Mesh }]) }; }))) model('weapon', { name: m.name, parts: new Map(m.parts), sockets: {} } as unknown as Model);
for (const s of cached('soldiers', deps, () => buildSoldiers().map((b) => { bakeAo([b.mesh], 0.2, 0.72, 22); return { name: b.name, mesh: { ...b.mesh } as Mesh }; }))) {
  const root = doc.createNode(`soldier_${s.name}`); scene.addChild(root); tris += s.mesh.idx.length / 3;
  const nodes: Node[] = []; const ibm = new Float32Array(16 * BONES.length);
  BONES.forEach((b, i) => {
    const p = b.parent < 0 ? [0, 0, 0] : BONES[b.parent].at, n = doc.createNode(b.name).setTranslation([b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2]]);
    (b.parent < 0 ? root : nodes[b.parent]).addChild(n); nodes.push(n);
    ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -b.at[0], -b.at[1], -b.at[2], 1], i * 16);
  });
  const skin = doc.createSkin(s.name).setSkeleton(nodes[0]).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buffer));
  nodes.forEach((n) => skin.addJoint(n));
  root.addChild(doc.createNode('skin').setMesh(mesh(s.name, s.mesh, atlas)).setSkin(skin));
}
await doc.transform(weld(), dedup(), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeColor: 8 }));
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const glb = await io.writeBinary(doc);
mkdirSync('assets/models', { recursive: true }); writeFileSync('assets/models/library.glb', glb);
console.log(`library.glb: ${(glb.length / 1024 / 1024).toFixed(2)} MB, ${Math.round(tris)} triangles, ${scene.listChildren().length} models`);
