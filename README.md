# ComfyUI Dropzone Uploader

Drop `.safetensors` / `.ckpt` / `.pt` / `.gguf` files on the node -> they're streamed into
`ComfyUI/models/<target_folder>/<subfolder>/` on the machine ComfyUI runs on.

## Install
Copy this folder to `ComfyUI/custom_nodes/comfy_dropzone/` and restart ComfyUI.
Add node: double-click canvas, search "Upload to Cloud Volume" (or right click -> Add Node -> utils -> upload).

## Modal setup (example)
```python
import modal
vol = modal.Volume.from_name("comfy-models", create_if_missing=True)

image = (
    image  # your existing ComfyUI image
    .add_local_dir("comfy_dropzone", "/root/comfy/ComfyUI/custom_nodes/comfy_dropzone", copy=True)
    .env({"MODAL_VOLUME_NAME": "comfy-models"})  # lets the node call volume.commit()
)

@app.function(
    image=image, gpu="L40S",
    volumes={"/root/comfy/ComfyUI/models/loras": vol},   # adjust to your ComfyUI path
    timeout=3600,
)
@modal.web_server(8188, startup_timeout=120, requires_proxy_auth=True)
def ui():
    ...
```
If you want checkpoints/VAEs/etc. to persist too, mount the volume at the whole
`ComfyUI/models` dir (or use extra_model_paths.yaml) instead of only `loras`.

## Notes
- Only uploads files with allowed extensions; path traversal is blocked.
- `.ckpt/.pt/.pth` are pickle formats -> only upload ones you trust. Prefer `.safetensors`.
- Anyone who can reach your ComfyUI URL can use the upload route -> use Modal proxy auth.
