# Personal assistant: Gemini edition

This copy of the app is already set to use **Google Gemini**. You only need to add your own
Gemini API key. Everything runs on your computer; your tasks, spending and notes are saved in
`data/assistant.db` on your machine.

## 1. Get a Gemini API key (2 minutes)
1. Go to **aistudio.google.com** and sign in with your Google account.
2. Click **Get API key**, then **Create API key**, and copy it.
3. Open the file `.env` in this folder (it may be hidden: on a Mac press Cmd+Shift+. in Finder)
   and paste the key after `GEMINI_API_KEY=`, with no spaces or quotes.

Never share this key or put it in a chat. API use is billed by Google per token; a Gemini app
subscription does not cover it. Google offers a free tier with lower limits.

## 2. Install and start (needs Python 3.11 or newer)
```bash
cd personal-agent
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt -r requirements-providers.txt
python -m app --demo               # adds sample data, then opens http://127.0.0.1:8000
```
Leave out `--demo` once you want to start with your own data only.

The top bar should say **Gemini (gemini-4-hydrogen)**. If it says "Offline mode", the key in
`.env` is missing or mistyped; the app still works with simple typed commands.

## 3. Try it
- "What's on my plate today?"
- "Add a task: call the dentist, high priority"
- "I spent $14.50 on lunch"
- "Summarize my inbox"
- "Find 30 free minutes tomorrow afternoon"

Sending email, deleting anything and inviting guests always wait for you to press **Confirm**.

## 4. Real email and calendar (optional)
The app starts with a sample inbox and calendar. To use your real Gmail and Google Calendar,
follow "Connecting real email" and "Connecting Google Calendar" in `README.md`, then change
`EMAIL_PROVIDER` and `CALENDAR_PROVIDER` in `.env`.

## Good to know
- Simple, short questions go to the cheaper `gemini-3.8-flash`. Change models with
  `ASSISTANT_MODEL` and `ASSISTANT_SMALL_MODEL` in `.env`.
- Web lookup is a Claude-only skill, so it is switched off with Gemini.
- The token meter shows tokens but "cost n/a", because Gemini prices aren't built in.
- This Gemini setup was tested against a stand-in for Google's API, not the live service. If
  something fails on first run, the error message in the chat says what Google returned.
- Money features track and summarize only; nothing here is financial advice.
