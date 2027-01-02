"""Tiny stock service. Usage: python3 app.py PORT"""
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))


def load():
    with open(os.path.join(HERE, "items.json")) as f:
        return {item["id"]: item for item in json.load(f)}


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        try:
            parts = self.path.strip("/").split("/")
            if parts == ["api", "items"]:
                return self.reply(200, sorted(load().values(), key=lambda i: i["id"]))
            if len(parts) == 3 and parts[:2] == ["api", "items"]:
                item = load()[parts[2]]
                item["value"] = item["price"] * item["qty"]
                return self.reply(200, item)
            self.reply(404, {"error": "not found"})
        except Exception:
            self.reply(500, {"error": "internal error"})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
