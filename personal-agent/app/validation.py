"""Input validation shared by the API, the tools and the offline agent.

Everything arriving from the browser, from Claude's tool calls or from an
email is treated as untrusted and checked here before it touches storage.
"""
from __future__ import annotations

import re
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-']+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")
MAX_AMOUNT_CENTS = 10_000_000_00  # $10M: anything bigger is almost surely a typo


class ValidationError(ValueError):
    """Raised for bad input. The message is safe to show to the user."""


def clean_text(value, field: str, max_len: int, required: bool = False) -> str:
    if value is None:
        value = ""
    if not isinstance(value, str):
        value = str(value)
    # Drop control characters except newline and tab.
    value = "".join(ch for ch in value if ch in "\n\t" or ord(ch) >= 32).strip()
    if required and not value:
        raise ValidationError(f"{field} is required")
    if len(value) > max_len:
        raise ValidationError(f"{field} is too long (max {max_len} characters)")
    return value


def clean_header(value, field: str, max_len: int = 300) -> str:
    """Single-line value for an email header: no CR/LF (header injection)."""
    value = clean_text(value, field, max_len, required=True)
    if "\n" in value or "\r" in value:
        raise ValidationError(f"{field} must be a single line")
    return value


def clean_email(value) -> str:
    value = clean_header(value, "email address", 254)
    if not EMAIL_RE.match(value):
        raise ValidationError(f"'{value}' is not a valid email address")
    return value


def parse_date(value, today: date) -> str:
    """Accept YYYY-MM-DD, 'today', 'tomorrow' or 'yesterday'. Returns ISO date."""
    if isinstance(value, date):
        return value.isoformat()
    text = str(value or "").strip().lower()
    if text in ("", "today"):
        return today.isoformat()
    if text == "tomorrow":
        return (today + timedelta(days=1)).isoformat()
    if text == "yesterday":
        return (today - timedelta(days=1)).isoformat()
    try:
        return date.fromisoformat(text).isoformat()
    except ValueError:
        raise ValidationError(f"date '{value}' must be YYYY-MM-DD, today, tomorrow or yesterday")


def parse_month(value, today: date) -> str:
    text = str(value or "").strip()
    if not text:
        return today.strftime("%Y-%m")
    if re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", text):
        return text
    raise ValidationError("month must look like YYYY-MM")


def to_cents(amount) -> int:
    """Convert a money amount ("12.5", 12.5, "$1,200.00") to integer cents."""
    text = str(amount).strip().replace(",", "").replace("$", "").replace("€", "").replace("£", "")
    try:
        cents = int((Decimal(text) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    except (InvalidOperation, ValueError):
        raise ValidationError(f"'{amount}' is not a valid amount")
    return cents


def positive_cents(amount) -> int:
    cents = to_cents(amount)
    if cents <= 0:
        raise ValidationError("amount must be greater than zero")
    if cents > MAX_AMOUNT_CENTS:
        raise ValidationError("amount is unrealistically large; please check it")
    return cents


def fmt_money(cents: int, currency: str = "USD") -> str:
    symbol = {"USD": "$", "EUR": "€", "GBP": "£", "CAD": "$", "AUD": "$"}.get(currency, "")
    sign = "-" if cents < 0 else ""
    cents = abs(cents)
    text = f"{cents // 100:,}.{cents % 100:02d}"
    return f"{sign}{symbol}{text}" if symbol else f"{sign}{text} {currency}"
