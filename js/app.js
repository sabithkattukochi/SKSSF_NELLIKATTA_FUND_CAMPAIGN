(function () {
  "use strict";

  const STORAGE_KEYS = {
    RECORDS: "skssf_nellikatta_contributions_v1",
    SETTINGS: "skssf_nellikatta_settings_v1"
  };

  const baseConfig = window.CAMPAIGN_CONFIG || {};
  const MIN_AMOUNT = Number(baseConfig.minAmount) || 200;
  const PRESET_AMOUNTS = Array.isArray(baseConfig.presetAmounts)
    ? baseConfig.presetAmounts
    : [200, 300, 400, 500, 1000, 1500, 2000];

  const state = {
    currentStep: 1,
    name: "",
    place: "",
    phone: "",
    amount: 500,
    screenshotDataUrl: null,
    screenshotName: "",
    screenshotSizeLabel: "",
    qrMode: "dynamic", // "dynamic" | "static"
    adminUnlocked: false,
    remoteRecords: null
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function loadSettings() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS) || "{}");
    } catch (_) {
      saved = {};
    }
    return {
      upiId: (saved.upiId !== undefined ? saved.upiId : baseConfig.upiId || "").trim(),
      payeeName: (saved.payeeName !== undefined ? saved.payeeName : baseConfig.payeeName || "SKSSF Nellikatta Unit").trim(),
      staticQrDataUrl: saved.staticQrDataUrl !== undefined ? saved.staticQrDataUrl : (baseConfig.staticQrImage || ""),
      googleScriptUrl: (saved.googleScriptUrl !== undefined ? saved.googleScriptUrl : baseConfig.googleScriptUrl || "").trim(),
      adminPin: saved.adminPin || baseConfig.defaultAdminPin || "1234"
    };
  }

  async function postToGoogleScript(url, payload) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      throw new Error(`Server returned HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!data || !data.ok) {
      throw new Error((data && data.error) || "Google Apps Script request failed.");
    }
    return data;
  }

  function saveSettings(settings) {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  }

  function loadRecords() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.RECORDS) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveRecords(records) {
    localStorage.setItem(STORAGE_KEYS.RECORDS, JSON.stringify(records));
  }

  function formatINR(value) {
    return "₹" + Number(value).toLocaleString("en-IN");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function updateAdminStats(records) {
    if (!state.adminUnlocked) return;
    const list = Array.isArray(records) ? records : [];
    const total = list.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    $("adminTotalCollected").textContent = formatINR(total);
    $("adminTotalDonors").textContent = String(list.length);
  }

  function goToStep(step) {
    state.currentStep = step;
    document.querySelectorAll(".step-panel").forEach((panel, idx) => {
      panel.classList.toggle("active", idx + 1 === step);
    });
    document.querySelectorAll(".step-item").forEach((item) => {
      const s = Number(item.dataset.step);
      item.classList.toggle("active", s === step);
      item.classList.toggle("completed", s < step);
    });

    if (step === 2) {
      $("chipName1").textContent = state.name;
      $("chipPlace1").textContent = state.phone ? `${state.place} • ${state.phone}` : state.place;
    } else if (step === 3) {
      $("chipName2").textContent = state.name;
      $("chipPlace2").textContent = state.phone ? `${state.place} • ${state.phone}` : state.place;
      renderPaymentStep();
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Step 1: Name, Place & Optional Phone
  function initStep1() {
    const form = $("step1Form");
    const nameInput = $("donorName");
    const placeInput = $("donorPlace");
    const phoneInput = $("donorPhone");

    nameInput.addEventListener("input", () => {
      nameInput.classList.remove("invalid");
      $("donorNameError").classList.remove("visible");
    });
    placeInput.addEventListener("input", () => {
      placeInput.classList.remove("invalid");
      $("donorPlaceError").classList.remove("visible");
    });
    phoneInput.addEventListener("input", () => {
      phoneInput.classList.remove("invalid");
      $("donorPhoneError").classList.remove("visible");
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = nameInput.value.trim();
      const place = placeInput.value.trim();
      const phone = phoneInput.value.trim();
      let valid = true;

      if (!name) {
        nameInput.classList.add("invalid");
        $("donorNameError").classList.add("visible");
        valid = false;
      }
      if (!place) {
        placeInput.classList.add("invalid");
        $("donorPlaceError").classList.add("visible");
        valid = false;
      }
      if (phone) {
        const digitsOnly = phone.replace(/\D/g, "");
        if (!/^[+\d\s()-]{7,20}$/.test(phone) || digitsOnly.length < 7 || digitsOnly.length > 15) {
          phoneInput.classList.add("invalid");
          $("donorPhoneError").classList.add("visible");
          valid = false;
        }
      }
      if (!valid) return;

      state.name = name;
      state.place = place;
      state.phone = phone;
      goToStep(2);
    });
  }

  // Step 2: Amount Selection (>= 200)
  function initStep2() {
    const grid = $("amountPresetGrid");
    const customInput = $("customAmountInput");
    const amountError = $("amountError");
    const selectedDisplay = $("selectedAmountDisplay");

    function renderPresetButtons() {
      grid.innerHTML = "";
      PRESET_AMOUNTS.forEach((amt) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "amount-pill" + (state.amount === amt ? " selected" : "");
        btn.textContent = formatINR(amt);
        btn.dataset.amount = String(amt);
        btn.addEventListener("click", () => {
          state.amount = amt;
          customInput.value = String(amt);
          syncAmountUI(true);
        });
        grid.appendChild(btn);
      });
    }

    function validateAmount(val) {
      if (val === "" || val === null || val === undefined) {
        return { ok: false, msg: `Please select or enter an amount (minimum ${formatINR(MIN_AMOUNT)}).` };
      }
      const num = Number(val);
      if (!Number.isFinite(num) || num < MIN_AMOUNT) {
        return { ok: false, msg: `Minimum contribution amount is ${formatINR(MIN_AMOUNT)}.` };
      }
      return { ok: true, value: Math.round(num) };
    }

    function syncAmountUI(hideError) {
      document.querySelectorAll(".amount-pill").forEach((pill) => {
        pill.classList.toggle("selected", Number(pill.dataset.amount) === state.amount);
      });
      const check = validateAmount(customInput.value);
      if (check.ok) {
        selectedDisplay.textContent = formatINR(check.value);
        customInput.classList.remove("invalid");
        amountError.classList.remove("visible");
      } else {
        selectedDisplay.textContent = "Invalid (< ₹200)";
        if (!hideError) {
          customInput.classList.add("invalid");
          amountError.textContent = check.msg;
          amountError.classList.add("visible");
        }
      }
    }

    customInput.value = String(state.amount);
    renderPresetButtons();
    syncAmountUI(true);

    customInput.addEventListener("input", () => {
      const raw = customInput.value.trim();
      const num = Number(raw);
      state.amount = Number.isFinite(num) ? Math.round(num) : 0;
      syncAmountUI(false);
    });

    $("toStep3Btn").addEventListener("click", () => {
      const check = validateAmount(customInput.value.trim());
      if (!check.ok) {
        customInput.classList.add("invalid");
        amountError.textContent = check.msg;
        amountError.classList.add("visible");
        customInput.focus();
        return;
      }
      state.amount = check.value;
      goToStep(3);
    });
  }

  function renderPaymentStep() {
    const settings = loadSettings();
    const hasStatic = Boolean(settings.staticQrDataUrl);

    $("payAmountBadge").textContent = formatINR(state.amount);
    $("scanQrAmount").textContent = formatINR(state.amount);

    const staticImg = $("staticQrImg");
    const placeholder = $("qrPlaceholder");
    const configAlert = $("qrConfigAlert");
    const scanQrCta = $("scanQrCta");
    const downloadQrBtn = $("downloadQrBtn");
    const qrNoteText = $("qrNoteText");

    if (!hasStatic) {
      staticImg.style.display = "none";
      placeholder.style.display = "block";
      configAlert.style.display = "block";
      scanQrCta.style.display = "none";
      downloadQrBtn.style.display = "none";
      qrNoteText.textContent = "Waiting for organizer QR image in Organizer Panel.";
      return;
    }

    configAlert.style.display = "none";
    placeholder.style.display = "none";
    staticImg.src = settings.staticQrDataUrl;
    staticImg.style.display = "block";
    scanQrCta.style.display = "inline-flex";
    downloadQrBtn.style.display = "inline-flex";
    qrNoteText.textContent = `Scan or download the QR code above and pay ${formatINR(state.amount)} using GPay, PhonePe, Paytm, or BHIM.`;
  }

  function compressImageToDataUrl(file, maxWidth, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read file."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Invalid image file."));
        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function initStep3() {
    $("downloadQrBtn").addEventListener("click", async () => {
      const settings = loadSettings();
      const src = settings.staticQrDataUrl;
      if (!src) return;
      const btn = $("downloadQrBtn");
      try {
        const res = await fetch(src);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "SKSSF_Nellikatta_Payment_QR.png";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        btn.textContent = "Downloaded ✓";
        setTimeout(() => (btn.textContent = "⬇ Download QR Code"), 2000);
      } catch (_) {
        const a = document.createElement("a");
        a.href = src;
        a.download = "SKSSF_Nellikatta_Payment_QR.png";
        a.click();
      }
    });

    // Required Screenshot Upload
    const uploadZone = $("uploadZone");
    const fileInput = $("screenshotInput");
    const previewWrap = $("uploadPreview");
    const screenshotError = $("screenshotError");

    function clearScreenshot() {
      state.screenshotDataUrl = null;
      state.screenshotName = "";
      state.screenshotSizeLabel = "";
      fileInput.value = "";
      previewWrap.classList.remove("visible");
    }

    async function handleFile(file) {
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        alert("Please select a valid image file (PNG, JPG, WebP).");
        return;
      }
      try {
        const compressedUrl = await compressImageToDataUrl(file, 900, 0.75);
        state.screenshotDataUrl = compressedUrl;
        state.screenshotName = file.name;
        const approxKb = Math.round((compressedUrl.length * 3) / 4 / 1024);
        state.screenshotSizeLabel = `${approxKb} KB (saved)`;
        $("previewThumb").src = compressedUrl;
        $("previewFileName").textContent = file.name;
        $("previewFileSize").textContent = state.screenshotSizeLabel;
        previewWrap.classList.add("visible");
        uploadZone.classList.remove("invalid");
        screenshotError.classList.remove("visible");
      } catch (err) {
        alert(err.message || "Unable to process screenshot image.");
      }
    }

    uploadZone.addEventListener("click", () => fileInput.click());
    uploadZone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fileInput.click();
      }
    });
    uploadZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      uploadZone.classList.add("dragover");
    });
    uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("dragover"));
    uploadZone.addEventListener("drop", (e) => {
      e.preventDefault();
      uploadZone.classList.remove("dragover");
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFile(e.dataTransfer.files[0]);
      }
    });
    fileInput.addEventListener("change", () => {
      if (fileInput.files && fileInput.files[0]) {
        handleFile(fileInput.files[0]);
      }
    });
    $("removeScreenshotBtn").addEventListener("click", clearScreenshot);

    // Submit Contribution — save all details ONLY after all tasks (Name, Place, Amount >= 200, Screenshot) are complete
    $("submitContributionBtn").addEventListener("click", async () => {
      if (!state.name || !state.place) {
        goToStep(1);
        return;
      }
      if (!Number.isFinite(state.amount) || state.amount < MIN_AMOUNT) {
        goToStep(2);
        return;
      }
      if (!state.screenshotDataUrl) {
        uploadZone.classList.add("invalid");
        screenshotError.classList.add("visible");
        uploadZone.scrollIntoView({ behavior: "smooth", block: "center" });
        uploadZone.focus();
        return;
      }

      const submitBtn = $("submitContributionBtn");
      const originalLabel = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = "Submitting Contribution...";

      const now = new Date();
      const yyyymmdd = now.toISOString().slice(0, 10).replace(/-/g, "");
      const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
      const record = {
        id: `SKSSF-${yyyymmdd}-${rand}`,
        name: state.name,
        place: state.place,
        phone: state.phone || "",
        amount: state.amount,
        utr: $("txnNoteInput").value.trim(),
        screenshot: state.screenshotDataUrl || "",
        createdAt: now.toISOString(),
        syncStatus: "Saved locally in browser"
      };

      const settings = loadSettings();
      if (settings.googleScriptUrl) {
        try {
          const remoteRes = await postToGoogleScript(settings.googleScriptUrl, {
            action: "submit",
            id: record.id,
            name: record.name,
            place: record.place,
            phone: record.phone,
            amount: record.amount,
            utr: record.utr,
            screenshot: record.screenshot,
            createdAt: record.createdAt
          });
          if (remoteRes.screenshotUrl) {
            record.screenshotUrl = remoteRes.screenshotUrl;
          }
          record.syncStatus = "Synced to Organizer Google Sheet ✓";
        } catch (err) {
          record.syncStatus = "Saved locally (Google Sheet sync failed — check connection)";
          console.warn("Google Sheet sync error:", err);
        }
      }

      const records = loadRecords();
      records.unshift(record);
      try {
        saveRecords(records);
      } catch (err) {
        if (record.screenshotUrl) {
          // Already saved with screenshot in Google Drive; store lightweight local cache
          record.screenshot = "";
          try {
            saveRecords(records);
          } catch (_) {
            // Ignore local cache full when remote Google Sheet save succeeded
          }
        } else if (!settings.googleScriptUrl) {
          alert("Browser storage is full. Please export & clear old records in Organizer Panel before saving.");
          submitBtn.disabled = false;
          submitBtn.textContent = originalLabel;
          return;
        }
      }

      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
      showReceipt(record);
      clearScreenshot();
      $("txnNoteInput").value = "";
      goToStep(4);
    });
  }

  function showReceipt(record) {
    $("recId").textContent = record.id;
    $("recName").textContent = record.name;
    $("recPlace").textContent = record.place;
    if (record.phone) {
      $("recPhoneRow").style.display = "flex";
      $("recPhone").textContent = record.phone;
    } else {
      $("recPhoneRow").style.display = "none";
    }
    $("recAmount").textContent = formatINR(record.amount);
    $("recDate").textContent = new Date(record.createdAt).toLocaleString("en-IN");
    $("recScreenshotStatus").textContent = (record.screenshot || record.screenshotUrl)
      ? "Attached ✓"
      : "Not attached (Optional)";
    $("recSyncStatus").textContent = record.syncStatus || "Saved";
    if (record.utr) {
      $("recTxnRow").style.display = "flex";
      $("recTxn").textContent = record.utr;
    } else {
      $("recTxnRow").style.display = "none";
    }
    const posterLink = $("createPosterLink");
    if (posterLink) {
      posterLink.href = `poster.html?name=${encodeURIComponent(record.name || "")}`;
    }
  }

  function initStep4() {
    $("printReceiptBtn").addEventListener("click", () => window.print());
    $("shareWhatsappBtn").addEventListener("click", async () => {
      const shareUrl = window.location.protocol.startsWith("http")
        ? `${window.location.origin}${window.location.pathname}`
        : "https://skssf-nellikatta-fund-campaign.vercel.app/";
      const msg = `*SKSSF NELLIKATTA പ്രവർത്തന ഫണ്ട് സമാഹരണം* (December 15 – 31)\n\nഞാനും പങ്കാളിയായി! നിങ്ങളുടെ സംഭാവനയും പോസ്റ്ററും ഇവിടെ നൽകാം:\n${shareUrl}`;
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");

      if (isMobile && navigator.share) {
        try {
          await navigator.share({
            title: "SKSSF NELLIKATTA പ്രവർത്തന ഫണ്ട് സമാഹരണം",
            text: msg,
            url: shareUrl
          });
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return;
        }
      }

      const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
      if (isMobile) {
        window.location.href = whatsappUrl;
      } else {
        const popup = window.open(whatsappUrl, "_blank", "noopener,noreferrer");
        if (!popup) window.location.href = whatsappUrl;
      }
    });
    $("newContributionBtn").addEventListener("click", () => {
      $("donorName").value = "";
      $("donorPlace").value = "";
      $("donorPhone").value = "";
      state.name = "";
      state.place = "";
      state.phone = "";
      state.amount = 500;
      $("customAmountInput").value = "500";
      document.querySelectorAll(".amount-pill").forEach((pill) => {
        pill.classList.toggle("selected", Number(pill.dataset.amount) === 500);
      });
      $("selectedAmountDisplay").textContent = formatINR(500);
      goToStep(1);
    });
  }

  // Organizer / Admin Panel
  function initAdmin() {
    const modal = $("adminModal");
    const lightbox = $("lightboxModal");

    function getActiveRecords() {
      const settings = loadSettings();
      if (settings.googleScriptUrl && Array.isArray(state.remoteRecords)) {
        return state.remoteRecords;
      }
      return loadRecords();
    }

    async function refreshAdminRecords() {
      const settings = loadSettings();
      const statusBox = $("adminSourceStatus");
      const statusSpan = statusBox.querySelector("span");
      const refreshBtn = $("refreshRecordsBtn");

      if (!settings.googleScriptUrl) {
        state.remoteRecords = null;
        statusSpan.textContent = "Source: Local Browser Storage (Google Sheet not linked yet)";
        refreshBtn.style.display = "none";
        renderRecordsTable();
        return;
      }

      refreshBtn.style.display = "inline-block";
      statusSpan.textContent = "Loading live records from Google Sheet...";
      try {
        const res = await postToGoogleScript(settings.googleScriptUrl, {
          action: "records",
          pin: settings.adminPin
        });
        state.remoteRecords = Array.isArray(res.records) ? res.records : [];
        statusSpan.textContent = `Source: Live Google Sheet (${state.remoteRecords.length} records)`;
      } catch (err) {
        state.remoteRecords = null;
        statusSpan.textContent = `Google Sheet error (${err.message}) — showing local cache`;
      }
      renderRecordsTable();
    }

    function renderRecordsTable() {
      const query = $("adminSearchInput").value.trim().toLowerCase();
      const records = getActiveRecords();
      updateAdminStats(records);
      const filtered = records.filter(
        (r) =>
          (r.name || "").toLowerCase().includes(query) ||
          (r.place || "").toLowerCase().includes(query) ||
          (r.phone || "").toLowerCase().includes(query) ||
          (r.id || "").toLowerCase().includes(query)
      );

      const tbody = $("adminRecordsBody");
      tbody.innerHTML = "";
      $("adminEmptyState").style.display = filtered.length === 0 ? "block" : "none";

      const settings = loadSettings();
      const isRemote = Boolean(settings.googleScriptUrl && Array.isArray(state.remoteRecords));

      filtered.forEach((rec) => {
        const tr = document.createElement("tr");
        const dateStr = rec.displayDate || new Date(rec.createdAt).toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit"
        });

        tr.innerHTML = `
          <td>${escapeHtml(dateStr)}</td>
          <td><strong>${escapeHtml(rec.name)}</strong><br><small style="color:var(--text-muted)">${escapeHtml(rec.id)}</small></td>
          <td>${escapeHtml(rec.place)}</td>
          <td>${rec.phone ? escapeHtml(rec.phone) : "<span style='color:var(--text-muted)'>-</span>"}</td>
          <td><strong>${escapeHtml(formatINR(rec.amount))}</strong></td>
          <td>${rec.utr ? escapeHtml(rec.utr) : "<span style='color:var(--text-muted)'>-</span>"}</td>
          <td class="ss-cell"></td>
          <td><button type="button" class="btn-sm btn-sm-danger" data-del-id="${escapeHtml(rec.id)}">Delete</button></td>
        `;

        const ssCell = tr.querySelector(".ss-cell");
        if (rec.screenshotUrl) {
          const link = document.createElement("a");
          link.href = rec.screenshotUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.className = "btn-sm btn-sm-outline";
          link.style.textDecoration = "none";
          link.textContent = "Drive ↗";
          ssCell.appendChild(link);
        } else if (rec.screenshot) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "thumb-btn";
          btn.title = "View payment screenshot";
          btn.innerHTML = `<img src="${rec.screenshot}" alt="Screenshot" />`;
          btn.addEventListener("click", () => {
            $("lightboxTitle").textContent = `${rec.name} — ${formatINR(rec.amount)}`;
            $("lightboxImg").src = rec.screenshot;
            lightbox.classList.add("open");
          });
          ssCell.appendChild(btn);
        } else {
          ssCell.innerHTML = "<span style='color:var(--text-muted)'>None</span>";
        }

        tr.querySelector("[data-del-id]").addEventListener("click", async () => {
          if (!confirm(`Delete contribution record for ${rec.name}?`)) return;
          if (isRemote) {
            try {
              await postToGoogleScript(settings.googleScriptUrl, {
                action: "delete",
                pin: settings.adminPin,
                id: rec.id
              });
              await refreshAdminRecords();
            } catch (err) {
              alert("Could not delete from Google Sheet: " + err.message);
            }
          } else {
            const remaining = loadRecords().filter((item) => item.id !== rec.id);
            saveRecords(remaining);
            renderRecordsTable();
          }
        });

        tbody.appendChild(tr);
      });
    }

    function populateSettingsForm() {
      const settings = loadSettings();
      $("settingPayeeName").value = settings.payeeName;
      $("settingGoogleScriptUrl").value = settings.googleScriptUrl;
      $("settingAdminPin").value = "";
      $("scriptTestResult").textContent = settings.googleScriptUrl
        ? "Google Sheet URL configured. Click Test Connection to verify."
        : "See GOOGLE_SHEETS_SETUP.md for 2-minute setup steps.";
      if (settings.staticQrDataUrl) {
        $("settingStaticQrPreview").src = settings.staticQrDataUrl;
        $("settingStaticQrPreviewWrap").style.display = "flex";
      } else {
        $("settingStaticQrPreviewWrap").style.display = "none";
      }
    }

    $("openAdminBtn").addEventListener("click", () => {
      modal.classList.add("open");
      if (state.adminUnlocked) {
        $("adminPinGate").style.display = "none";
        $("adminContent").style.display = "block";
        refreshAdminRecords();
        populateSettingsForm();
      } else {
        $("adminPinGate").style.display = "block";
        $("adminContent").style.display = "none";
        $("adminPinInput").value = "";
        $("adminPinError").classList.remove("visible");
      }
    });

    $("closeAdminBtn").addEventListener("click", () => modal.classList.remove("open"));
    $("closeLightboxBtn").addEventListener("click", () => lightbox.classList.remove("open"));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.classList.remove("open");
    });
    lightbox.addEventListener("click", (e) => {
      if (e.target === lightbox) lightbox.classList.remove("open");
    });

    $("adminPinForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const settings = loadSettings();
      if ($("adminPinInput").value === settings.adminPin) {
        state.adminUnlocked = true;
        $("adminPinGate").style.display = "none";
        $("adminContent").style.display = "block";
        refreshAdminRecords();
        populateSettingsForm();
      } else {
        $("adminPinError").classList.add("visible");
      }
    });

    $("refreshRecordsBtn").addEventListener("click", refreshAdminRecords);

    // Tabs
    document.querySelectorAll("[data-admin-tab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.dataset.adminTab;
        document.querySelectorAll("[data-admin-tab]").forEach((t) => t.classList.toggle("active", t === tab));
        $("adminTabRecords").style.display = target === "records" ? "block" : "none";
        $("adminTabSettings").style.display = target === "settings" ? "block" : "none";
      });
    });

    $("adminSearchInput").addEventListener("input", renderRecordsTable);

    // Export CSV
    $("exportCsvBtn").addEventListener("click", () => {
      const records = getActiveRecords();
      if (!records.length) {
        alert("No contributions to export yet.");
        return;
      }
      const headers = ["Receipt ID", "Name", "Place", "Phone", "Amount (INR)", "Reference/UTR", "Screenshot / Drive Link", "Date Time"];
      const csvCell = (val) => `"${String(val || "").replace(/"/g, '""')}"`;
      const rows = records.map((r) => [
        csvCell(r.id),
        csvCell(r.name),
        csvCell(r.place),
        csvCell(r.phone),
        csvCell(r.amount),
        csvCell(r.utr),
        csvCell(r.screenshotUrl || (r.screenshot ? "Local Screenshot" : "No")),
        csvCell(r.displayDate || new Date(r.createdAt).toLocaleString("en-IN"))
      ].join(","));

      const csvContent = "\uFEFF" + [headers.map(csvCell).join(","), ...rows].join("\r\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `SKSSF_Nellikatta_Funds_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // Export JSON
    $("exportJsonBtn").addEventListener("click", () => {
      const records = getActiveRecords();
      if (!records.length) {
        alert("No contributions to export yet.");
        return;
      }
      const blob = new Blob([JSON.stringify(records, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `SKSSF_Nellikatta_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // Clear All (Local Cache)
    $("clearRecordsBtn").addEventListener("click", () => {
      if (!confirm("Clear local browser records? (Note: Google Sheet rows are preserved and can be managed directly in Google Sheets.)")) return;
      saveRecords([]);
      renderRecordsTable();
    });

    // Test Google Apps Script URL
    $("testScriptBtn").addEventListener("click", async () => {
      const url = $("settingGoogleScriptUrl").value.trim();
      const resultEl = $("scriptTestResult");
      if (!url) {
        resultEl.textContent = "Please paste your Google Apps Script Web App URL first.";
        resultEl.style.color = "var(--danger)";
        return;
      }
      resultEl.textContent = "Testing connection...";
      resultEl.style.color = "var(--text-secondary)";
      try {
        const res = await fetch(url);
        const data = await res.json();
        if (data && data.ok) {
          resultEl.textContent = "Connected ✓ Google Apps Script endpoint is active.";
          resultEl.style.color = "var(--success)";
        } else {
          throw new Error((data && data.error) || "Unexpected response");
        }
      } catch (err) {
        resultEl.textContent = `Connection failed: ${err.message}. Check that Web App access is set to "Anyone".`;
        resultEl.style.color = "var(--danger)";
      }
    });

    // Static QR file upload inside settings
    $("settingStaticQrFile").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const dataUrl = await compressImageToDataUrl(file, 600, 0.9);
        const current = loadSettings();
        current.staticQrDataUrl = dataUrl;
        saveSettings(current);
        populateSettingsForm();
        if (state.currentStep === 3) renderPaymentStep();
      } catch (err) {
        alert(err.message || "Could not load QR image.");
      }
    });

    $("removeStaticQrBtn").addEventListener("click", () => {
      const current = loadSettings();
      current.staticQrDataUrl = "";
      saveSettings(current);
      $("settingStaticQrFile").value = "";
      populateSettingsForm();
      if (state.currentStep === 3) renderPaymentStep();
    });

    $("settingsForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const current = loadSettings();
      current.payeeName = $("settingPayeeName").value.trim() || "SKSSF Nellikatta Unit";
      current.googleScriptUrl = $("settingGoogleScriptUrl").value.trim();
      const newPin = $("settingAdminPin").value.trim();
      if (newPin) current.adminPin = newPin;
      saveSettings(current);
      if (state.currentStep === 3) renderPaymentStep();
      await refreshAdminRecords();
      alert("Campaign & QR settings saved!");
    });
  }

  // Navigation buttons with data-goto
  function initNavLinks() {
    document.querySelectorAll("[data-goto]").forEach((btn) => {
      btn.addEventListener("click", () => {
        goToStep(Number(btn.dataset.goto));
      });
    });
  }

  // Bootstrap
  document.addEventListener("DOMContentLoaded", () => {
    if (baseConfig.campaignTitle) {
      $("campaignTitle").textContent = baseConfig.campaignTitle;
      $("receiptOrgSubtitle").textContent = baseConfig.campaignTitle;
    }
    if (baseConfig.campaignSubtitle) $("campaignSubtitle").textContent = baseConfig.campaignSubtitle;
    if (baseConfig.organizationName) $("orgBadgeText").textContent = baseConfig.organizationName;
    if (baseConfig.campaignDate) {
      $("campaignDateText").textContent = baseConfig.campaignDate;
      $("receiptCampaignDate").textContent = baseConfig.campaignDate;
    }

    initNavLinks();
    initStep1();
    initStep2();
    initStep3();
    initStep4();
    initAdmin();
  });
})();
