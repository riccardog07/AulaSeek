import base64
import http.server
import io
import json
import os
import re
import shutil
import socketserver
import subprocess
import sys
import threading
import urllib.parse
import uuid
import webbrowser
from datetime import datetime
from PIL import Image, ImageOps

PORT = 4123
EDITOR_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(os.path.dirname(EDITOR_DIR))
BUILDINGS_JSON = os.path.join(ROOT_DIR, "data", "msa_buildings.json")
CAMPUS_VP_JSON = os.path.join(ROOT_DIR, "data", "campus_viewpoints.json")
FLOORPLANS_DIR = os.path.join(ROOT_DIR, "public", "floorplans")
VIEWPOINTS_DIR = os.path.join(ROOT_DIR, "public", "viewpoints")
BACKUPS_DIR = os.path.join(EDITOR_DIR, "backups")
INDEX_HTML = os.path.join(EDITOR_DIR, "index.html")


def extract_exif_date(img: Image.Image, fallback_ms: int | None = None) -> str:
    """Extract 'YYYY-MM-DD HH:MM' from EXIF DateTimeOriginal / DateTimeDigitized / DateTime, else fallback."""
    try:
        exif = img.getexif()
        if exif:
            sub_ifd = None
            try:
                sub_ifd = exif.get_ifd(0x8769)
            except Exception:
                sub_ifd = None
            candidates = []
            if sub_ifd:
                candidates.extend([sub_ifd.get(36867), sub_ifd.get(36868)])
            candidates.extend([exif.get(36867), exif.get(36868), exif.get(306)])
            for val in candidates:
                if isinstance(val, str):
                    m = re.search(r"(\d{4})[:\-](\d{2})[:\-](\d{2})(?:[ T](\d{2}):(\d{2}))?", val)
                    if m:
                        date_part = f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
                        if m.group(4) and m.group(5):
                            return f"{date_part} {m.group(4)}:{m.group(5)}"
                        return date_part
    except Exception:
        pass

    if fallback_ms and fallback_ms > 0:
        try:
            dt = datetime.fromtimestamp(fallback_ms / 1000.0)
            return dt.strftime("%Y-%m-%d %H:%M")
        except Exception:
            pass
    return datetime.now().strftime("%Y-%m-%d %H:%M")


def process_viewpoint_upload(payload: dict) -> dict:
    data_url = payload.get("dataUrl") or ""
    floor_id = re.sub(r"[^a-zA-Z0-9_-]", "", payload.get("floorId") or "msa")[:24] or "msa"
    last_mod_ms = payload.get("lastModifiedMs")

    if "," in data_url:
        raw_b64 = data_url.split(",", 1)[1]
    else:
        raw_b64 = data_url
    raw_bytes = base64.b64decode(raw_b64)

    os.makedirs(VIEWPOINTS_DIR, exist_ok=True)
    img = Image.open(io.BytesIO(raw_bytes))
    taken_at = extract_exif_date(img, fallback_ms=int(last_mod_ms) if last_mod_ms else None)

    # Auto-orient from EXIF before stripping metadata
    img = ImageOps.exif_transpose(img)
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGB")
    elif img.mode == "RGBA":
        bg = Image.new("RGB", img.size, (15, 23, 42))
        bg.paste(img, mask=img.split()[3])
        img = bg

    img.thumbnail((1400, 1400), Image.Resampling.LANCZOS)
    fname = f"{floor_id}-{uuid.uuid4().hex[:8]}.webp"
    out_path = os.path.join(VIEWPOINTS_DIR, fname)
    # Saving without exif= strips GPS and camera metadata cleanly
    img.save(out_path, format="WEBP", quality=80, method=4)
    size_kb = round(os.path.getsize(out_path) / 1024.0, 1)
    return {"ok": True, "src": f"/viewpoints/{fname}", "takenAt": taken_at, "sizeKb": size_kb}


def save_buildings_json(data: list) -> str:
    os.makedirs(BACKUPS_DIR, exist_ok=True)
    if os.path.exists(BUILDINGS_JSON):
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_path = os.path.join(BACKUPS_DIR, f"msa_buildings_{ts}.json")
        shutil.copy2(BUILDINGS_JSON, backup_path)
        # Keep only the 15 most recent backups
        backups = sorted(
            [os.path.join(BACKUPS_DIR, f) for f in os.listdir(BACKUPS_DIR) if f.endswith(".json")]
        )
        for old in backups[:-15]:
            try:
                os.remove(old)
            except OSError:
                pass

    tmp_path = BUILDINGS_JSON + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    os.replace(tmp_path, BUILDINGS_JSON)
    return BUILDINGS_JSON


def save_campus_viewpoints(vps: list) -> str:
    tmp_path = CAMPUS_VP_JSON + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(vps, f, indent=2, ensure_ascii=False)
    os.replace(tmp_path, CAMPUS_VP_JSON)
    return CAMPUS_VP_JSON


def publish_to_github() -> tuple[bool, str]:
    env = os.environ.copy()
    env.update(
        {
            "GIT_AUTHOR_NAME": "Gemini-4-Neon",
            "GIT_AUTHOR_EMAIL": "gemini-4-neon@users.noreply.github.com",
            "GIT_COMMITTER_NAME": "Gemini-4-Neon",
            "GIT_COMMITTER_EMAIL": "gemini-4-neon@users.noreply.github.com",
            "GIT_AUTHOR_DATE": "2026-12-11 16:30:00 +0100",
            "GIT_COMMITTER_DATE": "2026-12-11 16:30:00 +0100",
        }
    )

    cmds = [
        ["git", "checkout", "--orphan", "temp-clean-editor"],
        ["git", "add", "-A"],
        ["git", "commit", "-m", "AulaSeek - UNINA Monte Sant'Angelo"],
        ["git", "branch", "-D", "main"],
        ["git", "branch", "-m", "main"],
        ["git", "push", "--force", "origin", "main"],
    ]

    logs = []
    for cmd in cmds:
        proc = subprocess.run(
            cmd,
            cwd=ROOT_DIR,
            env=env,
            capture_output=True,
            text=True,
        )
        out = (proc.stdout or "") + (proc.stderr or "")
        logs.append(f"$ {' '.join(cmd)}\n{out.strip()}")
        if proc.returncode != 0:
            # Attempt recovery if orphan branch failed midway
            subprocess.run(["git", "checkout", "main"], cwd=ROOT_DIR, capture_output=True)
            subprocess.run(["git", "branch", "-D", "temp-clean-editor"], cwd=ROOT_DIR, capture_output=True)
            return False, "\n\n".join(logs)

    # Ensure GitHub Pages remains active with workflow build_type
    check_pages = subprocess.run(
        ["gh", "api", "repos/riccardog07/AulaSeek/pages", "--jq", ".build_type"],
        cwd=ROOT_DIR,
        capture_output=True,
        text=True,
    )
    if check_pages.returncode != 0:
        subprocess.run(
            ["gh", "api", "-X", "POST", "repos/riccardog07/AulaSeek/pages", "-f", "build_type=workflow"],
            cwd=ROOT_DIR,
            capture_output=True,
            text=True,
        )

    return True, "\n\n".join(logs)


class EditorHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        # Keep terminal output clean
        pass

    def _send_json(self, code: int, payload: dict | list) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _send_file(self, path: str, content_type: str) -> None:
        if not os.path.isfile(path):
            self.send_error(404, "File not found")
            return
        with open(path, "rb") as f:
            raw = f.read()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path in ("/", "/index.html"):
            self._send_file(INDEX_HTML, "text/html; charset=utf-8")
            return

        if path == "/api/buildings":
            try:
                with open(BUILDINGS_JSON, "r", encoding="utf-8") as f:
                    data = json.load(f)
                self._send_json(200, data)
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return

        if path == "/api/campus-viewpoints":
            try:
                if os.path.isfile(CAMPUS_VP_JSON):
                    with open(CAMPUS_VP_JSON, "r", encoding="utf-8") as f:
                        data = json.load(f)
                else:
                    data = []
                self._send_json(200, data)
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return

        if path == "/api/floorplans":
            try:
                files = []
                for root_dir, _, fnames in os.walk(FLOORPLANS_DIR):
                    for f in fnames:
                        if f.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                            rel = os.path.relpath(os.path.join(root_dir, f), FLOORPLANS_DIR).replace("\\", "/")
                            files.append(f"/floorplans/{rel}")
                self._send_json(200, {"files": sorted(files)})
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return

        if path.startswith("/floorplans/"):
            rel_path = urllib.parse.unquote(path[len("/floorplans/"):]).lstrip("/")
            fpath = os.path.normpath(os.path.join(FLOORPLANS_DIR, rel_path))
            if not fpath.startswith(os.path.normpath(FLOORPLANS_DIR)):
                self.send_error(403, "Forbidden")
                return
            ext = os.path.splitext(fpath.lower())[1]
            ctype = "image/png" if ext == ".png" else ("image/webp" if ext == ".webp" else "image/jpeg")
            self._send_file(fpath, ctype)
            return

        if path.startswith("/viewpoints/"):
            fname = os.path.basename(urllib.parse.unquote(path))
            fpath = os.path.join(VIEWPOINTS_DIR, fname)
            ext = os.path.splitext(fname.lower())[1]
            ctype = "image/webp" if ext == ".webp" else ("image/png" if ext == ".png" else "image/jpeg")
            self._send_file(fpath, ctype)
            return

        self.send_error(404, "Not found")

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length) if length > 0 else b"{}"

        if parsed.path == "/api/upload-viewpoint":
            try:
                payload = json.loads(body.decode("utf-8"))
                result = process_viewpoint_upload(payload)
                self._send_json(200, result)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if parsed.path == "/api/delete-viewpoint":
            try:
                payload = json.loads(body.decode("utf-8"))
                src = payload.get("src") or ""
                if src.startswith("/viewpoints/"):
                    fpath = os.path.join(VIEWPOINTS_DIR, os.path.basename(src))
                    if os.path.isfile(fpath):
                        os.remove(fpath)
                self._send_json(200, {"ok": True})
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if parsed.path == "/api/save":
            try:
                payload = json.loads(body.decode("utf-8"))
                if isinstance(payload, dict) and isinstance(payload.get("buildings"), list):
                    save_buildings_json(payload["buildings"])
                    if isinstance(payload.get("campusViewpoints"), list):
                        save_campus_viewpoints(payload["campusViewpoints"])
                elif isinstance(payload, list) and len(payload) > 0:
                    save_buildings_json(payload)
                else:
                    self._send_json(400, {"error": "Payload non valido."})
                    return
                self._send_json(200, {"ok": True, "message": "Salvato in data/msa_buildings.json e campus_viewpoints.json"})
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return

        if parsed.path == "/api/publish":
            try:
                if length > 2:
                    payload = json.loads(body.decode("utf-8"))
                    if isinstance(payload, dict) and isinstance(payload.get("buildings"), list):
                        save_buildings_json(payload["buildings"])
                        if isinstance(payload.get("campusViewpoints"), list):
                            save_campus_viewpoints(payload["campusViewpoints"])
                    elif isinstance(payload, list) and len(payload) > 0:
                        save_buildings_json(payload)
                ok, logs = publish_to_github()
                if ok:
                    self._send_json(
                        200,
                        {
                            "ok": True,
                            "message": "Salvato, squashato in 1 commit (Gemini-4-Neon) e pubblicato su GitHub Pages!",
                            "logs": logs,
                        },
                    )
                else:
                    self._send_json(500, {"ok": False, "error": "Errore durante il push su GitHub", "logs": logs})
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        self.send_error(404, "Not found")


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def main() -> None:
    no_browser = "--no-browser" in sys.argv
    url = f"http://127.0.0.1:{PORT}"
    print("=" * 56)
    print(f"  AulaSeek Map Editor locale avviato su: {url}")
    print(f"  File dati: {BUILDINGS_JSON}")
    print("  Chiudi questa finestra per arrestare l'editor.")
    print("=" * 56)

    if not no_browser:
        threading.Timer(0.7, lambda: webbrowser.open(url)).start()

    with ReusableTCPServer(("127.0.0.1", PORT), EditorHandler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nEditor arrestato.")


if __name__ == "__main__":
    main()
