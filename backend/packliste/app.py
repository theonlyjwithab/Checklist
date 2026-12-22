"""Backend der Packliste. Alle Endpunkte verlangen eine Sitzung, außer denen im Router „public“."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from . import api_admin, api_auth, api_catalog, api_lists, auth, db, events


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    db.init()
    yield


app = FastAPI(title="Packliste", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def protect(request: Request, call_next):
    if request.method not in ("GET", "HEAD") and request.headers.get(auth.CSRF_HEADER) != auth.CSRF_VALUE:
        return JSONResponse({"detail": "Anfrage abgelehnt."}, 403)
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.exception_handler(RequestValidationError)
async def invalid(_: Request, __: RequestValidationError) -> JSONResponse:
    # Ohne Einzelheiten, denn sie enthielten die Eingabe und damit auch Passwörter.
    return JSONResponse({"detail": "Bitte prüfe deine Eingaben."}, 422)


public = APIRouter(prefix="/api")
public.include_router(api_auth.public)


@public.get("/health")
def health() -> dict:
    return {"ok": True}


private = APIRouter(prefix="/api", dependencies=[Depends(auth.current_user)])
for module in (api_auth, api_admin, api_catalog, api_lists, events):
    private.include_router(module.router)

app.include_router(public)
app.include_router(private)
