# Google Sheets + Google Drive Setup (SKSSF Nellikatta)

Connect your Google account so **every contribution submitted from any phone** goes directly into your Google Sheet and saves optional payment screenshots into your Google Drive.

## Step 1: Create Your Google Sheet
1. Go to [Google Sheets](https://sheets.google.com) and create a new spreadsheet (e.g. `SKSSF Nellikatta Fund Collection`).
2. In the top menu, click **Extensions → Apps Script**.

## Step 2: Paste the Backend Script
1. Delete any placeholder code in `Code.gs`.
2. Open [google-apps-script/Code.gs](google-apps-script/Code.gs) from this project, copy all of its code, and paste it into the Apps Script editor.
3. *(Recommended)* Change `const ADMIN_PIN = "1234";` on line 16 to your own secret organizer PIN (and use the same PIN in `js/config.js` or Organizer Panel).
4. Click **Save** (`Ctrl+S`).

## Step 3: Deploy as a Web App
1. Click **Deploy → New deployment**.
2. Click the gear icon next to **Select type** and choose **Web app**.
3. Set:
   - **Description:** `SKSSF Nellikatta Fund API`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
4. Click **Deploy** and authorize Google Sheets & Google Drive permissions when prompted (click *Advanced → Go to ... (unsafe)* if Google shows an unverified personal script warning).
5. Copy the **Web app URL** (it starts with `https://script.google.com/macros/s/` and ends with `/exec`).

## Step 4: Connect the Website
Paste the Web App URL in **one of two places**:
- **Permanent (for all donors when you host the site):** Open `js/config.js` and set:
  ```js
  upiId: "your-upi-id@bank",
  googleScriptUrl: "https://script.google.com/macros/s/YOUR_SCRIPT_ID/exec",
  ```
- **Or in the browser (for quick testing):** Open **⚙ Organizer Panel → Campaign & QR Setup**, paste the URL, click **Test Connection**, and click **Save Settings**.

## What Gets Saved Where
- **Money:** Goes directly to your UPI ID / QR bank account.
- **Donor Rows (`Receipt ID`, `Date & Time`, `Name`, `Place`, `Amount`, `UTR`, `Screenshot Link`):** Saved in the **Contributions** tab of your Google Sheet.
- **Payment Screenshots (optional):** Saved inside a folder named **`SKSSF Nellikatta Payment Screenshots`** in your Google Drive.
