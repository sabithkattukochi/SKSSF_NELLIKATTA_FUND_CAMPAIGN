(function (global) {
  "use strict";

  const POSTER_WIDTH = 1080;
  const POSTER_HEIGHT = 1350;
  const FONT_STACK = '"Malayalam Sangam MN", "Kohinoor Malayalam", "Nirmala UI", "Noto Sans Malayalam", "Segoe UI", Roboto, sans-serif';

  // Circular photo slot geometry (shared with hit-testing in app.js)
  const PHOTO_SLOT = {
    cx: 540,
    cy: 790,
    radius: 204,
  };

  const THEMES = {
    emerald: {
      id: "emerald",
      label: "Emerald Grand",
      bgTop: "#022c22",
      bgMid: "#064e3b",
      bgBottom: "#047857",
      glow: "rgba(52, 211, 153, 0.24)",
      goldLight: "#fef08a",
      goldMain: "#facc15",
      goldDeep: "#ca8a04",
      pillBg: "#064e3b",
      pillBorder: "#facc15",
      mandalaColor: "rgba(167, 243, 208, 0.22)",
      archColor: "rgba(253, 224, 71, 0.24)",
      footerBg: "#022c22",
      nameColor: "#064e3b",
    },
    royal: {
      id: "royal",
      label: "Royal Teal",
      bgTop: "#071d36",
      bgMid: "#0f3a5d",
      bgBottom: "#0d9488",
      glow: "rgba(45, 212, 191, 0.22)",
      goldLight: "#fde68a",
      goldMain: "#fbbf24",
      goldDeep: "#b45309",
      pillBg: "#0f3a5d",
      pillBorder: "#fbbf24",
      mandalaColor: "rgba(153, 246, 228, 0.2)",
      archColor: "rgba(251, 191, 36, 0.24)",
      footerBg: "#071d36",
      nameColor: "#0f3a5d",
    },
    golden: {
      id: "golden",
      label: "Golden Heritage",
      bgTop: "#1f0d05",
      bgMid: "#451a03",
      bgBottom: "#78350f",
      glow: "rgba(251, 191, 36, 0.24)",
      goldLight: "#fef9c3",
      goldMain: "#fde047",
      goldDeep: "#d97706",
      pillBg: "#451a03",
      pillBorder: "#fde047",
      mandalaColor: "rgba(253, 230, 138, 0.2)",
      archColor: "rgba(253, 224, 71, 0.28)",
      footerBg: "#291004",
      nameColor: "#451a03",
    },
  };

  // Offscreen pixel-measured text bitmap cache (bypasses WebKit/iOS Safari
  // CoreText bugs with textAlign="center" and maxWidth on Malayalam text)
  const textBitmapCache = new Map();

  function clearTextCache() {
    textBitmapCache.clear();
  }

  function renderTextBitmap(text, fontSize, weight, fillSpec) {
    const clean = String(text || "");
    const cacheKey = `${clean}|${fontSize}|${weight}|${fillSpec.key}`;
    if (textBitmapCache.has(cacheKey)) {
      return textBitmapCache.get(cacheKey);
    }

    const scratch = document.createElement("canvas");
    const sCtx = scratch.getContext("2d");
    sCtx.font = `${weight} ${fontSize}px ${FONT_STACK}`;
    const estWidth = Math.ceil(sCtx.measureText(clean).width);

    scratch.width = Math.max(1400, Math.ceil(estWidth * 1.5) + 320);
    scratch.height = Math.max(140, Math.ceil(fontSize * 2.8));

    sCtx.font = `${weight} ${fontSize}px ${FONT_STACK}`;
    sCtx.textAlign = "left";
    sCtx.textBaseline = "alphabetic";
    sCtx.fillStyle = "#ffffff";
    const baselineY = Math.round(scratch.height * 0.64);
    sCtx.fillText(clean, 60, baselineY);

    const imgData = sCtx.getImageData(0, 0, scratch.width, scratch.height);
    const data = imgData.data;
    const sw = scratch.width;
    const sh = scratch.height;

    let minX = sw;
    let minY = sh;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < sh; y++) {
      const rowOffset = y * sw * 4;
      for (let x = 0; x < sw; x++) {
        if (data[rowOffset + x * 4 + 3] > 8) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      const empty = { canvas: null, width: 0, height: 0 };
      textBitmapCache.set(cacheKey, empty);
      return empty;
    }

    const pad = 2;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const tw = Math.min(sw - sx, maxX - minX + 1 + pad * 2);
    const th = Math.min(sh - sy, maxY - minY + 1 + pad * 2);

    const trimmed = document.createElement("canvas");
    trimmed.width = tw;
    trimmed.height = th;
    const tCtx = trimmed.getContext("2d");
    tCtx.drawImage(scratch, sx, sy, tw, th, 0, 0, tw, th);

    tCtx.globalCompositeOperation = "source-in";
    if (typeof fillSpec.apply === "function") {
      fillSpec.apply(tCtx, tw, th);
    } else {
      tCtx.fillStyle = fillSpec.color || "#ffffff";
    }
    tCtx.fillRect(0, 0, tw, th);
    tCtx.globalCompositeOperation = "source-over";

    scratch.width = 0;
    scratch.height = 0;

    const result = { canvas: trimmed, width: tw, height: th };
    textBitmapCache.set(cacheKey, result);
    return result;
  }

  function drawCenteredBitmap(ctx, bmp, cx, cy, maxWidth) {
    if (!bmp || !bmp.canvas || bmp.width === 0) return;
    const scale = maxWidth && bmp.width > maxWidth ? maxWidth / bmp.width : 1;
    const dw = bmp.width * scale;
    const dh = bmp.height * scale;
    ctx.drawImage(bmp.canvas, cx - dw / 2, cy - dh / 2, dw, dh);
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawIslamicMandala(ctx, cx, cy, outerR, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = color;

    [1, 0.84, 0.66, 0.48, 0.3].forEach((scale, idx) => {
      ctx.lineWidth = idx === 0 ? 3 : 2;
      ctx.beginPath();
      ctx.arc(0, 0, outerR * scale, 0, Math.PI * 2);
      ctx.stroke();
    });

    const petals = 16;
    for (let i = 0; i < petals; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / petals);

      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -outerR * 0.3);
      ctx.quadraticCurveTo(outerR * 0.12, -outerR * 0.58, 0, -outerR * 0.84);
      ctx.quadraticCurveTo(-outerR * 0.12, -outerR * 0.58, 0, -outerR * 0.3);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, -outerR * 0.86);
      ctx.lineTo(outerR * 0.045, -outerR * 0.93);
      ctx.lineTo(0, -outerR);
      ctx.lineTo(-outerR * 0.045, -outerR * 0.93);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    for (let j = 0; j < 2; j++) {
      ctx.save();
      ctx.rotate((j * Math.PI) / 4);
      const side = outerR * 0.56;
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-side / 2, -side / 2, side, side);
      ctx.restore();
    }

    ctx.restore();
  }

  function drawHangingLantern(ctx, x, chainTopY, lanternY, scale, theme) {
    ctx.save();

    const halo = ctx.createRadialGradient(x, lanternY + 46 * scale, 4, x, lanternY + 46 * scale, 96 * scale);
    halo.addColorStop(0, "rgba(253, 224, 71, 0.52)");
    halo.addColorStop(0.5, "rgba(250, 204, 21, 0.16)");
    halo.addColorStop(1, "rgba(250, 204, 21, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, lanternY + 46 * scale, 96 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = theme.goldMain;
    ctx.lineWidth = 2.5 * scale;
    ctx.beginPath();
    ctx.moveTo(x, chainTopY);
    ctx.lineTo(x, lanternY);
    ctx.stroke();

    ctx.translate(x, lanternY);
    ctx.scale(scale, scale);

    ctx.strokeStyle = theme.goldLight;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 5, 5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = theme.goldDeep;
    ctx.beginPath();
    ctx.moveTo(-18, 26);
    ctx.quadraticCurveTo(0, 6, 18, 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const bodyGrad = ctx.createLinearGradient(0, 26, 0, 74);
    bodyGrad.addColorStop(0, "#fef9c3");
    bodyGrad.addColorStop(0.6, "#fde047");
    bodyGrad.addColorStop(1, "#f59e0b");
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-20, 26);
    ctx.lineTo(20, 26);
    ctx.lineTo(14, 74);
    ctx.lineTo(-14, 74);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = theme.goldDeep;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-7, 26);
    ctx.lineTo(-5, 74);
    ctx.moveTo(7, 26);
    ctx.lineTo(5, 74);
    ctx.stroke();

    ctx.fillStyle = theme.goldDeep;
    ctx.beginPath();
    ctx.moveTo(-14, 74);
    ctx.lineTo(14, 74);
    ctx.lineTo(0, 90);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawFourPointStar(ctx, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.quadraticCurveTo(0, 0, 0, r);
    ctx.quadraticCurveTo(0, 0, -r, 0);
    ctx.quadraticCurveTo(0, 0, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSkssfCrest(ctx, flagImg, theme) {
    const cx = 928;
    const cy = 142;
    const r = 88;

    ctx.save();
    const glow = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r + 26);
    glow.addColorStop(0, "rgba(253, 224, 71, 0.35)");
    glow.addColorStop(1, "rgba(253, 224, 71, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
    ctx.clip();

    if (flagImg) {
      const pad = 10;
      const box = (r - pad) * 2;
      const scale = Math.min(box / flagImg.width, box / flagImg.height) * 1.12;
      const dw = flagImg.width * scale;
      const dh = flagImg.height * scale;
      ctx.drawImage(flagImg, cx - dw / 2 + 2, cy - dh / 2 + 4, dw, dh);
    } else {
      ctx.fillStyle = "#047857";
      ctx.font = '800 28px "Segoe UI", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("SKSSF", cx, cy);
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = theme.goldMain;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = theme.goldLight;
    ctx.stroke();

    ctx.restore();
  }

  function drawIslamicArchFrame(ctx, w, h, theme) {
    ctx.save();
    ctx.strokeStyle = theme.archColor;
    ctx.lineWidth = 3;

    ctx.beginPath();
    ctx.moveTo(52, h - 42);
    ctx.lineTo(52, 235);
    ctx.quadraticCurveTo(52, 68, w / 2, 34);
    ctx.quadraticCurveTo(w - 52, 68, w - 52, 235);
    ctx.lineTo(w - 52, h - 42);
    ctx.stroke();

    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(68, h - 56);
    ctx.lineTo(68, 245);
    ctx.quadraticCurveTo(68, 84, w / 2, 50);
    ctx.quadraticCurveTo(w - 68, 84, w - 68, 245);
    ctx.lineTo(w - 68, h - 56);
    ctx.stroke();
    ctx.restore();
  }

  function drawBottomWaveAndBanner(ctx, w, h, theme, state, isExport) {
    const supporterName = state.supporterName;
    const badgeText = (state.badgeText || "ഞാനും പങ്കാളിയായി").trim();

    ctx.save();
    const goldWave = ctx.createLinearGradient(0, 960, w, 1320);
    goldWave.addColorStop(0, theme.goldDeep);
    goldWave.addColorStop(0.5, theme.goldMain);
    goldWave.addColorStop(1, theme.goldDeep);
    ctx.fillStyle = goldWave;

    ctx.beginPath();
    ctx.moveTo(0, 1020);
    ctx.bezierCurveTo(w * 0.28, 935, w * 0.72, 1085, w, 985);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    const creamGrad = ctx.createLinearGradient(0, 980, 0, h);
    creamGrad.addColorStop(0, "#ffffff");
    creamGrad.addColorStop(1, "#f1f5f9");
    ctx.fillStyle = creamGrad;

    ctx.beginPath();
    ctx.moveTo(0, 1038);
    ctx.bezierCurveTo(w * 0.29, 956, w * 0.71, 1106, w, 1008);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Bottom dark footer strip (pixel-measured for crisp centering on iOS Safari)
    ctx.fillStyle = theme.footerBg;
    ctx.fillRect(0, h - 68, w, 68);
    ctx.fillStyle = theme.goldMain;
    ctx.fillRect(0, h - 72, w, 4);

    const footerBmp = renderTextBitmap(
      "SKSSF NELLIKATTA UNIT  •  പ്രവർത്തന ഫണ്ട് സമാഹരണം",
      22,
      700,
      { key: theme.goldLight, color: theme.goldLight }
    );
    drawCenteredBitmap(ctx, footerBmp, w / 2, h - 34, w - 100);

    // Ornamental badge pill directly below the photo circle
    const badgeBmp = renderTextBitmap(badgeText, 34, 700, {
      key: "white",
      color: "#ffffff",
    });
    const maxBadgeDrawW = 680;
    const badgeRenderW = Math.min(maxBadgeDrawW, badgeBmp.width);
    const pillW = Math.min(860, Math.max(500, Math.ceil(badgeRenderW + 148)));
    const pillH = Math.max(82, Math.ceil(badgeBmp.height + 36));
    const pillX = w / 2 - pillW / 2;
    const pillY = 1012;

    ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;

    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 999);
    ctx.fillStyle = theme.pillBg;
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.lineWidth = 4;
    ctx.strokeStyle = theme.pillBorder;
    ctx.stroke();

    drawFourPointStar(ctx, pillX + 38, pillY + pillH / 2, 10, theme.goldLight);
    drawFourPointStar(ctx, pillX + pillW - 38, pillY + pillH / 2, 10, theme.goldLight);

    drawCenteredBitmap(ctx, badgeBmp, w / 2, pillY + pillH / 2, pillW - 116);

    // Supporter Name directly beneath the badge
    const trimmedName = (supporterName || "").trim();
    if (trimmedName) {
      const displayName = trimmedName.toUpperCase();
      const nameBmp = renderTextBitmap(displayName, 44, 700, {
        key: theme.nameColor,
        color: theme.nameColor,
      });
      drawCenteredBitmap(ctx, nameBmp, w / 2, 1166, 860);

      ctx.fillStyle = theme.goldDeep;
      ctx.fillRect(w / 2 - 90, 1208, 180, 3);

      const labelBmp = renderTextBitmap("CAMPAIGN SUPPORTER", 20, 700, {
        key: "#475569",
        color: "#475569",
      });
      drawCenteredBitmap(ctx, labelBmp, w / 2, 1238, 600);
    } else if (!isExport) {
      const phNameBmp = renderTextBitmap("നിങ്ങളുടെ പേര് ഇവിടെ കാണാം (YOUR NAME)", 28, 700, {
        key: "placeholderName",
        color: "rgba(15, 23, 42, 0.30)",
      });
      drawCenteredBitmap(ctx, phNameBmp, w / 2, 1170, 860);
    }

    ctx.restore();
  }

  function drawPhotoCircle(ctx, photoImg, photoState, theme) {
    const { cx, cy, radius } = PHOTO_SLOT;

    ctx.save();
    const halo = ctx.createRadialGradient(cx, cy, radius * 0.85, cx, cy, radius + 34);
    halo.addColorStop(0, "rgba(253, 224, 71, 0.35)");
    halo.addColorStop(1, "rgba(253, 224, 71, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    if (photoImg) {
      const targetSize = radius * 2;
      const baseScale = Math.max(targetSize / photoImg.width, targetSize / photoImg.height);
      const drawW = photoImg.width * baseScale;
      const drawH = photoImg.height * baseScale;

      ctx.fillStyle = "#0f172a";
      ctx.fillRect(cx - radius, cy - radius, targetSize, targetSize);

      ctx.translate(cx + photoState.offsetX, cy + photoState.offsetY);
      ctx.rotate((photoState.rotation * Math.PI) / 180);
      ctx.scale(photoState.zoom * (photoState.flipH ? -1 : 1), photoState.zoom);
      ctx.drawImage(photoImg, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      const phGrad = ctx.createRadialGradient(cx, cy - 30, 20, cx, cy, radius);
      phGrad.addColorStop(0, "#ffffff");
      phGrad.addColorStop(1, "#d1fae5");
      ctx.fillStyle = phGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      ctx.strokeStyle = theme.bgMid;
      ctx.lineWidth = 5;
      drawRoundedRectPath(ctx, cx - 36, cy - 42, 72, 54, 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy - 13, 14, 0, Math.PI * 2);
      ctx.stroke();

      const phMlBmp = renderTextBitmap("ഫോട്ടോ ചേർക്കാം", 24, 700, {
        key: theme.bgMid,
        color: theme.bgMid,
      });
      drawCenteredBitmap(ctx, phMlBmp, cx, cy + 44, radius * 1.6);

      const phEnBmp = renderTextBitmap("Tap to Add Photo", 20, 600, {
        key: "#475569",
        color: "#475569",
      });
      drawCenteredBitmap(ctx, phEnBmp, cx, cy + 80, radius * 1.5);
    }
    ctx.restore();

    const ringGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    ringGrad.addColorStop(0, theme.goldLight);
    ringGrad.addColorStop(0.5, theme.goldMain);
    ringGrad.addColorStop(1, theme.goldDeep);

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.lineWidth = 12;
    ctx.strokeStyle = ringGrad;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius + 11, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.stroke();

    ctx.restore();
  }

  function renderPoster(ctx, state, assets, options) {
    const opts = options || {};
    const theme = THEMES[state.themeId] || THEMES.emerald;
    const w = POSTER_WIDTH;
    const h = POSTER_HEIGHT;

    ctx.clearRect(0, 0, w, h);

    // 1. Rich gradient backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, theme.bgTop);
    bgGrad.addColorStop(0.45, theme.bgMid);
    bgGrad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const spot = ctx.createRadialGradient(w / 2, 370, 20, w / 2, 370, 520);
    spot.addColorStop(0, theme.glow);
    spot.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);

    // 2. Side Islamic Mandalas & Arch Frame
    drawIslamicMandala(ctx, 18, 610, 235, theme.mandalaColor);
    drawIslamicMandala(ctx, w - 18, 610, 235, theme.mandalaColor);
    drawIslamicArchFrame(ctx, w, h, theme);

    drawFourPointStar(ctx, 290, 128, 10, theme.goldLight);
    drawFourPointStar(ctx, 760, 160, 8, theme.goldLight);
    drawFourPointStar(ctx, 165, 420, 9, theme.goldLight);
    drawFourPointStar(ctx, 920, 445, 9, theme.goldLight);

    // 3. Hanging Islamic Lanterns (top-left)
    drawHangingLantern(ctx, 105, 0, 130, 1.05, theme);
    drawHangingLantern(ctx, 182, 0, 88, 0.78, theme);

    // 4. Top-Right SKSSF Flag Crest (3rd Uploaded Image)
    drawSkssfCrest(ctx, assets && assets.flagImg, theme);

    // 5. Bismillah Header
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = theme.goldLight;
    ctx.font = '600 34px "Segoe UI", "Traditional Arabic", serif';
    ctx.fillText("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", w / 2, 122);

    // 6. Organization Pill: SKSSF NELLIKATTA UNIT
    const unitText = "SKSSF NELLIKATTA UNIT";
    ctx.font = '800 26px "Segoe UI", Roboto, sans-serif';
    const unitW = ctx.measureText(unitText).width + 76;
    drawRoundedRectPath(ctx, w / 2 - unitW / 2, 198, unitW, 54, 999);
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = theme.goldMain;
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.fillText(unitText, w / 2, 226);

    // 7. Main Campaign Title (pixel-measured + gradient applied on offscreen bitmap)
    const mainTitle = (state.posterTitle || "പ്രവർത്തന ഫണ്ട് സമാഹരണം").trim();
    const campaignDate = (state.campaignDate || "DECEMBER 15 - January 15 2027").trim();

    const titleBmp = renderTextBitmap(mainTitle, 60, 700, {
      key: `grad-${theme.id}`,
      apply(tCtx, tw, th) {
        const g = tCtx.createLinearGradient(0, 0, 0, th);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.55, theme.goldLight);
        g.addColorStop(1, theme.goldMain);
        tCtx.fillStyle = g;
      },
    });

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    drawCenteredBitmap(ctx, titleBmp, w / 2, 330, w - 150);
    ctx.restore();

    // Curved golden swash under title
    ctx.strokeStyle = theme.goldMain;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(w / 2 - 220, 390);
    ctx.quadraticCurveTo(w / 2, 414, w / 2 + 220, 382);
    ctx.stroke();

    // Campaign Date Pill with vector calendar icon
    if (campaignDate) {
      const dateBmp = renderTextBitmap(campaignDate, 30, 700, {
        key: "white",
        color: "#ffffff",
      });
      const datePillW = Math.min(720, Math.max(380, dateBmp.width + 124));
      const datePillH = 58;
      const datePillX = w / 2 - datePillW / 2;
      const datePillY = 428;

      drawRoundedRectPath(ctx, datePillX, datePillY, datePillW, datePillH, 16);
      ctx.fillStyle = "rgba(0, 0, 0, 0.24)";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = theme.goldMain;
      ctx.stroke();

      const calX = datePillX + 26;
      const calY = datePillY + 14;
      ctx.strokeStyle = theme.goldLight;
      ctx.lineWidth = 2.5;
      drawRoundedRectPath(ctx, calX, calY + 4, 26, 24, 5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(calX, calY + 12);
      ctx.lineTo(calX + 26, calY + 12);
      ctx.moveTo(calX + 7, calY);
      ctx.lineTo(calX + 7, calY + 6);
      ctx.moveTo(calX + 19, calY);
      ctx.lineTo(calX + 19, calY + 6);
      ctx.stroke();

      drawCenteredBitmap(ctx, dateBmp, w / 2 + 16, datePillY + datePillH / 2, datePillW - 92);
    }

    // Islamic Charity Message below date
    const quoteBmp = renderTextBitmap("“Sadaqah Does Not Decrease Wealth”", 24, 600, {
      key: theme.goldLight,
      color: theme.goldLight,
    });
    drawCenteredBitmap(ctx, quoteBmp, w / 2, 524, w - 160);
    ctx.restore();

    // 8. Bottom Ivory & Gold Wave + Badge + Supporter Name
    drawBottomWaveAndBanner(ctx, w, h, theme, state, opts.isExport);

    // 9. Circular Supporter Photo Frame
    drawPhotoCircle(ctx, state.photoImg, state.photo, theme);
  }

  global.CampaignPoster = {
    POSTER_WIDTH,
    POSTER_HEIGHT,
    PHOTO_SLOT,
    THEMES,
    clearTextCache,
    renderPoster,
  };
})(window);
