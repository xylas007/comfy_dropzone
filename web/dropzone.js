import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const VERSION = 4; // must match VERSION in __init__.py
const ALLOWED = new Set([".safetensors", ".sft", ".ckpt", ".pt", ".pth", ".bin", ".gguf", ".onnx", ".json", ".yaml", ".yml", ".txt"]);

const QUICK = {
  loras: ["✨", "LoRA"], checkpoints: ["🧩", "Checkpoints"], vae: ["🎨", "VAE"],
  controlnet: ["🕹️", "ControlNet"], embeddings: ["🔤", "Embeddings"], upscale_models: ["🔍", "Upscalers"],
  clip: ["📎", "CLIP"], clip_vision: ["👁️", "CLIP Vision"], diffusion_models: ["🧠", "Diffusion"],
  unet: ["🧠", "UNet"], text_encoders: ["📝", "Text Enc."],
};

const STYLE = `
.dz-root{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#e8e8ee;width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:9px;padding:4px;overflow:hidden}
.dz-status{display:flex;align-items:center;gap:7px;font-size:11px;color:#9aa3b5;flex:none}
.dz-dot{width:9px;height:9px;border-radius:50%;background:#777;flex:none}
.dz-dot.ok{background:#3ecf6e;box-shadow:0 0 6px #3ecf6e}
.dz-dot.err{background:#ef5350;box-shadow:0 0 6px #ef5350}
.dz-drop{border:2px dashed #5b6277;border-radius:16px;padding:18px 12px;display:flex;flex-direction:column;align-items:center;gap:7px;cursor:pointer;background:#1b1e29;transition:all .15s;flex:none}
.dz-drop:hover,.dz-drop.over{border-color:#6ea8ff;background:#222a42}
.dz-drop.over{transform:scale(1.015)}
.dz-icon{font-size:30px;line-height:1}
.dz-btn{background:linear-gradient(135deg,#4f8cff,#7b5cff);color:#fff;font-size:22px;font-weight:700;letter-spacing:.5px;padding:13px 56px;border-radius:12px;border:none;box-shadow:0 4px 16px #4f8cff55;pointer-events:none}
.dz-drop:hover .dz-btn{filter:brightness(1.12)}
.dz-sub{font-size:12px;color:#8e97ab;text-align:center}
.dz-label{font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.8px;color:#8e97ab;flex:none}
.dz-chips{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;flex:none}
.dz-chip{background:#262a38;border:1.5px solid #333a4f;border-radius:10px;padding:6px 4px;font-size:12px;color:#cdd3e2;cursor:pointer;text-align:center;line-height:1.25;transition:all .12s;user-select:none}
.dz-chip:hover{border-color:#6ea8ff}
.dz-chip.sel{background:#3b5bdb;border-color:#7da2ff;color:#fff;font-weight:600}
.dz-chip small{display:block;font-size:10px;opacity:.65;font-weight:400}
.dz-or{font-size:10.5px;color:#6f7890;flex:none;margin-top:-3px}
.dz-row{display:flex;gap:8px;align-items:center;flex:none}
.dz-select,.dz-input{flex:1;background:#1b1e29;border:1.5px solid #333a4f;border-radius:8px;color:#e8e8ee;padding:8px 9px;font-size:13px;outline:none;min-width:0;box-sizing:border-box}
.dz-select{cursor:pointer}
.dz-select option{background:#1b1e29;color:#e8e8ee}
.dz-select:focus,.dz-input:focus{border-color:#6ea8ff}
.dz-input{font-size:12px}
.dz-ibtn{background:#262a38;border:1.5px solid #333a4f;border-radius:8px;color:#cdd3e2;padding:7px 10px;font-size:14px;cursor:pointer;flex:none}
.dz-ibtn:hover{border-color:#6ea8ff;color:#fff}
.dz-check{display:flex;align-items:center;gap:5px;font-size:12px;color:#cdd3e2;white-space:nowrap;cursor:pointer}
.dz-path{font-family:ui-monospace,Consolas,monospace;font-size:10.5px;color:#7fd1a0;background:#14161f;border-radius:8px;padding:6px 8px;word-break:break-all;flex:none}
.dz-warn{font-size:11px;color:#f5b14c;background:#3a2c12;border-radius:8px;padding:6px 8px;flex:none}
.dz-summary{display:none;flex-direction:column;gap:5px;background:#171a24;border:1px solid #2a3046;border-radius:12px;padding:10px 12px;flex:none}
.dz-sumtop{display:flex;align-items:center;gap:12px}
.dz-big{font-size:34px;font-weight:800;line-height:1;min-width:92px;background:linear-gradient(135deg,#6ea8ff,#a98bff);-webkit-background-clip:text;background-clip:text;color:transparent}
.dz-big.done{background:none;color:#3ecf6e}
.dz-sumtxt{flex:1;min-width:0}
.dz-m1{font-size:12px;color:#dfe3ee}
.dz-m2{font-size:11px;color:#8e97ab;margin-top:2px}
.dz-bar{height:7px;background:#2d3245;border-radius:4px;overflow:hidden}
.dz-bar>div{height:100%;width:0;background:linear-gradient(90deg,#4f8cff,#7b5cff);transition:width .15s}
.dz-bar>div.done{background:#3ecf6e}
.dz-bar>div.fail{background:#ef5350}
.dz-bar>div.save{background-image:repeating-linear-gradient(45deg,#4f8cff 0 10px,#7b5cff 10px 20px);background-size:28px 28px;animation:dzmove .8s linear infinite}
@keyframes dzmove{to{background-position:28px 0}}
.dz-sumbtns{display:flex;gap:6px;justify-content:flex-end}
.dz-sbtn{background:#262a38;border:1px solid #333a4f;border-radius:7px;color:#cdd3e2;font-size:11px;padding:4px 9px;cursor:pointer}
.dz-sbtn:hover{border-color:#6ea8ff;color:#fff}
.dz-queue{flex:1;min-height:60px;overflow-y:auto;display:flex;flex-direction:column;gap:6px}
.dz-item{background:#1b1e29;border:1px solid #262c40;border-radius:10px;padding:7px 9px;font-size:12px;display:flex;flex-direction:column;gap:4px}
.dz-item.active{border-color:#4f6fd8}
.dz-item .top{display:flex;justify-content:space-between;gap:8px;align-items:center}
.dz-item .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.dz-item .pc{font-weight:700;font-variant-numeric:tabular-nums;flex:none}
.dz-item .bot{display:flex;justify-content:space-between;gap:8px;align-items:center}
.dz-msg{font-size:11px;color:#9aa3b5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.dz-msg.err{color:#ef8a88}.dz-msg.ok{color:#7fd1a0}
.dz-acts{display:flex;gap:5px;flex:none}
.dz-acts button{background:#262a38;border:1px solid #333a4f;border-radius:6px;color:#cdd3e2;font-size:11px;padding:2px 7px;cursor:pointer}
.dz-acts button:hover{border-color:#6ea8ff;color:#fff}
.dz-badge{font-size:10px;color:#8e97ab;background:#262a38;border-radius:5px;padding:1px 6px;flex:none}
`;

function injectStyle() {
  if (document.getElementById("dz-style")) return;
  const s = document.createElement("style");
  s.id = "dz-style";
  s.textContent = STYLE;
  document.head.appendChild(s);
}

const fmt = (b) =>
  b >= 1e9 ? (b / 1e9).toFixed(2) + " GB" : b >= 1e6 ? (b / 1e6).toFixed(1) + " MB" : (b / 1e3).toFixed(0) + " KB";
const fmtTime = (s) => {
  if (!isFinite(s) || s < 0) return "–";
  s = Math.round(s);
  if (s < 60) return s + "s";
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};
const extOf = (n) => { const i = n.lastIndexOf("."); return i < 0 ? "" : n.slice(i).toLowerCase(); };

function xhrUpload(file, fields, cb) {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v); // text fields FIRST
    fd.append("file", file, file.name);                            // file LAST
    const xhr = new XMLHttpRequest();
    cb.onXhr(xhr);
    xhr.open("POST", api.apiURL("/dropzone/upload"));
    xhr.upload.onprogress = (e) => e.lengthComputable && cb.onProgress(e.loaded / e.total);
    xhr.upload.onload = () => cb.onSent();
    xhr.onload = () => {
      let j = {};
      try { j = JSON.parse(xhr.responseText); } catch {}
      xhr.status >= 200 && xhr.status < 300 ? resolve(j) : reject(new Error(j.error || `HTTP ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.onabort = () => reject(Object.assign(new Error("Cancelled"), { cancelled: true }));
    xhr.send(fd);
  });
}

app.registerExtension({
  name: "Comfy.DropzoneUploader",

  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== "DropzoneUploader") return;
    injectStyle();

    const origCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const r = origCreated?.apply(this, arguments);
      const node = this;
      node.properties = node.properties || {};
      const state = { folder: node.properties.dz_folder || "loras", folders: [] };
      const items = [];
      let nextId = 1, running = false, rafPending = false;

      const root = document.createElement("div");
      root.className = "dz-root";
      root.innerHTML = `
        <div class="dz-status"><span class="dz-dot"></span><span class="dz-stxt">Connecting…</span></div>
        <div class="dz-drop">
          <div class="dz-icon">☁️</div>
          <button class="dz-btn" type="button">Upload</button>
          <div class="dz-sub">click here or drag &amp; drop one or many files</div>
        </div>
        <div class="dz-label">Save to folder (inside ComfyUI/models)</div>
        <div class="dz-chips"></div>
        <div class="dz-or">…or pick any folder, including custom ones:</div>
        <div class="dz-row">
          <select class="dz-select"></select>
          <button class="dz-ibtn dz-refresh" type="button" title="Rescan folders">⟳</button>
        </div>
        <div class="dz-row">
          <input class="dz-input" placeholder="New / sub folder inside it (optional) e.g. flux" />
          <label class="dz-check"><input type="checkbox" class="dz-ow" /> overwrite</label>
        </div>
        <div class="dz-path"></div>
        <div class="dz-warn" style="display:none"></div>
        <div class="dz-summary">
          <div class="dz-sumtop">
            <div class="dz-big">0%</div>
            <div class="dz-sumtxt"><div class="dz-m1"></div><div class="dz-m2"></div></div>
          </div>
          <div class="dz-bar"><div></div></div>
          <div class="dz-sumbtns">
            <button class="dz-sbtn dz-cancelall" type="button">Cancel all</button>
            <button class="dz-sbtn dz-clear" type="button">Clear finished</button>
          </div>
        </div>
        <div class="dz-queue"></div>
        <input type="file" multiple style="display:none" />
      `;
      const $ = (s) => root.querySelector(s);
      const chips = $(".dz-chips"), dot = $(".dz-dot"), stxt = $(".dz-stxt"), drop = $(".dz-drop"), sel = $(".dz-select");
      const sub = $(".dz-input"), ow = $(".dz-ow"), pathEl = $(".dz-path"), warn = $(".dz-warn");
      const summary = $(".dz-summary"), big = $(".dz-big"), m1 = $(".dz-m1"), m2 = $(".dz-m2");
      const sumBar = $(".dz-summary .dz-bar>div"), queueEl = $(".dz-queue");
      const fileInput = root.querySelector("input[type=file]");

      const currentFolder = () => state.folders.find((f) => f.id === state.folder);

      const updatePath = () => {
        const f = currentFolder();
        const s = sub.value.trim().replace(/^\/+|\/+$/g, "");
        pathEl.textContent = f ? "→ " + f.path + (s ? "/" + s : "") + "/" : "→ (no folder selected)";
      };

      const renderChips = () => {
        chips.innerHTML = "";
        for (const f of state.folders) {
          if (f.depth !== 1 || !QUICK[f.id]) continue;
          const c = document.createElement("div");
          c.className = "dz-chip" + (f.id === state.folder ? " sel" : "");
          c.title = f.path;
          c.innerHTML = `${QUICK[f.id][0]} ${QUICK[f.id][1]}<small>${f.count} file${f.count === 1 ? "" : "s"}</small>`;
          c.onclick = () => {
            state.folder = f.id;
            node.properties.dz_folder = f.id;
            sel.value = f.id;
            renderChips(); updatePath();
          };
          chips.appendChild(c);
        }
        chips.style.display = chips.children.length ? "grid" : "none";
      };

      const renderSelect = () => {
        sel.innerHTML = "";
        for (const f of state.folders) {
          const o = document.createElement("option");
          o.value = f.id;
          o.title = f.path;
          const indent = "\u00A0\u00A0\u00A0".repeat(Math.max(0, f.depth - 1));
          o.textContent = `${indent}${f.depth > 1 ? "↳ " : "📁 "}${f.name}  (${f.count})`;
          sel.appendChild(o);
        }
        if (currentFolder()) sel.value = state.folder;
      };

      const refreshInfo = async () => {
        try {
          const res = await api.fetchApi("/dropzone/info");
          if (!res.ok) throw new Error("HTTP " + res.status);
          const j = await res.json();
          if (!Array.isArray(j.folders) || j.version !== VERSION) {
            dot.className = "dz-dot err";
            stxt.textContent = `Version mismatch (browser v${VERSION}, server v${j.version ?? "old"}) — restart ComfyUI and hard-refresh (Ctrl+Shift+R)`;
            return;
          }
          state.folders = j.folders;
          if (!currentFolder()) state.folder = state.folders.find((f) => f.id === "loras")?.id || state.folders[0]?.id;
          dot.className = "dz-dot ok";
          stxt.textContent = `Connected · v${VERSION} · ${state.folders.length} folders in ${j.models_dir}`;
          if (!j.volume_commit) {
            warn.style.display = "block";
            warn.textContent = "⚠ MODAL_VOLUME_NAME env var not set — uploads may not persist after the container stops.";
          } else warn.style.display = "none";
          renderSelect(); renderChips(); updatePath();
        } catch (e) {
          dot.className = "dz-dot err";
          stxt.textContent = "Server route not found — restart ComfyUI after installing";
        }
      };

      // ------------------------------------------------ progress / summary
      const schedulePaint = () => {
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => { rafPending = false; items.forEach(paintItem); paintSummary(); });
      };

      const paintItem = (it) => {
        const pct = it.status === "done" ? 100 : Math.min(100, (it.loaded / it.file.size) * 100 || 0);
        it.el.classList.toggle("active", it.status === "uploading" || it.status === "saving");
        it.bar.style.width = pct + "%";
        it.bar.className = it.status === "done" ? "done" : it.status === "error" ? "fail" : it.status === "saving" ? "save" : "";
        it.msg.className = "dz-msg";
        let pc = "", msg = "", badge = "";
        switch (it.status) {
          case "queued": pc = "⏳"; badge = "queued"; msg = "Waiting → " + it.folderLabel; break;
          case "uploading": {
            pc = pct.toFixed(0) + "%";
            const rem = it.file.size - it.loaded;
            msg = `${fmt(it.loaded)} / ${fmt(it.file.size)}` + (it.speed ? ` · ${fmt(it.speed)}/s · ETA ${fmtTime(rem / it.speed)}` : "");
            break;
          }
          case "saving": pc = "100%"; msg = "Sent · saving to volume…"; break;
          case "done": pc = "✅"; msg = "Saved: " + it.savedPath; it.msg.classList.add("ok"); break;
          case "error": pc = "❌"; msg = it.error; it.msg.classList.add("err"); break;
          case "cancelled": pc = "⛔"; msg = "Cancelled"; break;
        }
        it.pc.textContent = pc;
        it.msg.textContent = msg;
        it.msg.title = msg;
        it.badge.textContent = badge;
        it.badge.style.display = badge ? "" : "none";
        it.acts.innerHTML = "";
        const mk = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.onclick = (e) => { e.stopPropagation(); fn(); }; it.acts.appendChild(b); };
        if (it.status === "queued") mk("✕", () => removeItem(it));
        else if (it.status === "uploading") mk("Cancel", () => it.xhr?.abort());
        else if (it.status === "error") { mk("Retry", () => { it.status = "queued"; it.loaded = 0; it.speed = 0; it.error = ""; schedulePaint(); pump(); }); mk("✕", () => removeItem(it)); }
        else if (it.status === "done" || it.status === "cancelled") mk("✕", () => removeItem(it));
      };

      const paintSummary = () => {
        if (!items.length) { summary.style.display = "none"; return; }
        summary.style.display = "flex";
        const counted = items.filter((i) => i.status !== "cancelled" && i.status !== "error");
        const total = counted.reduce((a, i) => a + i.file.size, 0);
        const loaded = counted.reduce((a, i) => a + (i.status === "done" ? i.file.size : Math.min(i.loaded, i.file.size)), 0);
        const doneN = counted.filter((i) => i.status === "done").length;
        const failed = items.filter((i) => i.status === "error").length;
        const active = items.find((i) => i.status === "uploading" || i.status === "saving");
        const pct = total ? (loaded / total) * 100 : 0;
        const allDone = counted.length > 0 && doneN === counted.length;
        big.textContent = allDone ? "Done" : pct.toFixed(0) + "%";
        big.classList.toggle("done", allDone);
        sumBar.style.width = (allDone ? 100 : pct) + "%";
        sumBar.className = allDone ? "done" : "";
        m1.textContent = `${doneN} of ${counted.length} file${counted.length === 1 ? "" : "s"} · ${fmt(loaded)} / ${fmt(total)}` + (failed ? ` · ${failed} failed` : "");
        const speed = active?.speed || 0;
        m2.textContent = allDone ? "All uploads finished" :
          active ? (active.status === "saving" ? "Saving to volume…" : speed ? `${fmt(speed)}/s · ETA ${fmtTime((total - loaded) / speed)}` : "Starting…") : "Idle";
      };

      // ------------------------------------------------------------ queue
      const makeEl = (it) => {
        const el = document.createElement("div");
        el.className = "dz-item";
        el.innerHTML = `
          <div class="top"><span class="nm"></span><span class="dz-badge"></span><span class="pc"></span></div>
          <div class="dz-bar"><div></div></div>
          <div class="bot"><span class="dz-msg"></span><span class="dz-acts"></span></div>`;
        el.querySelector(".nm").textContent = `${it.file.name} (${fmt(it.file.size)})`;
        el.querySelector(".nm").title = it.file.name;
        it.el = el;
        it.bar = el.querySelector(".dz-bar>div");
        it.pc = el.querySelector(".pc");
        it.msg = el.querySelector(".dz-msg");
        it.acts = el.querySelector(".dz-acts");
        it.badge = el.querySelector(".dz-badge");
        queueEl.appendChild(el);
      };

      const removeItem = (it) => {
        if (it.status === "uploading" || it.status === "saving") return;
        it.el.remove();
        items.splice(items.indexOf(it), 1);
        schedulePaint();
      };

      const enqueue = (files) => {
        const f = currentFolder();
        if (!f) { alert("Folder list not loaded yet — is the server route available?"); return; }
        for (const file of files) {
          const it = {
            id: nextId++, file, status: "queued", loaded: 0, speed: 0, error: "",
            folder: state.folder, folderLabel: f.label + (sub.value.trim() ? "/" + sub.value.trim() : ""),
            subfolder: sub.value.trim(), overwrite: ow.checked,
          };
          makeEl(it);
          items.push(it);
          if (!ALLOWED.has(extOf(file.name))) {
            it.status = "error";
            it.error = `Extension '${extOf(file.name) || "(none)"}' not allowed`;
          }
        }
        schedulePaint();
        pump();
      };

      const runItem = async (it) => {
        it.status = "uploading"; it.loaded = 0; it.speed = 0;
        let lastT = performance.now(), lastL = 0;
        schedulePaint();
        try {
          const res = await xhrUpload(
            it.file,
            { folder: it.folder, subfolder: it.subfolder, overwrite: String(it.overwrite) },
            {
              onXhr: (x) => (it.xhr = x),
              onProgress: (frac) => {
                it.loaded = frac * it.file.size;
                const now = performance.now(), dt = now - lastT;
                if (dt >= 400) {
                  const inst = (it.loaded - lastL) / (dt / 1000);
                  it.speed = it.speed ? it.speed * 0.7 + inst * 0.3 : inst;
                  lastT = now; lastL = it.loaded;
                }
                schedulePaint();
              },
              onSent: () => { it.loaded = it.file.size; it.status = "saving"; schedulePaint(); },
            }
          );
          it.status = "done"; it.loaded = it.file.size; it.savedPath = res.path || res.name;
        } catch (e) {
          if (e.cancelled) it.status = "cancelled";
          else { it.status = "error"; it.error = e.message; }
        }
        it.xhr = null;
        schedulePaint();
      };

      const pump = async () => {
        if (running) return;
        running = true;
        let did = false;
        while (true) {
          const it = items.find((i) => i.status === "queued");
          if (!it) break;
          did = true;
          await runItem(it);
        }
        running = false;
        if (did) {
          refreshInfo();
          try { await app.refreshComboInNodes?.(); } catch {}
        }
      };

      // ---------------------------------------------------------- events
      drop.onclick = () => fileInput.click();
      fileInput.onchange = () => { enqueue([...fileInput.files]); fileInput.value = ""; };
      sel.onchange = () => { state.folder = sel.value; node.properties.dz_folder = sel.value; renderChips(); updatePath(); };
      sub.oninput = updatePath;
      $(".dz-refresh").onclick = refreshInfo;
      $(".dz-clear").onclick = () => {
        items.filter((i) => ["done", "cancelled", "error"].includes(i.status)).forEach(removeItem);
      };
      $(".dz-cancelall").onclick = () => {
        items.filter((i) => i.status === "queued").forEach((i) => { i.status = "cancelled"; });
        items.find((i) => i.status === "uploading")?.xhr?.abort();
        schedulePaint();
      };

      const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
      ["dragenter", "dragover"].forEach((ev) => root.addEventListener(ev, (e) => { stop(e); drop.classList.add("over"); }));
      root.addEventListener("dragleave", (e) => { stop(e); if (!root.contains(e.relatedTarget)) drop.classList.remove("over"); });
      root.addEventListener("drop", (e) => {
        stop(e); // stops ComfyUI from treating the drop as a workflow/image load
        drop.classList.remove("over");
        enqueue([...e.dataTransfer.files]);
      });
      root.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });

      const w = node.addDOMWidget("dropzone", "dropzone", root, { serialize: false, getMinHeight: () => 700 });
      w.computeSize = (width) => [width, 700];
      node.setSize([470, 790]);

      const origConfigure = node.onConfigure;
      node.onConfigure = function () {
        const rr = origConfigure?.apply(this, arguments);
        if (node.properties?.dz_folder) { state.folder = node.properties.dz_folder; if (state.folders.length) { renderSelect(); renderChips(); updatePath(); } }
        return rr;
      };
      const origRemoved = node.onRemoved;
      node.onRemoved = function () {
        items.forEach((i) => i.xhr?.abort());
        return origRemoved?.apply(this, arguments);
      };

      refreshInfo();
      return r;
    };
  },
});
