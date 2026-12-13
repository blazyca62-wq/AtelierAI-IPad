(() => {
  const groups = [
    ['Licht', [
      ['exposure', 'Belichtung', 'Verstärkt oder vermindert das gesamte Bildlicht.'],
      ['brilliance', 'Brillanz', 'Öffnet dunkle Partien und mildert sehr helle Stellen.'],
      ['highlights', 'Glanzlichter', 'Verändert die hellsten Bildpartien.'],
      ['shadows', 'Schatten', 'Hellt dunkle Partien auf oder vertieft sie.'],
      ['contrast', 'Kontrast', 'Verstärkt oder mildert den Abstand zwischen Hell und Dunkel.'],
      ['brightness', 'Helligkeit', 'Verschiebt vor allem die mittleren Tonwerte.'],
      ['blackPoint', 'Schwarzpunkt', 'Vertieft die dunkelsten Töne oder hebt Schwarz leicht an.']
    ]],
    ['Farbe', [
      ['saturation', 'Sättigung', 'Regelt die Stärke aller Farben.'],
      ['vibrance', 'Dynamik', 'Wirkt vor allem auf zurückhaltende Farben.'],
      ['warmth', 'Wärme', 'Verschiebt die Farben zwischen kühlem Blau und warmem Gelb.'],
      ['tint', 'Farbstich', 'Verschiebt die Farben zwischen Grün und Magenta.']
    ]],
    ['Details und Rand', [
      ['sharpness', 'Schärfe', 'Betont feine Kanten.', 0],
      ['definition', 'Auflösung · Klarheit', 'Betont lokale Kontraste und Strukturen.', 0],
      ['noise', 'Rauschreduzierung', 'Glättet kleine Abweichungen und schont stärkere Kanten.', 0],
      ['vignette', 'Vignette', 'Dunkelt die Ränder ab oder hellt sie auf.']
    ]]
  ];
  const controls = groups.flatMap(([, fields]) => fields);
  const clip = n => Math.max(0, Math.min(1, n));
  const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  function canvasFrom(source, maxEdge = Infinity) {
    const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function detailAt(data, i, dx, dy, center, edgeThreshold) {
    const sum = (offset) => {
      const index = i + offset;
      const weight = data[index + 3] / 255;
      const delta = luma(data[index], data[index + 1], data[index + 2]) - center;
      return delta * weight * (edgeThreshold ? Math.max(0, 1 - Math.abs(delta) / edgeThreshold) : 1);
    };
    return (sum(-dx) + sum(dx) + sum(-dy) + sum(dy)) / 5;
  }

  function apply(base, output, settings) {
    const { width, height, data } = base;
    const ctx = output.getContext('2d', { willReadFrequently: true });
    if (!Object.values(settings).some(Boolean)) {
      ctx.putImageData(base, 0, 0);
      return;
    }
    const p = Object.fromEntries(Object.entries(settings).map(([key, value]) => [key, value / 100]));
    const out = ctx.createImageData(width, height);
    out.data.set(data);
    const tonal = new Float32Array(256);
    const exposure = 2 ** (p.exposure * 0.88);
    const contrast = 1 + p.contrast * 0.6;
    for (let i = 0; i < tonal.length; i++) {
      const y = i / 255;
      const mid = 4 * y * (1 - y);
      const dark = (1 - y) ** 3;
      const bright = y ** 3;
      tonal[i] = 255 * clip(
        ((y * exposure - 0.5) * contrast + 0.5) + p.brightness * 0.27 * mid
        + p.shadows * 0.34 * dark * Math.min(1, 8 * y) + p.highlights * 0.32 * bright
        + p.brilliance * (0.25 * dark * Math.min(1, 8 * y) - 0.14 * bright + 0.055 * mid)
        - p.blackPoint * 0.21 * (1 - y) ** 4
      ) - i;
    }
    const details = p.sharpness || p.definition || p.noise;
    const radius = Math.max(2, Math.round(Math.max(width, height) * 0.004));
    const warmR = p.warmth * 23 + p.tint * 10;
    const warmG = p.warmth * 3 - p.tint * 18;
    const warmB = -p.warmth * 29 + p.tint * 10;
    for (let y = 0, i = 0; y < height; y++) {
      const vertical = (2 * (y + 0.5) / height - 1) ** 2;
      for (let x = 0; x < width; x++, i += 4) {
        if (!data[i + 3]) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const light = luma(r, g, b);
        const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
        const saturation = Math.max(0, (1 + p.saturation) * (1 + 0.9 * p.vibrance * (1 - chroma) ** 2));
        let shift = tonal[Math.round(light)];
        if (details) {
          const dx = x > 0 && x < width - 1 ? 4 : 0;
          const dy = y > 0 && y < height - 1 ? 4 * width : 0;
          if (p.sharpness) shift -= p.sharpness * 1.15 * detailAt(data, i, dx, dy, light, 0);
          if (p.noise) shift += p.noise * 0.85 * detailAt(data, i, dx, dy, light, 36);
          if (p.definition) {
            const wideX = 4 * Math.min(radius, x, width - x - 1);
            const wideY = 4 * width * Math.min(radius, y, height - y - 1);
            shift -= p.definition * 0.85 * detailAt(data, i, wideX, wideY, light, 0);
          }
        }
        const edge = p.vignette ? 0.64 * p.vignette * clip((Math.sqrt(((2 * (x + 0.5) / width - 1) ** 2 + vertical) / 2) - 0.3) / 0.7) ** 2 : 0;
        const gain = 1 - Math.abs(edge);
        const offset = shift * gain + 255 * Math.max(0, -edge);
        const whiteBalance = 0.35 + 0.65 * (1 - Math.abs(light / 127.5 - 1));
        const center = light * gain + offset;
        const color = saturation * gain;
        out.data[i] = center + (r - light) * color + warmR * whiteBalance;
        out.data[i + 1] = center + (g - light) * color + warmG * whiteBalance;
        out.data[i + 2] = center + (b - light) * color + warmB * whiteBalance;
      }
    }
    ctx.putImageData(out, 0, 0);
  }

  const launch = document.getElementById('photoAdjustOpen');
  const dialog = document.getElementById('photoAdjustDialog');
  const preview = dialog.querySelector('canvas');
  const status = dialog.querySelector('[role=status]');
  const compare = dialog.querySelector('[data-compare]');
  const save = dialog.querySelector('[data-apply]');
  const fields = dialog.querySelector('[data-fields]');
  const inputs = new Map();
  let source, base, frame = 0, comparing = false, busy = false;

  for (const [title, rows] of groups) {
    const group = document.createElement('fieldset');
    group.innerHTML = '<legend></legend>';
    group.firstElementChild.textContent = title;
    for (const [id, label, tip, min = -100] of rows) {
      const row = document.createElement('div');
      row.className = 'photo-adjust-row';
      row.innerHTML = `<label for="photo-adj-${id}">${label}</label>
        <output for="photo-adj-${id}">0</output>
        <input id="photo-adj-${id}" type="range" min="${min}" max="100" step="1" value="0" aria-describedby="photo-tip-${id}">
        <small id="photo-tip-${id}">${tip}</small>`;
      inputs.set(id, row.querySelector('input'));
      group.append(row);
    }
    fields.append(group);
  }

  const bridge = window.__atelierArtBridge;
  // Map three corresponding points with one affine transform.
  function proportionTransform(from, to) {
    const [p, q, r] = from;
    const [s, t, u] = to;
    const dx = q.x - p.x, dy = q.y - p.y;
    const ex = r.x - p.x, ey = r.y - p.y;
    const determinant = dx * ey - dy * ex;
    const targetArea = (t.x - s.x) * (u.y - s.y) - (t.y - s.y) * (u.x - s.x);
    if (Math.abs(determinant) < 0.0005 || Math.abs(targetArea) < 0.0005 || determinant * targetArea < 0) return null;
    const a = ((t.x - s.x) * ey - (u.x - s.x) * dy) / determinant;
    const b = ((t.y - s.y) * ey - (u.y - s.y) * dy) / determinant;
    const c = ((u.x - s.x) * dx - (t.x - s.x) * ex) / determinant;
    const d = ((u.y - s.y) * dx - (t.y - s.y) * ex) / determinant;
    return [a, b, c, d, s.x - a * p.x - c * p.y, s.y - b * p.x - d * p.y];
  }

  const proportionButton = document.createElement('button');
  proportionButton.type = 'button';
  proportionButton.className = 'secondary';
  proportionButton.textContent = 'Proportionen angleichen';
  fields.prepend(proportionButton);

  const alignment = document.createElement('dialog');
  alignment.setAttribute('aria-labelledby', 'proportionTitle');
  alignment.id = 'proportionDialog';
  alignment.innerHTML = `
    <style>
      #proportionDialog {
        box-sizing: border-box;
        width: min(96vw, 1100px);
        max-height: 92vh;
        overflow: auto;
        padding: 0;
        background: #fff;
        color: #18251e;
        border: 1px solid #adbcb3;
        border-radius: 12px;
      }
      #proportionDialog::backdrop { background: #17231fb3; }
      #proportionDialog header { position: sticky; top: 0; z-index: 1; background: #fff; padding: 12px; }
      #proportionDialog h2 { margin: 0 0 8px; }
      #proportionDialog p { margin: 6px 0 0; }
      #proportionDialog .proportion-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      #proportionDialog .proportion-actions button { min-height: 44px; margin: 0; }
      #proportionDialog .proportion-controls { display: flex; flex-wrap: wrap; gap: 6px 16px; }
      #proportionDialog label { flex: 1 1 190px; }
      #proportionDialog input[type=range] { width: 100%; }
      #proportionDialog .proportion-images {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
        padding: 0 12px 12px;
      }
      #proportionDialog canvas {
        position: static;
        inset: auto;
        display: block;
        width: auto;
        height: auto;
        max-width: 100%;
        max-height: 50vh;
        touch-action: manipulation;
        background: #c6ccc9;
      }
    </style>
    <header>
      <h2 id="proportionTitle">Größe und Proportionen angleichen</h2>
      <div class="proportion-actions">
        <button type="button" class="secondary" data-pick>Oilist-Bild wählen</button>
        <input type="file" accept="image/*" hidden>
        <button type="button" class="secondary" data-preview-align>Vorschau</button>
        <button type="button" class="secondary" data-undo-align>Letzten Punkt löschen</button>
        <button type="button" data-save-align>Als Ebene übernehmen</button>
        <button type="button" class="secondary" data-close-align>Schließen</button>
      </div>
      <div class="proportion-controls">
        <label data-size-label hidden>Motivgröße <output>100 %</output>
          <input type="range" min="25" max="200" value="100" data-motif-size>
        </label>
        <label data-opacity-label hidden>Original einblenden
          <input type="range" min="0" max="100" value="35" data-align-opacity>
        </label>
      </div>
      <p role="status"></p>
    </header>
    <div class="proportion-images">
      <div><span data-target-label>Vorlage</span><canvas aria-label="Vorlage für drei Passpunkte"></canvas></div>
      <div><span data-image-label>Oilist</span><canvas aria-label="Oilist-Bild für drei Passpunkte und Vorschau"></canvas></div>
    </div>`;
  document.body.append(alignment);

  const alignEl = selector => alignment.querySelector(selector);
  const alignmentFile = alignEl('input[type=file]');
  const alignmentCanvases = [...alignment.querySelectorAll('canvas')];
  const alignmentStatus = alignEl('[role=status]');
  const alignmentSave = alignEl('[data-save-align]');
  const alignmentPreview = alignEl('[data-preview-align]');
  const alignmentOpacity = alignEl('[data-align-opacity]');
  const alignmentSize = alignEl('[data-motif-size]');
  const alignmentUndo = alignEl('[data-undo-align]');
  const points = [[], []];
  const taps = [];
  let aligningLight = false;
  let alignmentSource, oilist, automaticAlignment, showingAlignment = false, alignmentBusy = false, alignmentJob = 0;

  // Compare coarse contours in normalized coordinates so different pixel sizes are comparable.
  const contourSize = 48;
  function alignmentContours(image) {
    const canvas = document.createElement('canvas');
    const size = canvas.width = canvas.height = contourSize;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#888';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(image, 0, 0, size, size);
    const pixels = ctx.getImageData(0, 0, size, size).data;
    const gray = Float32Array.from({ length: size * size }, (_, i) =>
      luma(pixels[4 * i], pixels[4 * i + 1], pixels[4 * i + 2]));
    const contours = new Float32Array(size * size * 2);
    for (let y = 2; y < size - 2; y++) {
      for (let x = 2; x < size - 2; x++) {
        const i = y * size + x;
        let gx = 0, gy = 0;
        for (let step = -1; step <= 1; step++) {
          gx += gray[i + step * size + 2] - gray[i + step * size - 2];
          gy += gray[i + 2 * size + step] - gray[i - 2 * size + step];
        }
        const weight = 1 / Math.sqrt(30 + Math.hypot(gx, gy));
        contours[2 * i] = gx * weight;
        contours[2 * i + 1] = gy * weight;
      }
    }
    return contours;
  }

  function findAlignment(reference, comparison) {
    const size = contourSize;
    function score([sx, sy, dx, dy]) {
      let dot = 0, refEnergy = 0, cmpEnergy = 0;
      for (let y = 3; y < size - 3; y++) {
        const py = Math.round((y - size / 2 - dy) / sy + size / 2);
        for (let x = 3; x < size - 3; x++) {
          const i = 2 * (y * size + x);
          const ax = reference[i], ay = reference[i + 1];
          refEnergy += ax * ax + ay * ay;
          const px = Math.round((x - size / 2 - dx) / sx + size / 2);
          if (px < 2 || px >= size - 2 || py < 2 || py >= size - 2) continue;
          const j = 2 * (py * size + px);
          const bx = comparison[j], by = comparison[j + 1];
          dot += ax * bx + ay * by;
          cmpEnergy += bx * bx + by * by;
        }
      }
      return dot / (Math.sqrt(refEnergy * cmpEnergy) || 1);
    }

    let best = [1, 1, 0, 0];
    const baseline = score(best);
    let quality = baseline;
    function consider(candidate) {
      const match = score(candidate);
      if (match <= quality) return;
      quality = match;
      best = candidate;
    }
    for (const sx of [0.7, 0.85, 1, 1.15, 1.3]) {
      for (const sy of [0.7, 0.85, 1, 1.15, 1.3]) {
        for (const dx of [-8, -4, 0, 4, 8]) {
          for (const dy of [-8, -4, 0, 4, 8]) consider([sx, sy, dx, dy]);
        }
      }
    }
    for (const [scaleStep, shiftStep] of [[0.065, 2], [0.032, 1], [0.016, 0.5]]) {
      const center = best;
      for (const sx of [-1, 0, 1]) {
        for (const sy of [-1, 0, 1]) {
          for (const dx of [-1, 0, 1]) {
            for (const dy of [-1, 0, 1]) {
              consider([center[0] + sx * scaleStep, center[1] + sy * scaleStep,
                center[2] + dx * shiftStep, center[3] + dy * shiftStep]);
            }
          }
        }
      }
    }
    if (quality < 0.55 || quality - baseline < 0.09) return { matrix: [1, 0, 0, 1, 0, 0], reliable: baseline >= 0.65, corrected: false };
    const [sx, sy, dx, dy] = best;
    return { matrix: [sx, 0, 0, sy, (1 - sx) / 2 + dx / size, (1 - sy) / 2 + dy / size], reliable: true, corrected: true };
  }

  function alignmentSummary(target, image, match) {
    const aspectRatio = image.width * target.height / (image.height * target.width);
    const proportions = Math.abs(Math.log(aspectRatio)) > 0.006
      ? 'Anderes Seitenverhältnis erkannt und an die Vorlage angepasst.'
      : 'Seitenverhältnis stimmt überein.';
    const motif = match.corrected ? 'Motivgröße und Position automatisch abgeglichen.'
      : match.reliable ? 'Die Motivkonturen liegen bereits weitgehend übereinander.'
      : 'Motivkonturen sind für die Automatik zu unterschiedlich. Bei Bedarf drei Punkte setzen.';
    return proportions + ' ' + motif;
  }

  function alignmentMatrix() {
    const matrix = !taps.length ? automaticAlignment?.matrix
      : points.every(list => list.length === 3) ? proportionTransform(points[1], points[0]) : null;
    if (!matrix) return null;
    const [a, b, c, d, x, y] = matrix;
    const size = Number(alignmentSize.value) / 100;
    return [
      a * size, b * size, c * size, d * size,
      x + (a + c) * (1 - size) / 2,
      y + (b + d) * (1 - size) / 2
    ];
  }

  function drawAlignment(canvas, image, matrix) {
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.save();
    const [a, b, c, d, x, y] = matrix;
    const { width, height } = canvas;
    ctx.setTransform(a * width, b * height, c * width, d * height, x * width, y * height);
    ctx.drawImage(image, 0, 0, 1, 1);
    ctx.restore();
  }

  function renderAlignment() {
    const matrix = alignmentMatrix();
    const canApply = !!(oilist && matrix);
    alignmentSave.disabled = alignmentPreview.disabled = !canApply || alignmentBusy;
    alignmentUndo.disabled = !taps.length || alignmentBusy;
    alignEl('[data-opacity-label]').hidden = !showingAlignment;
    alignEl('[data-size-label]').hidden = !oilist;
    alignmentSize.disabled = !canApply || alignmentBusy;
    alignEl('[data-size-label] output').value = alignmentSize.value + ' %';
    alignmentPreview.textContent = showingAlignment ? 'Punkte bearbeiten' : 'Vorschau';
    const imageName = aligningLight ? 'Originalfoto' : 'Oilist-Bild';
    alignEl('[data-target-label]').textContent = aligningLight ? 'Bearbeitetes Bild' : 'Vorlage';
    alignEl('[data-pick]').hidden = aligningLight;
    alignmentSave.textContent = aligningLight ? 'Für Glanzlichter und Schatten verwenden' : 'Als Ebene übernehmen';
    alignmentCanvases[0].setAttribute('aria-label', aligningLight ? 'Bearbeitetes Bild für drei Passpunkte' : 'Vorlage für drei Passpunkte');
    alignmentCanvases[1].setAttribute('aria-label', imageName + ' für drei Passpunkte und Vorschau');
    alignEl('[data-image-label]').textContent = showingAlignment ? imageName + ' · ausgerichtet' : imageName;
    const reference = alignmentSource;
    const images = [reference, showingAlignment ? reference : oilist];
    alignmentCanvases.forEach((canvas, index) => {
      const current = images[index];
      canvas.style.display = current ? 'block' : 'none';
      if (!current) return;
      const scale = Math.min(1, 850 / Math.max(current.width, current.height));
      canvas.width = Math.max(1, Math.round(current.width * scale));
      canvas.height = Math.max(1, Math.round(current.height * scale));
      const ctx = canvas.getContext('2d');
      if (index && showingAlignment) {
        drawAlignment(canvas, oilist, matrix);
        ctx.globalAlpha = Number(alignmentOpacity.value) / 100;
        ctx.drawImage(reference, 0, 0, canvas.width, canvas.height);
        ctx.globalAlpha = 1;
        return;
      }
      ctx.drawImage(current, 0, 0, canvas.width, canvas.height);
      points[index].forEach(({x, y}, position) => {
        const px = x * canvas.width, py = y * canvas.height;
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#111';
        ctx.fillStyle = '#fff';
        ctx.strokeText(position + 1, px, py - 15);
        ctx.fillText(position + 1, px, py - 15);
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.fill();
      });
    });
    alignmentStatus.textContent = !oilist ? 'Wähle das Oilist-Bild aus.'
      : canApply ? (taps.length ? 'Drei Punktpaare gesetzt.' : showingAlignment ? alignmentSummary(alignmentSource, oilist, automaticAlignment) : 'Tippe in beiden Bildern dieselben drei Punkte in gleicher Reihenfolge an.')
      : taps.length === 6 ? 'Wähle drei weiter auseinanderliegende Punkte in derselben Reihenfolge.'
      : `Punkte gesetzt · Vorlage ${points[0].length}/3 · ${imageName} ${points[1].length}/3`;
  }

  for (const [index, canvas] of alignmentCanvases.entries()) {
    canvas.style.cursor = 'crosshair';
    canvas.addEventListener('click', event => {
      if (!oilist || alignmentBusy || showingAlignment || points[index].length === 3) return;
      const rect = canvas.getBoundingClientRect();
      points[index].push({x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height});
      taps.push(index);
      renderAlignment();
    });
  }

  proportionButton.addEventListener('click', () => {
    alignmentSource = source;
    renderAlignment();
    alignment.showModal();
  });
  alignEl('[data-pick]').addEventListener('click', () => alignmentFile.click());
  alignmentFile.addEventListener('change', async () => {
    const file = alignmentFile.files[0];
    alignmentFile.value = '';
    if (!file) return;
    const job = ++alignmentJob;
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (job !== alignmentJob || !alignment.open) return;
      automaticAlignment = findAlignment(alignmentContours(alignmentSource), alignmentContours(image));
      oilist = image;
      alignmentSize.value = 100;
      points.forEach(list => { list.length = 0; });
      taps.length = 0;
      showingAlignment = true;
      renderAlignment();
    } catch {
      if (job === alignmentJob) alignmentStatus.textContent = 'Das Oilist-Bild konnte nicht geöffnet werden.';
    } finally { URL.revokeObjectURL(url); }
  });
  alignmentUndo.addEventListener('click', () => {
    points[taps.pop()].pop();
    showingAlignment = false;
    renderAlignment();
  });
  alignmentPreview.addEventListener('click', () => {
    showingAlignment = !showingAlignment;
    renderAlignment();
  });
  alignmentOpacity.addEventListener('input', renderAlignment);
  alignmentSize.addEventListener('input', () => {
    showingAlignment = true;
    renderAlignment();
  });
  alignEl('[data-close-align]').addEventListener('click', () => { if (!alignmentBusy) alignment.close(); });
  alignment.addEventListener('cancel', event => { if (alignmentBusy) event.preventDefault(); });
  alignment.addEventListener('keydown', event => { if (event.key === 'Escape') event.stopPropagation(); });
  alignment.addEventListener('close', () => {
    alignmentJob++;
    alignmentSource = oilist = automaticAlignment = null;
    aligningLight = false;
    showingAlignment = false;
    points.forEach(list => { list.length = 0; });
    taps.length = 0;
    for (const canvas of alignmentCanvases) canvas.width = canvas.height = 1;
  });
  alignmentSave.addEventListener('click', async () => {
    const matrix = alignmentMatrix();
    if (alignmentBusy || !oilist || !matrix) return;
    alignmentBusy = alignmentSave.disabled = true;
    alignmentSize.disabled = alignmentPreview.disabled = alignmentUndo.disabled = alignmentOpacity.disabled = true;
    alignEl('[data-pick]').disabled = true;
    alignmentJob++;
    alignmentStatus.textContent = 'Ebene wird übernommen …';
    try {
      if (aligningLight) {
        useLightReference(oilist, matrix);
        lightMatchStatus.textContent = 'Originalfoto manuell ausgerichtet.';
        alignment.close();
        return;
      }
      const result = document.createElement('canvas');
      result.width = alignmentSource.width;
      result.height = alignmentSource.height;
      drawAlignment(result, oilist, matrix);
      await bridge.addAlignedLayer(result);
      alignment.close();
      dialog.close();
    } catch (error) {
      alignmentStatus.textContent = error.message;
    } finally {
      alignmentBusy = false;
      alignmentOpacity.disabled = false;
      alignmentSave.disabled = alignmentPreview.disabled = alignmentSize.disabled = false;
      alignmentUndo.disabled = !taps.length;
      alignEl('[data-pick]').disabled = false;
    }
  });

  const lights = document.createElement('details');
  lights.innerHTML = `<summary>Glanzlichter und Schatten vom Original übernehmen</summary>
    <div class="photo-adjust-actions">
      <button type="button" class="secondary" data-original>Projektoriginal</button>
      <button type="button" class="secondary" data-file>Originalfoto wählen</button>
      <input type="file" accept="image/*" hidden>
    </div>
    <small data-light-match role="status"></small>
    <small data-light-hint>Wähle das Originalfoto als Quelle für Licht und Schatten.</small>
    <div data-light-options hidden>
      <button type="button" class="secondary" data-align-light>Originalausrichtung prüfen</button>
      <div class="photo-adjust-actions">
        <button type="button" class="secondary" data-bright aria-pressed="true">Glanzlichter</button>
        <button type="button" class="secondary" data-dark aria-pressed="false">Schatten</button>
        <button type="button" class="secondary" data-guide aria-pressed="false">Fundstellen zeigen</button>
        <button type="button" class="secondary" data-paint aria-pressed="false">Mit Pinsel markieren</button>
        <button type="button" class="secondary" data-undo>Markierung zurück</button>
      </div>
      <label class="photo-adjust-row">Fundstellen bis <output>3 %</output><input data-extent type="range" min="1" max="250" step="1" value="30"></label>
      <label class="photo-adjust-row">Stärke <output>55 %</output><input data-light-strength type="range" min="0" max="100" value="55"></label>
      <label class="photo-adjust-row">Pinselgröße <output>10 %</output><input data-light-size type="range" min="1" max="35" value="10"></label>
      <button type="button" data-light-layer>Als getrennte Ebenen übernehmen</button>
    </div>`;
  fields.prepend(lights);
  const lightEl = selector => lights.querySelector(selector);
  const lightHint = lightEl('[data-light-hint]');
  const lightMatchStatus = lightEl('[data-light-match]');
  let lightOriginal, lightMatch;
  const lightOptions = lightEl('[data-light-options]');
  const lightFile = lightEl('input[type=file]');
  const lightStrength = lightEl('[data-light-strength]');
  const lightSize = lightEl('[data-light-size]');
  const paint = lightEl('[data-paint]');
  const undo = lightEl('[data-undo]');
  const saveLight = lightEl('[data-light-layer]');
  const region = document.createElement('canvas');
  const lightMap = document.createElement('canvas');
  const overlay = document.createElement('canvas');
  let referenceLight = null, strokes = [], stroke = null, painting = false, loadLightJob = 0;
  let lightPresent = false;
  const guide = lightEl('[data-guide]');
  const bright = lightEl('[data-bright]');
  const dark = lightEl('[data-dark]');
  const extent = lightEl('[data-extent]');
  const limits = [30, 10];
  function syncExtent() {
    extent.max = mode ? 100 : 250;
    extent.value = limits[mode];
    extent.previousElementSibling.value = (limits[mode] / 10).toLocaleString('de-DE') + ' %';
  }
  extent.addEventListener('input', () => {
    limits[mode] = Number(extent.value);
    syncExtent();
    showGuide(true);
  });
  const strengths = [55, 40];
  let mode = 0, guiding = false;
  const guideCanvas = document.createElement('canvas');

  function showGuide(active) {
    guiding = active;
    guide.setAttribute('aria-pressed', String(active));
    guide.textContent = active ? 'Ergebnis zeigen' : 'Fundstellen zeigen';
    lightHint.textContent = active
      ? (mode ? 'Blau zeigt die Schatten.' : 'Pink zeigt die Glanzlichter.') + ' Streiche über die gewünschten Stellen. Die Hilfsfarbe verschwindet dort.'
      : 'Mit einem Finger markieren, mit zwei Fingern zoomen und verschieben.';
    comparing = false;
    update();
  }

  function chooseMode(next) {
    mode = next;
    syncExtent();
    lightStrength.value = strengths[mode];
    bright.setAttribute('aria-pressed', String(!mode));
    dark.setAttribute('aria-pressed', String(!!mode));
    setPainting(true);
    showGuide(true);
  }

  bright.addEventListener('click', () => chooseMode(0));
  dark.addEventListener('click', () => chooseMode(1));
  guide.addEventListener('click', () => showGuide(!guiding));
  lightStrength.addEventListener('input', () => {
    strengths[mode] = Number(lightStrength.value);
    if (guiding) showGuide(false);
  });

  function referenceMap(image, matrix) {
    const { width, height } = preview;
    lightMap.width = region.width = overlay.width = width;
    lightMap.height = region.height = overlay.height = height;
    const ctx = lightMap.getContext('2d', { willReadFrequently: true });
    drawAlignment(lightMap, image, matrix);
    const raw = ctx.getImageData(0, 0, width, height).data;
    const stride = width + 1;
    const sum = new Float64Array(stride * (height + 1));
    for (let y = 0, i = 0; y < height; y++) {
      let row = 0;
      for (let x = 0; x < width; x++, i += 4) {
        row += luma(raw[i], raw[i + 1], raw[i + 2]);
        sum[(y + 1) * stride + x + 1] = sum[y * stride + x + 1] + row;
      }
    }
    function mean(x, y, radius) {
      const left = Math.max(0, x - radius), right = Math.min(width, x + radius + 1);
      const top = Math.max(0, y - radius), bottom = Math.min(height, y + radius + 1);
      return (sum[bottom * stride + right] - sum[top * stride + right]
        - sum[bottom * stride + left] + sum[top * stride + left]) / ((right - left) * (bottom - top));
    }
    const broad = Math.max(4, Math.round(Math.min(width, height) * 0.036));
    const fine = Math.max(2, Math.round(broad / 5));
    const maps = [0, 1].map(() => ({
      scores: new Uint16Array(width * height),
      histogram: new Uint32Array(4096),
      count: 0
    }));
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i += 4) {
        if (!raw[i + 3] || !base.data[i + 3]) continue;
        const value = luma(raw[i], raw[i + 1], raw[i + 2]);
        const level = 0.7 * value + 0.3 * mean(x, y, 1);
        const delta = level - mean(x, y, broad);
        // A bright background should not crowd out small reflections on darker surfaces.
        const sparkle = Math.max(0, value - mean(x, y, fine));
        const reflection = 0.68 * level + Math.min(87, 2.4 * Math.max(0, delta))
          + Math.min(75, 2.8 * sparkle);
        const shadow = 255 - level + Math.min(42, Math.max(0, -delta) * 0.65);
        for (let kind = 0; kind < 2; kind++) {
          const map = maps[kind];
          const score = Math.round(12 * (kind ? shadow : reflection));
          map.scores[i / 4] = score;
          map.histogram[score]++;
          map.count++;
        }
      }
    }
    return { maps, raw };
  }

  function cutoff(map, limit) {
    const budget = Math.ceil(map.count * limit / 1000);
    let count = 0;
    for (let score = map.histogram.length - 1; score > 0; score--) {
      count += map.histogram[score];
      // Exclude a tied band if it would flood the preview.
      if (count > budget) return score;
    }
    return 0;
  }

  function loadReference(image) {
    if (!image?.width) return;
    const match = findAlignment(alignmentContours(source), alignmentContours(image));
    useLightReference(image, match.matrix);
    lightOriginal = image;
    lightMatch = match;
    lightMatchStatus.textContent = alignmentSummary(source, image, match);
  }

  function useLightReference(image, matrix) {
    referenceLight = referenceMap(image, matrix);
    if (aligningLight) {
      lightMatch = { matrix, corrected: true, reliable: true };
    }
    strokes = [];
    stroke = null;
    lightOptions.hidden = false;
    guideCanvas.width = preview.width;
    guideCanvas.height = preview.height;
    chooseMode(mode);
  }

  function setPainting(active) {
    painting = active;
    paint.setAttribute('aria-pressed', String(active));
    viewport.style.cursor = active ? 'crosshair' : '';
  }

  lightEl('[data-align-light]').addEventListener('click', () => {
    if (!lightOriginal || busy) return;
    aligningLight = true;
    alignmentSource = source;
    oilist = lightOriginal;
    automaticAlignment = lightMatch;
    alignmentSize.value = 100;
    showingAlignment = true;
    renderAlignment();
    alignment.showModal();
  });
  lightEl('[data-original]').addEventListener('click', () => {
    loadLightJob++;
    loadReference(bridge.originalImage());
  });
  lightEl('[data-file]').addEventListener('click', () => lightFile.click());
  lightFile.addEventListener('change', async () => {
    const file = lightFile.files[0];
    lightFile.value = '';
    if (!file) return;
    const job = ++loadLightJob;
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (job === loadLightJob && dialog.open) loadReference(image);
    } catch {
      if (job === loadLightJob && dialog.open) lightHint.textContent = 'Das Originalfoto konnte nicht geladen werden.';
    } finally { URL.revokeObjectURL(url); }
  });
  paint.addEventListener('click', () => setPainting(!painting));
  lights.addEventListener('toggle', () => { if (!lights.open) { setPainting(false); if (guiding) showGuide(false); } });
  undo.addEventListener('click', () => { strokes.pop(); update(); });

  function lightPoint(event) {
    const rect = preview.getBoundingClientRect();
    const scale = Math.min(rect.width / preview.width, rect.height / preview.height);
    return {
      x: (event.clientX - (rect.left + rect.right) / 2) / scale + preview.width / 2,
      y: (event.clientY - (rect.top + rect.bottom) / 2) / scale + preview.height / 2
    };
  }

  function selectionMask(selected) {
    const { width, height } = region;
    const ctx = region.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, width, height);
    for (const { points, radius } of selected) {
      function dab(x, y) {
        const gradient = ctx.createRadialGradient(x, y, radius * 0.42, x, y, radius);
        gradient.addColorStop(0, '#fff');
        gradient.addColorStop(1, '#fff0');
        ctx.fillStyle = gradient;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
      dab(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (radius * 0.42)));
        for (let n = 1; n <= steps; n++) dab(a.x + (b.x - a.x) * n / steps, a.y + (b.y - a.y) * n / steps);
      }
    }
    return ctx.getImageData(0, 0, width, height).data;
  }

  function drawLight(layers) {
    lightPresent = false;
    if (!referenceLight) return;
    const { width, height } = region;
    const out = overlay.getContext('2d');
    out.clearRect(0, 0, width, height);
    for (const kind of [0, 1]) {
      const selected = strokes.filter(item => item.mode === kind);
      const show = guiding && mode === kind;
      if (!selected.length && !show) continue;
      const map = selected.length ? selectionMask(selected) : null;
      const help = show ? out.createImageData(width, height) : null;
      const pixels = out.createImageData(width, height);
      const amount = strengths[kind] * (kind ? .0078 : .01);
      const ref = referenceLight.maps[kind];
      const threshold = cutoff(ref, limits[kind]);
      let present = false;
      for (let i = 3; i < referenceLight.raw.length; i += 4) {
        const mask = map ? map[i] / 255 : 0;
        const excess = ref.scores[(i - 3) / 4] - threshold;
        if (excess <= 0) continue;
        const weight = kind ? 0.3 + 0.7 * clip(excess / 200) : 0.4 + 0.6 * clip(excess / 260);
        const level = weight * referenceLight.raw[i] * base.data[i] / 255;
        if (help) {
          help.data[i - 3] = kind ? 0 : 255;
          help.data[i - 2] = kind ? 154 : 0;
          help.data[i - 1] = kind ? 255 : 138;
          help.data[i] = Math.min(145, level * 0.85) * (1 - mask);
        }
        const alpha = Math.round(level * mask * amount);
        if (!alpha) continue;
        if (!kind) pixels.data[i - 3] = pixels.data[i - 2] = pixels.data[i - 1] = 255;
        pixels.data[i] = alpha;
        present = true;
      }
      if (help) guideCanvas.getContext('2d').putImageData(help, 0, 0);
      if (present) {
        lightPresent = true;
        lightMap.getContext('2d').putImageData(pixels, 0, 0);
        out.drawImage(lightMap, 0, 0);
        if (layers) {
          const label = kind ? 'Schatten vom Original' : 'Glanzlichter vom Original';
          layers.push({ image: layerResult(lightMap), label });
        }
      }
    }
  }

  function layerResult(effect = overlay) {
    const layer = document.createElement('canvas');
    layer.width = source.width;
    layer.height = source.height;
    const ctx = layer.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(effect, 0, 0, layer.width, layer.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(source, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    return layer;
  }

  const handle = dialog.querySelector('[data-drag]');
  let drag = null;

  function moveDialog(left, top) {
    const { width, height } = dialog.getBoundingClientRect();
    const availableWidth = document.documentElement.clientWidth;
    const availableHeight = document.documentElement.clientHeight;
    Object.assign(dialog.style, {
      position: 'fixed',
      margin: '0',
      inset: 'auto',
      left: Math.max(0, Math.min(availableWidth - width, left)) + 'px',
      top: Math.max(0, Math.min(availableHeight - height, top)) + 'px'
    });
  }

  handle.addEventListener('pointerdown', event => {
    if (busy || drag || event.button !== 0) return;
    const { left, top } = dialog.getBoundingClientRect();
    handle.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX - left, y: event.clientY - top };
  });
  handle.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) moveDialog(event.clientX - drag.x, event.clientY - drag.y);
  });
  handle.addEventListener('lostpointercapture', event => {
    if (drag?.id === event.pointerId) drag = null;
  });
  window.addEventListener('resize', () => {
    if (!dialog.open || !dialog.style.left) return;
    const { left, top } = dialog.getBoundingClientRect();
    moveDialog(left, top);
  });

  const viewport = preview.parentElement;
  const fit = dialog.querySelector('[data-fit]');
  const pointers = new Map();
  let zoom = 1, offsetX = 0, offsetY = 0;

  function positionPhoto() {
    const width = viewport.clientWidth, height = viewport.clientHeight;
    const scale = Math.min(width / preview.width, height / preview.height) * zoom;
    const limitX = Math.max(0, (preview.width * scale - width) / 2);
    const limitY = Math.max(0, (preview.height * scale - height) / 2);
    offsetX = Math.max(-limitX, Math.min(limitX, offsetX));
    offsetY = Math.max(-limitY, Math.min(limitY, offsetY));
    preview.style.transform = `translate(${offsetX}px,${offsetY}px) scale(${zoom})`;
    fit.disabled = zoom === 1 || busy;
  }

  function fitPhoto() {
    pointers.clear();
    zoom = 1;
    offsetX = offsetY = 0;
    positionPhoto();
  }

  function gesture() {
    const [a, b = a] = pointers.values();
    const rect = viewport.getBoundingClientRect();
    return {
      x: (a.clientX + b.clientX - rect.left - rect.right) / 2,
      y: (a.clientY + b.clientY - rect.top - rect.bottom) / 2,
      span: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY))
    };
  }

  viewport.addEventListener('pointerdown', event => {
    if (busy || pointers.size >= 2 || event.button !== 0) return;
    viewport.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
    if (pointers.size === 1 && painting) {
      stroke = { mode, id: event.pointerId, points: [lightPoint(event)], radius: Math.min(preview.width, preview.height) * Number(lightSize.value) / 200 };
    } else {
      stroke = null;
    }
  });
  viewport.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    if (stroke?.id === event.pointerId) {
      const points = stroke.points;
      const next = lightPoint(event);
      const last = points[points.length - 1];
      if (Math.hypot(next.x - last.x, next.y - last.y) >= 1) {
        if (points.length === 1) strokes.push(stroke);
        points.push(next);
        comparing = false;
        update();
      }
      pointers.set(event.pointerId, event);
      return;
    }
    const before = gesture();
    pointers.set(event.pointerId, event);
    const after = gesture();
    const next = Math.max(1, Math.min(8, zoom * after.span / before.span));
    offsetX = after.x + (offsetX - before.x) * next / zoom;
    offsetY = after.y + (offsetY - before.y) * next / zoom;
    zoom = next;
    positionPhoto();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    viewport.addEventListener(type, event => {
      if (stroke?.id === event.pointerId) {
        if (type === 'pointerup' && stroke.points.length === 1) {
          strokes.push(stroke);
          comparing = false;
          update();
        }
        stroke = null;
      }
      pointers.delete(event.pointerId);
    });
  }
  fit.addEventListener('click', fitPhoto);
  new ResizeObserver(() => { if (dialog.open) positionPhoto(); }).observe(viewport);

  function settings() {
    return Object.fromEntries(Array.from(inputs, ([id, input]) => [id, Number(input.value)]));
  }

  function update() {
    const values = settings();
    for (const input of inputs.values()) {
      const value = Number(input.value);
      input.previousElementSibling.value = value > 0 ? '+' + value : String(value);
    }
    save.disabled = busy || !Object.values(values).some(Boolean);
    compare.setAttribute('aria-pressed', String(comparing));
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!base || !dialog.open) return;
      lightStrength.previousElementSibling.value = lightStrength.value + ' %';
      lightSize.previousElementSibling.value = lightSize.value + ' %';
      drawLight();
      undo.disabled = busy || !strokes.length;
      saveLight.disabled = busy || !lightPresent;
      save.disabled = busy || (!lightPresent && !Object.values(values).some(Boolean));
      apply(base, preview, comparing ? {} : values);
      if (lightPresent && !comparing) preview.getContext('2d').drawImage(overlay, 0, 0);
      window.__atelierArtBridge.layerPreview?.(preview);
      if (guiding && !comparing && referenceLight) preview.getContext('2d').drawImage(guideCanvas, 0, 0);
    });
  }

  function reset() {
    for (const input of inputs.values()) input.value = 0;
    comparing = false;
    update();
  }

  function fullResult() {
    drawLight();
    const result = canvasFrom(source);
    const values = settings();
    if (Object.values(values).some(Boolean)) {
      const raw = result.getContext('2d').getImageData(0, 0, result.width, result.height);
      apply(raw, result, values);
    }
    if (lightPresent) result.getContext('2d').drawImage(layerResult(), 0, 0);
    return result;
  }

  launch.addEventListener('click', () => {
    const photo = window.__atelierArtBridge.photo();
    if (!photo.loaded) { alert('Bitte zuerst ein Foto öffnen.'); return; }
    source = photo.canvas;
    const scaled = canvasFrom(source, 1000);
    preview.width = scaled.width;
    preview.height = scaled.height;
    base = scaled.getContext('2d').getImageData(0, 0, scaled.width, scaled.height);
    status.textContent = '';
    lightEl('[data-original]').disabled = !bridge.originalImage() || !!window.__atelierLayerWorkspace;
    reset();
    fields.scrollTop = 0;
    dialog.showModal();
    fitPhoto();
  });

  fields.addEventListener('input', () => { comparing = false; update(); });
  compare.addEventListener('click', () => { comparing = !comparing; update(); });
  dialog.querySelector('[data-reset]').addEventListener('click', () => {
    strokes = [];
    limits[0] = 30;
    limits[1] = 10;
    syncExtent();
    strengths[0] = 55;
    strengths[1] = 40;
    lightStrength.value = strengths[mode];
    lightSize.value = 10;
    reset();
  });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-auto]').addEventListener('click', () => {
    reset();
    let sum = 0, count = 0, dark = 0, light = 0;
    const pixels = base.data;
    for (let i = 0; i < pixels.length; i += 16) {
      const a = pixels[i + 3] / 255;
      const y = luma(pixels[i], pixels[i + 1], pixels[i + 2]);
      sum += y * a;
      count += a;
      dark += (y < 55 ? a : 0);
      light += (y > 215 ? a : 0);
    }
    if (!count) return;
    inputs.get('brightness').value = Math.round(Math.max(-18, Math.min(22, (122 - sum / count) * 0.28)));
    inputs.get('shadows').value = Math.round(42 * dark / count);
    inputs.get('highlights').value = -Math.round(35 * light / count);
    inputs.get('brilliance').value = 12;
    inputs.get('vibrance').value = 8;
    update();
  });

  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('keydown', event => { if (event.key === 'Escape') event.stopPropagation(); });
  dialog.addEventListener('close', () => {
    cancelAnimationFrame(frame);
    frame = 0;
    pointers.clear();
    source = base = null;
    loadLightJob++;
    referenceLight = lightOriginal = lightMatch = null;
    lightMatchStatus.textContent = '';
    mode = 0;
    guiding = false;
    strokes = [];
    stroke = null;
    lightOptions.hidden = true;
    lights.open = false;
    limits[0] = 30;
    limits[1] = 10;
    syncExtent();
    strengths[0] = 55;
    strengths[1] = 40;
    lightStrength.value = strengths[mode];
    lightSize.value = 10;
    lightHint.textContent = 'Wähle das Originalfoto als Quelle für Licht und Schatten.';
    setPainting(false);
    for (const canvas of [region, lightMap, overlay, guideCanvas]) canvas.width = canvas.height = 1;
    drag = null;
    for (const property of ['position', 'margin', 'inset', 'left', 'top']) dialog.style.removeProperty(property);
    preview.width = preview.height = 1;
  });
  document.addEventListener('atelier-reset-photo', () => { if (dialog.open && !busy) dialog.close(); });

  window.__atelierArtBridge.layerAdjustOutput = () => {
    if (!dialog.open) return null;
    if (busy) throw Error('Bitte die Übernahme abwarten.');
    return fullResult();
  };
  saveLight.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    const controls = Array.from(dialog.querySelectorAll('button, input'));
    const disabled = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    status.textContent = 'Ebenen werden übernommen …';
    try {
      const layers = [];
      drawLight(layers);
      if (!layers.length) return;
      await bridge.addLightLayers(layers);
      dialog.close();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      controls.forEach((control, index) => { control.disabled = disabled[index]; });
      update();
    }
  });
  save.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    const controls = Array.from(dialog.querySelectorAll('button, input'));
    const disabled = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    status.textContent = 'Bild wird übernommen …';
    try {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      comparing = false;
      const result = fullResult();
      const blob = await new Promise((resolve, reject) => result.toBlob(
        value => value ? resolve(value) : reject(Error("Bild konnte nicht gespeichert werden.")), "image/png"
      ));
      await new Promise((resolve, reject) => {
        window.__atelierArtBridge.load(blob, error => error ? reject(error) : resolve());
      });
      dialog.close();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      controls.forEach((control, index) => { control.disabled = disabled[index]; });
      update();
    }
  });
})();
