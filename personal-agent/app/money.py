"""Personal money tracking: expenses, categories, budgets and alerts.

This module only records and summarises. It never moves money and gives no
financial advice; any hint it produces is labelled as informational.
"""
from __future__ import annotations

import csv
import io
import re
from datetime import date

from .db import Store, now_iso
from .validation import (ValidationError, clean_text, fmt_money, parse_date, parse_month,
                         positive_cents, to_cents)

CATEGORIES = [
    "Groceries", "Dining", "Transport", "Housing", "Utilities", "Health",
    "Shopping", "Entertainment", "Subscriptions", "Travel", "Education", "Gifts", "Other",
]

# Keyword -> category rules for automatic categorisation. Checked in order;
# first match wins. Matching is on whole-ish words in merchant + note.
KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("Subscriptions", ("netflix", "spotify", "hulu", "disney+", "subscription", "icloud",
                       "youtube premium", "patreon", "prime membership")),
    ("Groceries", ("grocery", "groceries", "supermarket", "whole foods", "trader joe",
                   "safeway", "kroger", "aldi", "costco", "walmart grocery", "market")),
    ("Dining", ("restaurant", "cafe", "coffee", "starbucks", "lunch", "dinner", "breakfast",
                "pizza", "chipotle", "mcdonald", "burger", "sushi", "takeout", "doordash",
                "uber eats", "grubhub", "bar")),
    ("Transport", ("uber", "lyft", "taxi", "gas", "fuel", "shell", "chevron", "parking",
                   "metro", "bus", "train", "transit", "toll")),
    ("Housing", ("rent", "mortgage", "landlord", "hoa")),
    ("Utilities", ("electric", "water bill", "internet", "comcast", "verizon", "at&t",
                   "phone bill", "utility", "power")),
    ("Health", ("pharmacy", "cvs", "walgreens", "doctor", "dentist", "gym", "clinic",
                "hospital", "medicine")),
    ("Entertainment", ("movie", "cinema", "concert", "steam", "game", "tickets", "theater")),
    ("Travel", ("hotel", "airbnb", "airline", "flight", "delta", "united", "expedia")),
    ("Education", ("course", "tuition", "book", "udemy", "school")),
    ("Gifts", ("gift", "present", "donation", "charity")),
    ("Shopping", ("amazon", "target", "clothes", "shoes", "mall", "store", "ikea")),
]


def normalize_category(value: str | None) -> str | None:
    if not value:
        return None
    v = str(value).strip().lower()
    for c in CATEGORIES:
        if c.lower() == v:
            return c
    raise ValidationError(f"unknown category '{value}'. Use one of: {', '.join(CATEGORIES)}")


def auto_categorize(merchant: str = "", note: str = "") -> str:
    text = f"{merchant} {note}".lower()
    for category, words in KEYWORDS:
        for w in words:
            # whole-word match, so "bar" does not match "barnes"
            if re.search(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", text):
                return category
    return "Other"


class MoneyService:
    def __init__(self, store: Store, currency: str = "USD", today=date.today):
        self.store = store
        self.currency = currency
        self.today = today

    def fmt(self, cents: int) -> str:
        return fmt_money(cents, self.currency)

    # ----- expenses -------------------------------------------------------
    def log_expense(self, amount, merchant: str = "", category: str | None = None,
                    spent_on: str | None = None, note: str = "") -> dict:
        cents = positive_cents(amount)
        merchant = clean_text(merchant, "merchant", 120)
        note = clean_text(note, "note", 500)
        cat = normalize_category(category) or auto_categorize(merchant, note)
        day = parse_date(spent_on, self.today()) if spent_on else self.today().isoformat()
        cur = self.store.execute(
            "INSERT INTO expenses (amount_cents, category, merchant, note, spent_on, created_at)"
            " VALUES (?,?,?,?,?,?)",
            (cents, cat, merchant, note, day, now_iso()),
        )
        expense = self.get(cur.lastrowid)
        expense["budget_alert"] = self._alert_for(cat, day[:7])
        return expense

    def get(self, expense_id: int) -> dict:
        row = self.store.query_one("SELECT * FROM expenses WHERE id = ?", (int(expense_id),))
        if not row:
            raise ValidationError(f"expense {expense_id} not found")
        row["amount"] = self.fmt(row["amount_cents"])
        return row

    def categorize(self, expense_id: int, category: str) -> dict:
        cat = normalize_category(category)
        if not cat:
            raise ValidationError("category is required")
        self.get(expense_id)
        self.store.execute("UPDATE expenses SET category = ? WHERE id = ?", (cat, int(expense_id)))
        return self.get(expense_id)

    def delete(self, expense_id: int) -> dict:
        """Irreversible. Only called after the user confirms (see actions.py)."""
        exp = self.get(expense_id)
        self.store.execute("DELETE FROM expenses WHERE id = ?", (int(expense_id),))
        return exp

    def list(self, month: str | None = None, category: str | None = None,
             limit: int = 50) -> list[dict]:
        m = parse_month(month, self.today())
        sql = "SELECT * FROM expenses WHERE substr(spent_on, 1, 7) = ?"
        params: list = [m]
        cat = normalize_category(category)
        if cat:
            sql += " AND category = ?"
            params.append(cat)
        sql += " ORDER BY spent_on DESC, id DESC LIMIT ?"
        params.append(max(1, min(int(limit), 500)))
        rows = self.store.query(sql, tuple(params))
        for r in rows:
            r["amount"] = self.fmt(r["amount_cents"])
        return rows

    # ----- budgets --------------------------------------------------------
    def set_budget(self, category: str, monthly_limit) -> dict:
        cat = normalize_category(category)
        if not cat:
            raise ValidationError("category is required")
        cents = positive_cents(monthly_limit)
        self.store.execute(
            "INSERT INTO budgets (category, monthly_limit_cents) VALUES (?, ?) "
            "ON CONFLICT(category) DO UPDATE SET monthly_limit_cents = excluded.monthly_limit_cents",
            (cat, cents),
        )
        return {"category": cat, "monthly_limit": self.fmt(cents), "monthly_limit_cents": cents}

    def budgets(self) -> dict[str, int]:
        return {r["category"]: r["monthly_limit_cents"]
                for r in self.store.query("SELECT * FROM budgets")}

    def _spent_by_category(self, month: str) -> dict[str, int]:
        rows = self.store.query(
            "SELECT category, SUM(amount_cents) AS total FROM expenses "
            "WHERE substr(spent_on, 1, 7) = ? GROUP BY category", (month,))
        return {r["category"]: r["total"] for r in rows}

    def _alert(self, category: str, spent: int, limit: int) -> dict | None:
        pct = spent * 100 / limit
        if pct >= 100:
            level = "over"
            msg = f"{category}: {self.fmt(spent)} spent, over the {self.fmt(limit)} budget by {self.fmt(spent - limit)}"
        elif pct >= 80:
            level = "warning"
            msg = f"{category}: {round(pct)}% of the {self.fmt(limit)} budget used ({self.fmt(limit - spent)} left)"
        else:
            return None
        return {"category": category, "level": level, "percent": round(pct, 1), "message": msg}

    def _alert_for(self, category: str, month: str) -> dict | None:
        limit = self.budgets().get(category)
        if not limit:
            return None
        return self._alert(category, self._spent_by_category(month).get(category, 0), limit)

    def budget_alerts(self, month: str | None = None) -> list[dict]:
        m = parse_month(month, self.today())
        spent = self._spent_by_category(m)
        alerts = [self._alert(cat, spent.get(cat, 0), limit)
                  for cat, limit in sorted(self.budgets().items())]
        return [a for a in alerts if a]

    # ----- summaries ------------------------------------------------------
    def summary(self, month: str | None = None) -> dict:
        m = parse_month(month, self.today())
        spent = self._spent_by_category(m)
        budgets = self.budgets()
        cats = sorted(set(spent) | set(budgets), key=lambda c: -spent.get(c, 0))
        total = sum(spent.values())
        rows = []
        for c in cats:
            s, b = spent.get(c, 0), budgets.get(c)
            rows.append({
                "category": c, "spent_cents": s, "spent": self.fmt(s),
                "budget_cents": b, "budget": self.fmt(b) if b else None,
                "percent_of_budget": round(s * 100 / b, 1) if b else None,
                "share_of_total": round(s * 100 / total, 1) if total else 0,
            })
        count = self.store.query_one(
            "SELECT COUNT(*) AS n FROM expenses WHERE substr(spent_on, 1, 7) = ?", (m,))["n"]
        return {
            "month": m, "currency": self.currency, "total_cents": total, "total": self.fmt(total),
            "expense_count": count, "by_category": rows, "alerts": self.budget_alerts(m),
            "note": "Informational tracking only, not financial advice.",
        }

    # ----- CSV import -----------------------------------------------------
    def import_csv(self, text: str, max_rows: int = 5000) -> dict:
        """Import expenses from a bank/export CSV.

        Needs a header row with at least `date` and `amount` columns, plus
        optional `merchant` (or `description`/`payee`), `category`, `note`.
        Sign convention: if every amount is <= 0 (typical bank export where
        debits are negative) negatives are imported as expenses. Otherwise
        positive amounts are expenses and negative ones (refunds/income) are
        skipped and reported.
        """
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            raise ValidationError("CSV is empty")
        fields = {f.strip().lower(): f for f in reader.fieldnames if f}
        if "date" not in fields or "amount" not in fields:
            raise ValidationError("CSV needs 'date' and 'amount' columns")
        merchant_col = next((fields[k] for k in ("merchant", "description", "payee", "name")
                             if k in fields), None)
        rows = list(reader)[:max_rows]
        parsed = []
        for r in rows:
            try:
                parsed.append(to_cents(r.get(fields["amount"], "")))
            except ValidationError:
                parsed.append(None)
        bank_style = all(c is None or c <= 0 for c in parsed)
        imported, skipped, errors = 0, 0, []
        for i, (r, cents) in enumerate(zip(rows, parsed), start=2):  # line 1 = header
            try:
                if cents is None:
                    raise ValidationError("bad amount")
                if not (r.get(fields["date"]) or "").strip():
                    raise ValidationError("missing date")
                if bank_style:
                    cents = -cents
                if cents <= 0:
                    skipped += 1
                    continue
                self.log_expense(
                    amount=f"{cents / 100:.2f}",
                    merchant=(r.get(merchant_col) or "") if merchant_col else "",
                    category=(r.get(fields["category"]) or None) if "category" in fields else None,
                    spent_on=r.get(fields["date"], ""),
                    note=(r.get(fields["note"]) or "") if "note" in fields else "",
                )
                imported += 1
            except ValidationError as e:
                errors.append(f"line {i}: {e}")
        return {"imported": imported, "skipped": skipped, "errors": errors[:20],
                "error_count": len(errors)}
