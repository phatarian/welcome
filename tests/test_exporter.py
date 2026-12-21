"""
Test exporter Blender ngoai Blender (shim mathutils + bpy gia lap).
Chay:  python3 tests/test_exporter.py
Sinh them tests/.generated/exporter_crosscheck.json de
tests/exporter_crosscheck.test.mjs doi chieu voi module JS.
"""
import json
import math
import os
import sys
import types

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "blender_mock"))
sys.path.insert(0, os.path.join(HERE, "..", "scripts", "blender"))

from mathutils import Matrix, Quaternion, Vector  # noqa: E402
import export_lighting as ex  # noqa: E402


# ---------------- doi tuong gia lap ----------------

class Obj:
    pass


def collection(name, hide=False, children=()):
    c = Obj()
    c.name, c.name_full, c.hide_render = name, name, hide
    c.children = list(children)
    return c


def light_data(ltype, **kw):
    d = Obj()
    d.type = ltype
    d.color = kw.pop("color", (1.0, 1.0, 1.0))
    d.energy = kw.pop("energy", 1000.0)
    d.use_shadow = True
    d.node_tree = None
    d.shadow_soft_size = 0.1
    d.spot_size, d.spot_blend, d.angle = 0.8, 0.3, 0.00918
    d.shape, d.size, d.size_y, d.spread = "RECTANGLE", 1.0, 1.0, math.pi
    for k, v in kw.items():
        setattr(d, k, v)
    return d


def light_object(name, data, loc=(0, 0, 0), q=(1, 0, 0, 0), s=(1, 1, 1),
                 colls=None, hide=False):
    o = Obj()
    o.name, o.type, o.data, o.hide_render = name, "LIGHT", data, hide
    o.matrix_world = Matrix.from_trs(loc, Quaternion(q).normalized(), s)
    o.users_collection = colls or []
    return o


def axis_angle(axis, deg):
    a = math.radians(deg) / 2
    n = math.sqrt(sum(c * c for c in axis))
    s = math.sin(a) / n
    return (math.cos(a), axis[0] * s, axis[1] * s, axis[2] * s)


def qmul(a, b):
    return tuple(Quaternion(a).__matmul__(Quaternion(b))[i] if False else 0
                 for i in range(4))


def scene():
    visible = collection("Lights")
    hidden = collection("Hidden", hide=True)
    nested_child = collection("NestedChild")
    nested_parent = collection("NestedParent", hide=True,
                               children=[nested_child])
    root = collection("Scene Collection", children=[visible, hidden,
                                                    nested_parent])

    q_tilt = axis_angle((1, 0.4, -0.2), 63)
    q_roll = axis_angle((0.1, 1, 0.7), -117)

    objs = [
        # den thuc te trong hero_lighting.glb hien tai
        light_object("Point", light_data("POINT", energy=1800.0),
                     loc=(-0.8548644185066223, -1.7435827255249023,
                          2.963341474533081), colls=[visible]),
        light_object("Spot", light_data("SPOT", energy=500.0, spot_size=0.9,
                                        spot_blend=0.25),
                     loc=(2.0, -3.0, 4.0), q=q_tilt, colls=[visible]),
        light_object("Sun", light_data("SUN", energy=3.0),
                     loc=(0, 0, 10), q=q_roll, colls=[visible]),
        light_object("Key_Area", light_data("AREA", energy=250.0, size=2.0,
                                            size_y=1.0),
                     loc=(-3.0, 1.5, 2.0), q=q_roll, s=(1.5, 2.0, 1.0),
                     colls=[visible]),
        light_object("Round_Area", light_data("AREA", energy=40.0, size=1.0,
                                              shape="DISK"),
                     loc=(1, 1, 1), q=q_tilt, colls=[visible]),
        light_object("Temp_Light", light_data("POINT", energy=100.0,
                                              use_temperature=True,
                                              temperature_color=(1.0, 0.6, 0.3),
                                              color=(1.0, 1.0, 1.0),
                                              exposure=1.0,
                                              normalize=False),
                     loc=(0, 0, 3), colls=[visible]),
        # bi loai
        light_object("Off_Render", light_data("POINT"), colls=[visible],
                     hide=True),
        light_object("In_Hidden_Collection", light_data("POINT"),
                     colls=[hidden]),
        light_object("In_Nested_Hidden", light_data("POINT"),
                     colls=[nested_child]),
        light_object("Not_In_View_Layer", light_data("POINT"),
                     colls=[visible]),
    ]
    mesh = Obj()
    mesh.name, mesh.type, mesh.hide_render = "Cube", "MESH", False
    objs.append(mesh)

    sc = Obj()
    sc.name, sc.objects, sc.collection = "Scene", objs, root
    sc.frame_current = 1
    sc.render = Obj()
    sc.render.engine = "CYCLES"
    sc.unit_settings = Obj()
    sc.unit_settings.scale_length = 1.0
    sc.view_settings = Obj()
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    sc.display_settings = Obj()
    sc.display_settings.display_device = "sRGB"

    layer = Obj()
    names = {o.name for o in objs} - {"Not_In_View_Layer"}
    layer.objects = types.SimpleNamespace(keys=lambda: list(names))
    return sc, layer


# ---------------- test ----------------

def near(a, b, eps=1e-8, msg=""):
    assert abs(a - b) <= eps, "%s %r != %r" % (msg, a, b)


def near_vec(a, b, eps=1e-8, msg=""):
    for x, y in zip(a, b):
        near(x, y, eps, msg)


def c_apply(v):                      # Rx(-90): (x, y, z) -> (x, z, -y)
    return [v[0], v[2], -v[1]]


def run():
    sc, layer = scene()
    doc = ex.build_document(sc, layer, "Y_UP")

    names = [l["name"] for l in doc["lights"]]
    assert names == ["Key_Area", "Point", "Round_Area", "Spot", "Sun",
                     "Temp_Light"], names
    assert set(doc["meta"]["skipped_hidden_lights"]) == {
        "Off_Render", "In_Hidden_Collection", "In_Nested_Hidden",
        "Not_In_View_Layer"}, doc["meta"]["skipped_hidden_lights"]
    assert doc["version"] == 1
    assert doc["colorManagement"]["view_transform"] == "AgX"

    by = {l["name"]: l for l in doc["lights"]}

    # den Point trung voi translation trong hero_lighting.glb (Y-up)
    near_vec(by["Point"]["position"],
             [-0.8548644185066223, 2.963341474533081, 1.7435827255249023],
             1e-8, "point position == glTF translation")
    near(by["Point"]["energy"], 1800.0, 0, "energy giu nguyen")
    # nguoc lai voi GLB: 97832.54 cd * 4pi / 683 = 1800 W
    near(97832.54351858806 * 4 * math.pi / 683, 1800.0, 1e-6)

    # energy KHONG bi clamp / nhan he so; unit dung loai
    assert by["Sun"]["energy_unit"] == "W/m2"
    assert by["Spot"]["energy_unit"] == "W"

    # area: kich thuoc nhan scale object (|truc X| = 1.5, |truc Y| = 2.0)
    near(by["Key_Area"]["size"], 2.0 * 1.5, 1e-9)
    near(by["Key_Area"]["size_y"], 1.0 * 2.0, 1e-9)
    # DISK: size_y = size
    near(by["Round_Area"]["size_y"], by["Round_Area"]["size"], 1e-12)

    # nhiet do mau + exposure + normalize
    near_vec(by["Temp_Light"]["color"], [1.0, 0.6, 0.3], 1e-12)
    near(by["Temp_Light"]["exposure"], 1.0)
    assert by["Temp_Light"]["normalize"] is False

    # moi quaternion da chuan hoa
    for l in doc["lights"]:
        near(math.sqrt(sum(c * c for c in l["quaternion"])), 1.0, 1e-8)
        near(math.sqrt(sum(c * c for c in l["direction"])), 1.0, 1e-8)

    # ---- doi chieu DOC LAP bang ma tran (khong dung quaternion) ----
    expected = {}
    for o in sc.objects:
        if o.type != "LIGHT" or o.name not in by:
            continue
        m = o.matrix_world
        cols = [[m[i][j] for i in range(3)] for j in range(3)]
        unit = lambda v: [c / math.sqrt(sum(x * x for x in v)) for c in v]
        zc = unit(cols[2])
        direction_b = [-c for c in zc]                  # -Z cuc bo
        expected[o.name] = {
            "direction": c_apply(direction_b),
            "axis_x": c_apply(unit(cols[0])),
            "axis_y": c_apply(unit(cols[1])),
            "position": c_apply([m[0][3], m[1][3], m[2][3]]),
        }
        near_vec(by[o.name]["direction"], expected[o.name]["direction"],
                 1e-7, o.name + " direction")
        near_vec(by[o.name]["position"], expected[o.name]["position"],
                 1e-7, o.name + " position")

    # Z_UP: giu nguyen toa do Blender
    doc_z = ex.build_document(sc, layer, "Z_UP")
    pz = {l["name"]: l for l in doc_z["lights"]}["Point"]["position"]
    near_vec(pz, [-0.8548644185066223, -1.7435827255249023,
                  2.963341474533081], 1e-8)

    out = os.path.join(HERE, ".generated")
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "exporter_crosscheck.json"), "w") as f:
        json.dump({"y_up": doc, "z_up": doc_z, "expected": expected}, f,
                  indent=2)

    print("exporter OK: %d lights, %d skipped" % (
        len(doc["lights"]), len(doc["meta"]["skipped_hidden_lights"])))


if __name__ == "__main__":
    run()
