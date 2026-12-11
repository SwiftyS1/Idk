"""Voice input skill: a microphone button that dictates into the chat box using the
browser's built-in speech recognition. Input only: the assistant never speaks."""
from __future__ import annotations

from . import Skill, register

register(Skill("voice", "Voice input",
               "Microphone button for dictating messages (browser speech recognition; in Chrome "
               "the audio is processed by Google). Nothing is spoken back.",
               client_only=True))
