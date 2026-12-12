/**
 * Google Apps Script Backend for SKSSF Nellikatta പ്രവർത്തന ഫണ്ട് സമാഹരണം
 *
 * Setup:
 * 1. Create a Google Sheet (e.g. "SKSSF Nellikatta Fund Collection").
 * 2. Open Extensions -> Apps Script, paste this entire file into Code.gs.
 * 3. Change ADMIN_PIN below if desired.
 * 4. Click Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL (ends with /exec) and paste it into:
 *    - js/config.js (googleScriptUrl), OR
 *    - Organizer Panel -> Campaign & QR Setup in the web app.
 */

const ADMIN_PIN = "1234";
const SHEET_NAME = "Contributions";
const DRIVE_FOLDER_NAME = "SKSSF Nellikatta Payment Screenshots";
const SHARE_SCREENSHOT_WITH_LINK = false; // Set true if anyone with the Sheet link should view screenshots

function getOrCreateSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      "Receipt ID",
      "Date & Time",
      "Name",
      "Place",
      "Amount (INR)",
      "Reference / UTR",
      "Screenshot Link",
      "Submitted ISO",
      "Phone"
    ]);
    sheet.getRange(1, 1, 1, 9).setFontWeight("bold").setBackground("#e8f2ff");
    sheet.setFrozenRows(1);
  } else if (!sheet.getRange(1, 9).getValue()) {
    sheet.getRange(1, 9).setValue("Phone").setFontWeight("bold").setBackground("#e8f2ff");
  }
  return sheet;
}

function getOrCreateDriveFolder_() {
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function saveScreenshotToDrive_(dataUrl, receiptId, donorName) {
  if (!dataUrl || typeof dataUrl !== "string") return "";
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return "";

  const mimeType = match[1];
  const base64Data = match[2];
  const ext = mimeType.split("/")[1] === "png" ? "png" : "jpg";
  const safeName = String(donorName || "Donor").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 30);
  const fileName = `${receiptId}_${safeName}.${ext}`;

  const bytes = Utilities.base64Decode(base64Data);
  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const folder = getOrCreateDriveFolder_();
  const file = folder.createFile(blob);

  if (SHARE_SCREENSHOT_WITH_LINK) {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  }
  return file.getUrl();
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Health check endpoint (does not expose totals or donor details publicly).
 * Totals and contributor records are served only via PIN-authenticated doPost("records").
 */
function doGet() {
  try {
    getOrCreateSheet_();
    return jsonResponse_({
      ok: true,
      message: "SKSSF Nellikatta Fund API active"
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

/**
 * Handles submissions ("submit") and PIN-protected organizer actions ("records", "delete").
 * Uses text/plain JSON payloads from the browser to avoid CORS preflight failures.
 */
function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    const payload = JSON.parse(raw);
    const action = payload.action || "submit";

    if (action === "records") {
      if (String(payload.pin || "") !== String(ADMIN_PIN)) {
        return jsonResponse_({ ok: false, error: "Unauthorized PIN" });
      }
      const sheet = getOrCreateSheet_();
      const lastRow = sheet.getLastRow();
      const records = [];
      if (lastRow > 1) {
        const values = sheet.getRange(2, 1, lastRow - 1, 9).getValues();
        for (let i = values.length - 1; i >= 0; i--) {
          const row = values[i];
          records.push({
            id: String(row[0] || ""),
            displayDate: String(row[1] || ""),
            name: String(row[2] || ""),
            place: String(row[3] || ""),
            amount: Number(row[4] || 0),
            utr: String(row[5] || ""),
            screenshotUrl: String(row[6] || ""),
            createdAt: String(row[7] || row[1] || ""),
            phone: String(row[8] || "")
          });
        }
      }
      return jsonResponse_({ ok: true, records: records });
    }

    if (action === "delete") {
      if (String(payload.pin || "") !== String(ADMIN_PIN)) {
        return jsonResponse_({ ok: false, error: "Unauthorized PIN" });
      }
      const targetId = String(payload.id || "");
      const sheet = getOrCreateSheet_();
      const lastRow = sheet.getLastRow();
      if (lastRow > 1 && targetId) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]) === targetId) {
            sheet.deleteRow(i + 2);
            return jsonResponse_({ ok: true, deleted: true });
          }
        }
      }
      return jsonResponse_({ ok: false, error: "Record not found" });
    }

    // Default: "submit" new contribution
    const name = String(payload.name || "").trim();
    const place = String(payload.place || "").trim();
    const phone = String(payload.phone || "").trim();
    const amount = Number(payload.amount);

    if (!name || !place || isNaN(amount) || amount < 200) {
      return jsonResponse_({ ok: false, error: "Invalid contribution data (minimum Rs. 200)." });
    }

    const receiptId = String(payload.id || ("SKSSF-" + Date.now()));
    const createdAt = String(payload.createdAt || new Date().toISOString());
    const formattedDate = Utilities.formatDate(
      new Date(createdAt),
      Session.getScriptTimeZone() || "Asia/Kolkata",
      "dd MMM yyyy, hh:mm a"
    );
    const utr = String(payload.utr || "").trim();
    const screenshotUrl = saveScreenshotToDrive_(payload.screenshot || "", receiptId, name);
    if (!screenshotUrl) {
      return jsonResponse_({ ok: false, error: "Payment screenshot is required before saving." });
    }

    const sheet = getOrCreateSheet_();
    sheet.appendRow([
      receiptId,
      formattedDate,
      name,
      place,
      amount,
      utr,
      screenshotUrl,
      createdAt,
      phone
    ]);

    return jsonResponse_({
      ok: true,
      id: receiptId,
      screenshotUrl: screenshotUrl
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}
