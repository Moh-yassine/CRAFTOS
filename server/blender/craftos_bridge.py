"""
Pont CRAFTOS dans Blender. Chargé par CRAFTOS au lancement de Blender (ou collé dans l'éditeur de texte).
Écoute uniquement sur 127.0.0.1 et n'accepte que les messages portant le jeton créé par CRAFTOS.
Un message = une ligne JSON {"token", "cmd", ...}. Une réponse = une ligne JSON.
Tout ce qui touche à bpy s'exécute dans le fil principal de Blender, par un timer.
"""
import ast
import base64
import contextlib
import io
import json
import math
import os
import queue
import socket
import sys
import tempfile
import threading
import traceback

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

PORT = int(os.environ.get("CRAFTOS_BLENDER_PORT", "9877"))
TOKEN = globals().get("CRAFTOS_TOKEN") or os.environ.get("CRAFTOS_BLENDER_TOKEN", "")
JOBS = queue.Queue()
VIEW = {"rot": None, "dist": 9.0, "loc": Vector((0, 0, 1)), "camera": False}
RENDER = {"state": "idle"}

# ---------- code écrit par l'IA : seulement de la construction 3D ----------
MODULES = {"bpy", "bmesh", "math", "mathutils", "random", "numpy", "colorsys", "itertools", "functools", "collections", "typing"}
NAMES = {"open", "exec", "eval", "compile", "__import__", "input", "breakpoint", "globals", "locals", "vars", "getattr", "setattr", "delattr", "help", "exit", "quit"}
ATTRS = {"handlers", "timers", "driver_namespace", "as_module", "load_scripts", "script_path_user", "expression", "use_scripts_auto_execute",
         "save", "savez", "savez_compressed", "savetxt", "tofile", "load", "loadtxt", "genfromtxt", "fromfile", "memmap", "ctypeslib", "f2py", "libraries", "register_class", "from_string", "save_render", "write", "url_open"}
HIDDEN = {"os", "sys", "subprocess", "builtins", "ctypes", "importlib", "shutil", "socket", "pathlib", "io", "utils"}
OPS = {"mesh", "object", "curve", "transform", "material", "node", "anim", "armature", "pose", "surface", "font", "geometry", "collection",
       "particle", "ptcache", "rigidbody", "uv", "view3d", "action", "graph", "constraint", "lattice", "mball", "world", "scene", "fluid", "cloth", "gpencil", "grease_pencil", "screen"}


def check(code):
    tree = ast.parse(code)
    up = {c: n for n in ast.walk(tree) for c in ast.iter_child_nodes(n)}
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            for a in n.names:
                if a.name.split(".")[0] not in MODULES or (a.name.split(".")[0] == "bpy" and (a.asname or a.name != "bpy")):
                    raise PermissionError(f"import refusé : {a.name}")
        elif isinstance(n, ast.ImportFrom):
            if n.level or (n.module or "").split(".")[0] not in MODULES - {"bpy"}:
                raise PermissionError(f"import refusé : {n.module}")
            for a in n.names:
                if a.name in ATTRS or a.name in HIDDEN or a.name.startswith("_") or a.name == "*":
                    raise PermissionError(f"import refusé : {a.name}")
        elif isinstance(n, ast.Name):
            if n.id in NAMES or n.id.startswith("__"):
                raise PermissionError(f"fonction refusée : {n.id}")
            if n.id == "bpy" and not isinstance(up.get(n), ast.Attribute):
                raise PermissionError("bpy ne peut pas être rangé dans une variable")
        elif isinstance(n, ast.Attribute):
            if n.attr.startswith("_") or n.attr in ATTRS or n.attr in HIDDEN:
                raise PermissionError(f"accès refusé : {n.attr}")
            v = n.value
            if n.attr == "ops" and not isinstance(up.get(n), ast.Attribute):
                raise PermissionError("bpy.ops ne peut pas être rangé dans une variable")
            if isinstance(v, ast.Attribute) and v.attr == "ops" and n.attr not in OPS:
                raise PermissionError(f"opérateur refusé : bpy.ops.{n.attr}")
            if isinstance(v, ast.Name) and v.id == "bpy" and n.attr not in ("data", "context", "ops", "types"):
                raise PermissionError(f"accès refusé : bpy.{n.attr}")
    return tree


def run_code(code):
    tree = check(code)
    if bpy.context.mode != "OBJECT":
        with contextlib.suppress(Exception):
            bpy.ops.object.mode_set(mode="OBJECT")
    out = io.StringIO()
    with context(), contextlib.redirect_stdout(out):
        exec(compile(tree, "<craftos>", "exec"), {"__name__": "__craftos__", "bpy": bpy, "math": math, "Vector": Vector, "Euler": Euler, "Matrix": Matrix})
    with contextlib.suppress(Exception):
        bpy.ops.ed.undo_push(message="CRAFTOS")
    return out.getvalue()[-2000:]


# ---------- fenêtre 3D ----------
def area3d():
    for w in bpy.context.window_manager.windows if bpy.context.window_manager else []:
        for a in w.screen.areas:
            if a.type == "VIEW_3D":
                return w, a, next(r for r in a.regions if r.type == "WINDOW")
    return None


@contextlib.contextmanager
def context():
    f = area3d()
    if not f:
        yield
        return
    with bpy.context.temp_override(window=f[0], area=f[1], region=f[2]):
        yield


def aim():
    """Matrice de vue de l'aperçu CRAFTOS, indépendante de la fenêtre de Blender."""
    if VIEW["rot"] is None:
        VIEW["rot"] = Euler((math.radians(76), 0, math.radians(18))).to_quaternion()
    q = VIEW["rot"]
    return Matrix.Translation(VIEW["loc"] + q @ Vector((0, 0, VIEW["dist"]))) @ q.to_matrix().to_4x4()


def frame_all():
    pts = [o.matrix_world @ Vector(c) for o in bpy.context.scene.objects if o.type in {"MESH", "CURVE", "FONT", "SURFACE", "META"} and not o.hide_render for c in o.bound_box]
    big = [p for p in pts if max(map(abs, p)) < 60] or pts
    if not big:
        return
    lo, hi = Vector(map(min, zip(*big))), Vector(map(max, zip(*big)))
    aim()
    mid, q = (lo + hi) / 2, VIEW["rot"].inverted()
    v = [q @ (p - mid) for p in big]
    t = math.tan(math.radians(20))
    d = max(max(abs(p.y) / t, abs(p.x) / (t * VIEW.get("asp", 1.7))) + p.z for p in v)
    VIEW["loc"], VIEW["dist"] = mid, max(1.0, min(120, d * 1.25))


def snapshot(w, h, shading):
    f = area3d()
    path = os.path.join(tempfile.gettempdir(), f"craftos_view_{os.getpid()}.jpg")
    scene = bpy.context.scene
    use_cam = VIEW["camera"] and scene.camera
    if f and not bpy.app.background:
        import gpu
        import numpy as np
        win, area, region = f
        sp = area.spaces.active
        old = (sp.shading.type, sp.overlay.show_overlays)
        lights = (sp.shading.use_scene_lights, sp.shading.use_scene_world)
        lit = any(o.type == "LIGHT" and not o.hide_render for o in scene.objects)
        off = gpu.types.GPUOffScreen(w, h)
        img = None
        try:
            sp.shading.type = shading
            sp.overlay.show_overlays = False
            # mêmes lumières que le rendu final, sinon l'aperçu ment
            sp.shading.use_scene_lights = sp.shading.use_scene_world = lit
            if use_cam:
                dg = bpy.context.evaluated_depsgraph_get()
                view = scene.camera.matrix_world.inverted()
                proj = scene.camera.calc_matrix_camera(dg, x=w, y=h)
            else:
                view = aim().inverted()
                n, r = 0.05, 1000.0
                t = math.tan(math.radians(20))
                proj = Matrix(((1 / (t * w / h), 0, 0, 0), (0, 1 / t, 0, 0), (0, 0, (r + n) / (n - r), 2 * r * n / (n - r)), (0, 0, -1, 0)))
            with bpy.context.temp_override(window=win, area=area, region=region):
                off.draw_view3d(scene, bpy.context.view_layer, sp, region, view, proj, do_color_management=True)
            buf = off.texture_color.read()
            buf.dimensions = w * h * 4
            px = np.array(buf, dtype=np.float32)
            if px.max() > 1.5:
                px /= 255.0
            img = bpy.data.images.new("craftos_view", w, h, alpha=False)
            px[3::4] = 1.0
            img.pixels.foreach_set(px)
            img.filepath_raw = path
            img.file_format = "JPEG"
            img.save()
        finally:
            sp.shading.use_scene_lights, sp.shading.use_scene_world = lights
            sp.shading.type, sp.overlay.show_overlays = old
            off.free()
            if img:
                bpy.data.images.remove(img)
    else:
        raise RuntimeError("Blender doit être ouvert avec sa fenêtre 3D")
    with open(path, "rb") as fp:
        return base64.b64encode(fp.read()).decode()


def describe():
    s = bpy.context.scene
    obs = [{"name": o.name, "type": o.type, "loc": [round(v, 2) for v in o.location], "size": [round(v, 2) for v in o.dimensions],
            "mats": [m.name for m in getattr(o.data, "materials", []) if m][:4] if o.data else [], "animated": bool(o.animation_data and o.animation_data.action)} for o in list(s.objects)[:80]]
    return {"file": os.path.basename(bpy.data.filepath) or "Scène non enregistrée", "version": bpy.app.version_string, "objects": obs, "total": len(s.objects),
            "camera": s.camera.name if s.camera else None, "frames": [s.frame_start, s.frame_end], "fps": s.render.fps, "engine": s.render.engine, "frame": s.frame_current}


# ---------- rendu vers CRAFTOS, image par image pour garder Blender vivant ----------
def set_engine(r):
    for e in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            r.engine = e
            return
        except TypeError:
            pass


def start_render(m):
    if RENDER["state"] == "run":
        raise RuntimeError("Un rendu est déjà en cours")
    s = bpy.context.scene
    r = s.render
    keep = [(r, k, getattr(r, k)) for k in ("resolution_x", "resolution_y", "resolution_percentage", "film_transparent", "filepath", "engine", "use_file_extension")]
    im = r.image_settings
    if hasattr(im, "media_type"):
        keep.append((im, "media_type", im.media_type))
    keep += [(im, "file_format", im.file_format)]
    frame, cam = s.frame_current, s.camera
    tmp = None
    if not cam or not VIEW["camera"]:
        data = bpy.data.cameras.new("craftos_cam")
        data.angle = 2 * math.atan(math.tan(math.radians(20)) * max(1, m["w"] / m["h"]))
        tmp = bpy.data.objects.new("craftos_cam", data)
        s.collection.objects.link(tmp)
        tmp.matrix_world = aim()
        s.camera = tmp
    r.resolution_x, r.resolution_y, r.resolution_percentage = m["w"], m["h"], 100
    r.film_transparent = bool(m.get("alpha"))
    if hasattr(im, "media_type"):
        im.media_type = "IMAGE"
    im.file_format, im.color_mode = "PNG", "RGBA"
    if r.engine != "CYCLES":
        set_engine(r)
    os.makedirs(m["dir"], exist_ok=True)
    first = s.frame_start if m.get("video") else frame
    n = min(int(m.get("frames") or s.frame_end - s.frame_start + 1), 600) if m.get("video") else 1
    RENDER.update(state="run", done=0, total=n, error="", fps=r.fps)

    def end(err=""):
        for o, k, v in keep:
            with contextlib.suppress(Exception):
                setattr(o, k, v)
        s.camera = cam
        s.frame_set(frame)
        if tmp:
            d = tmp.data
            bpy.data.objects.remove(tmp)
            bpy.data.cameras.remove(d)
        RENDER.update(state="error" if err else "done", error=err)

    def step():
        try:
            if RENDER.get("stop"):
                RENDER["stop"] = False
                end("Rendu arrêté")
                return None
            i = RENDER["done"]
            s.frame_set(first + i)
            r.filepath = os.path.join(m["dir"], f"f{i:04d}.png")
            bpy.ops.render.render(write_still=True)
            RENDER["done"] = i + 1
            if i + 1 >= n:
                end()
                return None
            return 0.01
        except Exception as e:  # noqa: BLE001
            end(str(e))
            return None

    bpy.app.timers.register(step, first_interval=0.05)
    return n


def handle(m):
    c = m["cmd"]
    if c == "status":
        return describe()
    if c == "run":
        n = {o.name for o in bpy.context.scene.objects}
        solid = {o.name for o in bpy.context.scene.objects if o.type not in {"LIGHT", "CAMERA"}}
        out = run_code(m["code"])
        if solid and not solid & {o.name for o in bpy.context.scene.objects}:
            VIEW["rot"] = None  # nouvelle scène : on repart de face
        if m.get("frame") or n != {o.name for o in bpy.context.scene.objects}:
            frame_all()
        return {"output": out, "scene": describe()}
    if c == "view":
        if m.get("orbit"):
            dx, dy = m["orbit"]
            aim()
            VIEW["rot"] = Quaternion((0, 0, 1), -dx * 0.008) @ VIEW["rot"] @ Quaternion((1, 0, 0), -dy * 0.008)
            VIEW["camera"] = False
        if m.get("pan"):
            aim()
            k = VIEW["dist"] * 0.0014
            VIEW["loc"] = VIEW["loc"] + VIEW["rot"] @ Vector((-m["pan"][0] * k, m["pan"][1] * k, 0))
            VIEW["camera"] = False
        if m.get("zoom"):
            VIEW["dist"] = max(0.2, min(400, VIEW["dist"] * math.exp(m["zoom"] * 0.0015)))
            VIEW["camera"] = False
        if "camera" in m:
            VIEW["camera"] = bool(m["camera"])
        VIEW["asp"] = max(0.2, float(m.get("w", 960)) / max(1.0, float(m.get("h", 540))))
        if m.get("fit"):
            VIEW["rot"] = None
            frame_all()
        if "at" in m:
            s = bpy.context.scene
            s.frame_set(int(s.frame_start + max(0, min(1, m["at"])) * (s.frame_end - s.frame_start)))
        return {"jpg": snapshot(max(64, min(1600, int(m.get("w", 960)))), max(64, min(1600, int(m.get("h", 540)))), "MATERIAL" if m.get("shading") != "SOLID" else "SOLID"), "camera": VIEW["camera"], "frame": bpy.context.scene.frame_current}
    if c == "undo":
        with context():
            bpy.ops.ed.undo()
        return {"scene": describe()}
    if c == "render":
        return {"total": start_render(m)}
    if c == "render_stop":
        RENDER["stop"] = RENDER["state"] == "run"
        return {}
    raise ValueError(f"commande inconnue : {c}")


# ---------- réseau ----------
def pump():
    for _ in range(8):
        try:
            m, box, ev = JOBS.get_nowait()
        except queue.Empty:
            break
        try:
            box.update(ok=True, **handle(m))
        except Exception as e:  # noqa: BLE001
            last = traceback.extract_tb(e.__traceback__)
            line = next((f.lineno for f in reversed(last) if f.filename == "<craftos>"), None)
            box.update(ok=False, error=f"{type(e).__name__}: {e}" + (f" (ligne {line})" if line else ""))
        ev.set()
    return 0.03


def client(conn):
    with conn:
        conn.settimeout(20)
        f = conn.makefile("rwb")
        line = f.readline(2_000_000)
        try:
            m = json.loads(line)
            if not TOKEN or m.get("token") != TOKEN:
                res = {"ok": False, "error": "jeton refusé"}
            elif m.get("cmd") == "progress":
                res = {"ok": True, **RENDER}
            else:
                box, ev = {}, threading.Event()
                JOBS.put((m, box, ev))
                res = box if ev.wait(180) else {"ok": False, "error": "Blender est occupé"}
        except Exception as e:  # noqa: BLE001
            res = {"ok": False, "error": str(e)}
        f.write(json.dumps(res).encode() + b"\n")
        f.flush()


def serve():
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind(("127.0.0.1", PORT))
    s.listen(8)
    print(f"[CRAFTOS] Blender relié sur 127.0.0.1:{PORT}", flush=True)
    while True:
        conn, _ = s.accept()
        threading.Thread(target=client, args=(conn,), daemon=True).start()


if not getattr(sys, "_craftos_bridge", False):
    sys._craftos_bridge = True
    threading.Thread(target=serve, daemon=True).start()
    bpy.app.timers.register(pump, persistent=True)
