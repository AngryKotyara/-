"""Build the atlas house, browser model, and matching pre-rendered views.

From the site root: blender -b -t 8 -P tools/render_atlas.py
Requires Blender with Cycles and ImageMagick for WebP conversion.
"""
import json
import math
from pathlib import Path
import random
import subprocess

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "frontend/public/assets/atlas"
OUT.mkdir(parents=True, exist_ok=True)
random.seed(41)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)

model_objects = []


def color(hex_color):
    values = [int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4 for v in values) + (1,)


def material(name, hex_color, roughness=.54, metal=0, grain=None, bump=0, emission=0, alpha=1):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color(hex_color)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = color(hex_color)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        mat.surface_render_method = "BLENDED"
    if emission:
        shader.inputs["Emission Color"].default_value = color(hex_color)
        shader.inputs["Emission Strength"].default_value = emission
    if grain:
        coordinates = nodes.new("ShaderNodeTexCoord")
        scale = nodes.new("ShaderNodeVectorMath")
        scale.operation = "MULTIPLY"
        scale.inputs[1].default_value = grain
        links.new(coordinates.outputs["Generated"], scale.inputs[0])
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 3.6
        noise.inputs["Detail"].default_value = 3
        links.new(scale.outputs["Vector"], noise.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        base = color(hex_color)
        ramp.color_ramp.elements[0].color = tuple(v * .71 for v in base[:3]) + (1,)
        ramp.color_ramp.elements[1].color = tuple(min(v * 1.25, 1) for v in base[:3]) + (1,)
        links.new(noise.outputs["Fac"], ramp.inputs[0])
        links.new(ramp.outputs[0], shader.inputs["Base Color"])
        texture = nodes.new("ShaderNodeBump")
        texture.inputs["Strength"].default_value = .23
        texture.inputs["Distance"].default_value = bump
        links.new(noise.outputs["Fac"], texture.inputs["Height"])
        links.new(texture.outputs[0], shader.inputs["Normal"])
    return mat


def finish(obj, name, mat, bevel=0, smooth=False, model=True):
    obj.name = name
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("Edge radius", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        normal = obj.modifiers.new("Weighted shading", "WEIGHTED_NORMAL")
        normal.keep_sharp = True
    if smooth:
        for poly in obj.data.polygons:
            poly.use_smooth = True
    if model:
        model_objects.append(obj)
    return obj


def box(name, size, pos, mat, bevel=.018, rotation=0, model=True):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    obj = bpy.context.object
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler.x = rotation
    return finish(obj, name, mat, bevel, model=model)


def mesh(name, vertices, faces, mat, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return finish(obj, name, mat, bevel)


def rod(name, start, end, radius, mat, sides=14):
    delta = Vector(end) - Vector(start)
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=delta.length,
                                       location=Vector(start) + delta / 2)
    obj = bpy.context.object
    obj.rotation_euler = delta.to_track_quat("Z", "Y").to_euler()
    return finish(obj, name, mat, .004, True)


def sphere(name, pos, scale, mat, detail=2):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=1, location=pos)
    obj = bpy.context.object
    obj.scale = scale
    return finish(obj, name, mat, smooth=True)


concrete = material("Board-formed concrete", "B3ADA0", grain=(8, 5, 10), bump=.035)
limestone = material("Limestone cladding", "C7BDAA", grain=(5, 5, 7), bump=.022)
recess = material("Stone joints", "6A645B")
metal = material("Graphite zinc", "374048", .39, .6, grain=(9, 1.3, 20), bump=.008)
rib = material("Standing seams", "4D5A62", .43, .55)
frame = material("Dark aluminium", "283138", .33, .65)
glass = material("Glazing", "91ADBA", .14, .28, alpha=.31)
solar = material("Solar glass", "264566", .2, .6)
solar_grid = material("Solar cell edges", "7D91A0", .34, .55)
wood = [material("Thermowood " + str(i + 1), c, .51, grain=(7, 7, .85), bump=.025)
        for i, c in enumerate(("A06B42", "B58453", "97613C", "B17D50", "C0905F", "9E704A"))]
pavers = [material("Paving " + str(i + 1), c, grain=(4, 4, 4), bump=.012)
          for i, c in enumerate(("96938B", "A4A197", "A39D8F", "8D8C83"))]
base = material("Display plinth", "353F43", .65, .1)
soil = material("Gravel", "5F665D", .85, grain=(35, 30, 5), bump=.035)
leaves = [material("Foliage " + str(i + 1), c, .86, grain=(5, 5, 5), bump=.04)
          for i, c in enumerate(("526542", "687B52", "799060", "3D583C", "445A4C"))]
trunk = material("Bark", "6A5039", grain=(6, 6, 1), bump=.03)
inside = material("Interior plaster", "C7AB8C", .63)
linen = material("Linen cushions", "D3BEA2", .9, grain=(14, 14, 14), bump=.018)
steel = material("Brushed steel", "777F7C", .28, .6)
lamp = material("Warm luminaires", "FFD399", .4, emission=2.0)

box("Diorama base", (13.3, 9.65, .28), (0, -.48, -.38), base, .08)
box("Gravel site", (13.2, 9.55, .15), (0, -.48, -.20), soil, .055)
box("Concrete footing", (9.25, 6.12, .48), (0, -.02, .12), concrete, .052)
box("Floor sill", (9.14, 5.95, .13), (0, 0, .40), recess, .02)
box("Ground storey floor", (9.02, 5.85, .14), (0, 0, .50), inside)


def panel(axis, plane, left, right, bottom, top, mat=limestone, depth=.22):
    # A wall interval along its facade, measured along X or Y.
    center = (left + right) / 2
    z = (bottom + top) / 2
    if axis == "x":
        return box("Facade", (right - left, depth, top - bottom), (center, plane, z), mat)
    return box("Facade", (depth, right - left, top - bottom), (plane, center, z), mat)


def glazed_wall(axis, plane, left, right, bottom, top, openings, facing, mat=limestone):
    previous = left
    for lo, hi, sill, head, count in openings:
        if lo > previous:
            panel(axis, plane, previous, lo, bottom, top, mat)
        panel(axis, plane, lo, hi, bottom, sill, mat)
        panel(axis, plane, lo, hi, head, top, mat)
        previous = hi

        def trim(l, r, b, t, depth, material, offset=.04):
            panel(axis, plane + facing * offset, l, r, b, t, material, depth)

        trim(lo, hi, sill, head, .033, glass, -.035)
        trim(lo - .035, hi + .035, sill - .04, sill + .037, .15, frame)
        trim(lo - .035, hi + .035, head - .037, head + .04, .15, frame)
        for i in range(count + 1):
            y = lo + i * (hi - lo) / count
            trim(y - .035, y + .035, sill, head, .15, frame)
        trim(lo - .075, hi + .075, sill - .065, sill - .024, .27, metal, .045)
    if previous < right:
        panel(axis, plane, previous, right, bottom, top, mat)


glazed_wall("x", -2.89, -4.5, 4.5, .57, 3.22,
            [(-3.97, -3.08, .61, 2.94, 1), (-2.80, -1.82, .61, 2.94, 1),
             (-.94, 4.16, .64, 2.94, 4)], -1)
glazed_wall("y", 4.44, -2.83, 2.83, .57, 3.22,
            [(-2.34, -.28, .82, 2.76, 2), (.12, 2.32, .82, 2.76, 2)], 1)
glazed_wall("y", -4.44, -2.83, 2.83, .57, 3.22,
            [(-1.71, -.56, 1.02, 2.50, 1), (.31, 1.50, 1.02, 2.50, 1)], -1)
glazed_wall("x", 2.89, -4.5, 4.5, .57, 3.22,
            [(-3.7, -1.41, .85, 2.70, 2), (1.01, 3.95, .79, 2.73, 2)], 1)
box("Floor depth band", (9.12, 5.98, .27), (0, 0, 3.28), concrete, .022)
box("Interior floor", (8.75, 5.65, .11), (0, 0, 3.46), inside)
box("Interior divider", (.14, 5.34, 2.67), (-1.26, .1, 1.9), inside)
box("Interior divider", (.14, 5.34, 2.1), (.45, .1, 4.55), inside)

# Upper storey, set slightly back from the facade below.
glazed_wall("x", -2.70, -4.4, 4.40, 3.51, 5.78,
            [(-3.68, -1.76, 3.92, 5.42, 2), (-.88, 4.06, 3.56, 5.42, 3)], -1)
glazed_wall("y", 4.36, -2.68, 2.68, 3.51, 5.78,
            [(-2.07, -.37, 3.86, 5.4, 2), (.48, 1.83, 3.86, 5.4, 1)], 1)
glazed_wall("y", -4.36, -2.68, 2.68, 3.51, 5.78,
            [(-1.89, -.78, 4.05, 5.38, 1), (.20, 1.88, 4.05, 5.38, 2)], -1)
glazed_wall("x", 2.70, -4.4, 4.4, 3.51, 5.78,
            [(-3.77, -1.1, 3.87, 5.44, 2), (1.4, 3.7, 3.87, 5.44, 2)], 1)

for i in range(20):
    x = -4.24 + i * .106
    if x < -4.01 or -3.06 < x < -2.85 or x > -1.78:
        box("Entrance timber batten", (.067, .063, 2.62), (x, -3.022, 1.88), random.choice(wood), .007)
for y in [-2.53 + i * .104 for i in range(50)]:
    if not (-1.9 <= y <= -.77 or .19 <= y <= 1.9):
        box("Timber side screen", (.054, .064, 2.14), (-4.497, y, 4.60), random.choice(wood), .006)

ridge_z = 7.39
eave_z = 5.68
eave_y = 3.25
slope = (ridge_z - eave_z) / eave_y
roof_angle = math.atan(slope)
roof_length = math.hypot(eave_y, ridge_z - eave_z)
for side in (-1, 1):
    box("Standing seam roof", (9.95, roof_length + .05, .115),
        (0, side * eave_y / 2, (ridge_z + eave_z) / 2), metal, .028, -side * roof_angle)
    for i in range(41):
        box("Raised zinc seam", (.029, roof_length - .02, .051),
            (-4.82 + i * .241, side * eave_y / 2, (ridge_z + eave_z) / 2 + .079),
            rib, .008, -side * roof_angle)
    # Eaves, rain gutter, and cut rafter tails.
    rod("Continuous gutter", (-5.00, side * 3.29, 5.65), (5.00, side * 3.29, 5.65), .089, frame, 18)
    for i in range(16):
        x = -4.45 + i * .58
        box("Exposed rafter", (.088, .53, .14), (x, side * 2.99, 5.67), random.choice(wood), .006, -side * roof_angle)
    x = 4.65 if side < 0 else -4.65
    rod("Rainwater downpipe", (x, side * 3.18, 5.61), (x, side * 3.18, .28), .044, frame)
    rod("Downpipe elbow", (x, side * 3.18, .30), (x, side * 3.39, .19), .047, frame)
box("Folded ridge cap", (10.05, .19, .10), (0, 0, ridge_z + .084), rib, .028)

for sign in (-1, 1):
    x1, x2 = sign * 4.27, sign * 4.43
    verts = [(x, y, z) for x in (x1, x2) for y, z in
             [(-2.92, 5.56), (2.92, 5.56), (0, 7.32)]]
    mesh("Gable enclosure", verts, [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], recess, .010)
    for i in range(54):
        y = -2.80 + i * .105
        top = ridge_z - abs(y) * slope - .11
        box("Gable cedar board", (.072, .092, top - 5.72), (sign * 4.48, y, (top + 5.72) / 2),
            random.choice(wood), .005)

for x in (-1.85, -.48):
    y = -1.05
    z = ridge_z - abs(y) * slope + .137
    box("Roof window flashing", (1.15, 1.62, .11), (x, y, z), frame, .028, roof_angle)
    box("Roof window glazing", (.98, 1.43, .055), (x, y, z + .075), solar, .023, roof_angle)
    box("Roof window transom", (.99, .035, .028), (x, y, z + .11), rib, .006, roof_angle)
for x in (1.0, 2.22, 3.44):
    for y in (1.07, 2.17):
        z = ridge_z - y * slope + .145
        box("Photovoltaic frame", (1.13, 1.02, .065), (x, y, z), frame, .02, -roof_angle)
        box("Photovoltaic laminate", (1.07, .96, .023), (x, y, z + .039), solar, .013, -roof_angle)
        for i in (-.36, -.18, 0, .18, .36):
            box("PV cell division", (.009, .95, .008), (x + i, y, z + .054), solar_grid, .002, -roof_angle)
box("Vent chimney", (.75, .70, .88), (2.55, 1.51, 6.93), limestone, .023)
box("Metal chimney cowl", (.93, .86, .11), (2.55, 1.51, 7.43), frame, .02)
rod("Ventilation outlet", (2.55, 1.51, 7.43), (2.55, 1.51, 7.58), .19, metal)

box("Cantilevered balcony", (5.62, 1.86, .23), (1.56, -3.50, 3.29), concrete, .026)
for index in range(15):
    box("Balcony decking", (5.52, .101, .065), (1.56, -4.33 + .111 * index, 3.441),
        random.choice(wood), .008)
for x in (-1.18, .13, 1.51, 2.86, 4.32):
    rod("Balustrade post", (x, -4.36, 3.45), (x, -4.36, 4.46), .027, frame)
rod("Balcony handrail", (-1.18, -4.36, 4.46), (4.32, -4.36, 4.46), .034, frame)
rod("Side handrail", (4.32, -4.36, 4.46), (4.32, -2.66, 4.46), .034, frame)
box("Glass balustrade front", (5.47, .021, .83), (1.57, -4.36, 3.96), glass, .005)
box("Glass balustrade side", (.021, 1.69, .83), (4.32, -3.51, 3.96), glass, .005)

for i in range(62):
    box("Terrace plank", (.139, 1.62, .079), (-4.50 + i * .145, -3.92, .406), random.choice(wood), .008)
for i in range(3):
    box("Entrance step", (2.54 + i * .17, .26, .13), (-2.62, -4.82 - i * .24, .33 - i * .15),
        concrete, .022)
for x in range(3):
    for y in range(5):
        box("Porcelain terrace paver", (.415, .655, .041), (4.77 + x * .44, -4.25 + y * .68, -.11),
            random.choice(pavers), .010)
box("Outdoor unit base", (1.22, .82, .12), (5.13, .4, .02), concrete, .024)
box("Heat pump cabinet", (.68, 1.05, .89), (5.13, .4, .53), steel, .046)
for i in range(10):
    box("Heat pump louvre", (.028, .84, .027), (5.484, .4, .23 + i * .059), frame, .004)
rod("Refrigerant conduit", (4.48, .75, .29), (5.03, .75, .29), .031, frame)

# Furnishing visible through the glazing for depth and a sense of scale.
box("Low sofa base", (2.37, .81, .31), (1.06, -1.49, .76), frame, .065)
box("Sofa seat", (2.24, .71, .22), (1.06, -1.49, 1.02), linen, .085)
box("Sofa back", (2.33, .23, .52), (1.06, -1.10, 1.17), linen, .06)
for x in (-.13, 2.24):
    box("Sofa arm", (.19, .81, .35), (x, -1.45, 1.08), linen, .06)
box("Coffee table", (1.21, .65, .07), (1.08, -2.24, .86), random.choice(wood), .043)
for x in (.60, 1.56):
    for y in (-2.5, -1.99):
        rod("Table leg", (x, y, .56), (x, y, .85), .031, frame, 10)
box("Dining table", (1.48, .90, .09), (2.74, 1.61, 1.28), random.choice(wood), .043)
for x in (2.11, 3.37):
    for y in (1.28, 1.94):
        rod("Table leg", (x, y, .56), (x, y, 1.27), .026, frame, 10)
for x, y in [(1.74, -.8), (2.65, 1.6), (-2.36, -2.0), (2.6, -1.60), (-2.91, -.93)]:
    z = 2.74 if y != -1.60 and x != -2.91 else 5.41
    rod("Pendant stem", (x, y, z + .27), (x, y, z), .015, frame, 8)
    sphere("Pendant shade", (x, y, z - .05), (.19, .19, .077), lamp)

for x, y in [(-5.25, 2.79), (5.64, 2.31), (-5.36, -.46)]:
    h = random.uniform(1.45, 2.25)
    rod("Tree trunk", (x, y, -.12), (x + .04, y, h), .058, trunk)
    for i in range(15):
        a = i * 2.39996
        d = random.uniform(.13, .49)
        z = h - .40 + .09 * (i % 8)
        ctr = (x + math.cos(a) * d, y + math.sin(a) * d, z)
        if i < 6:
            rod("Tree branch", (x, y, z - .46), ctr, .023, trunk, 8)
        f = random.uniform(.28, .49)
        sphere("Tree canopy", ctr, (f, f * .84, f * .96), random.choice(leaves))
for x, y in [(-4.98, -3.74), (5.65, -.99), (-5.63, 1.21), (4.44, 3.36), (1.18, 3.41), (4.00, -4.14)]:
    z = 3.46 if y < -4 else -.09
    box("Planter", (.76, .59, .29), (x, y, z + .145), concrete, .043)
    for i in range(9):
        sphere("Shrub", (x + random.uniform(-.27, .27), y + random.uniform(-.22, .22), z + random.uniform(.34, .51)),
               (.19, .16, .19), random.choice(leaves))

# Export a compact browser model. Join repeated parts by shared material so the
# browser renders the house with a small number of draw calls.
bpy.ops.object.select_all(action="DESELECT")
groups = {}
for obj in model_objects:
    groups.setdefault(obj.data.materials[0].name, []).append(obj)
export_objects = []
for material_name, objects in groups.items():
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.convert(target="MESH")
    if len(objects) > 1:
        bpy.ops.object.join()
    combined = bpy.context.object
    combined.name = material_name
    export_objects.append(combined)
    combined.select_set(False)
for obj in export_objects:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT / "house.glb"), export_format="GLB",
                          use_selection=True, export_yup=True)
bpy.ops.object.select_all(action="DESELECT")

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 96
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = .032
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 5
scene.cycles.transparent_max_bounces = 6
scene.render.resolution_x = 1440
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = color("A6BDCF")
scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .47

def area(name, pos, target, energy, tint, size):
    bpy.ops.object.light_add(type="AREA", location=pos)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()
    obj.data.energy = energy
    obj.data.color = color(tint)[:3]
    obj.data.shape = "DISK"
    obj.data.size = size

area("Key softbox", (-5, -9, 15), (0, 0, 2), 3200, "FFE6C6", 8)
area("Sky fill", (10, -2, 12), (0, 0, 2), 2250, "C8E5FF", 9)
area("Warm rim", (-3, 8, 11), (0, 0, 3), 3050, "FFF0D2", 7)
area("Inside lights", (1.6, 0, 2.85), (1.6, .2, .5), 74, "FFCE94", 3)
area("Upper floor light", (1.9, -.3, 5.45), (1.7, 0, 3.55), 62, "FFDAA3", 2.4)

# Each anchor is on a physical part of this model. Project them into the exact
# render image so the same navigation works in browsers without WebGL.
target = Vector((0, -.22, 3.18))
span = 17.55
views = [
    ("front", "Спереди", (10.8, -17.4, 11.45), {
        "roof": (-1.5, -.04, 7.48), "walls": (-1.45, -3.01, 2.61),
        "windows": (2.92, -2.8, 4.98), "foundation": (4.63, -2.36, .11),
        "frame": (3.98, -4.38, 3.33), "systems": (5.51, .44, .76),
    }),
    ("side", "Сбоку", (-13.2, -15.8, 10.2), {
        "roof": (.20, -.03, 7.49), "walls": (-4.51, -.58, 4.47),
        "windows": (2.45, -2.80, 4.95), "foundation": (-4.66, -1.35, .21),
        "frame": (3.84, -4.37, 3.34), "systems": (2.56, 1.50, 7.58),
    }),
]
bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = span
scene.camera = camera

def to_browser(vector):
    x, y, z = vector
    return [x, z, -y]

manifest = {"width": 1440, "height": 1080, "span": span, "target": to_browser(target), "views": []}
for key, name, position, anchors in views:
    camera.location = position
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    item = {"key": key, "label": name, "image": f"assets/atlas/{key}.webp",
            "camera": to_browser(position), "anchors": {}}
    for category, position in anchors.items():
        pixel = world_to_camera_view(scene, camera, Vector(position))
        item["anchors"][category] = {"point": to_browser(position),
                                     "uv": [round(pixel.x, 4), round(1 - pixel.y, 4)]}
    manifest["views"].append(item)
    png = OUT / f"{key}.png"
    scene.render.filepath = str(png)
    bpy.ops.render.render(write_still=True)
    subprocess.run(["magick", str(png), "-strip", "-quality", "89", str(OUT / f"{key}.webp")], check=True)
    png.unlink()

(OUT / "views.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
