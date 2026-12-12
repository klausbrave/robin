"""Three-band incremental optical density for the two plumage melanins."""

import math, bpy


def attach(material, region):
    nt = material.node_tree
    bs = nt.nodes.get("Principled BSDF")
    src = bs.inputs["Base Color"].links[0].from_socket
    tree = bpy.data.node_groups.get("Melanin | three-band absorption")
    if not tree:
        tree = bpy.data.node_groups.new(
            "Melanin | three-band absorption", "ShaderNodeTree"
        )
        for name, typ in [
            ("Registered reflectance", "NodeSocketColor"),
            ("Eumelanin Δτ at 550 nm", "NodeSocketFloat"),
            ("Pheomelanin Δτ at 550 nm", "NodeSocketFloat"),
        ]:
            sock = tree.interface.new_socket(name=name, in_out="INPUT", socket_type=typ)
            if typ.endswith("Float"):
                sock.min_value = -0.40
                sock.max_value = 2.0
                sock.default_value = 0.0
        tree.interface.new_socket(
            name="Adjusted reflectance", in_out="OUTPUT", socket_type="NodeSocketColor"
        )
        inp = tree.nodes.new("NodeGroupInput")
        out = tree.nodes.new("NodeGroupOutput")
        inp.location = (-780, 80)
        out.location = (650, 80)

        def vec(op, a, b, pos):
            n = tree.nodes.new("ShaderNodeVectorMath")
            n.operation = op
            n.location = pos
            if hasattr(a, "bl_idname"):
                tree.links.new(a, n.inputs[0])
            else:
                n.inputs[0].default_value = a
            slot = 3 if op == "SCALE" else 1
            if b is not None:
                if hasattr(b, "bl_idname"):
                    tree.links.new(b, n.inputs[slot])
                else:
                    n.inputs[slot].default_value = b
            return n.outputs[0]

        mix = []
        for index, slope in enumerate((0.0056, 0.0087)):
            coeff = tuple(-math.exp(-slope * (l - 550)) for l in (610, 550, 460))
            mix.append(
                vec("SCALE", coeff, inp.outputs[index + 1], (-525, 160 - index * 170))
            )
        total = vec("ADD", mix[0], mix[1], (-290, 130))
        expo = (
            vec("EXPONENT", total, None, (-80, 130))
            if "EXPONENT"
            in [
                i.identifier
                for i in bpy.types.ShaderNodeVectorMath.bl_rna.properties[
                    "operation"
                ].enum_items
            ]
            else None
        )
        if expo is None:
            separate = tree.nodes.new("ShaderNodeSeparateXYZ")
            separate.location = (-150, 100)
            tree.links.new(total, separate.inputs[0])
            merged = tree.nodes.new("ShaderNodeCombineXYZ")
            merged.location = (195, 90)
            for j in range(3):
                m = tree.nodes.new("ShaderNodeMath")
                m.operation = "EXPONENT"
                m.location = (24, 240 - 155 * j)
                tree.links.new(separate.outputs[j], m.inputs[0])
                tree.links.new(m.outputs[0], merged.inputs[j])
            expo = merged.outputs[0]
        result = vec("MULTIPLY", inp.outputs[0], expo, (405, 115))
        tree.links.new(result, out.inputs[0])
    g = nt.nodes.new("ShaderNodeGroup")
    g.node_tree = tree
    g.label = "Pigment optical density • " + region
    g.location = (-22, 240)
    g.width = 238
    nt.links.new(src, g.inputs[0])
    nt.links.new(g.outputs[0], bs.inputs["Base Color"])
    bs.location = (310, 120)
    nt.nodes.get("Material Output").location = (640, 120)
    return g
