"""Local development entry point. Only Meta's two public paths are exposed."""
from starlette.responses import Response
from .api import app as backend
from providers.meta_instagram import CALLBACK, WEBHOOK


async def app(scope, receive, send):
    if scope["type"] == "lifespan":
        return await backend(scope, receive, send)
    if scope["type"] != "http":
        return await send({"type":"websocket.close","code":1008})
    if (scope["method"],scope["path"]) not in {
        ("GET",CALLBACK), ("GET",WEBHOOK), ("POST",WEBHOOK)
    }:
        return await Response(status_code=404)(scope,receive,send)
    return await backend(scope,receive,send)

