# Imorgon Leads

A phone app (PWA) for trade-show booths: badge photo, voice note with live transcript, interest, and
an "agreed to email" tick, and an optional email the attendee types.

- **No accounts or tokens in this code.** Leads live only on the phone (IndexedDB) until they are sent.
- **Send** builds one self-contained `.html` file (photos, audio, details, plus a JSON data block) and uploads
  it to a Google Apps Script (`apps-script/Code.gs`) that saves it in Drive › Trade Shows › Leads. The script's
  URL and key are set on the phone by a one-time setup code, never in this repo. **Share instead** uses the
  Android share menu.
- Matching to the NPI registry, treg and Pipedrive happens afterwards, on the laptop (routine in the
  Imorgon-Marketing repo, `events/leads-app.md`).

## Releasing a change

Bump `VERSION` in both `app.js` and `sw.js`, then push. Phones pick up the new files in the background
and use them the next time the app is opened.

## Test locally

`python -m http.server 8765` in this folder, then open http://localhost:8765.
