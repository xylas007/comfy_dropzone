"""
ComfyUI Dropzone Uploader
Drag & drop model files onto a node and have them streamed into any folder under
ComfyUI/models (including custom folders created by other custom nodes) on the
machine ComfyUI runs on -- e.g. a Modal container with a Volume mounted there.
"""
import os
import asyncio

from aiohttp import web
from server import PromptServer
import folder_paths

WEB_DIRECTORY = "./web"
VERSION = 4   # must match VERSION in web/dropzone.js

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


def _commit_volume():
    """Best-effort Modal Volume commit so the file persists beyond this container."""
    name = os.environ.get("MODAL_VOLUME_NAME")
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
