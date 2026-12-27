# -*- coding: utf-8 -*-
"""
PHATARIAN - export_lighting.py
==============================================================

Xuat he thong anh sang cua Blender (Cycles) thanh JSON de
Three.js tai tao lai.   Blender Scene -> hero_lighting.json

Cach dung
---------
1. Trong Blender: Scripting > mo file nay > Run Script.
   Neu .blend da luu, file duoc ghi vao
       <thu muc .blend>/asset/lighting/hero_lighting.json
   hoac dung File > Export > PHATARIAN Lighting (.json)
   de tu chon duong dan.

2. Dong lenh (khong can mo giao dien):
       blender -b scene.blend --python export_lighting.py -- \
               --output asset/lighting/hero_lighting.json

   Tuy chon:
       --output PATH                 file dich
       --coordinate-system Y_UP|Z_UP mac dinh Y_UP

Quy tac xuat
------------
* Quet toan bo Light Object trong Scene hien tai.
* Chi xuat den co  type == 'LIGHT', hide_render == False,
  nam trong View Layer hien tai va thuoc it nhat mot
  Collection khong bi tat Render.
* Ho tro POINT, SPOT, SUN, AREA.
* Energy giu NGUYEN gia tri nguon cua Blender
  (W cho Point/Spot/Area, W/m2 cho Sun). Viec quy doi sang
  candela / lux / nit nam o LightConverter.js. Khong clamp,
  khong nhan he so.
* Mau la Linear RGB (light.color, nhan them mau nhiet do
  neu bat Temperature).
* MOT phep doi he toa do duy nhat cho moi du lieu:
      C = Rx(-90 deg):  (x, y, z) -> (x, z, -y)
      position  p' = C p      direction d' = C d
      rotation  R' = C R      (giu nguyen truc cuc bo cua den:
                               den phat ve -Z cuc bo, chieu
                               rong = X, chieu cao = Y)
  quaternion xuat theo thu tu [x, y, z, w] (Three.js).

Schema: version 1 (js/lighting/LightingLoader.js kiểm tra khi nạp)
"""

bl_info = {
    "name": "PHATARIAN Lighting Exporter",
    "author": "PHATARIAN",
    "version": (1, 0, 0),
    "blender": (4, 2, 0),
    "location": "File > Export > PHATARIAN Lighting (.json)",
    "description": "Export Cycles lights to hero_lighting.json for Three.js",
    "category": "Import-Export",
}

import datetime
import json
import math
import os
import sys

try:  # pragma: no cover - chi co trong Blender
    import bpy
    from bpy.props import EnumProperty, StringProperty
    from bpy_extras.io_utils import ExportHelper
except ImportError:  # cho phep import khi test ngoai Blender
    bpy = None

from mathutils import Quaternion, Vector

SCHEMA_VERSION = 1

DEFAULT_RELATIVE_OUTPUT = os.path.join("asset", "lighting",
                                       "hero_lighting.json")

SUPPORTED_TYPES = ("POINT", "SPOT", "SUN", "AREA")

COORDINATE_SYSTEMS = ("Y_UP", "Z_UP")

# Rx(-90 deg): w, x, y, z
C_QUAT = Quaternion((math.sqrt(0.5), -math.sqrt(0.5), 0.0, 0.0))

ENERGY_UNITS = {
    "POINT": "W",
    "SPOT": "W",
    "AREA": "W",
    "SUN": "W/m2",
}


# ----------------------------------------------------------------
# 1. He toa do
# ----------------------------------------------------------------

def convert_vector(v, system="Y_UP"):
    """Blender (x, y, z) -> [x, y, z] theo he toa do dich."""
    if system == "Z_UP":
        return [v[0], v[1], v[2]]
    return [v[0], v[2], -v[1]]


def convert_quaternion(q, system="Y_UP"):
    """
    q: mathutils.Quaternion (w, x, y, z) - xoay the gioi cua den
    trong Blender. Tra ve [x, y, z, w].
    """
    if system != "Z_UP":
        q = C_QUAT @ q
    q = q.normalized()
    return [q.x, q.y, q.z, q.w]


def emission_direction(q_blender, system="Y_UP"):
    """Huong phat sang = truc -Z cuc bo, da doi he toa do."""
    d = q_blender @ Vector((0.0, 0.0, -1.0))
    d.normalize()
    return convert_vector(d, system)


def _round(values, digits=9):
    return [round(float(v), digits) for v in values]


# ----------------------------------------------------------------
# 2. Phat hien den
# ----------------------------------------------------------------

def _render_hidden_collections(root):
    """Ten cac Collection bi tat Render (ke ca do cha bi tat)."""
    hidden = {}

    def walk(collection, parent_hidden):
        state = parent_hidden or bool(collection.hide_render)
        name = collection.name_full
        # mot collection co the xuat hien o nhieu cha: chi can
        # mot duong khong bi an la du
        hidden[name] = hidden.get(name, True) and state
        for child in collection.children:
            walk(child, state)

    walk(root, False)
    return hidden


def is_renderable(obj, view_layer_objects, hidden_collections):
    if obj.type != "LIGHT":
        return False
    if obj.hide_render:
        return False
    if view_layer_objects is not None and obj.name not in view_layer_objects:
        return False
    collections = list(obj.users_collection)
    if collections and hidden_collections is not None:
        if all(hidden_collections.get(c.name_full, False)
               for c in collections):
            return False
    return True


def collect_lights(scene, view_layer=None):
    """Tra ve (danh sach den xuat, danh sach bi bo qua kem ly do)."""
    hidden = _render_hidden_collections(scene.collection)
    layer_objects = (set(view_layer.objects.keys())
                     if view_layer is not None else None)
    lights, skipped = [], []
    for obj in scene.objects:
        if obj.type != "LIGHT":
            continue
        if is_renderable(obj, layer_objects, hidden):
            lights.append(obj)
        else:
            skipped.append(obj.name)
    lights.sort(key=lambda o: o.name)
    return lights, skipped


# ----------------------------------------------------------------
# 3. Doc du lieu den
# ----------------------------------------------------------------

def _emission_node_values(light, warnings, label):
    """
    Cycles nhan strength/color cua light voi ket qua node Emission
    (mac dinh 1.0). Chi doc duoc khi cac o khong noi day.
    """
    color, strength = (1.0, 1.0, 1.0), 1.0
    tree = getattr(light, "node_tree", None)
    if tree is None:
        return color, strength
    try:
        output = next((n for n in tree.nodes
                       if n.bl_idname == "ShaderNodeOutputLight"), None)
        if output is None or not output.inputs[0].is_linked:
            return color, strength
        node = output.inputs[0].links[0].from_node
        if node.bl_idname != "ShaderNodeEmission":
            warnings.append("%s: node tree dung %s (khong phai Emission) "
                            "- khong xuat duoc" % (label, node.bl_idname))
            return color, strength
        c_in, s_in = node.inputs["Color"], node.inputs["Strength"]
        if c_in.is_linked or s_in.is_linked:
            warnings.append("%s: Color/Strength cua node Emission duoc "
                            "noi day - bo qua" % label)
            return color, strength
        c = c_in.default_value
        color = (c[0], c[1], c[2])
        strength = float(s_in.default_value)
    except Exception as error:  # node API khac nhau theo phien ban
        warnings.append("%s: khong doc duoc node tree (%s)" % (label, error))
    return color, strength


def linear_color(light, warnings, label):
    r, g, b = light.color[0], light.color[1], light.color[2]
    if getattr(light, "use_temperature", False):
        tc = getattr(light, "temperature_color", None)
        if tc is not None:
            r, g, b = r * tc[0], g * tc[1], b * tc[2]
    nr, ng, nb = _emission_node_values(light, warnings, label)[0]
    return [r * nr, g * ng, b * nb]


def world_axis_lengths(matrix_world):
    """Do dai truc X, Y cua object trong the gioi (co scale cha)."""
    m = matrix_world
    lx = math.sqrt(m[0][0] ** 2 + m[1][0] ** 2 + m[2][0] ** 2)
    ly = math.sqrt(m[0][1] ** 2 + m[1][1] ** 2 + m[2][1] ** 2)
    return lx, ly


def describe_light(obj, system="Y_UP", warnings=None):
    """Tao mot entry JSON tu mot Light Object."""
    warnings = warnings if warnings is not None else []
    light = obj.data
    label = obj.name
    ltype = light.type

    if ltype not in SUPPORTED_TYPES:
        raise ValueError("Loai den khong ho tro: %s" % ltype)

    loc, rot, _scale = obj.matrix_world.decompose()

    # Strength tu node Emission nhan vao energy (neu co)
    node_strength = _emission_node_values(light, warnings, label)[1]

    entry = {
        "name": obj.name,
        "type": ltype,
        "position": _round(convert_vector(loc, system)),
        "quaternion": _round(convert_quaternion(rot, system), 9),
        "direction": _round(emission_direction(rot, system)),
        "color": [float(c) for c in linear_color(light, warnings, label)],
        # GIU NGUYEN gia tri nguon cua Blender
        "energy": float(light.energy) * node_strength,
        "energy_unit": ENERGY_UNITS[ltype],
        "cast_shadow": bool(getattr(light, "use_shadow", True)),
    }

    exposure = float(getattr(light, "exposure", 0.0) or 0.0)
    if exposure:
        entry["exposure"] = exposure

    if not getattr(light, "normalize", True):
        entry["normalize"] = False

    if ltype in ("POINT", "SPOT"):
        entry["radius"] = float(light.shadow_soft_size)

    if ltype == "SPOT":
        entry["spot_size"] = float(light.spot_size)      # radian, goc day du
        entry["spot_blend"] = float(light.spot_blend)    # 0..1

    if ltype == "SUN":
        entry["angle"] = float(light.angle)              # radian

    if ltype == "AREA":
        shape = light.shape                  # SQUARE/RECTANGLE/DISK/ELLIPSE
        lx, ly = world_axis_lengths(obj.matrix_world)
        size = float(light.size)
        size_y = float(light.size_y) if shape in ("RECTANGLE", "ELLIPSE") \
            else size
        # Cycles: kich thuoc the gioi = |truc object| * size
        entry["shape"] = shape
        entry["size"] = size * lx
        entry["size_y"] = size_y * ly
        entry["spread"] = float(getattr(light, "spread", math.pi))

    return entry


# ----------------------------------------------------------------
# 4. Color management
# ----------------------------------------------------------------

def color_management(scene):
    view = scene.view_settings
    return {
        "view_transform": view.view_transform,
        "look": view.look,
        "exposure": float(view.exposure),
        "gamma": float(view.gamma),
        "display_device": scene.display_settings.display_device,
    }


# ----------------------------------------------------------------
# 5. Tai lieu JSON
# ----------------------------------------------------------------

def build_document(scene, view_layer=None, system="Y_UP"):
    warnings = []
    lights_obj, skipped = collect_lights(scene, view_layer)

    entries = []
    for obj in lights_obj:
        try:
            entries.append(describe_light(obj, system, warnings))
        except Exception as error:
            warnings.append("%s: bo qua (%s)" % (obj.name, error))

    version = ".".join(str(v) for v in bpy.app.version) if bpy else "unknown"

    return {
        "version": SCHEMA_VERSION,
        "meta": {
            "generator": "PHATARIAN export_lighting.py 1.0.0",
            "exported_at": datetime.datetime.now(
                datetime.timezone.utc).isoformat(),
            "blender_version": version,
            "scene": scene.name,
            "frame": scene.frame_current,
            "render_engine": scene.render.engine,
            "coordinate_system": system,
            "quaternion_order": "xyzw",
            "color_space": "linear (scene-linear, Rec.709 primaries)",
            "energy_units": ENERGY_UNITS,
            "angle_units": "radian",
            "length_units": "blender units (1 unit = 1 m)",
            "unit_scale_length": float(scene.unit_settings.scale_length),
            "skipped_hidden_lights": skipped,
            "warnings": warnings,
        },
        "lights": entries,
        "colorManagement": color_management(scene),
    }


def write_document(document, filepath):
    folder = os.path.dirname(filepath)
    if folder:
        os.makedirs(folder, exist_ok=True)
    with open(filepath, "w", encoding="utf-8") as handle:
        json.dump(document, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    return filepath


def default_output_path():
    if bpy and bpy.data.filepath:
        return os.path.join(os.path.dirname(bpy.data.filepath),
                            DEFAULT_RELATIVE_OUTPUT)
    return os.path.join(os.path.expanduser("~"), "hero_lighting.json")


def export(filepath=None, system="Y_UP", context=None):
    context = context or bpy.context
    document = build_document(context.scene, context.view_layer, system)
    path = write_document(document, filepath or default_output_path())
    report = "PHATARIAN Lighting: %d light(s) -> %s" % (
        len(document["lights"]), path)
    print(report)
    for message in document["meta"]["warnings"]:
        print("  warning:", message)
    return path, document


# ----------------------------------------------------------------
# 6. Operator / menu (chi trong Blender)
# ----------------------------------------------------------------

if bpy is not None:

    class PHATARIAN_OT_export_lighting(bpy.types.Operator, ExportHelper):
        """Export Cycles lights to hero_lighting.json"""
        bl_idname = "export_scene.phatarian_lighting"
        bl_label = "Export PHATARIAN Lighting"

        filename_ext = ".json"
        filter_glob: StringProperty(default="*.json", options={"HIDDEN"})
        coordinate_system: EnumProperty(
            name="Coordinate System",
            items=[("Y_UP", "Y-up (Three.js)", "Exporter converts"),
                   ("Z_UP", "Z-up (Blender)", "Loader converts")],
            default="Y_UP",
        )

        def execute(self, context):
            path, document = export(self.filepath, self.coordinate_system,
                                    context)
            self.report({"INFO"}, "Exported %d light(s)"
                        % len(document["lights"]))
            return {"FINISHED"}

    def _menu(self, _context):
        self.layout.operator(PHATARIAN_OT_export_lighting.bl_idname,
                             text="PHATARIAN Lighting (.json)")

    def register():
        bpy.utils.register_class(PHATARIAN_OT_export_lighting)
        bpy.types.TOPBAR_MT_file_export.append(_menu)

    def unregister():
        bpy.types.TOPBAR_MT_file_export.remove(_menu)
        bpy.utils.unregister_class(PHATARIAN_OT_export_lighting)


def _parse_cli(argv):
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    options = {"output": None, "system": "Y_UP"}
    i = 0
    while i < len(args):
        if args[i] == "--output" and i + 1 < len(args):
            options["output"] = os.path.abspath(args[i + 1])
            i += 2
        elif args[i] == "--coordinate-system" and i + 1 < len(args):
            options["system"] = args[i + 1].upper()
            i += 2
        else:
            i += 1
    if options["system"] not in COORDINATE_SYSTEMS:
        raise SystemExit("--coordinate-system phai la Y_UP hoac Z_UP")
    return options


def main():
    if bpy is None:
        raise SystemExit("Script nay phai chay trong Blender.")
    options = _parse_cli(sys.argv)
    try:
        register()
    except ValueError:
        pass  # da dang ky (chay lai trong Text Editor)
    export(options["output"], options["system"])


if __name__ == "__main__":
    main()
