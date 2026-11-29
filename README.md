# ComfyUI Dropzone Uploader

**Drag & drop LoRAs, checkpoints and other model files straight into your ComfyUI server — no SSH, no CLI, no re-deploys.**

A ComfyUI custom node that adds a big upload panel to your canvas. Drop files on it and they are streamed into any folder under `ComfyUI/models` **on the machine ComfyUI is running on**. It was built for cloud setups like [Modal](https://modal.com) (GPU container + Volume), where your models live on a remote disk you can't just copy files onto, but it works the same on a local install, RunPod, a VPS, etc.

<!-- Add a screenshot or GIF here: -->
<!-- ![screenshot](docs/screenshot.png) -->

---

## Features

- **Big Upload button + drag & drop** — click it or drop one or many files anywhere on the node.
- **Live progress** — overall percentage, per-file percentage, upload speed, ETA, and a "saving to volume…" state once the upload has been sent.
- **Upload queue** — add more files while others are uploading. Cancel, retry or remove individual items, cancel everything, or clear finished ones.
- **Folder dropdown** — lists every folder inside `ComfyUI/models` (up to 3 levels deep), **including custom folders created by other custom nodes**, with a file count for each. Folders registered through `extra_model_paths.yaml` outside `models/` are listed too, marked "(external)".
- **Subfolders** — type a subfolder name (e.g. `flux/styles`) to upload into it; it is created if it doesn't exist.
- **Overwrite toggle** — protects existing files by default.
- **Streaming uploads** — files are written to disk in 1 MiB chunks to a temporary `.part` file and renamed when complete, so large files don't need to fit in memory and half-finished uploads never show up as real models.
- **Auto-refresh** — dropdowns in other nodes (like the LoRA loader) are refreshed when uploads finish.
- **Modal Volume commit** — optionally commits your Modal Volume after every upload so files persist when the container stops.

---

## Installation

### Option 1 — git clone

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/<your-username>/ComfyUI-Dropzone-Uploader.git
```

### Option 2 — manual

Download the repo as a ZIP and extract it into `ComfyUI/custom_nodes/`, so you end up with:

```
ComfyUI/
└── custom_nodes/
    └── ComfyUI-Dropzone-Uploader/
        ├── __init__.py
        └── web/
            └── dropzone.js
```

Then **fully restart ComfyUI** (the node adds server routes, so a browser refresh isn't enough) and hard-refresh the page (`Ctrl+Shift+R`).

There are no extra Python dependencies — it only uses what ComfyUI already ships with.

---

## Usage

1. Double-click the canvas and search for **"Upload to Cloud Volume (Dropzone)"**
   (or right-click → Add Node → `utils` → `upload`).
2. Check the status line at the top of the node:
   - 🟢 **Connected** — the server routes are working.
   - 🔴 **Server route not found** — ComfyUI wasn't restarted after installing.
3. Pick the destination in the **Save to folder** dropdown. The green path underneath shows the exact location on the server.
4. *(Optional)* Type a subfolder and/or tick **overwrite**.
5. Click **Upload** or drag files onto the node.
6. When a file shows ✅, it's on disk and your loader nodes have been refreshed — select it from the dropdown as usual.

### Supported file types

`.safetensors` `.sft` `.ckpt` `.pt` `.pth` `.bin` `.gguf` `.onnx` `.json` `.yaml` `.yml` `.txt`

You can change this list in `ALLOWED_EXT` in `__init__.py` (and `ALLOWED` in `web/dropzone.js`).

---

## Modal setup

The node writes to whatever path ComfyUI uses for `models/`, so the one thing you need is to make sure **a Modal Volume is mounted at that path** — otherwise files land on the container's temporary disk and disappear on shutdown.

```python
import modal

app = modal.App("comfyui")
vol = modal.Volume.from_name("comfy-models", create_if_missing=True)

image = (
    modal.Image.debian_slim(python_version="3.11")
    # ... your existing ComfyUI install steps ...
    .run_commands(
        "cd /root/comfy/ComfyUI/custom_nodes && "
        "git clone https://github.com/<your-username>/ComfyUI-Dropzone-Uploader.git"
    )
    # lets the node call volume.commit() after each upload
    .env({"MODAL_VOLUME_NAME": "comfy-models"})
)

@app.function(
    image=image,
    gpu="L40S",
    # adjust the path to match your ComfyUI install
    volumes={"/root/comfy/ComfyUI/models": vol},
    timeout=3600,
)
@modal.web_server(8188, startup_timeout=120, requires_proxy_auth=True)
def ui():
    ...  # launch ComfyUI on 0.0.0.0:8188
```

Tips:

- **Mount point:** mounting the volume at the whole `models/` directory lets you upload checkpoints, VAEs, ControlNets, etc. Mounting only at `models/loras` persists LoRAs only. Keep in mind that mounting over `models/` hides any models you baked into the image at that path — populate the volume (e.g. with `modal volume put`) or keep baked models elsewhere and register them with `extra_model_paths.yaml`.
- **`MODAL_VOLUME_NAME`:** if this env var isn't set, the node still saves files but shows an amber warning, because it can't commit the volume. Files may then not persist after the container stops.
- **Keep the container alive** during big uploads: use a generous `timeout` / `scaledown_window` so it isn't recycled mid-transfer. Also check Modal's current request-size limits if you upload very large files.
- **Multiple volumes:** the node commits only the volume named in `MODAL_VOLUME_NAME`.

---

## How it works

The extension has two parts:

| Part | File | What it does |
|------|------|--------------|
| Server | `__init__.py` | Registers two routes on ComfyUI's built-in aiohttp server and a placeholder node so the extension appears in the node menu. |
| Frontend | `web/dropzone.js` | Draws the upload panel (a DOM widget), manages the queue and sends each file with `XMLHttpRequest` so real upload progress is available. |

### Routes

| Method | Route | Purpose |
|--------|-------|---------|
| `GET` | `/dropzone/info` | Returns the models directory, the list of folders (with file counts and absolute paths) and whether `MODAL_VOLUME_NAME` is set. |
| `POST` | `/dropzone/upload` | Multipart upload. Text fields `folder`, `subfolder`, `overwrite` **must come before** the `file` part. |

---

## Security

Read this before exposing ComfyUI publicly.

- **Anyone who can reach your ComfyUI URL can use the upload route.** ComfyUI has no built-in authentication. On Modal, use `requires_proxy_auth=True` on the web endpoint (or put the app behind your own auth). Don't leave an unauthenticated ComfyUI on the open internet.
- Only whitelisted file extensions are accepted, filenames are reduced to their base name, and folder/subfolder paths are resolved and checked so they can't escape `ComfyUI/models` (or a registered external model folder). `../` tricks are rejected.
- **Pickle-based formats (`.ckpt`, `.pt`, `.pth`, `.bin`) can execute code when loaded.** Only upload files from sources you trust, and prefer `.safetensors`.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| Node shows up but the panel is blank/plain | The JS didn't load. Check the folder layout (`web/dropzone.js` must exist), hard-refresh with `Ctrl+Shift+R`, and look for errors in the browser console (F12). |
| 🔴 "Server route not found" | Restart ComfyUI completely after installing or updating. |
| Old layout after updating | Delete the node from your workflow and add it again — the old one saved its previous size/layout. |
| `File already exists (tick 'overwrite')` | Tick **overwrite**, or rename the file. |
| `Extension '…' not allowed` | Add the extension to `ALLOWED_EXT` / `ALLOWED` if you really need it. |
| Upload hits 100% then fails or hangs on "saving" | Check the ComfyUI logs. That step covers writing to disk and committing the volume. |
| Files disappear after the container restarts | The volume isn't mounted at the folder you uploaded to, or `MODAL_VOLUME_NAME` isn't set. The green path under the dropdown shows where files really go. |
| A newly created folder isn't in the dropdown | Click the **⟳** button next to the dropdown to rescan. |

---

## Limitations

- Uploads are sequential (one file at a time); the queue handles the rest.
- The folder list goes 3 levels deep below `models/` and is capped at 400 folders.
- The node itself does nothing in a workflow run — it's a utility panel, not a processing node.

---

## Contributing

Issues and pull requests are welcome. Ideas: resumable/chunked uploads, upload-from-URL (e.g. Civitai / Hugging Face), checksum verification, optional token auth on the routes.

## License

MIT — see `LICENSE`. <!-- add a LICENSE file to your repo -->
