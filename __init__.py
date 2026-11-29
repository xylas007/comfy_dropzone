"""
ComfyUI Dropzone Uploader
Drag & drop model files onto a node and have them streamed into any folder under
ComfyUI/models (including custom folders created by other custom nodes) on the
machine ComfyUI runs on -- e.g. a Modal container with a Volume mounted there.
"""
import os
import re
import sys
import json
import uuid
import shutil
import asyncio

from aiohttp import web
from server import PromptServer
import folder_paths

WEB_DIRECTORY = "./web"
VERSION = 5   # must match VERSION in web/dropzone.js

ALLOWED_EXT = {
    ".safetensors", ".sft", ".ckpt", ".pt", ".pth", ".bin", ".gguf", ".onnx",
    ".json", ".yaml", ".yml", ".txt",
}
SKIP_DIRS = {"__pycache__", "node_modules"}
MAX_DEPTH = 3     # how many levels below models/ to list
MAX_DIRS = 400    # safety cap


# ----------------------------------------------------------------- folders
def _models_root():
    return os.path.abspath(folder_paths.models_dir)


def _external_targets():
    """Registered ComfyUI folders (extra_model_paths etc.) that live OUTSIDE models/."""
    root = _models_root()
    out, seen = [], set()
    for key in list(folder_paths.folder_names_and_paths.keys()):
        if key == "custom_nodes":
            continue
        try:
            paths = folder_paths.get_folder_paths(key)
        except Exception:
            continue
        if not paths:
            continue
        p = os.path.abspath(paths[0])
        try:
            inside = os.path.commonpath([root, p]) == root
        except ValueError:
            inside = False
        if not inside and os.path.isdir(p) and p not in seen:
            seen.add(p)
            out.append((key, p))
    return out


def _direct_count(path):
    try:
        with os.scandir(path) as it:
            return sum(1 for e in it if e.is_file() and os.path.splitext(e.name)[1].lower() in ALLOWED_EXT)
    except Exception:
        return 0


def _scan_models():
    root = _models_root()
    folders = []

    def walk(path, rel, depth):
        if len(folders) >= MAX_DIRS:
            return
        try:
            with os.scandir(path) as it:
                subs = sorted(
                    (e for e in it
                     if e.is_dir() and not e.name.startswith(".") and e.name not in SKIP_DIRS),
                    key=lambda e: e.name.lower())
        except Exception:
            return
        for e in subs:
            r = f"{rel}/{e.name}" if rel else e.name
            folders.append({"id": r, "label": r, "name": e.name, "path": os.path.abspath(e.path),
                            "depth": depth, "count": _direct_count(e.path)})
            if depth < MAX_DEPTH:
                walk(e.path, r, depth + 1)

    walk(root, "", 1)
    for key, p in _external_targets():
        folders.append({"id": "@" + key, "label": key + " (external)", "name": key + " (external)",
                        "path": p, "depth": 1, "count": _direct_count(p)})
    return folders


def _resolve_dest(folder, subfolder):
    folder = (folder or "").strip()
    if folder.startswith("@"):
        ext = dict(_external_targets())
        key = folder[1:]
        if key not in ext:
            raise ValueError("Unknown external folder")
        base = ext[key]
    else:
        root = _models_root()
        rel = folder.replace("\\", "/").strip("/")
        if not rel:
            raise ValueError("Choose a folder")
        base = os.path.abspath(os.path.join(root, rel))
        if base == root or os.path.commonpath([root, base]) != root:
            raise ValueError("Invalid folder")
        if not os.path.isdir(base):
            raise ValueError(f"Folder '{rel}' does not exist")
    sub = (subfolder or "").strip().replace("\\", "/").strip("/")
    dest = os.path.abspath(os.path.join(base, sub))
    if os.path.commonpath([base, dest]) != base:
        raise ValueError("Invalid subfolder")
    return base, dest


def _commit_volume(env_names=("MODAL_VOLUME_NAME",)):
    """Best-effort Modal Volume commit so the file persists beyond this container."""
    name = next((os.environ[e] for e in env_names if os.environ.get(e)), None)
    if not name:
        return
    try:
        import modal
        modal.Volume.from_name(name).commit()
        print(f"[dropzone] committed Modal volume '{name}'")
    except Exception as e:
        print(f"[dropzone] volume commit failed: {e}")


# ------------------------------------------------------------------ routes
@PromptServer.instance.routes.get("/dropzone/info")
async def dropzone_info(request):
    loop = asyncio.get_running_loop()
    folders = await loop.run_in_executor(None, _scan_models)
    return web.json_response({
        "ok": True,
        "version": VERSION,
        "models_dir": _models_root(),
        "folders": folders,
        "volume_commit": bool(os.environ.get("MODAL_VOLUME_NAME")),
        "custom_nodes": {
            "enabled": _custom_enabled(),
            "path": _custom_nodes_dir(),
        },
    })


@PromptServer.instance.routes.post("/dropzone/upload")
async def dropzone_upload(request):
    loop = asyncio.get_running_loop()
    reader = await request.multipart()
    fields = {}

    while True:
        part = await reader.next()
        if part is None:
            return web.json_response({"error": "No file part received"}, status=400)

        if part.name != "file":
            fields[part.name] = (await part.text()).strip()
            continue

        # ---- the file part (must come after the text fields) ----
        try:
            filename = os.path.basename(part.filename or "")
            if not filename:
                return web.json_response({"error": "Missing filename"}, status=400)
            ext = os.path.splitext(filename)[1].lower()
            if ext not in ALLOWED_EXT:
                return web.json_response(
                    {"error": f"Extension '{ext}' not allowed ({', '.join(sorted(ALLOWED_EXT))})"},
                    status=400)
            overwrite = fields.get("overwrite", "false").lower() == "true"
            base, dest_dir = _resolve_dest(fields.get("folder", ""), fields.get("subfolder", ""))
            os.makedirs(dest_dir, exist_ok=True)
            dest = os.path.join(dest_dir, filename)
        except ValueError as e:
            return web.json_response({"error": str(e)}, status=400)

        if os.path.exists(dest) and not overwrite:
            while await part.read_chunk(1 << 20):  # drain body
                pass
            return web.json_response({"error": "File already exists (tick 'overwrite')"}, status=409)

        tmp = dest + ".part"
        size = 0
        try:
            with open(tmp, "wb") as f:
                while True:
                    chunk = await part.read_chunk(1 << 20)
                    if not chunk:
                        break
                    size += len(chunk)
                    await loop.run_in_executor(None, f.write, chunk)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, dest)
        except Exception as e:
            if os.path.exists(tmp):
                try:
                    os.remove(tmp)
                except Exception:
                    pass
            return web.json_response({"error": str(e)}, status=500)

        folder_paths.filename_list_cache.clear()
        await loop.run_in_executor(None, _commit_volume)

        print(f"[dropzone] saved {dest} ({size} bytes)")
        return web.json_response({"name": os.path.relpath(dest, base), "path": dest, "size": size})


# ------------------------------------------------------- custom node install
# Uploading a custom node = uploading Python code that runs on the server, so this
# is OFF unless the server owner sets DROPZONE_ALLOW_CUSTOM_NODES=1.
MAX_NODE_FILES = 20000
SKIP_NAMES = {".git", "__pycache__", ".DS_Store"}
_NAME_OK = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._\- ]{0,127}$")
_CN_VOL_ENVS = ("MODAL_CUSTOM_NODES_VOLUME_NAME", "MODAL_VOLUME_NAME")


def _custom_enabled():
    return os.environ.get("DROPZONE_ALLOW_CUSTOM_NODES", "").strip().lower() in ("1", "true", "yes", "on")


def _custom_nodes_dir():
    d = os.environ.get("DROPZONE_CUSTOM_NODES_DIR", "").strip()
    if d:
        return os.path.abspath(d)
    try:
        paths = folder_paths.get_folder_paths("custom_nodes")
        if paths:
            return os.path.abspath(paths[0])
    except Exception:
        pass
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _clean_rel(rel):
    """Validate a relative path from the client. Returns None for skipped files."""
    rel = str(rel).replace("\\", "/")
    if rel.startswith("/"):
        raise ValueError(f"Absolute paths not allowed: {rel}")
    rel = rel.strip("/")
    if not rel:
        raise ValueError("Empty file path")
    parts = rel.split("/")
    for p in parts:
        if p in ("", ".", "..") or ":" in p or "\x00" in p:
            raise ValueError(f"Bad path: {rel}")
    if any(p in SKIP_NAMES for p in parts):
        return None
    return "/".join(parts)


@PromptServer.instance.routes.post("/dropzone/upload_node")
async def dropzone_upload_node(request):
    if not _custom_enabled():
        return web.json_response(
            {"error": "Custom node install is disabled on the server (set DROPZONE_ALLOW_CUSTOM_NODES=1)"},
            status=403)

    loop = asyncio.get_running_loop()
    reader = await request.multipart()
    cn_dir = _custom_nodes_dir()
    fields, paths = {}, []
    staging = dest = None
    idx = count = size = 0

    async def drain_rest():
        while True:
            p = await reader.next()
            if p is None:
                return
            if p.name == "file":
                while await p.read_chunk(1 << 20):
                    pass

    try:
        while True:
            part = await reader.next()
            if part is None:
                break
            if part.name != "file":
                fields[part.name] = (await part.text()).strip()
                continue

            if staging is None:   # first file part: validate everything once
                name = fields.get("name", "")
                own = os.path.basename(os.path.dirname(os.path.abspath(__file__))).lower()
                if not _NAME_OK.match(name) or name.lower() == own:
                    raise ValueError("Invalid custom node folder name")
                try:
                    paths = json.loads(fields.get("paths", "[]"))
                    assert isinstance(paths, list)
                except Exception:
                    raise ValueError("Bad 'paths' field")
                if len(paths) > MAX_NODE_FILES:
                    raise ValueError(f"Too many files (max {MAX_NODE_FILES})")
                overwrite = fields.get("overwrite", "false").lower() == "true"
                dest = os.path.join(cn_dir, name)
                if os.path.exists(dest) and not overwrite:
                    while await part.read_chunk(1 << 20):
                        pass
                    await drain_rest()
                    return web.json_response(
                        {"error": f"Custom node '{name}' already exists (tick 'overwrite')"}, status=409)
                os.makedirs(cn_dir, exist_ok=True)
                staging = os.path.join(cn_dir, f".dz_{uuid.uuid4().hex[:8]}.part")
                os.makedirs(staging)

            if idx >= len(paths):
                raise ValueError("More files than paths")
            rel = _clean_rel(paths[idx])
            idx += 1
            if rel is None:   # .git, __pycache__ ... skipped
                while await part.read_chunk(1 << 20):
                    pass
                continue
            target = os.path.abspath(os.path.join(staging, rel))
            if os.path.commonpath([staging, target]) != staging:
                raise ValueError("Path escapes the node folder")
            os.makedirs(os.path.dirname(target), exist_ok=True)
            count += 1
            with open(target, "wb") as f:
                while True:
                    chunk = await part.read_chunk(1 << 20)
                    if not chunk:
                        break
                    size += len(chunk)
                    await loop.run_in_executor(None, f.write, chunk)

        if staging is None or count == 0:
            raise ValueError("No files received")

        def finalize():
            old = None
            if os.path.exists(dest):
                old = dest + f".dz_old_{uuid.uuid4().hex[:6]}"
                os.replace(dest, old)
            os.replace(staging, dest)
            if old:
                shutil.rmtree(old, ignore_errors=True)

        await loop.run_in_executor(None, finalize)
        staging = None   # moved into place; nothing to clean up
    except ValueError as e:
        return web.json_response({"error": str(e)}, status=400)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=500)
    finally:
        if staging and os.path.exists(staging):
            shutil.rmtree(staging, ignore_errors=True)

    await loop.run_in_executor(None, _commit_volume, _CN_VOL_ENVS)

    warnings = []
    if not os.path.isfile(os.path.join(dest, "__init__.py")):
        kids = [d for d in os.listdir(dest) if os.path.isfile(os.path.join(dest, d, "__init__.py"))]
        if len(kids) == 1:
            warnings.append(f"No __init__.py at the top level, but '{kids[0]}/' has one - you probably "
                            f"dropped the parent folder. Delete this one and drop the inner '{kids[0]}' folder.")
        else:
            warnings.append("No __init__.py at the top level - ComfyUI won't load this folder as a custom node.")
    if os.path.isfile(os.path.join(dest, "requirements.txt")):
        warnings.append("Has a requirements.txt - its Python dependencies are NOT installed automatically. "
                        "Add them to your environment/image, then restart.")
    if not any(os.environ.get(e) for e in _CN_VOL_ENVS):
        warnings.append("Tip: if ComfyUI runs on Modal, custom_nodes must be on a Volume "
                        "(and MODAL_VOLUME_NAME set) or this node disappears when the container restarts.")

    print(f"[dropzone] installed custom node {dest} ({count} files, {size} bytes)")
    return web.json_response({"name": os.path.basename(dest), "path": dest, "files": count,
                              "size": size, "warnings": warnings, "restart_needed": True})


def _do_restart():
    """Re-exec the ComfyUI process (same approach ComfyUI-Manager uses)."""
    print("[dropzone] restarting ComfyUI ...")
    try:
        sys.stdout.flush()
        sys.stderr.flush()
    except Exception:
        pass
    argv = sys.argv.copy()
    if "--windows-standalone-build" in argv:
        argv.remove("--windows-standalone-build")
    if sys.platform.startswith("win32"):
        cmds = ['"' + sys.executable + '"', '"' + argv[0] + '"'] + argv[1:]
    else:
        cmds = [sys.executable] + argv
    os.execv(sys.executable, cmds)


@PromptServer.instance.routes.post("/dropzone/restart")
async def dropzone_restart(request):
    if not _custom_enabled():
        return web.json_response({"error": "Disabled (set DROPZONE_ALLOW_CUSTOM_NODES=1)"}, status=403)
    asyncio.get_running_loop().call_later(1.0, _do_restart)
    return web.json_response({"ok": True})


# ------------------------------------------------------------------- node
class DropzoneUploader:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {}}   # all UI lives in the web extension

    RETURN_TYPES = ()
    FUNCTION = "noop"
    OUTPUT_NODE = True
    CATEGORY = "utils/upload"

    def noop(self, **kwargs):
        return {}


print("[dropzone] Dropzone Uploader loaded")

NODE_CLASS_MAPPINGS = {"DropzoneUploader": DropzoneUploader}
NODE_DISPLAY_NAME_MAPPINGS = {"DropzoneUploader": "Upload to Cloud Volume (Dropzone)"}
__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
