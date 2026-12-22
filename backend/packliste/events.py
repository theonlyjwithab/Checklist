"""Meldet offenen Apps sofort, dass sich an ihren Listen etwas geändert hat."""

import asyncio
from collections.abc import AsyncIterator, Iterable

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse

from .auth import COOKIE, CurrentUser, session_user

HEARTBEAT_SECONDS = 20
router = APIRouter()
_open: dict[int, set[tuple[asyncio.AbstractEventLoop, asyncio.Event]]] = {}


def publish(user_ids: Iterable[int]) -> None:
    """Aus jedem Thread aufrufbar, immer erst nach dem Speichern."""
    for user_id in user_ids:
        for loop, event in list(_open.get(user_id, ())):
            loop.call_soon_threadsafe(event.set)


@router.get("/events")
async def events(request: Request, me: CurrentUser) -> StreamingResponse:
    async def stream() -> AsyncIterator[str]:
        entry = (asyncio.get_running_loop(), asyncio.Event())
        _open.setdefault(me.id, set()).add(entry)
        try:
            yield "retry: 3000\n\n"
            while True:
                try:
                    await asyncio.wait_for(entry[1].wait(), HEARTBEAT_SECONDS)
                    message = "data: lists\n\n"
                except TimeoutError:
                    message = ": noch da\n\n"
                entry[1].clear()
                # Abgemeldet oder gesperrt: Verbindung schließen.
                if not await run_in_threadpool(session_user, request.cookies.get(COOKIE)):
                    return
                yield message
        finally:
            _open[me.id].discard(entry)
            if not _open[me.id]:
                del _open[me.id]

    return StreamingResponse(stream(), media_type="text/event-stream")
