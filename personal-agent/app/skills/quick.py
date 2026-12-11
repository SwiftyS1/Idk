"""Quick commands skill: time, date, a calculator and a list of skills ("what can you do"), answered
instantly on this machine (never sent to Claude)."""
from __future__ import annotations

import ast
import operator

from ..validation import ValidationError
from . import SKILLS, Skill, command, register

register(Skill("quick_commands", "Quick commands",
               "Instant local answers: \"time\", \"date\", \"calc 18% of 240\", \"what can you do\"."))

_OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
        ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod,
        ast.Pow: operator.pow, ast.USub: operator.neg, ast.UAdd: operator.pos}


def calculate(expr: str) -> float:
    """Evaluate plain arithmetic safely (no names, calls or attributes: ast whitelist).
    'x% of y' is accepted as (x/100)*y."""
    import re
    text = expr.strip().replace("×", "*").replace("÷", "/").replace("^", "**").replace(",", "")
    text = re.sub(r"(\d+(?:\.\d+)?)\s*%\s*of\s*", r"(\1/100)*", text, flags=re.I)
    if len(text) > 200:
        raise ValidationError("expression is too long")
    try:
        tree = ast.parse(text, mode="eval")
    except SyntaxError:
        raise ValidationError("I can only calculate plain arithmetic like 12*(3+4)")

    def ev(node):
        if isinstance(node, ast.Expression):
            return ev(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) \
                and not isinstance(node.value, bool):
            return node.value
        if isinstance(node, ast.BinOp) and type(node.op) in _OPS:
            left, right = ev(node.left), ev(node.right)
            if isinstance(node.op, ast.Pow) and (abs(right) > 100 or abs(left) > 1e6):
                raise ValidationError("that power is too large")
            return _OPS[type(node.op)](left, right)
        if isinstance(node, ast.UnaryOp) and type(node.op) in _OPS:
            return _OPS[type(node.op)](ev(node.operand))
        raise ValidationError("I can only calculate plain arithmetic like 12*(3+4)")

    try:
        return ev(tree)
    except ZeroDivisionError:
        raise ValidationError("can't divide by zero")


def _fmt(x: float) -> str:
    return str(int(x)) if float(x).is_integer() and abs(x) < 1e15 else f"{x:,.6g}"


@command("quick_commands", r"(?:what(?:'s| is) the )?time(?: is it)?(?: now)?\??|what time is it\??")
def _time(m, turn):
    return f"It's {turn.services.now():%H:%M} ({turn.services.tz})."


@command("quick_commands", r"(?:what(?:'s| is) )?(?:the |today'?s )?date(?: today)?\??|what day is it\??")
def _date(m, turn):
    return f"Today is {turn.services.now():%A, %d %B %Y}."


@command("quick_commands", r"(?:calc|calculate|compute)\s+(.+?)\??")
def _calc_explicit(m, turn):
    return _calc(m, turn)


# "what is 12*4" only when it is clearly arithmetic: digits plus an operator.
@command("quick_commands", r"(?:what is|what's)\s+((?=[^a-z]*\d)(?=.*[-+*/^×÷%])[\d\s.,+\-*/()%^×÷]+|"
                           r"\d+(?:\.\d+)?\s*% of \d+(?:\.\d+)?)\??")
def _calc(m, turn):
    return f"{m.group(1).strip()} = {_fmt(calculate(m.group(1)))}"


@command("quick_commands", r"skills|what can you do\??|commands")
def _help(m, turn):
    on = [s for s in SKILLS.values() if turn.services.skills.enabled(s.name)]
    lines = ["I handle tasks, email, calendar and spending. Switched-on skills:"]
    lines += [f"- {s.title}: {s.description}" for s in on]
    lines.append("Quick commands that skip Claude entirely: add task …, done 3, spent $12 on lunch, "
                 "agenda, free time tomorrow for 60 min, remind me to … in 20 minutes, note: …, "
                 "notes, briefing, time, date, calc 18% of 240.")
    return "\n".join(lines)
