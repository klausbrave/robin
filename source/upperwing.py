"""Register each physical feather to the same overhead appearance in its extended pose."""

from pathlib import Path
import numpy as np

ASSETS = Path(__file__).resolve().parents[1] / "assets"


def prepare():
    from PIL import Image
    from scipy.ndimage import distance_transform_edt, gaussian_filter1d

    im = np.asarray(Image.open(ASSETS / "Plumage dorsal.png").convert("RGB"))
    inside = im.min(axis=2) < 185
    feather = distance_transform_edt(inside) > 3.0
    nearest = distance_transform_edt(
        ~feather, return_distances=False, return_indices=True
    )
    expanded = im[nearest[0], nearest[1]]
    Image.fromarray(expanded).save(
        ASSETS / "Upperwing plumage.jpg", quality=97, subsampling=0
    )
    edges = []
    for sign in (-1, 1):
        xs = np.linspace(768 + sign * 142, 768 + sign * 744, 600)
        top = []
        bottom = []
        for x in xs:
            ys = np.nonzero(feather[224:642, int(x)])[0] + 224
            top.append(np.percentile(ys, 1))
            bottom.append(np.percentile(ys, 99))
        edges.append([xs, gaussian_filter1d(top, 4), gaussian_filter1d(bottom, 4)])
    np.save(ASSETS / "Upperwing registration.npy", np.asarray(edges, dtype=np.float32))


def registered_material(collection, guides, material):
    affines = {}
    for g in guides:
        if g["tract"] == "R":
            continue
        matrix = np.asarray((g["qo"] @ g["qc"].inverted()).to_matrix(), dtype=float)
        affines[g["key"]] = (matrix, np.asarray(g["b"]) - matrix @ np.asarray(g["a"]))
    planforms = []
    objects = []
    for ob in collection.objects:
        if ob.type != "MESH" or ob.name == "Rectrices":
            continue
        me = ob.data
        n = len(me.vertices)
        raw = np.empty(n * 3, dtype=np.float32)
        me.vertices.foreach_get("co", raw)
        raw = raw.reshape(-1, 3) * 1000
        opened = np.zeros_like(raw)
        indices = {}
        weights = {}
        for vert in me.vertices:
            for gr in vert.groups:
                if gr.weight <= 0:
                    continue
                indices.setdefault(gr.group, []).append(vert.index)
                weights.setdefault(gr.group, []).append(gr.weight)
        for group, idx in indices.items():
            mat, offset = affines[ob.vertex_groups[group].name]
            opened[idx, :] += (raw[idx] @ mat.T + offset) * np.array(weights[group])[
                :, None
            ]
        objects.append((ob, opened))
        planforms.append(opened)
    allpoints = np.concatenate(planforms)
    span = abs(allpoints[:, 1])
    chord = allpoints[:, 0]
    # Envelope of the actual constructed vanes and covert web.
    stations = np.linspace(11.0, span.max(), 160)
    front = []
    back = []
    for y in stations:
        vals = chord[abs(span - y) < 1.7]
        front.append(np.percentile(vals, 0.8))
        back.append(np.percentile(vals, 99.2))

    def soften(v):
        kernel = np.array([1, 3, 5, 7, 5, 3, 1], float)
        kernel /= kernel.sum()
        return np.convolve(np.pad(v, (3, 3), mode="edge"), kernel, "valid")

    front, back = soften(front), soften(back)
    edges = np.load(ASSETS / "Upperwing registration.npy")
    for ob, pos in objects:
        x, y = pos[:, 0], abs(pos[:, 1])
        leading = np.interp(y, stations, front)
        trailing = np.interp(y, stations, back)
        fraction = np.clip(
            (x - leading) / np.maximum(trailing - leading, 2), 0.008, 0.991
        )
        spanfrac = np.clip((y - 11.0) / (stations[-1] - 11.0), 0, 1)
        uv = np.zeros((len(pos), 2), np.float32)
        for side in (-1, 1):
            mask = (pos[:, 1] * side) > 0
            px, yt, yb = edges[(side + 1) // 2]
            u = spanfrac[mask]
            t = fraction[mask]
            grid = np.linspace(0, 1, len(px))
            upper = np.interp(u, grid, yt)
            lower = np.interp(u, grid, yb)
            uv[mask, 0] = np.interp(u, grid, px) / 1536
            uv[mask, 1] = 1 - (upper * (1 - t) + lower * t) / 1024
        me = ob.data
        vi = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", vi)
        layer = me.uv_layers.active
        layer.data.foreach_set("uv", uv[vi, :].ravel())
        me.update()
        ob.data.materials.clear()
        ob.data.materials.append(material)
    tail = collection.objects.get("Rectrices")
    if tail:
        me = tail.data
        raw = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", raw)
        coords = raw.reshape(-1, 3) * 1000
        ax = np.clip((coords[:, 0] - 32) / 62, 0, 1)
        half_width = np.interp(
            ax, [0, 0.1, 0.4, 0.70, 0.90, 1], [4.5, 7.6, 10.8, 13.2, 13.8, 11.8]
        )
        spread = np.clip(coords[:, 1] / half_width, -0.98, 0.98)
        px = 768 + spread * np.interp(ax, [0, 0.15, 0.5, 0.85, 1], [34, 46, 78, 84, 75])
        py = 650 + 345 * ax
        vi = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", vi)
        uv = np.column_stack((px / 1536, 1 - py / 1024)).astype(np.float32)
        me.uv_layers.active.data.foreach_set("uv", uv[vi].ravel())
        me.update()
        me.materials.clear()
        me.materials.append(material)


if __name__ == "__main__":
    prepare()
