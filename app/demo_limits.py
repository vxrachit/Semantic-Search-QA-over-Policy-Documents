from asyncio import timeout
from collections import Counter
from ipaddress import ip_address
from math import ceil
from time import monotonic

from starlette.datastructures import Headers
from starlette.responses import JSONResponse

from . import config

WINDOW_SECONDS = 60
# Per-client requests, total requests, concurrent requests, and request body bytes.
LIMITS = {
    "/ingest": (3, 6, 1, config.MAX_UPLOAD_BYTES + 64 * 1024),
    "/query": (15, 40, 2, 64 * 1024),
}


def client_key(scope, headers):
    if config.TRUST_RENDER_CLIENT_IP and (forwarded := headers.get("cf-connecting-ip")):
        try:
            return str(ip_address(forwarded))
        except ValueError:
            pass
    return (scope.get("client") or ("unknown", 0))[0]


class DemoLimits:
    def __init__(self, app):
        self.app = app
        self.reset_at = 0
        self.client_counts = Counter()
        self.total_counts = Counter()
        self.active = Counter()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] != "POST" or scope["path"] not in LIMITS:
            await self.app(scope, receive, send)
            return

        path = scope["path"]
        client_limit, total_limit, concurrent_limit, body_limit = LIMITS[path]
        headers = Headers(scope=scope)
        now = monotonic()
        if now >= self.reset_at:
            self.client_counts.clear()
            self.total_counts.clear()
            self.reset_at = now + WINDOW_SECONDS

        key = (path, client_key(scope, headers))
        if self.total_counts[path] >= total_limit or self.client_counts[key] >= client_limit:
            await self.reject(scope, receive, send, 429, "Rate limit reached. Please try again shortly.",
                              retry_after=ceil(self.reset_at - now))
            return
        self.client_counts[key] += 1
        self.total_counts[path] += 1

        length = headers.get("content-length", "")
        if length.isascii() and length.isdecimal() and (len(length) > 10 or int(length) > body_limit):
            await self.reject(scope, receive, send, 413, "The request exceeds the demo upload limit.")
            return
        if self.active[path] >= concurrent_limit:
            await self.reject(scope, receive, send, 429, "The demo is busy. Please try again shortly.", retry_after=5)
            return

        self.active[path] += 1
        try:
            body = bytearray()
            # Bound both fixed-length and chunked bodies before Starlette creates upload files.
            try:
                async with timeout(25):
                    while True:
                        message = await receive()
                        if message["type"] == "http.disconnect":
                            return
                        if len(body) + len(message.get("body", b"")) > body_limit:
                            await self.reject(scope, receive, send, 413, "The request exceeds the demo upload limit.")
                            return
                        body.extend(message.get("body", b""))
                        if not message.get("more_body", False):
                            break
            except TimeoutError:
                await self.reject(scope, receive, send, 408, "The request body took too long to arrive.")
                return

            async def replay():
                nonlocal body
                if body is None:
                    return await receive()
                message = {"type": "http.request", "body": bytes(body), "more_body": False}
                body = None
                return message

            await self.app(scope, replay, send)
        finally:
            self.active[path] -= 1

    @staticmethod
    async def reject(scope, receive, send, status, detail, retry_after=None):
        headers = {"Retry-After": str(retry_after)} if retry_after is not None else None
        await JSONResponse({"detail": detail}, status_code=status, headers=headers)(scope, receive, send)
