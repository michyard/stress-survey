/**
 * =============================================================================
 * Student Stress Survey: Google Apps Script backend
 * -----------------------------------------------------------------------------
 * Paste this whole file into Extensions > Apps Script of your Google Sheet,
 * then Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 *
 *   GET  <web app URL>?action=list  -> all responses as JSON (read by the website)
 *   POST <web app URL>  {department, q1..q10} -> checks and appends one row
 *
 * The sheet tab "Responses" and its header row are created automatically.
 * If you change departments or answer ranges in js/questionnaire.js, change
 * them here too, then Deploy > Manage deployments > Edit > Version: New version.
 * =============================================================================
 */

const SHEET_NAME = 'Responses';
const HEADERS = ['response_id', 'timestamp', 'department',
  'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10',
  'stress_index', 'category'];

const DEPARTMENTS = ['Engineering', 'Business', 'Natural & Health Sciences',
  'Social Sciences', 'Arts & Humanities', 'Other'];

// allowed answers: [min, max, step]
const RULES = {
  q1: [1, 5, 1], q2: [1, 5, 1], q3: [1, 5, 1],
  q4: [3, 12, 0.5],          // sleep hours per night
  q5: [1, 5, 1],
  q6: [0, 40, 1],            // work hours per week
  q7: [0, 7, 1],             // exercise days per week
  q8: [1, 5, 1], q9: [1, 5, 1], q10: [1, 5, 1],
};

const SI_THRESHOLD = 50;     // Under Stress if Stress Index > 50

function doGet(e) {
  try {
    const sheet = getSheet_();
    const values = sheet.getDataRange().getValues();
    const header = values.shift().map(String);
    const tz = Session.getScriptTimeZone();
    const rows = values.filter(function (r) { return r.join('') !== ''; }).map(function (r) {
      const o = {};
      header.forEach(function (h, i) {
        const v = r[i];
        o[h] = v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm:ss') : v;
      });
      return o;
    });
    return json_({ ok: true, count: rows.length, rows: rows });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const row = validate_(body);
    lock.waitLock(15000);
    const sheet = getSheet_();
    sheet.appendRow(HEADERS.map(function (h) { return row[h]; }));
    return json_({ ok: true, row: row });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

function validate_(b) {
  const dept = String(b.department || '');
  if (DEPARTMENTS.indexOf(dept) === -1) throw new Error('Unknown department');
  const row = { department: dept };
  Object.keys(RULES).forEach(function (q) {
    const v = Number(b[q]);
    const r = RULES[q];
    const onStep = Math.abs((v - r[0]) / r[2] - Math.round((v - r[0]) / r[2])) < 1e-9;
    if (b[q] === '' || b[q] === null || b[q] === undefined || !isFinite(v) || v < r[0] || v > r[1] || !onStep) {
      throw new Error('Invalid answer for ' + q);
    }
    row[q] = v;
  });
  const si = ((row.q1 + row.q2 + row.q3) - 3) / 12 * 100;
  row.stress_index = Math.round(si * 100) / 100;
  row.category = si > SI_THRESHOLD ? 'Under Stress' : 'Stress-Free';
  row.response_id = 'S-' + Utilities.getUuid().slice(0, 8).toUpperCase();
  row.timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  return row;
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Optional: run this once from the editor (select setup, click Run) to create the tab and grant permissions. */
function setup() {
  getSheet_();
}
