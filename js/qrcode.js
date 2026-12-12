/**
 * Pure-JS QR Code Model 2 Generator (Byte mode, ECC Level M, Versions 1-12)
 * Zero external dependencies — works offline for dynamic UPI payment QR codes.
 */
(function (global) {
  "use strict";

  // Version specs for ECC Level M: [totalDataCodewords, [[blockCount, dataCodewordsPerBlock], ...], ecPerBlock, remainderBits, alignmentCenters]
  const VERSION_SPECS_M = {
    1:  { totalData: 16,  blocks: [[1, 16]],          ecPerBlock: 10, rem: 0, align: [] },
    2:  { totalData: 28,  blocks: [[1, 28]],          ecPerBlock: 16, rem: 7, align: [6, 18] },
    3:  { totalData: 44,  blocks: [[1, 44]],          ecPerBlock: 26, rem: 7, align: [6, 22] },
    4:  { totalData: 64,  blocks: [[2, 32]],          ecPerBlock: 18, rem: 7, align: [6, 26] },
    5:  { totalData: 86,  blocks: [[2, 43]],          ecPerBlock: 24, rem: 7, align: [6, 30] },
    6:  { totalData: 108, blocks: [[4, 27]],          ecPerBlock: 16, rem: 7, align: [6, 34] },
    7:  { totalData: 124, blocks: [[4, 31]],          ecPerBlock: 18, rem: 0, align: [6, 22, 38] },
    8:  { totalData: 154, blocks: [[2, 38], [2, 39]], ecPerBlock: 22, rem: 0, align: [6, 24, 42] },
    9:  { totalData: 182, blocks: [[3, 36], [2, 37]], ecPerBlock: 22, rem: 0, align: [6, 26, 46] },
    10: { totalData: 216, blocks: [[4, 43], [1, 44]], ecPerBlock: 26, rem: 0, align: [6, 28, 50] },
    11: { totalData: 254, blocks: [[1, 50], [4, 51]], ecPerBlock: 30, rem: 0, align: [6, 30, 54] },
    12: { totalData: 290, blocks: [[6, 36], [2, 37]], ecPerBlock: 22, rem: 0, align: [6, 32, 58] }
  };

  // GF(256) tables with primitive polynomial 0x11D
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGalois() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res[0];
      for (let j = 0; j < ecCount - 1; j++) {
        res[j] = res[j + 1] ^ gfMul(gen[j + 1], factor);
      }
      res[ecCount - 1] = gfMul(gen[ecCount], factor);
    }
    return res;
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(str));
    }
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return bytes;
  }

  function chooseVersion(byteLength) {
    for (let v = 1; v <= 12; v++) {
      const countBits = v <= 9 ? 8 : 16;
      const overheadBits = 4 + countBits;
      const capacityBits = VERSION_SPECS_M[v].totalData * 8;
      if (overheadBits + byteLength * 8 <= capacityBits) {
        return v;
      }
    }
    throw new Error("QR payload too long for supported versions (1-12).");
  }

  function buildDataCodewords(bytes, version) {
    const spec = VERSION_SPECS_M[version];
    const totalBits = spec.totalData * 8;
    const bits = [];

    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >> i) & 1);
      }
    }

    // Mode indicator: Byte mode = 0100
    pushBits(0b0100, 4);
    // Character count indicator
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    // Data bytes
    for (let i = 0; i < bytes.length; i++) {
      pushBits(bytes[i], 8);
    }
    // Terminator (up to 4 zeros)
    const remaining = totalBits - bits.length;
    const termLen = Math.min(4, remaining);
    for (let i = 0; i < termLen; i++) bits.push(0);

    // Pad to byte boundary
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      codewords.push(b);
    }

    // Pad bytes 0xEC, 0x11 alternating
    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    while (codewords.length < spec.totalData) {
      codewords.push(padBytes[padIdx % 2]);
      padIdx++;
    }
    return codewords;
  }

  function interleaveBlocks(codewords, version) {
    const spec = VERSION_SPECS_M[version];
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;

    for (const [count, len] of spec.blocks) {
      for (let i = 0; i < count; i++) {
        const block = codewords.slice(offset, offset + len);
        offset += len;
        dataBlocks.push(block);
        ecBlocks.push(rsComputeRemainder(block, spec.ecPerBlock));
      }
    }

    const result = [];
    const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDataLen; i++) {
      for (const b of dataBlocks) {
        if (i < b.length) result.push(b[i]);
      }
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (const ec of ecBlocks) {
        result.push(ec[i]);
      }
    }
    return result;
  }

  function computeFormatBits(maskPattern) {
    // ECC Level M = 00
    const data = (0b00 << 3) | (maskPattern & 7);
    let rem = data << 10;
    const gen = 0x537;
    for (let i = 14; i >= 10; i--) {
      if ((rem >> i) & 1) {
        rem ^= gen << (i - 10);
      }
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function computeVersionBits(version) {
    let rem = version << 12;
    const gen = 0x1f25;
    for (let i = 17; i >= 12; i--) {
      if ((rem >> i) & 1) {
        rem ^= gen << (i - 12);
      }
    }
    return (version << 12) | rem;
  }

  function createMatrix(version) {
    const size = version * 4 + 17;
    const grid = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const isFunction = Array.from({ length: size }, () => new Uint8Array(size));

    function setFunc(r, c, val) {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        grid[r][c] = val ? 1 : 0;
        isFunction[r][c] = 1;
      }
    }

    function placeFinder(top, left) {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = top + r;
          const cc = left + c;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          const isBorder = r === -1 || r === 7 || c === -1 || c === 7;
          const isDark =
            !isBorder &&
            (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
          setFunc(rr, cc, isDark ? 1 : 0);
        }
      }
    }

    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      const bit = i % 2 === 0 ? 1 : 0;
      setFunc(6, i, bit);
      setFunc(i, 6, bit);
    }

    // Alignment patterns
    const centers = VERSION_SPECS_M[version].align;
    for (let i = 0; i < centers.length; i++) {
      for (let j = 0; j < centers.length; j++) {
        const cr = centers[i];
        const cc = centers[j];
        if (isFunction[cr][cc]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFunc(cr + dr, cc + dc, dark ? 1 : 0);
          }
        }
      }
    }

    // Reserve format info areas & dark module
    for (let i = 0; i <= 8; i++) {
      if (!isFunction[8][i]) setFunc(8, i, 0);
      if (!isFunction[i][8]) setFunc(i, 8, 0);
    }
    for (let i = size - 8; i < size; i++) {
      if (!isFunction[8][i]) setFunc(8, i, 0);
      if (!isFunction[i][8]) setFunc(i, 8, 0);
    }
    setFunc(size - 8, 8, 1);

    // Version info for >= 7
    if (version >= 7) {
      const vBits = computeVersionBits(version);
      for (let i = 0; i < 18; i++) {
        const bit = (vBits >> i) & 1;
        const r = Math.floor(i / 3);
        const c = size - 11 + (i % 3);
        setFunc(r, c, bit);
        setFunc(c, r, bit);
      }
    }

    return { size, grid, isFunction };
  }

  function placeDataBits(matrix, bitStream) {
    const { size, grid, isFunction } = matrix;
    let bitIdx = 0;
    let dir = -1;
    let col = size - 1;

    while (col > 0) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const row = dir === -1 ? size - 1 - step : step;
        for (let offset = 0; offset < 2; offset++) {
          const c = col - offset;
          if (!isFunction[row][c]) {
            const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
            grid[row][c] = bit;
          }
        }
      }
      dir = -dir;
      col -= 2;
    }
  }

  function applyMask(baseGrid, isFunction, size, maskPattern) {
    const masked = baseGrid.map((row) => Int8Array.from(row));
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (isFunction[r][c]) continue;
        let invert = false;
        switch (maskPattern) {
          case 0: invert = (r + c) % 2 === 0; break;
          case 1: invert = r % 2 === 0; break;
          case 2: invert = c % 3 === 0; break;
          case 3: invert = (r + c) % 3 === 0; break;
          case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
          case 5: invert = ((r * c) % 2) + ((r * c) % 3) === 0; break;
          case 6: invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0; break;
          case 7: invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0; break;
        }
        if (invert) masked[r][c] ^= 1;
      }
    }

    // Write format info
    const fmt = computeFormatBits(maskPattern);
    for (let i = 0; i < 15; i++) {
      const bit = (fmt >> (14 - i)) & 1;
      // Top-left horizontal & vertical
      if (i < 6) masked[8][i] = bit;
      else if (i === 6) masked[8][7] = bit;
      else if (i === 7) masked[8][8] = bit;
      else if (i === 8) masked[7][8] = bit;
      else masked[14 - i][8] = bit;

      // Bottom-left vertical & top-right horizontal
      if (i < 7) masked[size - 1 - i][8] = bit;
      else masked[8][size - 15 + i] = bit;
    }

    return masked;
  }

  function scoreMask(grid, size) {
    let penalty = 0;

    // Rule 1: 5+ consecutive same color in row or col
    for (let r = 0; r < size; r++) {
      let runLen = 1;
      for (let c = 1; c < size; c++) {
        if (grid[r][c] === grid[r][c - 1]) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }
    for (let c = 0; c < size; c++) {
      let runLen = 1;
      for (let r = 1; r < size; r++) {
        if (grid[r][c] === grid[r - 1][c]) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }

    // Rule 2: 2x2 blocks
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = grid[r][c];
        if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
          penalty += 3;
        }
      }
    }

    // Rule 3: Finder-like 1:1:3:1:1 pattern
    const pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    const pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c <= size - 11; c++) {
        let m1 = true, m2 = true, m3 = true, m4 = true;
        for (let k = 0; k < 11; k++) {
          if (grid[r][c + k] !== pat1[k]) m1 = false;
          if (grid[r][c + k] !== pat2[k]) m2 = false;
          if (grid[c + k][r] !== pat1[k]) m3 = false;
          if (grid[c + k][r] !== pat2[k]) m4 = false;
        }
        if (m1 || m2) penalty += 40;
        if (m3 || m4) penalty += 40;
      }
    }

    // Rule 4: Dark ratio
    let dark = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c]) dark++;
      }
    }
    const percent = (dark * 100) / (size * size);
    const prev5 = Math.floor(Math.abs(percent - 50) / 5);
    penalty += prev5 * 10;

    return penalty;
  }

  function generateMatrix(text) {
    const bytes = encodeUtf8(text);
    const version = chooseVersion(bytes.length);
    const dataCodewords = buildDataCodewords(bytes, version);
    const interleaved = interleaveBlocks(dataCodewords, version);

    const bitStream = [];
    for (let i = 0; i < interleaved.length; i++) {
      for (let b = 7; b >= 0; b--) {
        bitStream.push((interleaved[i] >> b) & 1);
      }
    }
    const rem = VERSION_SPECS_M[version].rem;
    for (let i = 0; i < rem; i++) bitStream.push(0);

    const matrix = createMatrix(version);
    placeDataBits(matrix, bitStream);

    let bestGrid = null;
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      const candidate = applyMask(matrix.grid, matrix.isFunction, matrix.size, mask);
      const score = scoreMask(candidate, matrix.size);
      if (score < bestScore) {
        bestScore = score;
        bestGrid = candidate;
      }
    }
    return { size: matrix.size, grid: bestGrid };
  }

  function renderToCanvas(canvas, text, options) {
    const opts = Object.assign({ quietZone: 4, darkColor: "#000000", lightColor: "#ffffff" }, options);
    const { size, grid } = generateMatrix(text);
    const totalModules = size + opts.quietZone * 2;
    const width = canvas.width || 220;
    const scale = Math.floor(width / totalModules);
    const renderSize = totalModules * scale;
    const offset = Math.floor((width - renderSize) / 2);

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = opts.lightColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = opts.darkColor;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c] === 1) {
          ctx.fillRect(
            offset + (c + opts.quietZone) * scale,
            offset + (r + opts.quietZone) * scale,
            scale,
            scale
          );
        }
      }
    }
  }

  global.SimpleQR = {
    generateMatrix,
    renderToCanvas
  };
})(window);
