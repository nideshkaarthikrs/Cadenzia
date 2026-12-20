import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException

from app import models as m
from app.api.v1 import router
from app.core import ApiError
from app.db import engine, settings
from app.services.csv_io import MAX_CSV_BYTES

log = logging.getLogger(__name__)
MAX_REQUEST_BYTES = MAX_CSV_BYTES + 65536


class RequestSafety:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/v1/"):
            await self.app(scope, receive, send)
            return

        async def protected_send(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Cache-Control"] = "no-store"
                headers["X-Content-Type-Options"] = "nosniff"
            await send(message)

        size = 0

        async def limited_receive():
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if size > MAX_REQUEST_BYTES:
                raise HTTPException(413, "Request body is too large")
            return message

        declared = Headers(scope=scope).get("content-length")
        if declared is not None and declared.isascii() and declared.isdecimal() and (
            len(declared) > len(str(MAX_REQUEST_BYTES)) or int(declared) > MAX_REQUEST_BYTES
        ):
            response = JSONResponse(status_code=413, content={
                "error": {"code": "FILE_TOO_LARGE", "message": "Request body is too large", "details": {}},
            })
            await response(scope, receive, protected_send)
            return
        await self.app(scope, limited_receive, protected_send)

app = FastAPI(title=settings().app_name)
app.add_middleware(RequestSafety)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list({"http://localhost:3000", settings().frontend_origin.rstrip("/")}),
    allow_methods=["GET", "POST", "PUT", "OPTIONS"],
    allow_headers=["Content-Type", "X-Org-Id", "X-User-Id", "X-Demo-Key", "X-Idempotency-Key"],
)
app.include_router(router, prefix="/api/v1")


@app.exception_handler(ApiError)
async def api_error(request: Request, exc: ApiError):
    return JSONResponse(status_code=exc.status, content={
        "error": {"code": exc.code, "message": exc.message, "details": {}},
    })


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={
        "error": {"code": "VALIDATION_ERROR", "message": "Invalid request",
                  "details": {"fields": [list(error["loc"]) for error in exc.errors()]}},
    })


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException):
    code = "FILE_TOO_LARGE" if exc.status_code == 413 else "HTTP_ERROR"
    return JSONResponse(status_code=exc.status_code, headers=exc.headers, content={
        "error": {"code": code, "message": str(exc.detail), "details": {}},
    })


@app.exception_handler(SQLAlchemyError)
async def database_error(request: Request, exc: SQLAlchemyError):
    log.error("Database request failed (%s)", type(exc).__name__)
    return JSONResponse(status_code=500, content={
        "error": {"code": "DATABASE_ERROR", "message": "The database operation could not be completed", "details": {}},
    })


@app.get("/api/v1/health")
async def health():
    try:
        async with engine().connect() as connection:
            await connection.execute(select(m.orgs.c.id).limit(1))
            await connection.execute(select(m.rate_limits.c.scope).limit(1))
    except (SQLAlchemyError, OSError, TimeoutError):
        return JSONResponse(status_code=503, content={"ok": False, "db": False})
    return {"ok": True, "db": True}
