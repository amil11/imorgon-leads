// Imorgon Leads upload receiver. Runs as Andy in Google Apps Script, deployed as a web app
// (Execute as: me, Who has access: anyone). It only ever ADDS .html files to one folder; it reads nothing.
// The real KEY is set only in the deployed copy, never in this repo.
const FOLDER_ID = '1pkPkCSBr5JomfV0JR95s-M41O9i8SXQ_';   // Drive: Marketing > Trade Shows > Leads
const KEY = 'SET-IN-DEPLOYED-COPY-ONLY';
const MAX_BYTES = 45 * 1024 * 1024;

function doPost(e) {
  try {
    const body = e && e.postData ? e.postData.contents : '';
    if (!body || body.length > MAX_BYTES) return reply({ ok: false, error: 'size' });
    const m = JSON.parse(body);
    if (m.key !== KEY) return reply({ ok: false, error: 'key' });
    const name = String(m.name || 'leads.html').replace(/[\\/:*?"<>|]/g, '-').slice(0, 150);
    if (!/\.html$/i.test(name) || typeof m.html !== 'string') return reply({ ok: false, error: 'type' });
    const file = DriveApp.getFolderById(FOLDER_ID).createFile(Utilities.newBlob(m.html, 'text/html', name));
    return reply({ ok: true, name: file.getName(), size: file.getSize() });
  } catch (err) {
    return reply({ ok: false, error: 'server' });
  }
}

function doGet() { return reply({ ok: true, app: 'Imorgon Leads upload' }); }

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
