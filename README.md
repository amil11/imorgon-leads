# Imorgon Leads

A phone app (PWA) for trade-show booths: badge photo, voice note with live transcript, interest, and
an optional email the attendee types with a consent tick.

- **No server, no accounts, no tokens.** Leads live only on the phone (IndexedDB) until they are shared.
- **Send** builds one self-contained `.html` file (photos, audio, details, plus a JSON data block) and opens
  the Android share menu; pick Drive → `Marketing › Trade Shows › Leads`.
- Matching to the NPI registry, treg and Pipedrive happens afterwards, on the laptop (routine in the
  Imorgon-Marketing repo, `events/leads-app.md`).

## Releasing a change

Bump `VERSION` in both `app.js` and `sw.js`, then push. Phones pick up the new files in the background
and use them the next time the app is opened.

## Test locally

`python -m http.server 8765` in this folder, then open http://localhost:8765.
