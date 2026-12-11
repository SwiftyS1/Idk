import pytest

from app.money import auto_categorize
from app.validation import ValidationError, fmt_money, to_cents


@pytest.mark.parametrize("merchant,note,expected", [
    ("Chipotle", "", "Dining"), ("Trader Joe's", "", "Groceries"), ("Uber", "ride home", "Transport"),
    ("Uber Eats", "", "Dining"), ("Netflix", "", "Subscriptions"), ("Barnes & Noble", "", "Other"),
    ("", "rent for december", "Housing"), ("Mystery LLC", "", "Other"),
])
def test_auto_categorize(merchant, note, expected):
    assert auto_categorize(merchant, note) == expected


def test_cents_conversion_is_exact():
    assert to_cents("0.1") + to_cents("0.2") == 30
    assert to_cents("$1,234.565") == 123457
    assert fmt_money(123457) == "$1,234.57"
    with pytest.raises(ValidationError):
        to_cents("abc")


def test_log_and_summary_with_budget_alerts(services):
    m = services.money
    m.set_budget("Dining", 50)
    e1 = m.log_expense(30, "Chipotle")
    assert e1["category"] == "Dining" and e1["spent_on"] == "2026-12-11" and e1["budget_alert"] is None
    e2 = m.log_expense("12.5", "Starbucks")
    assert e2["budget_alert"]["level"] == "warning"           # 85%
    e3 = m.log_expense(20, "Pizza place", spent_on="yesterday")
    assert e3["budget_alert"]["level"] == "over"
    m.log_expense(100, "Whole Foods", category="groceries")
    m.log_expense(9, "Old lunch", spent_on="2026-11-30")     # other month: excluded
    s = m.summary()
    assert s["total_cents"] == 16250 and s["expense_count"] == 4
    dining = next(r for r in s["by_category"] if r["category"] == "Dining")
    assert dining["spent_cents"] == 6250 and dining["percent_of_budget"] == 125.0
    assert [a["level"] for a in s["alerts"]] == ["over"]
    assert "not financial advice" in s["note"]


def test_rejects_bad_amounts_and_categories(services):
    for bad in (0, -5, "1e12", "lots"):
        with pytest.raises(ValidationError):
            services.money.log_expense(bad, "x")
    with pytest.raises(ValidationError):
        services.money.log_expense(5, "x", category="Yachts")


def test_categorize_and_list(services):
    e = services.money.log_expense(15, "Mystery LLC")
    assert e["category"] == "Other"
    assert services.money.categorize(e["id"], "gifts")["category"] == "Gifts"
    assert [x["id"] for x in services.money.list(category="Gifts")] == [e["id"]]


def test_csv_import_positive_amounts(services):
    csv = "Date,Amount,Description\n2026-12-01,12.50,Chipotle\n2026-12-02,-20,Refund\n" \
          "bad-date,5,Thing\n2026-12-03,oops,Thing\n2026-12-04,40,Shell\n"
    r = services.money.import_csv(csv)
    assert r["imported"] == 2 and r["skipped"] == 1 and r["error_count"] == 2
    cats = {e["merchant"]: e["category"] for e in services.money.list("2026-12")}
    assert cats == {"Chipotle": "Dining", "Shell": "Transport"}


def test_csv_import_bank_style_negative_debits(services):
    r = services.money.import_csv("date,amount,merchant\n2026-12-01,-10.00,Netflix\n2026-12-02,-3,Cafe\n")
    assert r["imported"] == 2 and services.money.summary("2026-12")["total_cents"] == 1300


def test_csv_import_needs_columns(services):
    with pytest.raises(ValidationError):
        services.money.import_csv("when,how much\n2026-12-01,3\n")
