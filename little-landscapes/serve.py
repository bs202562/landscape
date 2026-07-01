#!/usr/bin/env python3
"""Local static server with correct MIME types for ES modules (fixes Windows .js=text/plain)."""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js":   "text/javascript",
        ".mjs":  "text/javascript",
        ".css":  "text/css",
        ".json": "application/json",
        ".wasm": "application/wasm",
        ".svg":  "image/svg+xml",
        ".woff2":"font/woff2",
        ".woff": "font/woff",
    }
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f"Serving http://127.0.0.1:{port}/  (Ctrl+C to stop)")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
