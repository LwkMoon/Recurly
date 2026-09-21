"""Application factory."""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import VERSION, Config, load_config
from .db import make_engine, make_session_factory
from .models import Base
from .routers import auth, insights, passport, settings, subscriptions
from .security import RateLimiter

_CSP = (
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
    "font-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; "
    "base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)


def friendly_error(err: dict) -> str:
    """One plain sentence for the first validation problem, instead of the library's wording."""
    parts = [str(p) for p in err.get("loc", ()) if p not in ("body", "query", "path") and not isinstance(p, int)]
    label = " ".join(parts).replace("_", " ").capitalize() if parts else "This"
    kind, ctx = err.get("type", ""), err.get("ctx") or {}
    if kind == "missing":
        return f"{label} is required."
    if kind == "string_too_short":
        n = ctx.get("min_length", 1)
        return f"{label} cannot be empty." if n == 1 else f"{label} needs at least {n} characters."
    if kind == "string_too_long":
        return f"{label} can be at most {ctx.get('max_length')} characters."
    if kind in {"greater_than_equal", "greater_than"}:
        return f"{label} must be {'at least' if kind.endswith('equal') else 'more than'} {ctx.get('ge', ctx.get('gt'))}."
    if kind in {"less_than_equal", "less_than"}:
        return f"{label} must be {'at most' if kind.endswith('equal') else 'less than'} {ctx.get('le', ctx.get('lt'))}."
    if kind.startswith("date") or kind == "date_type":
        return f"{label} must be a date, like 2026-09-21."
    if kind.startswith(("int_", "float_")):
        return f"{label} must be a number."
    if kind in {"literal_error", "enum"}:
        return f"{label} is not one of the allowed choices."
    message = err.get("msg", "Invalid request.").removeprefix("Value error, ")
    return f"{label}: {message}" if parts else message


def create_app(config: Config | None = None) -> FastAPI:
    cfg = config or load_config()
    app = FastAPI(
        title="Recurly",
        version=VERSION,
        docs_url="/api/docs" if cfg.api_docs else None,  # Swagger UI loads from a CDN, so it is opt-in
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    engine = make_engine(cfg.database_url)
    Base.metadata.create_all(engine)
    app.state.config = cfg
    app.state.engine = engine
    app.state.session_factory = make_session_factory(engine)
    app.state.login_limit = RateLimiter(max_hits=10, window_seconds=300)
    app.state.register_limit = RateLimiter(max_hits=10, window_seconds=3600)

    @app.middleware("http")
    async def guard(request: Request, call_next):
        # Every write is JSON. A cross-site form post cannot send that, which is the CSRF guard.
        if request.method in {"POST", "PUT", "PATCH"}:
            ctype = request.headers.get("content-type", "")
            if ctype and not ctype.startswith("application/json"):
                return JSONResponse({"detail": "Requests must be application/json."}, status_code=415)
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "same-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        if not request.url.path.startswith("/api/docs"):
            response.headers.setdefault("Content-Security-Policy", _CSP)
        if request.url.path.startswith("/api/") and request.method == "GET":
            response.headers.setdefault("Cache-Control", "no-store")
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError):
        errors = exc.errors()
        return JSONResponse({"detail": friendly_error(errors[0]) if errors else "Invalid request."}, status_code=422)

    @app.get("/api/health")
    def health() -> dict:
        return {"ok": True, "version": VERSION}

    for module in (auth, subscriptions, insights, passport, settings):
        app.include_router(module.router)

    static = cfg.static_dir
    if static and static.is_dir():
        root = Path(static).resolve()
        if (root / "assets").is_dir():
            app.mount("/assets", StaticFiles(directory=root / "assets"), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str):
            if full_path.startswith("api/"):
                raise HTTPException(404, "Not found.")
            candidate = (root / full_path).resolve()
            if full_path and candidate.is_file() and root in candidate.parents:
                return FileResponse(candidate)
            return FileResponse(root / "index.html")

    return app

