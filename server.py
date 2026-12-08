"""
AMB · 01 — Fast Zero-Dependency Local Server
Transparent Brotli/Gzip compression with in-memory cache, proper MIME types,
and immutable caching headers for static assets.
"""
import gzip
import http.server
import mimetypes
import os
import socketserver
import sys

try:
    import brotli
    HAS_BROTLI = True
except ImportError:
    HAS_BROTLI = False

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4173
ROOT = os.path.dirname(os.path.abspath(__file__))

COMPRESSIBLE = {
    ".html", ".js", ".mjs", ".css", ".json", ".svg", ".glb", ".txt", ".xml",
}
IMMUTABLE_PREFIXES = ("/dist/", "/models/", "/assets/", "/vendor/")

mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("video/mp4", ".mp4")
mimetypes.add_type("application/javascript; charset=utf-8", ".js")
mimetypes.add_type("application/javascript; charset=utf-8", ".mjs")
mimetypes.add_type("text/css; charset=utf-8", ".css")
mimetypes.add_type("image/webp", ".webp")

_CACHE = {}


def get_compressed(filepath, encoding):
    mtime = os.path.getmtime(filepath)
    key = (filepath, encoding)
    cached = _CACHE.get(key)
    if cached and cached[0] == mtime:
        return cached[1]
    with open(filepath, "rb") as f:
        raw = f.read()
    if encoding == "br" and HAS_BROTLI:
        data = brotli.compress(raw, quality=6)
    elif encoding == "gzip":
        data = gzip.compress(raw, compresslevel=6)
    else:
        data = raw
    _CACHE[key] = (mtime, data)
    return data


class FastStaticHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        path = self.path.split("?", 1)[0]
        if path.startswith(IMMUTABLE_PREFIXES):
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        else:
            self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def do_GET(self):
        fs_path = self.translate_path(self.path)
        if os.path.isdir(fs_path):
            fs_path = os.path.join(fs_path, "index.html")
        if not os.path.isfile(fs_path):
            return super().do_GET()

        ext = os.path.splitext(fs_path)[1].lower()
        ae = self.headers.get("Accept-Encoding", "")
        encoding = None
        if ext in COMPRESSIBLE:
            if HAS_BROTLI and "br" in ae:
                encoding = "br"
            elif "gzip" in ae:
                encoding = "gzip"

        data = get_compressed(fs_path, encoding)
        ctype = self.guess_type(fs_path)
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if encoding:
            self.send_header("Content-Encoding", encoding)
            self.send_header("Vary", "Accept-Encoding")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format, *args):
        pass


class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    with ThreadedTCPServer(("", PORT), FastStaticHandler) as httpd:
        comp = "Brotli + Gzip" if HAS_BROTLI else "Gzip"
        print(f"AMB · 01 server running at http://localhost:{PORT} ({comp})")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
