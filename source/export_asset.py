"""Export the skinned bird and its five local-origin behaviours as one GLB."""

import json
import os
import struct
from pathlib import Path

import bmesh
import bpy
import numpy as np

root = Path(__file__).resolve().parent.parent
scene = bpy.context.scene
rig = bpy.data.objects["European Robin | Pose Rig"]


def make_normal_texture(image, relief):
    """Turn the native scalar bump into a portable, linear tangent-space normal map."""
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgba = pixels.reshape(height, width, 4)
    heightmap = rgba[:, :, :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    dv, du = np.gradient(heightmap)
    du *= -relief
    dv *= -relief
    nz = 1.0 / np.sqrt(du * du + dv * dv + 1.0)
    rgba[:, :, 0] = 0.5 + 0.5 * du * nz
    rgba[:, :, 1] = 0.5 + 0.5 * dv * nz
    rgba[:, :, 2] = 0.5 + 0.5 * nz
    rgba[:, :, 3] = 1.0
    normal = bpy.data.images.new(
        image.name.split(".")[0] + " | tangent normals", width, height, alpha=False
    )
    normal.colorspace_settings.name = "Non-Color"
    normal.pixels.foreach_set(pixels)
    normal.update()
    normal.file_format = "PNG"
    normal.pack()
    return normal


def portable_material(material):
    if not material.use_nodes:
        return
    tree = material.node_tree
    shader = tree.nodes.get("Principled BSDF")
    pigment = next(
        (
            n
            for n in tree.nodes
            if n.type == "GROUP"
            and n.node_tree
            and n.node_tree.name.startswith("Melanin")
        ),
        None,
    )
    if shader is None:
        return
    if pigment:
        # The GLB carries the registered appearance at zero incremental optical density.
        colour = pigment.inputs[0].links[0].from_socket
        tree.links.new(colour, shader.inputs["Base Color"])
    if not shader.inputs["Normal"].links:
        return
    bump = shader.inputs["Normal"].links[0].from_node
    if bump.type != "BUMP" or not bump.inputs["Height"].links:
        return
    height_texture = bump.inputs["Height"].links[0].from_node
    if height_texture.type != "TEX_IMAGE":
        raise ValueError(f"Unsupported procedural bump for {material.name}")
    source_image = height_texture.image
    # Approximate physical texel pitch over the reference UV projection in metres.
    pitch = 0.00008 if "Contour" in material.name else 0.00005
    strength = (
        bump.inputs["Strength"].default_value
        * bump.inputs["Distance"].default_value
        / pitch
    )
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = make_normal_texture(source_image, strength)
    tangent = tree.nodes.new("ShaderNodeNormalMap")
    if height_texture.inputs["Vector"].links:
        coords = height_texture.inputs["Vector"].links[0].from_socket
        tree.links.new(coords, texture.inputs["Vector"])
        if coords.node.type == "UVMAP":
            tangent.uv_map = coords.node.uv_map
    tree.links.new(texture.outputs["Color"], tangent.inputs["Color"])
    tree.links.new(tangent.outputs["Normal"], shader.inputs["Normal"])


def restore_contact_keys(document, binary):
    """Retain fractional keys from the native load and release intervals in sampled NLA clips."""
    from mathutils import Quaternion, Vector

    def array(index, components):
        accessor = document["accessors"][index]
        view = document["bufferViews"][accessor["bufferView"]]
        offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        return (
            np.frombuffer(
                binary, dtype="<f4", count=accessor["count"] * components, offset=offset
            )
            .reshape(-1, components)
            .copy()
        )

    def append(array, kind):
        data = np.ascontiguousarray(array, dtype="<f4")
        binary.extend(b"\x00" * (-len(binary) % 4))
        view = {"buffer": 0, "byteOffset": len(binary), "byteLength": data.nbytes}
        document["bufferViews"].append(view)
        binary.extend(data.tobytes())
        accessor = {
            "bufferView": len(document["bufferViews"]) - 1,
            "componentType": 5126,
            "count": len(data),
            "type": kind,
        }
        if kind == "SCALAR":
            accessor.update(min=[float(data.min())], max=[float(data.max())])
        document["accessors"].append(accessor)
        return len(document["accessors"]) - 1

    added = 0
    for anim in document["animations"]:
        action = next(
            a for a in bpy.data.actions if a.name.endswith(" • " + anim["name"])
        )
        bag = action.layers[0].strips[0].channelbag(action.slots[0])
        for channel in anim["channels"]:
            target = channel["target"]
            name = document["nodes"][target["node"]]["name"]
            if not name.startswith(("Tibiotarsus.", "Tarsometatarsus.", "Foot.")):
                continue
            prop = {"rotation": "rotation_quaternion", "translation": "location"}.get(
                target["path"]
            )
            if not prop:
                continue
            group = [
                fc
                for fc in bag.fcurves
                if fc.data_path == f'pose.bones["{name}"].{prop}'
            ]
            extra = {
                float(k.co.x)
                for fc in group
                for k in fc.keyframe_points
                if abs(k.co.x - round(k.co.x)) > 0.001
            }
            if not extra:
                continue
            bone = rig.data.bones[name]
            rest = bone.parent.matrix_local.inverted() @ bone.matrix_local
            orientation = rest.to_quaternion()
            rotating = target["path"] == "rotation"
            size = 4 if rotating else 3
            sampler = anim["samplers"][channel["sampler"]]
            times = array(sampler["input"], 1).ravel()
            values = array(sampler["output"], size)
            frames = np.rint(times * scene.render.fps).astype(int) + 1
            points = {float(f): val for f, val in zip(frames, values)}

            def native(frame):
                v = [1.0, 0.0, 0.0, 0.0] if rotating else [0.0, 0.0, 0.0]
                for fc in group:
                    v[fc.array_index] = fc.evaluate(frame)
                if rotating:
                    q = orientation @ Quaternion(v).normalized()
                    return np.array((q.x, q.y, q.z, q.w))
                return np.array(rest.translation + orientation @ Vector(v))

            # Verify the glTF coordinate convention against the exporter's own samples.
            for f, old in points.items():
                v = native(f)
                error = (
                    min(np.linalg.norm(v - old), np.linalg.norm(v + old))
                    if rotating
                    else np.linalg.norm(v - old)
                )
                if error > (2e-5 if rotating else 2e-7):
                    raise ValueError(f"Contact conversion mismatch for {name}: {error}")
            points.update((f, native(f)) for f in extra)
            frames = np.array(sorted(points))
            ordered = np.array([points[f] for f in frames])
            if rotating:
                for k in range(1, len(frames)):
                    if ordered[k] @ ordered[k - 1] < 0:
                        ordered[k] *= -1
            sampler["input"] = append((frames - 1) / scene.render.fps, "SCALAR")
            sampler["output"] = append(ordered, "VEC4" if rotating else "VEC3")
            added += len(extra)
    document["buffers"][0]["byteLength"] = len(binary)
    print("Preserved fractional contact samples:", added)


def register_feather_colours(document, binary):
    """Expose the authored root-to-tip reflectance as glTF's rendering colour."""
    changed = 0
    for mesh in document["meshes"]:
        for primitive in mesh["primitives"]:
            material = document["materials"][primitive["material"]]["name"]
            if not material.startswith(("Contour relief | keratin vanes",
                                        "Orbital coverts | fine feather pigment",
                                        "Periocular coverts | palpebral fold")):
                continue
            attributes = primitive["attributes"]
            if "COLOR_1" not in attributes:
                continue
            # Blender 5.3 can insert a solid white first set for the mixed
            # texture and store the named "Barb reflectance" layer second.
            # Three.js and most glTF viewers shade with COLOR_0.
            first = document["accessors"][attributes["COLOR_0"]]
            view = document["bufferViews"][first["bufferView"]]
            if first["type"] != "VEC4" or first["componentType"] != 5121:
                continue
            start = view.get("byteOffset",0) + first.get("byteOffset",0)
            values = np.ndarray((first["count"],4),dtype=np.uint8,buffer=binary,offset=start,
                                strides=(view.get("byteStride",4),1))
            if np.all(values == 255):
                attributes["COLOR_0"] = attributes.pop("COLOR_1")
                changed += 1
    return changed


def finalize_gltf(path):
    """Preserve native sheen intensity and joint space across glTF players."""
    from motion import CLIP_SPECS, FPS, FREQ, TD, TO
    from wing_detail import flight_flex_track

    data = path.read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    document = json.loads(data[20 : 20 + length])
    # Blender exports the sheen tint without the Principled sheen weight. glTF
    # encodes that weight in the sheen colour, so white would mean full strength.
    for material in document["materials"]:
        sheen = material.get("extensions", {}).get("KHR_materials_sheen")
        if sheen is None:
            continue
        source = bpy.data.materials[material["name"]].node_tree.nodes.get(
            "Principled BSDF"
        )
        weight = source.inputs["Sheen Weight"].default_value
        tint = source.inputs["Sheen Tint"].default_value
        sheen["sheenColorFactor"] = [weight * channel for channel in tint[:3]]
    nodes = document["nodes"]
    for node in nodes:
        if "mesh" not in node or not node.get("name", "").startswith("Contour relief | "):
            continue
        tract = scene.objects[node["name"]]
        if "breastFlowVersion" in tract:
            node.setdefault("extras", {})["breastFlowVersion"] = tract["breastFlowVersion"]
        node.setdefault("extras", {})["plumage"] = {
            "feathers": tract["Contour feathers"],
            "barbGroups": tract["Free distal vane groups"],
            "terminalTips": tract["Loose terminal barb tips"],
        }
    active_scene = document["scenes"][document.get("scene", 0)]
    if "Contour material attribution" in scene:
        active_scene.setdefault("extras", {})["portraitPlumage"] = True
        active_scene["extras"]["contourTextureCredit"] = scene["Contour material attribution"]
    active_scene.setdefault("extras", {})["wingTiming"] = {
        "hz": FREQ,
        "takeoff": TO,
        "touchdown": TD,
        "loadTransfer": flight_flex_track(),
        "clipStarts": {
            name.split(" • ")[1]: round(start * FPS) / FPS
            for name, start, _, _ in CLIP_SPECS
        },
    }
    animated = {
        channel["target"]["node"]
        for action in document["animations"]
        for channel in action["channels"]
    }
    for root_index in list(active_scene["nodes"]):
        parent = nodes[root_index]
        if root_index in animated or any(
            k in parent for k in ("matrix", "translation", "rotation", "scale")
        ):
            continue
        children = parent.get("children", [])
        skins = [
            idx for idx in children if "skin" in nodes[idx] and "mesh" in nodes[idx]
        ]
        if skins:
            parent["children"] = [idx for idx in children if idx not in skins]
            active_scene["nodes"].extend(skins)
    binary = bytearray(
        data[28 + length : 28 + length + document["buffers"][0]["byteLength"]]
    )
    print("Registered authored feather colour on primitives:", register_feather_colours(document, binary))
    restore_contact_keys(document, binary)
    binary.extend(b"\x00" * (-len(binary) % 4))
    block = json.dumps(document, separators=(",", ":"), ensure_ascii=False).encode()
    block += b" " * (-len(block) % 4)
    binary_chunk = struct.pack("<II", len(binary), 0x004E4942) + binary
    header = struct.pack(
        "<4sIIII",
        b"glTF",
        2,
        20 + len(block) + len(binary_chunk),
        len(block),
        0x4E4F534A,
    )
    path.write_bytes(header + block + binary_chunk)


for ob in bpy.context.selected_objects:
    ob.select_set(False)
for collection in scene.collection.children:
    if collection.name.startswith(("01", "02", "03")):
        for ob in collection.objects:
            ob.select_set(True)
bpy.context.view_layer.objects.active = rig

# NLA strip names become clip names. The master scene is only changed in memory.
rig.animation_data.action = None
for action in sorted(bpy.data.actions, key=lambda x: x.name):
    if action.name[:2] not in ("01", "02", "03", "04", "05", "06", "07"):
        continue
    track = rig.animation_data.nla_tracks.new()
    track.name = action.name.split(" • ")[1]
    strip = track.strips.new(track.name, 1, action)
    strip.action_slot = action.slots[0]
    strip.name = track.name
    track.mute = True
scene.frame_set(1)
# These three materials use different strengths of the same portrait map.
# Blender numbers duplicate image names by creation order. Visit the wing
# junction first, then the two contour materials in alphabetical order,
# matching the published rig and keeping its cache key reproducible.
materials = {
    slot.material
    for ob in bpy.context.selected_objects
    for slot in ob.material_slots
    if slot.material
}
for mat in sorted(materials, key=lambda item: (item.name != 'Wing junction | soft contour grain', item.name)):
    portable_material(mat)
# The groom samples one surface colour at the root of each filament. Its UVs
# have zero area, so the physical strand geometry alone supplies its normals.
groom = bpy.data.objects.get("Contour groom | tapered distal barbs")
if groom:
    original = groom.data.materials[0]
    strands = original.copy()
    strands.name = "Contour tips | geometric normals"
    tree = strands.node_tree
    socket = tree.nodes.get("Principled BSDF").inputs["Normal"]
    for link in list(socket.links):
        tree.links.remove(link)
    groom.data.materials[0] = strands

# Blender generates MikkTSpace tangents for triangles and quads. Split the cap
# ngons in the export copy, retaining UVs, skin weights and the authored surface.
for ob in bpy.context.selected_objects:
    if ob.type != "MESH" or not any(
        len(face.vertices) > 4 for face in ob.data.polygons
    ):
        continue
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=[face for face in bm.faces if len(face.verts) > 4])
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()

options = dict(
    export_format="GLB",
    use_selection=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_frame_step=1,
    export_force_sampling=True,
    export_anim_slide_to_zero=True,
    export_skins=True,
    export_tangents=True,
    export_morph=True,
    export_morph_normal=False,
    export_yup=True,
    export_cameras=False,
    export_lights=False,
    export_extras=False,
)
# Only replace the deliverable after both native export and scene-root conversion succeed.
destination = Path(os.environ.get("ROBIN_GLB_OUTPUT", root / "European Robin.glb"))
temporary = destination.with_name("." + destination.name + ".part.glb")
try:
    bpy.ops.export_scene.gltf(filepath=str(temporary), **options)
    finalize_gltf(temporary)
    temporary.replace(destination)
finally:
    temporary.unlink(missing_ok=True)
