"""Run the app:  python -m app            (serves http://127.0.0.1:8000)
               python -m app --demo     (adds sample tasks, expenses and budgets first)
               python -m app --new-token (prints a random APP_ACCESS_TOKEN value)
               python -m app --google-login (one-time Google Calendar authorisation)
"""
from __future__ import annotations

import argparse
import ipaddress
import logging
import sys

import uvicorn

from .config import Settings
from .main import create_app, generate_token
from .services import Services


def seed_demo(services: Services) -> None:
    t, m = services.tasks, services.money
    if t.list(status="all") or services.store.query_one("SELECT id FROM expenses LIMIT 1"):
        print("Demo data skipped: the database already has tasks or expenses.")
        return
    t.add("Review quarterly report draft", "tomorrow", "high")
    t.add("Pay electricity bill", "today", "medium")
    t.add("Book dentist follow-up", None, "low")
    t.add("Reset work password", "today", "high")
    for amount, merchant, day in [(64.30, "Trader Joe's", "today"), (12.75, "Chipotle", "today"),
                                  (45.00, "Shell gas", "yesterday"), (15.99, "Netflix", "yesterday"),
                                  (38.20, "Sushi restaurant", "yesterday")]:
        m.log_expense(amount, merchant, spent_on=day)
    m.set_budget("Dining", 60)
    m.set_budget("Groceries", 400)
    print("Demo data added.")


def main(argv=None) -> None:
    p = argparse.ArgumentParser(prog="python -m app")
    p.add_argument("--demo", action="store_true", help="add sample tasks/expenses/budgets")
    p.add_argument("--new-token", action="store_true", help="print a random access token and exit")
    p.add_argument("--google-login", action="store_true",
                   help="authorise Google Calendar in your browser (one time), then exit")
    args = p.parse_args(argv)
    if args.new_token:
        print(generate_token())
        return
    if args.google_login:
        from .calendar_service import google_login
        s = Settings.from_env()
        try:
            google_login(s.google_client_secrets_file, s.google_token_file)
        except RuntimeError as e:
            sys.exit(str(e))
        print(f"Google Calendar authorised. Token saved to {s.google_token_file} (owner-only).\n"
              "Set CALENDAR_PROVIDER=google in .env and start the app.")
        return
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = Settings.from_env()
    try:
        loopback = ipaddress.ip_address(settings.host).is_loopback
    except ValueError:
        loopback = settings.host == "localhost"
    if not loopback:
        print(f"WARNING: APP_HOST={settings.host} exposes your data to the network.", file=sys.stderr)
        if not settings.access_token:
            sys.exit("Refusing to start: set APP_ACCESS_TOKEN when binding to a non-loopback address.")
        settings.allowed_hosts = ("*",)
    services = Services(settings)
    if args.demo:
        seed_demo(services)
    app = create_app(settings, services)
    print(f"Assistant running at http://{settings.host}:{settings.port}  (mode: {app.state.agent.mode})")
    uvicorn.run(app, host=settings.host, port=settings.port, log_level="warning")


if __name__ == "__main__":
    main()
