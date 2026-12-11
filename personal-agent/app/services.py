"""Wires the storage and the domain services together."""
from __future__ import annotations

from datetime import date, datetime

from .actions import ActionService
from .calendar_service import (CalendarService, GoogleCalendarProvider, MockCalendarProvider,
                               resolve_timezone)
from .config import Settings
from .db import Store
from .email_service import EmailService, ImapSmtpProvider, MockEmailProvider
from .money import MoneyService
from .skills import SkillManager
from .skills.notes import NoteService
from .skills.reminders import ReminderService
from .tasks import TaskService


class Services:
    def __init__(self, settings: Settings, today=date.today, email_provider=None,
                 calendar_provider=None, now=None):
        self.settings = settings
        self.today = today
        self.store = Store(settings.db_path)
        self.tasks = TaskService(self.store, today=today)
        self.money = MoneyService(self.store, currency=settings.currency, today=today)
        if email_provider is None:
            email_provider = (ImapSmtpProvider(settings) if settings.email_provider == "imap"
                              else MockEmailProvider(self.store))
        self.email = EmailService(self.store, email_provider)
        self.tz = resolve_timezone(settings.timezone)
        if calendar_provider is None:
            calendar_provider = (GoogleCalendarProvider(settings) if settings.calendar_provider == "google"
                                 else MockCalendarProvider(self.store, self.tz, today))
        self.calendar = CalendarService(calendar_provider, self.tz, today=today, now=now)
        self.now = now or (lambda: datetime.now(self.tz))  # aware, in the user's zone
        self.skills = SkillManager(self.store, settings.disabled_skills)
        self.reminders = ReminderService(self.store, self.now)
        self.notes = NoteService(self.store)
        self.actions = ActionService(self)
