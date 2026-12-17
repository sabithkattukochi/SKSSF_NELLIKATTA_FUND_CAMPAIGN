(function () {
  "use strict";

  const {
    POSTER_WIDTH,
    POSTER_HEIGHT,
    PHOTO_SLOT,
    THEMES,
    clearTextCache,
    renderPoster,
  } = window.CampaignPoster;

  const state = {
    themeId: "emerald",
    supporterName: "",
    posterTitle: "പ്രവർത്തന ഫണ്ട് സമാഹരണം",
    campaignDate: "DECEMBER 15 - January 15 2027",
    badgeText: "ഞാനും പങ്കാളിയായി",
    photoImg: null,
    photo: {
      offsetX: 0,
      offsetY: 0,
      zoom: 1,
      rotation: 0,
      flipH: false,
    },
  };

  const assets = {
    flagImg: null,
  };

  let toastTimer = null;

  const el = {
    themePills: Array.from(document.querySelectorAll(".theme-pill")),
    previewThemeLabel: document.getElementById("previewThemeLabel"),
    btnTapCirclePrompt: document.getElementById("btnTapCirclePrompt"),
    previewCanvas: document.getElementById("previewCanvas"),
    inputSupporterName: document.getElementById("inputSupporterName"),
    photoDropZone: document.getElementById("photoDropZone"),
    photoInput: document.getElementById("photoInput"),
    photoUploadLabel: document.getElementById("photoUploadLabel"),
    photoAdjustPanel: document.getElementById("photoAdjustPanel"),
    photoStatus: document.getElementById("photoStatus"),
    btnRemovePhoto: document.getElementById("btnRemovePhoto"),
    zoomRange: document.getElementById("zoomRange"),
    zoomValue: document.getElementById("zoomValue"),
    rotateRange: document.getElementById("rotateRange"),
    rotateValue: document.getElementById("rotateValue"),
    btnFlipH: document.getElementById("btnFlipH"),
    btnCenterPhoto: document.getElementById("btnCenterPhoto"),
    btnDownload: document.getElementById("btnDownload"),
    btnWhatsappShare: document.getElementById("btnWhatsappShare"),
    btnTopShare: document.getElementById("btnTopShare"),
    toast: document.getElementById("toast"),
  };

  const ctx = el.previewCanvas.getContext("2d");

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 3200);
  }

  function render() {
    const theme = THEMES[state.themeId] || THEMES.emerald;
    el.previewThemeLabel.textContent = `LIVE POSTER PREVIEW (${theme.label.toUpperCase()})`;
    el.previewCanvas.classList.toggle("has-photo", Boolean(state.photoImg));
    el.btnTapCirclePrompt.textContent = state.photoImg
      ? "ഫോട്ടോ മാറ്റുക (Change Photo)"
      : "വട്ടത്തിൽ തൊട്ട് ഫോട്ടോ ചേർക്കാം";
    renderPoster(ctx, state, assets, { isExport: false });
  }

  function resetPhotoTransforms() {
    state.photo.offsetX = 0;
    state.photo.offsetY = 0;
    state.photo.zoom = 1;
    state.photo.rotation = 0;
    state.photo.flipH = false;
    el.zoomRange.value = "1";
    el.zoomValue.textContent = "100%";
    el.rotateRange.value = "0";
    el.rotateValue.textContent = "0°";
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Could not read file."));
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load image."));
      img.src = src;
    });
  }

  function downscaleImageIfNeeded(img, maxDim) {
    const maxSide = Math.max(img.width, img.height);
    if (maxSide <= maxDim) {
      return Promise.resolve(img);
    }
    const scale = maxDim / maxSide;
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const cCtx = c.getContext("2d");
    cCtx.drawImage(img, 0, 0, c.width, c.height);
    const scaledUrl = c.toDataURL("image/jpeg", 0.92);
    c.width = 0;
    c.height = 0;
    return loadImage(scaledUrl);
  }

  async function handlePhotoFile(file) {
    if (!file || (file.type && !file.type.startsWith("image/"))) {
      showToast("Please select a valid image file (JPG, PNG, WebP).");
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const rawImg = await loadImage(dataUrl);
      const img = await downscaleImageIfNeeded(rawImg, 1800);
      state.photoImg = img;
      el.photoUploadLabel.textContent = file.name || "Selected Photo";
      el.photoStatus.textContent = `Photo Ready (${img.width}×${img.height})`;
      el.photoAdjustPanel.hidden = false;
      resetPhotoTransforms();
      render();
      showToast("Photo added! Drag inside the circle to adjust framing.");
    } catch (err) {
      showToast(err.message || "Unable to load selected photo.");
    }
  }

  function clearPhoto() {
    state.photoImg = null;
    el.photoInput.value = "";
    el.photoUploadLabel.textContent = "+ Choose from Gallery or Camera";
    el.photoAdjustPanel.hidden = true;
    resetPhotoTransforms();
    render();
  }

  function slugify(value) {
    return (value || "poster")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function dataUrlToBlob(dataUrl) {
    const parts = dataUrl.split(",");
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : "image/png";
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }

  function renderExportBlobSync() {
    const offscreen = document.createElement("canvas");
    offscreen.width = POSTER_WIDTH;
    offscreen.height = POSTER_HEIGHT;
    const oCtx = offscreen.getContext("2d");
    renderPoster(oCtx, state, assets, { isExport: true });

    const dataUrl = offscreen.toDataURL("image/png");
    offscreen.width = 0;
    offscreen.height = 0;
    return dataUrlToBlob(dataUrl);
  }

  function downloadPoster() {
    let blob;
    try {
      blob = renderExportBlobSync();
    } catch (_) {
      showToast("Export failed. Please try again.");
      return;
    }
    const namePart = state.supporterName.trim()
      ? `-${slugify(state.supporterName)}`
      : "";
    const filename = `skssf-nellikatta-campaign${namePart}.png`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    showToast(`Downloaded ${filename}`);
  }

  function getCampaignShareUrl() {
    if (window.location.protocol.startsWith("http")) {
      return `${window.location.origin}${window.location.pathname.replace(/poster\.html$/i, "")}`;
    }
    return "https://skssf-nellikatta-fund-campaign.vercel.app/";
  }

  function buildShareMessage() {
    const nameLine = state.supporterName.trim()
      ? `*${state.supporterName.trim()}* — `
      : "";
    return `${nameLine}*SKSSF NELLIKATTA UNIT — പ്രവർത്തന ഫണ്ട് സമാഹരണം (${state.campaignDate})*.\n\nഞാനും പങ്കാളിയായി! നിങ്ങളുടെ പങ്കാളിത്തവും പോസ്റ്ററും ഇവിടെ നൽകൂ:\n${getCampaignShareUrl()}`;
  }

  function openWhatsappFallback(message) {
    const encoded = encodeURIComponent(message);
    const whatsappUrl = `https://api.whatsapp.com/send?text=${encoded}`;
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");

    if (isMobile) {
      window.location.href = whatsappUrl;
      return;
    }

    const popup = window.open(whatsappUrl, "_blank", "noopener,noreferrer");
    if (!popup) {
      window.location.href = whatsappUrl;
    }
  }

  async function shareOnWhatsapp() {
    const message = buildShareMessage();
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");

    // On mobile browsers supporting Web Share with files, share the HD poster image directly to WhatsApp
    if (isMobile && navigator.share) {
      try {
        const blob = renderExportBlobSync();
        const file = new File([blob], "skssf-nellikatta-campaign.png", { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: "SKSSF Nellikatta Unit — പ്രവർത്തന ഫണ്ട് സമാഹരണം",
            text: message,
            files: [file],
          });
          return;
        }
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    try {
      openWhatsappFallback(message);
    } catch (_) {
      if (navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(message);
          showToast("Message copied! Paste in WhatsApp to share.");
          return;
        } catch (__) {}
      }
      downloadPoster();
      showToast("Poster downloaded! Share it from your Gallery to WhatsApp.");
    }
  }

  async function topShare() {
    const shareUrl = getCampaignShareUrl();
    let file = null;
    try {
      const blob = renderExportBlobSync();
      file = new File([blob], "skssf-nellikatta-campaign.png", { type: "image/png" });
    } catch (_) {}

    if (navigator.share) {
      try {
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: "SKSSF Nellikatta Unit — പ്രവർത്തന ഫണ്ട് സമാഹരണം",
            text: buildShareMessage(),
            files: [file],
          });
          return;
        }
        await navigator.share({
          title: "SKSSF Nellikatta Unit — പ്രവർത്തന ഫണ്ട് സമാഹരണം",
          text: buildShareMessage(),
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    if (navigator.clipboard && window.location.protocol.startsWith("http")) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast("Campaign link copied to clipboard!");
        return;
      } catch (_) {}
    }

    openWhatsappFallback(buildShareMessage());
  }

  function isPointInsidePhotoCircle(clientX, clientY) {
    const rect = el.previewCanvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * POSTER_WIDTH;
    const y = ((clientY - rect.top) / rect.height) * POSTER_HEIGHT;
    const dx = x - PHOTO_SLOT.cx;
    const dy = y - PHOTO_SLOT.cy;
    return Math.hypot(dx, dy) <= PHOTO_SLOT.radius + 14;
  }

  function bindCanvasInteractions() {
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;

    // Use click (not pointerdown) so iOS Safari reliably allows opening the file/photo picker
    el.previewCanvas.addEventListener("click", (e) => {
      if (!state.photoImg && isPointInsidePhotoCircle(e.clientX, e.clientY)) {
        el.photoInput.click();
      }
    });

    el.previewCanvas.addEventListener("pointerdown", (e) => {
      if (!state.photoImg) {
        return;
      }
      if (e.pointerType === "touch" && !isPointInsidePhotoCircle(e.clientX, e.clientY)) {
        return;
      }
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      if (el.previewCanvas.setPointerCapture) {
        try {
          el.previewCanvas.setPointerCapture(e.pointerId);
        } catch (_) {}
      }
    });

    el.previewCanvas.addEventListener("pointermove", (e) => {
      if (!isDragging || !state.photoImg) return;
      const rect = el.previewCanvas.getBoundingClientRect();
      const scaleX = POSTER_WIDTH / rect.width;
      const scaleY = POSTER_HEIGHT / rect.height;

      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;

      state.photo.offsetX += dx * scaleX;
      state.photo.offsetY += dy * scaleY;
      lastX = e.clientX;
      lastY = e.clientY;
      render();
    });

    const endDrag = (e) => {
      if (!isDragging) return;
      isDragging = false;
      if (el.previewCanvas.hasPointerCapture(e.pointerId)) {
        el.previewCanvas.releasePointerCapture(e.pointerId);
      }
    };

    el.previewCanvas.addEventListener("pointerup", endDrag);
    el.previewCanvas.addEventListener("pointercancel", endDrag);

    // Prevent page scroll on mobile only when dragging inside the photo circle
    let touchInCircle = false;
    el.previewCanvas.addEventListener(
      "touchstart",
      (e) => {
        if (state.photoImg && e.touches.length === 1) {
          const t = e.touches[0];
          touchInCircle = isPointInsidePhotoCircle(t.clientX, t.clientY);
        } else {
          touchInCircle = false;
        }
      },
      { passive: true }
    );
    el.previewCanvas.addEventListener(
      "touchmove",
      (e) => {
        if (touchInCircle && state.photoImg) {
          e.preventDefault();
        }
      },
      { passive: false }
    );
    el.previewCanvas.addEventListener("touchend", () => {
      touchInCircle = false;
    });

    el.previewCanvas.addEventListener(
      "wheel",
      (e) => {
        if (!state.photoImg) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.06 : -0.06;
        state.photo.zoom = Math.min(3, Math.max(0.5, Number((state.photo.zoom + delta).toFixed(2))));
        el.zoomRange.value = String(state.photo.zoom);
        el.zoomValue.textContent = `${Math.round(state.photo.zoom * 100)}%`;
        render();
      },
      { passive: false }
    );

    // Drag-and-drop onto canvas or dropzone
    [el.photoDropZone, el.previewCanvas].forEach((target) => {
      target.addEventListener("dragover", (e) => {
        e.preventDefault();
        el.photoDropZone.classList.add("drag-over");
      });
      target.addEventListener("dragleave", () => {
        el.photoDropZone.classList.remove("drag-over");
      });
      target.addEventListener("drop", (e) => {
        e.preventDefault();
        el.photoDropZone.classList.remove("drag-over");
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) handlePhotoFile(file);
      });
    });
  }

  function bindEvents() {
    el.themePills.forEach((pill) => {
      pill.addEventListener("click", () => {
        state.themeId = pill.dataset.theme;
        el.themePills.forEach((p) => {
          const active = p === pill;
          p.classList.toggle("active", active);
          p.setAttribute("aria-selected", String(active));
        });
        render();
      });
    });

    el.inputSupporterName.addEventListener("input", (e) => {
      state.supporterName = e.target.value;
      render();
    });

    el.photoInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handlePhotoFile(file);
    });

    el.btnTapCirclePrompt.addEventListener("click", () => {
      el.photoInput.click();
    });

    el.btnRemovePhoto.addEventListener("click", clearPhoto);

    el.zoomRange.addEventListener("input", (e) => {
      state.photo.zoom = Number(e.target.value);
      el.zoomValue.textContent = `${Math.round(state.photo.zoom * 100)}%`;
      render();
    });

    el.rotateRange.addEventListener("input", (e) => {
      state.photo.rotation = Number(e.target.value);
      el.rotateValue.textContent = `${state.photo.rotation}°`;
      render();
    });

    el.btnFlipH.addEventListener("click", () => {
      state.photo.flipH = !state.photo.flipH;
      render();
    });

    el.btnCenterPhoto.addEventListener("click", () => {
      state.photo.offsetX = 0;
      state.photo.offsetY = 0;
      render();
    });

    el.btnDownload.addEventListener("click", downloadPoster);
    el.btnWhatsappShare.addEventListener("click", shareOnWhatsapp);
    el.btnTopShare.addEventListener("click", topShare);
  }

  async function init() {
    const params = new URLSearchParams(window.location.search);
    const prefillName = (params.get("name") || "").trim();
    if (prefillName) {
      state.supporterName = prefillName.slice(0, 42);
      el.inputSupporterName.value = state.supporterName;
    }

    bindCanvasInteractions();
    bindEvents();
    render();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready
        .then(() => {
          clearTextCache();
          render();
        })
        .catch(() => {});
    }

    if (window.SKSSF_FLAG_DATA_URL) {
      try {
        assets.flagImg = await loadImage(window.SKSSF_FLAG_DATA_URL);
        render();
      } catch (_) {
        // Fallback text badge draws if image fails
      }
    }
  }

  init();
})();
