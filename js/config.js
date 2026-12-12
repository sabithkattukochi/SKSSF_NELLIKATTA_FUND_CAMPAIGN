/**
 * Campaign Configuration for SKSSF NELLIKATTA പ്രവർത്തന ഫണ്ട് സമാഹരണം
 * Update `upiId` with your official UPI ID (e.g., "yourname@okaxis"),
 * `staticQrImage` with your QR image path if desired, and `googleScriptUrl` with your Apps Script Web App URL.
 */
window.CAMPAIGN_CONFIG = {
  organizationName: "SKSSF NELLIKATTA",
  campaignTitle: "SKSSF NELLIKATTA പ്രവർത്തന ഫണ്ട് സമാഹരണം",
  campaignSubtitle: "Samastha Kerala Sunni Students Federation • Nellikatta Unit",
  campaignDate: "December 15 – 31",
  // Set your official UPI ID here so dynamic amount-locked QR codes auto-fill the exact amount
  upiId: "",
  payeeName: "SKSSF Nellikatta Unit",
  transactionNotePrefix: "SKSSF Nellikatta Fund",
  // Optional fallback static QR image path (e.g. "assets/qr-code.png")
  staticQrImage: "",
  // Google Apps Script Web App URL (ends with /exec) to save all donor data & screenshots centrally
  googleScriptUrl: "https://script.google.com/macros/s/AKfycbyUN8j2xse0QuIcowmRmhWVfUNpq63-7KZuwS4Fwa0onrRef7LY8eSshhj2QPJeunqh/exec",
  // Minimum allowed contribution in INR
  minAmount: 200,
  // Quick-select preset amounts in INR
  presetAmounts: [200, 300, 400, 500, 1000, 1500, 2000],
  // Default Admin PIN (organizers can change it inside Organizer Settings)
  defaultAdminPin: "12101210"
};
