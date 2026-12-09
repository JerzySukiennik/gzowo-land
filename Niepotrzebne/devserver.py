# Gzowo Land: local dev server with caching off; POST /__shot saves a debug frame to Niepotrzebne/shots.
import base64, functools, http.server, os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "Niepotrzebne", "shots")


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        if self.path.split("?")[0] != "/__shot":
            self.send_error(404)
            return
        body = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode()
        os.makedirs(SHOTS, exist_ok=True)
        name = (self.path.split("name=")[1] if "name=" in self.path else str(int(time.time()))) + ".jpg"
        with open(os.path.join(SHOTS, os.path.basename(name)), "wb") as f:
            f.write(base64.b64decode(body.split(",", 1)[1]))
        self.send_response(204)
        self.end_headers()

    def log_message(self, *a):
        pass


Handler.extensions_map.update({".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml"})
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8742
http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=ROOT)).serve_forever()
