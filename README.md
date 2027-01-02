# Kaha Pugyo

"Where has it reached?" One local board for weekly tasks, dates, goals, ideas, documents, Claude Code activity, and where each post has been published. It runs on your own PC and opens in your browser.

## Start it

1. Install [Node.js](https://nodejs.org) 18 or newer.
2. Download this repo (Code, then Download ZIP) and unzip it, or clone it.
3. On Windows, double-click `start.bat`. On Mac or Linux, run `npm start`.

Kaha opens at http://localhost:4545. Keep the black window open while you use it.

## What is in it

| Tab | What it does |
| --- | --- |
| Week | Sprint from Saturday to Friday, with To do, Doing and Done, plus dates, goals, recent work and unposted files. A missed date stays under Today until you tick it |
| Projects | Reads Claude Code's logs: when you last worked, your last message, running agents, and a command to continue |
| Ideas | Rough, Good or Dropped. Move a good one into the week |
| Posts | Lists videos and images in a folder, with yes or no for each platform |
| Documents | Lists files in a folder, and can add an expiry date. Week shows it a month early |
| Dates | Visits, bills and salary days. Repeats weekly, yearly, or by English or Nepali month |
| Goals | Goals with small steps |
| Review | What got done and what is stuck, this week and in earlier weeks. Dropped tasks can come back |
| Locked | Passwords and private details, encrypted with a master password |

## Your data

- Everything is saved in `.kaha/data.json` in your user folder, not in this repo. One copy a day is kept in `.kaha/backups`, for the last 30 days you used it.
- Settings can keep a second copy in another folder, for example in Google Drive or on a USB stick. Kaha updates it about a minute after a change and keeps one a day, for the last 30 days.
- If the saved file is ever damaged, for example by a power cut, Kaha opens the newest good copy and tells you. Restoring a backup first keeps a copy of what it replaces. Both go in `.kaha/backups`.
- Only the Locked tab is encrypted (AES-256-GCM, with a PBKDF2-SHA256 key made in the page). Tasks, dates, goals and ideas are plain text, in the copies too, and documents stay as normal files.
- A forgotten master password cannot be recovered.
- Kaha only answers requests from this PC. It makes no internet requests itself. "Add to Google Calendar" opens Google with that one date filled in.

## Settings

`PORT` changes the port and `KAHA_DIR` changes where data is saved. Run the tests with `npm test`.

Font: Vollkorn (SIL Open Font License). Icons: Lucide (ISC).
