"""Wires the storage and the domain services together."""
from __future__ import annotations

from datetime import date

from .actions import ActionService
from .config import Settings
from .db import Store
from .email_service import EmailService, ImapSmtpProvider, MockEmailProvider
from .money import MoneyService
from .tasks import TaskService


class Services:
    def __init__(self, settings: Settings, today=date.today, email_provider=None):
        self.settings = settings
        self.today = today
        self.store = Store(settings.db_path)
        self.tasks = TaskService(self.store, today=today)
        self.money = MoneyService(self.store, currency=settings.currency, today=today)
        if email_provider is None:
            email_provider = (ImapSmtpProvider(settings) if settings.email_provider == "imap"
                              else MockEmailProvider(self.store))
        self.email = EmailService(self.store, email_provider)
        self.actions = ActionService(self)
