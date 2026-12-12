"""FastAPI app: JSON API + the single-page UI."""
from __future__ import annotations

import hmac
import logging
import secrets
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .agent import build_agent
from .config import Settings
from .services import Services
from .skills import briefing
from .validation import ValidationError

STATIC = Path(__file__).parent / "static"
CLIENT_HEADER = "X-Assistant-Client"
MAX_CSV_BYTES = 2 * 1024 * 1024

log = logging.getLogger("assistant")


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: str = Field(default="default", max_length=64, pattern=r"^[A-Za-z0-9_\-]+$")


class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    due_date: str | None = Field(default=None, max_length=20)
    priority: str | None = Field(default=None, max_length=10)
    notes: str = Field(default="", max_length=2000)


class ExpenseIn(BaseModel):
    amount: float = Field(gt=0)
    merchant: str = Field(default="", max_length=120)
    category: str | None = Field(default=None, max_length=40)
    date: str | None = Field(default=None, max_length=20)
    note: str = Field(default="", max_length=500)


class BudgetIn(BaseModel):
    category: str = Field(max_length=40)
    monthly_limit: float = Field(gt=0)


class SkillToggleIn(BaseModel):
    enabled: bool


class ReminderIn(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    when: str = Field(min_length=1, max_length=60)


class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


def create_app(settings: Settings | None = None, services: Services | None = None,
               agent=None) -> FastAPI:
    settings = settings or Settings.from_env()
    services = services or Services(settings)
    agent = agent or build_agent(services)

    app = FastAPI(title="Personal Assistant", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.services, app.state.agent = services, agent

    # Only answer to localhost names: blocks DNS-rebinding attacks from web pages.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=list(settings.allowed_hosts))

    @app.middleware("http")
    async def guard(request: Request, call_next):
        path = request.url.path
        if path.startswith("/api/"):
            # CSRF guard: a custom header cannot be sent cross-site without a CORS
            # preflight, and this server allows no cross-origin requests.
            if request.method not in ("GET", "HEAD") and request.headers.get(CLIENT_HEADER) != "1":
                return JSONResponse({"detail": "missing client header"}, status_code=403)
            if settings.access_token:
                sent = request.headers.get("Authorization", "").removeprefix("Bearer ")
                if not hmac.compare_digest(sent.encode(), settings.access_token.encode()):
                    return JSONResponse({"detail": "access token required"}, status_code=401)
        response = await call_next(request)
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; "
            "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        if path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(ValidationError)
    async def on_validation(_: Request, exc: ValidationError):
        return JSONResponse({"detail": str(exc)}, status_code=400)

    # ----- UI
    app.mount("/static", StaticFiles(directory=STATIC), name="static")

    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(STATIC / "index.html")

    # ----- status + chat
    def require_skill(name: str) -> None:
        if not services.skills.enabled(name):
            raise HTTPException(409, f"The {name} skill is switched off.")

    @app.get("/api/status")
    def status():
        saver = getattr(agent, "saver", None)
        return {"mode": agent.mode, "model": getattr(agent, "model", None),
                "provider": getattr(agent, "provider", None),
                "assistant_name": getattr(agent, "label", None),
                "small_model": (saver.small_model or None) if saver else None,
                "token_saver": bool(saver and saver.enabled),
                "email_provider": services.email.provider.name, "currency": settings.currency,
                "calendar_provider": services.calendar.provider.name,
                "timezone": str(services.tz),
                "token_required": bool(settings.access_token),
                "today": services.today().isoformat()}

    @app.post("/api/chat")
    def chat(body: ChatIn):
        return agent.chat(body.conversation_id, body.message)

    @app.get("/api/usage")
    def usage(conversation_id: str | None = None):
        meter = getattr(agent, "meter", None)
        if meter is None:  # offline mode: nothing is sent to Claude
            return {"mode": agent.mode, "total": None}
        return {"mode": agent.mode, **meter.snapshot(conversation_id)}

    # ----- skills
    @app.get("/api/skills")
    def skills():
        return services.skills.list()

    @app.post("/api/skills/{name}")
    def toggle_skill(name: str, body: SkillToggleIn):
        return services.skills.set(name, body.enabled)

    @app.get("/api/briefing")
    def get_briefing():
        require_skill("briefing")
        b = briefing.build(services)
        return {**b, "text": briefing.render(b)}

    @app.get("/api/reminders")
    def reminders(status: str = "pending"):
        require_skill("reminders")
        return services.reminders.list(status)

    @app.post("/api/reminders")
    def add_reminder(body: ReminderIn):
        require_skill("reminders")
        return services.reminders.add(body.text, body.when)

    @app.post("/api/reminders/due")
    def due_reminders():
        # POST, not GET: it marks the returned reminders as fired.
        if not services.skills.enabled("reminders"):
            return []
        return services.reminders.due()

    @app.post("/api/reminders/{reminder_id}/cancel")
    def cancel_reminder(reminder_id: int):
        require_skill("reminders")
        return services.reminders.cancel(reminder_id)

    @app.get("/api/notes")
    def notes(q: str | None = None):
        require_skill("memory")
        return services.notes.search(q) if q else services.notes.list(50)

    @app.post("/api/notes")
    def add_note(body: NoteIn):
        require_skill("memory")
        return services.notes.add(body.text)

    @app.post("/api/notes/{note_id}/delete")
    def delete_note(note_id: int):
        require_skill("memory")
        return services.actions.propose("delete_note", {"note_id": note_id})

    @app.post("/api/chat/reset")
    def reset(body: dict | None = None):
        cid = str((body or {}).get("conversation_id", "default"))[:64]
        agent.reset(cid)
        return {"ok": True}

    # ----- tasks
    @app.get("/api/tasks")
    def list_tasks(status: str = "open"):
        return services.tasks.list(status=status)

    @app.get("/api/tasks/today")
    def today_tasks():
        return services.tasks.today_view()

    @app.post("/api/tasks")
    def add_task(body: TaskIn):
        return services.tasks.add(body.title, body.due_date, body.priority, body.notes)

    @app.post("/api/tasks/{task_id}/complete")
    def complete_task(task_id: int):
        return services.tasks.complete(task_id)

    @app.post("/api/tasks/{task_id}/delete")
    def delete_task(task_id: int):
        # Even from the UI, deleting goes through the confirmation queue.
        return services.actions.propose("delete_task", {"task_id": task_id})

    # ----- email
    @app.get("/api/inbox")
    def inbox(limit: int = 20):
        try:
            return {"provider": services.email.provider.name,
                    "messages": services.email.inbox(limit=max(1, min(limit, 50)))}
        except (OSError, RuntimeError) as e:  # mailbox unreachable / login failed
            log.warning("inbox fetch failed: %s", type(e).__name__)
            raise HTTPException(502, "Could not read the mailbox. Check the email settings.")

    @app.get("/api/drafts")
    def drafts():
        return services.email.drafts()

    @app.post("/api/drafts/{draft_id}/send")
    def request_send(draft_id: int):
        return services.actions.propose("send_email", {"draft_id": draft_id})

    # ----- calendar
    @app.get("/api/agenda")
    def agenda(days: int = 7):
        try:
            return {"provider": services.calendar.provider.name,
                    "events": services.calendar.agenda(max(1, min(days, 31)))}
        except ValidationError:
            raise
        except Exception as e:  # Google unreachable, not authorised, token revoked
            log.warning("agenda fetch failed: %s", type(e).__name__)
            detail = str(e) if isinstance(e, RuntimeError) else "Could not read the calendar."
            raise HTTPException(502, detail)

    @app.get("/api/free")
    def free(date: str | None = None, minutes: int = 30):
        return services.calendar.free_slots(date, minutes)

    @app.post("/api/events/{event_id}/delete")
    def delete_event(event_id: str):
        ev = services.calendar.get(event_id)
        return services.actions.propose("delete_event", {"event_id": ev["id"]})

    # ----- money
    @app.get("/api/spending")
    def spending(month: str | None = None):
        return services.money.summary(month)

    @app.get("/api/expenses")
    def expenses(month: str | None = None, category: str | None = None):
        return services.money.list(month, category)

    @app.post("/api/expenses")
    def add_expense(body: ExpenseIn):
        return services.money.log_expense(body.amount, body.merchant, body.category,
                                          body.date, body.note)

    @app.post("/api/expenses/import")
    async def import_csv(file: UploadFile = File(...)):
        data = await file.read(MAX_CSV_BYTES + 1)
        if len(data) > MAX_CSV_BYTES:
            raise ValidationError("CSV file is too large (max 2 MB)")
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ValidationError("CSV must be UTF-8 text")
        return services.money.import_csv(text)

    @app.post("/api/budgets")
    def set_budget(body: BudgetIn):
        return services.money.set_budget(body.category, body.monthly_limit)

    @app.post("/api/expenses/{expense_id}/delete")
    def delete_expense(expense_id: int):
        return services.actions.propose("delete_expense", {"expense_id": expense_id})

    # ----- confirmation queue (the ONLY way sensitive actions run)
    @app.get("/api/actions")
    def pending_actions():
        return services.actions.pending()

    @app.post("/api/actions/{action_id}/confirm")
    def confirm(action_id: int):
        return services.actions.confirm(action_id)

    @app.post("/api/actions/{action_id}/cancel")
    def cancel(action_id: int):
        return services.actions.cancel(action_id)

    return app


def generate_token() -> str:
    return secrets.token_urlsafe(24)
