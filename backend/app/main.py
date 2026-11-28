"""Application factory."""

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .api.routes import router
from .infra.clock import Clock
from .infra.config import Settings, load_languages, load_settings
from .infra.db import Database
from .services import scheduler, seed
from .services.errors import ServiceError

log = logging.getLogger("dawaibol")


def error(status: int, code: str, message: str, details: list | None = None) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": code, "message": message, "details": details or []}}, status)


async def _run_scheduler(app: FastAPI) -> None:
    def tick() -> None:
        with app.state.database.transaction() as db:
            scheduler.tick(db, app.state.settings, app.state.clock.now())

    while True:
        try:
            await asyncio.to_thread(tick)
        except Exception:  # keep the loop alive, but say what failed
            log.exception("Scheduler tick failed")
        await asyncio.sleep(1)


def create_app(settings: Settings | None = None, clock: Clock | None = None) -> FastAPI:
    settings = settings or load_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        load_languages()  # a broken keyword file must stop startup
        app.state.database = Database(settings.database_path)
        with app.state.database.transaction() as db:
            seed.seed_if_empty(db, app.state.clock.now())
        task = asyncio.create_task(_run_scheduler(app)) if settings.scheduler_enabled else None
        yield
        if task:
            task.cancel()

    app = FastAPI(title="Dawai Bol", lifespan=lifespan, docs_url="/api/docs",
                  openapi_url="/api/openapi.json", redoc_url=None)
    app.state.settings = settings
    app.state.clock = clock or Clock()
    app.include_router(router)

    @app.exception_handler(ServiceError)
    def service_error(_: Request, exc: ServiceError) -> JSONResponse:
        return error(exc.status, exc.code, exc.message)

    @app.exception_handler(RequestValidationError)
    def invalid(_: Request, exc: RequestValidationError) -> JSONResponse:
        details = [{"field": ".".join(map(str, e["loc"][1:])), "message": e["msg"]}
                   for e in exc.errors()]
        return error(422, "invalid_request", "The request was not valid", details)

    return app


app = create_app()
