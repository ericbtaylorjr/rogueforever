/**
 * Lets the wowsims-bis skill update this spreadsheet. `sheet.mjs setup` fills in TOKEN; only a caller that sends it is served.
 * Needs the "Google Sheets API" service (Services > + in the Apps Script editor): a linked number stays a number only through it.
 *
 * Request: { token, dry, rows: [{ names, simUrl, dps, localUrl, seconds }] }
 * It finds every "Encounter" header followed by two more columns, and changes only the cells of the encounters it was sent.
 * If any row has no match, or more than one, nothing is written.
 */
const TOKEN = '__TOKEN__';

function doPost(e) {
  let out;
  try {
    const body = JSON.parse(e.postData.contents);
    out = body.token === TOKEN ? update(body) : { ok: false, error: 'wrong token' };
  } catch (err) {
    out = { ok: false, error: String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function plain(s) {
  return String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
}

function update(body) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const found = {};
  book.getSheets().forEach((sheet) => {
    const values = sheet.getDataRange().getValues();
    values.forEach((line, r) => line.forEach((cell, c) => {
      if (plain(cell) !== 'encounter' || !/^time/.test(plain(line[c + 2]))) return;
      for (let i = r + 1; i < values.length && plain(values[i][c]) && plain(values[i][c]) !== 'encounter'; i++) {
        const key = plain(values[i][c]);
        (found[key] = found[key] || []).push({ sheet, row: i, col: c, name: values[i][c], dps: values[i][c + 1], seconds: values[i][c + 2] });
      }
    }));
  });

  const requests = [], changed = [], problems = [];
  body.rows.forEach((row) => {
    const hits = [...new Set(row.names.map(plain))].flatMap((n) => found[n] || []);
    if (hits.length !== 1) return problems.push(`${row.names[0]}: ${hits.length} cells match`);
    const at = hits[0];
    changed.push({ name: at.name, dps: [at.dps, row.dps], seconds: [at.seconds, row.seconds] });
    const put = (offset, value, url) => {
      // A new link would turn the text blue and underlined, so the cell's own look is sent along with it.
      const style = at.sheet.getRange(at.row + 1, at.col + offset + 1).getTextStyle();
      const color = style.getForegroundColorObject();
      const format = { link: { uri: url }, underline: Boolean(style.isUnderline()) };
      const fields = ['userEnteredFormat.textFormat.link', 'userEnteredFormat.textFormat.underline'];
      if (color && color.getColorType() === SpreadsheetApp.ColorType.RGB) {
        const hex = color.asRgbColor().asHexString().slice(-6);
        const part = (i) => parseInt(hex.substr(i, 2), 16) / 255;
        format.foregroundColorStyle = { rgbColor: { red: part(0), green: part(2), blue: part(4) } };
        fields.push('userEnteredFormat.textFormat.foregroundColorStyle');
      }
      const cell = { userEnteredFormat: { textFormat: url ? format : undefined } };
      if (value !== undefined) cell.userEnteredValue = { numberValue: value };
      requests.push({ updateCells: {
        range: { sheetId: at.sheet.getSheetId(), startRowIndex: at.row, endRowIndex: at.row + 1, startColumnIndex: at.col + offset, endColumnIndex: at.col + offset + 1 },
        rows: [{ values: [cell] }],
        fields: (value !== undefined ? ['userEnteredValue'] : []).concat(url ? fields : []).join(','),
      } });
    };
    put(0, undefined, row.simUrl);
    put(1, row.dps, row.localUrl);
    put(2, row.seconds);
  });
  if (problems.length) return { ok: false, error: 'nothing written', problems };
  if (!body.dry && requests.length) Sheets.Spreadsheets.batchUpdate({ requests }, book.getId());
  return { ok: true, dry: Boolean(body.dry), changed };
}
