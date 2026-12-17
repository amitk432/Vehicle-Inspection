"""API process: `uvicorn app.main:app`. No ML runs here."""

import logging
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .api import auth, cars, intake, settings, system
from .db.session import migrate

log = logging.getLogger("api")


@asynccontextmanager
async def lifespan(_):
    migrate()
    yield


app = FastAPI(title="Vehicle Inspection AI", version="2.0.0", lifespan=lifespan)
for r in (auth.router, intake.router, cars.router, settings.router, system.router):
    app.include_router(r)


@app.middleware("http")
async def headers(request: Request, call_next):
    rid = uuid4().hex[:12]
    try:
        resp = await call_next(request)
    except Exception:  # never leak stack traces to clients
        log.exception("unhandled error rid=%s %s %s", rid, request.method, request.url.path)
        resp = JSONResponse({"detail": "Unexpected server error.", "request_id": rid}, status_code=500)
    resp.headers["X-Request-ID"] = rid
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "same-origin"
    return resp


@app.exception_handler(RequestValidationError)
async def validation(_, exc: RequestValidationError):
    errs = [{"field": ".".join(str(p) for p in e["loc"][1:]), "message": e["msg"]} for e in exc.errors()]
    return JSONResponse({"detail": "Invalid input.", "errors": errs}, status_code=422)


@app.exception_handler(HTTPException)
async def http_error(_, exc: HTTPException):
    return JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=exc.headers)


@app.get("/api/health")
def health():
    return {"ok": True}
