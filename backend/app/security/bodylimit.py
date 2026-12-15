"""Request body ceilings for the anonymous routes (platform hardening).

The edge accepts up to CADDY_MAX_REQUEST_BODY (100 MB by default, for project imports). Without a
ceiling here, any anonymous caller could make the backend buffer and JSON-parse that much on the
sign-in or share-link routes before validation even runs. Authenticated upload routes keep the
edge limit and their own per-route checks.
"""
import json

#: (path prefix, max bytes). The first matching prefix wins.
LIMITS: tuple[tuple[str, int], ...] = (
    ("/api/auth/", 16 * 1024),
    ("/api/shared/", 64 * 1024),
    ("/api/widgets/", 64 * 1024),
)


def limit_for(path: str) -> int | None:
    for prefix, limit in LIMITS:
        if path.startswith(prefix):
            return limit
    return None


class BodyLimitMiddleware:
    """Pure ASGI: refuses a declared oversize body with 413, and cuts an undeclared (chunked) one
    off at the ceiling by reporting the client as disconnected."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        limit = limit_for(scope.get("path") or "")
        if limit is None:
            return await self.app(scope, receive, send)
        for name, value in scope.get("headers") or []:
            if name == b"content-length":
                try:
                    declared = int(value)
                except ValueError:
                    declared = limit + 1
                if declared > limit:
                    return await _too_large(send)
        seen = 0

        async def limited_receive():
            nonlocal seen
            message = await receive()
            if message["type"] == "http.request":
                seen += len(message.get("body") or b"")
                if seen > limit:
                    return {"type": "http.disconnect"}
            return message

        return await self.app(scope, limited_receive, send)


async def _too_large(send) -> None:
    body = json.dumps({"code": "payload_too_large",
                       "message": "Request body too large"}).encode()
    await send({"type": "http.response.start", "status": 413,
                "headers": [(b"content-type", b"application/json"),
                            (b"content-length", str(len(body)).encode()),
                            (b"cache-control", b"no-store")]})
    await send({"type": "http.response.body", "body": body})
