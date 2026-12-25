"""Exports a .blend to GLB: one node per (part, material), AO / wear / id in COLOR_0."""
import bpy, sys
bpy.ops.wm.open_mainfile(filepath=sys.argv[1])
for o in bpy.data.objects:
    if o.type == 'MESH':
        for a in list(o.data.attributes):
            if a.name in ('edge', 'id'): o.data.attributes.remove(a)
        for m in o.data.materials: m.use_nodes = False
bpy.ops.export_scene.gltf(filepath=sys.argv[2], export_format='GLB', export_apply=True, export_yup=True, export_normals=True, export_texcoords='--uv' in sys.argv,
    export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_materials='PLACEHOLDER' if '--mats' not in sys.argv else 'EXPORT', export_extras=False, export_animations=False, export_cameras=False, export_lights=False, export_skins=False, export_morph=False)
