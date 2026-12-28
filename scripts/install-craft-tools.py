#!/usr/bin/env python3
"""
Télécharge et pré-installe automatiquement les 22 outils officiels ArtCraft
depuis public/craft-launcher-resources/launcher-catalog.toml :
- 18 outils WebAssembly -> public/craft-apps/<id>/
- 4 outils natifs macOS (AniCraft, StencilCraft, LoopCraft, BoxCraft) -> .craft-native-apps/
"""
import concurrent.futures
import hashlib
import json
import os
import platform
import shutil
import ssl
import subprocess
import tarfile
import tempfile
import tomllib
import urllib.request
import zipfile

try:
    import certifi
    SSL_CONTEXT = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    SSL_CONTEXT = ssl.create_default_context()

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG_PATH = os.path.join(ROOT_DIR, "public", "craft-launcher-resources", "launcher-catalog.toml")
WEB_OUT_ROOT = os.path.join(ROOT_DIR, "public", "craft-apps")
MAC_OUT_ROOT = os.path.join(ROOT_DIR, ".craft-native-apps")
CACHE_DIR = os.path.join(tempfile.gettempdir(), "craftos-downloads")

os.makedirs(WEB_OUT_ROOT, exist_ok=True)
os.makedirs(MAC_OUT_ROOT, exist_ok=True)
os.makedirs(CACHE_DIR, exist_ok=True)

MACHINE = platform.machine().lower()
ARCH_PREF = "aarch64" if MACHINE in ("arm64", "aarch64") else "x86_64"
IS_MAC = platform.system() == "Darwin"

with open(CATALOG_PATH, "rb") as f:
    catalog = tomllib.load(f)

VIDEO_TOOL_IDS = {"filmcraft", "effectcraft", "anicraft", "soundcraft"}

tasks = []
for app in catalog.get("apps", []):
    aid = app["id"]
    if aid not in VIDEO_TOOL_IDS:
        continue
    name = app["name"]
    mac_bundle = app.get("mac_bundle_name") or name
    rel = app.get("releases") or {}

    chosen_web = None
    chosen_mac = None

    for ch in ["stable", "prerelease", "nightly"]:
        r = rel.get(ch)
        if not isinstance(r, dict):
            continue
        ver = r.get("version") or r.get("tag") or "0.1.0"
        for a in r.get("assets", []):
            aname = a.get("name", "")
            if not chosen_web and ("-web-" in aname or "_web_" in aname) and (aname.endswith(".zip") or aname.endswith(".tar.gz")):
                chosen_web = (ver, a)
            if IS_MAC and not chosen_mac and not aname.endswith(".asc") and "-cli-" not in aname:
                if f"macos-{ARCH_PREF}.dmg" in aname or "macos-universal.dmg" in aname or f"macos-{ARCH_PREF}-nightly.zip" in aname:
                    chosen_mac = (ver, a)

    if chosen_web:
        ver, asset = chosen_web
        tasks.append({"id": aid, "name": name, "version": ver, "kind": "web", "asset": asset})
    elif chosen_mac:
        ver, asset = chosen_mac
        tasks.append({"id": aid, "name": name, "mac_bundle": mac_bundle, "version": ver, "kind": "macos", "asset": asset})


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fp:
        while True:
            chunk = fp.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def download_file(url: str, dest: str, expected_sha: str) -> None:
    if os.path.exists(dest) and expected_sha and sha256_file(dest) == expected_sha:
        return
    req = urllib.request.Request(url, headers={"User-Agent": "CraftOS-Studio/1.0"})
    with urllib.request.urlopen(req, timeout=180, context=SSL_CONTEXT) as resp, open(dest + ".part", "wb") as out:
        shutil.copyfileobj(resp, out, length=1024 * 256)
    if expected_sha and sha256_file(dest + ".part") != expected_sha:
        os.remove(dest + ".part")
        raise RuntimeError(f"Erreur SHA-256 pour {url}")
    os.replace(dest + ".part", dest)


def unpack_web_archive(archive_path: str, target_dir: str) -> None:
    if os.path.exists(os.path.join(target_dir, "index.html")):
        return
    tmp_extract = tempfile.mkdtemp(dir=CACHE_DIR)
    try:
        if archive_path.endswith(".zip"):
            with zipfile.ZipFile(archive_path, "r") as zf:
                zf.extractall(tmp_extract)
        elif archive_path.endswith(".tar.gz"):
            with tarfile.open(archive_path, "r:gz") as tf:
                tf.extractall(tmp_extract)
        src_root = tmp_extract
        for root, _, files in os.walk(tmp_extract):
            if "index.html" in files:
                src_root = root
                break
        if os.path.exists(target_dir):
            shutil.rmtree(target_dir)
        shutil.copytree(src_root, target_dir)
    finally:
        shutil.rmtree(tmp_extract, ignore_errors=True)


def unpack_macos_archive(archive_path: str, mac_bundle: str) -> str:
    final_app_path = os.path.join(MAC_OUT_ROOT, f"{mac_bundle}.app")
    if os.path.exists(final_app_path):
        return final_app_path

    if archive_path.endswith(".zip"):
        tmp_extract = tempfile.mkdtemp(dir=CACHE_DIR)
        try:
            subprocess.run(["ditto", "-x", "-k", archive_path, tmp_extract], check=True)
            for entry in os.listdir(tmp_extract):
                if entry.endswith(".app"):
                    subprocess.run(["ditto", os.path.join(tmp_extract, entry), final_app_path], check=True)
                    subprocess.run(["xattr", "-cr", final_app_path], check=False)
                    return final_app_path
        finally:
            shutil.rmtree(tmp_extract, ignore_errors=True)
    elif archive_path.endswith(".dmg"):
        mount_dir = tempfile.mkdtemp(prefix="craft_dmg_", dir="/tmp")
        try:
            subprocess.run(
                ["hdiutil", "attach", archive_path, "-mountpoint", mount_dir, "-nobrowse", "-readonly", "-quiet"],
                check=True,
            )
            for entry in os.listdir(mount_dir):
                if entry.endswith(".app"):
                    subprocess.run(["ditto", os.path.join(mount_dir, entry), final_app_path], check=True)
                    subprocess.run(["xattr", "-cr", final_app_path], check=False)
                    break
        finally:
            subprocess.run(["hdiutil", "detach", mount_dir, "-force", "-quiet"], check=False)
            shutil.rmtree(mount_dir, ignore_errors=True)
    return final_app_path


def process_task(task: dict) -> dict:
    aid = task["id"]
    asset = task["asset"]
    archive_dest = os.path.join(CACHE_DIR, asset["name"])
    print(f"[Installation] {task['name']} ({asset['name']})...", flush=True)
    download_file(asset["download_url"], archive_dest, asset.get("sha256", ""))

    if task["kind"] == "web":
        unpack_web_archive(archive_dest, os.path.join(WEB_OUT_ROOT, aid))
        if os.path.exists(archive_dest):
            os.remove(archive_dest)
        return {"id": aid, "name": task["name"], "version": task["version"], "kind": "web", "entry": f"/craft-apps/{aid}/index.html"}
    else:
        app_path = unpack_macos_archive(archive_dest, task["mac_bundle"])
        if os.path.exists(archive_dest):
            os.remove(archive_dest)
        return {"id": aid, "name": task["name"], "version": task["version"], "kind": "macos", "appPath": app_path}


def main() -> None:
    print(f"Pré-installation de {len(tasks)} outils ArtCraft ({ARCH_PREF})...", flush=True)
    manifest = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futures = {pool.submit(process_task, t): t["id"] for t in tasks}
        for fut in concurrent.futures.as_completed(futures):
            res = fut.result()
            manifest[res["id"]] = res

    with open(os.path.join(WEB_OUT_ROOT, "manifest.json"), "w", encoding="utf-8") as fp:
        json.dump(manifest, fp, indent=2)
    print(f"Terminé : {len(manifest)} outils prêts dans CraftOS !", flush=True)


if __name__ == "__main__":
    main()
