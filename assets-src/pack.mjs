// node pack.mjs in.glb out.glb   weld, quantise, meshopt
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, quantize, reorder, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const [, , a, b] = process.argv;
const doc = await io.read(a);
const names = doc.getRoot().listNodes().map((n) => n.getName());
await doc.transform(dedup(), weld(), prune({ keepAttributes: true, keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, quantizeTexcoord: 14 }));
await io.write(b, doc);
let v = 0, t = 0;
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { v += p.getAttribute('POSITION').getCount(); t += p.getIndices().getCount() / 3; }
console.log('nodes', names.join(' '), 'verts', v, 'tris', t, Object.keys(doc.getRoot().listMeshes()[0].listPrimitives()[0].listSemantics()).length, doc.getRoot().listMeshes()[0].listPrimitives()[0].listSemantics().join());
