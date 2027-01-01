# Kaha Pugyo

"Where have you reached?" An app for people who jump on every new idea. It shows one thing, catches everything else, and makes new ideas wait a night. It runs on your own PC and opens in your browser.

## Start it

1. Install [Node.js](https://nodejs.org) 18 or newer.
2. Download this repo (Code, then Download ZIP) and unzip it, or clone it.
3. On Windows, double-click `start.bat`. On Mac or Linux, run `npm start`.

Kaha opens at http://localhost:4545. Keep the black window open while you use it. When you update, close the old black window first.

## How it works

- **One thing.** Kaha asks "Kaha jane?" and you pick one thing. Its name fills with light the longer you stay on it, and is fully lit after 45 minutes. Press "Pugyo" when you get there.
- **Ideas wait a night.** Type an idea, press Enter, and it goes dark. You can't open it until the next day, when Kaha asks if you still want it. A night ends at 5 in the morning.
- **It notices when you wander.** Kaha reads Claude Code's logs on your PC. If you type in a different project than the one you're on, it asks "Kaha pugyo?"
- **It can float.** In Chrome or Edge, "Keep it on top" puts Kaha in a small window above everything else.

## What you can type

The line under the box always shows what Enter will do. Use the arrow keys to choose something else.

| Type | What happens |
| --- | --- |
| `redo the whole website` | Sleeps until tomorrow |
| `internet 5 jan every month` | Comes back on that day |
| `dentist bholi 3pm` | Nepali words work too: aaja, bholi, parsi, baje |
| `salary 1 magh every month` | Repeats by the Nepali month |
| `petrol 500` | Saved as money spent |
| `licence` | Opens that file from your documents or posts folder |

Or call something up by name: `list`, `days`, `dates`, `spent`, `posts`, `documents`, `projects`, `goals`, `passwords`, `backup`, `restore`, `help`.

Paste a list with several lines and every line goes to sleep.

## Your data

- Everything is saved in `.kaha/data.json` in your user folder, not in this repo. One copy a day is kept in `.kaha/backups`, for the last 30 days you used it.
- Data from the first version moves over by itself. A copy from before the move is kept as `.kaha/backups/first-version.json`.
- Only passwords are encrypted (AES-256-GCM, with a PBKDF2-SHA256 key made in the page). Everything else is plain text, and documents stay as normal files.
- A forgotten master password cannot be recovered.
- Kaha only answers requests from this PC and makes no internet requests itself. "Google Calendar" opens Google with that one date filled in.

## Settings

`PORT` changes the port and `KAHA_DIR` changes where data is saved. Run the tests with `npm test`.

Font: Vollkorn (SIL Open Font License).
