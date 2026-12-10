'use strict';

window.AtelierColorEraser = (() => {
  const directions = [[1,0],[-1,0],[0,1],[0,-1],[.707,.707],[-.707,.707],[.707,-.707],[-.707,-.707]];
  const distance = (data, i, rgb) =>
    Math.hypot(data[i] - rgb[0], data[i + 1] - rgb[1], data[i + 2] - rgb[2]) / Math.sqrt(3);

  function heal(ctx, points, radius, rgb, tolerance) {
    const {width, height} = ctx.canvas;
    const reach = Math.max(24, Math.ceil(radius * 3));
    const pad = reach + radius + 2;
    const left = Math.max(0, Math.floor(Math.min(...points.map(p => p.x)) - pad));
    const top = Math.max(0, Math.floor(Math.min(...points.map(p => p.y)) - pad));
    const w = Math.min(width, Math.ceil(Math.max(...points.map(p => p.x)) + pad)) - left;
    const h = Math.min(height, Math.ceil(Math.max(...points.map(p => p.y)) + pad)) - top;
    if (w <= 0 || h <= 0) return null;
    const mask = document.createElement('canvas');
    mask.width = w;
    mask.height = h;
    const m = mask.getContext('2d');
    m.lineCap = m.lineJoin = 'round';
    m.lineWidth = 2 * radius;
    m.beginPath();
    m.moveTo(points[0].x - left, points[0].y - top);
    for (const p of points) m.lineTo(p.x - left, p.y - top);
    m.stroke();
    m.beginPath();
    m.arc(points[0].x - left, points[0].y - top, radius, 0, Math.PI * 2);
    m.fill();

    const before = ctx.getImageData(left, top, w, h);
    const src = before.data;
    const out = new ImageData(new Uint8ClampedArray(src), w, h);
    const cover = m.getImageData(0, 0, w, h).data;
    const matching = new Float32Array(w * h);
    for (let p = 0; p < matching.length; p++) {
      const i = p * 4;
      matching[p] = src[i + 3] ? distance(src, i, rgb) : Infinity;
    }
    const feather = Math.min(7, tolerance * .35);
    let changed = false;
    for (let p = 0; p < matching.length; p++) {
      const i = p * 4;
      if (!cover[i + 3] || matching[p] >= tolerance || !src[i + 3]) continue;
      const x = p % w, y = Math.floor(p / w);
      let red = 0, green = 0, blue = 0, weight = 0;
      for (const [dx, dy] of directions) {
        for (let step = 1; step <= reach; step += step < 12 ? 1 : 3) {
          const sx = Math.round(x + step * dx), sy = Math.round(y + step * dy);
          if (sx < 0 || sy < 0 || sx >= w || sy >= h) break;
          const q = sy * w + sx, j = q * 4;
          if (src[j + 3] < Math.min(96, src[i + 3]) || matching[q] <= tolerance) continue;
          const amount = src[j + 3] / ((step + 2) ** 2);
          red += src[j] * amount;
          green += src[j + 1] * amount;
          blue += src[j + 2] * amount;
          weight += amount;
          break;
        }
      }
      if (!weight) continue;
      const blend = cover[i + 3] / 255 * Math.min(1, (tolerance - matching[p]) / feather);
      out.data[i] += (red / weight - src[i]) * blend;
      out.data[i + 1] += (green / weight - src[i + 1]) * blend;
      out.data[i + 2] += (blue / weight - src[i + 2]) * blend;
      changed = true;
    }
    if (!changed) return null;
    ctx.putImageData(out, left, top);
    return {before, left, top};
  }

  function open(source, title, apply) {
    const dialog = document.createElement('dialog');
    dialog.className = 'atelier-color-eraser';
    dialog.setAttribute('aria-label', 'Farbe radieren');
    dialog.innerHTML = `
      <div class="eraser-head"><strong>Farbe radieren</strong><span data-title></span>
        <button type="button" class="secondary" data-close>Abbrechen</button>
        <button type="button" data-apply disabled>Übernehmen</button></div>
      <div class="eraser-head">
        <button type="button" data-pick aria-pressed="true">Farbe aufnehmen</button>
        <span data-swatch aria-hidden="true"></span>
        <label>Pinselgröße <input data-size type="range" min="4" max="220" value="44"> <output data-size-value>44 px</output></label>
        <label>Farbtoleranz <input data-tolerance type="range" min="1" max="100" value="18"> <output data-tolerance-value>18 %</output></label>
        <button type="button" class="secondary" data-undo disabled>Strich zurück</button>
        <button type="button" class="secondary" data-fit>Einpassen</button>
      </div>
      <p data-status role="status">Tippe die Farbe an, die du entfernen möchtest. Zwei Finger zoomen und verschieben.</p>
      <div data-stage><canvas aria-label="Bild zum Farbe aufnehmen und Radieren"></canvas><canvas data-guide aria-hidden="true"></canvas></div>`;
    const get = name => dialog.querySelector('[data-' + name + ']');
    const stage = get('stage'), bitmap = stage.firstElementChild, guide = get('guide');
    bitmap.width = source.width || source.naturalWidth;
    bitmap.height = source.height || source.naturalHeight;
    guide.width = bitmap.width;
    guide.height = bitmap.height;
    const ctx = bitmap.getContext('2d', {willReadFrequently:true}), gc = guide.getContext('2d');
    ctx.drawImage(source, 0, 0);
    const history = [], pointers = new Map();
    let rgb = null, picking = true, stroke = null, pinch = null, scale = 1, x = 0, y = 0;
    let editCount = 0, historyBytes = 0, saving = false;
    const status = message => { get('status').textContent = message; };
    const position = () => {
      for (const c of [bitmap, guide]) c.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    };
    const fitScale = () => Math.min(stage.clientWidth / bitmap.width, stage.clientHeight / bitmap.height);
    function fit() {
      scale = fitScale();
      x = (stage.clientWidth - bitmap.width * scale) / 2;
      y = (stage.clientHeight - bitmap.height * scale) / 2;
      position();
    }
    const observer = new ResizeObserver(fit);
    const local = event => {
      const bounds = stage.getBoundingClientRect();
      return {x:event.clientX - bounds.left, y:event.clientY - bounds.top};
    };
    const imagePoint = p => ({x:(p.x - x) / scale, y:(p.y - y) / scale});
    const inside = p => p.x >= 0 && p.y >= 0 && p.x < bitmap.width && p.y < bitmap.height;
    const midpoint = (a,b) => ({x:(a.x + b.x)/2, y:(a.y + b.y)/2});
    const separation = (a,b) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const clearGuide = () => gc.clearRect(0, 0, guide.width, guide.height);
    const radius = () => Number(get('size').value) / 2;
    function trace(a, b) {
      gc.strokeStyle = gc.fillStyle = 'rgba(255,255,255,.55)';
      gc.lineWidth = radius() * 2;
      gc.lineCap = 'round';
      gc.beginPath();
      gc.moveTo(a.x, a.y);
      gc.lineTo(b.x, b.y);
      gc.stroke();
      if (a === b) {
        gc.beginPath();
        gc.arc(a.x, a.y, radius(), 0, Math.PI * 2);
        gc.fill();
      }
    }
    function sync() {
      get('pick').setAttribute('aria-pressed', String(picking));
      get('undo').disabled = saving || !history.length;
      get('apply').disabled = saving || !editCount;
      get('close').disabled = saving;
    }
    stage.onpointerdown = event => {
      if (saving || event.button !== 0 || pointers.size >= 2) return;
      stage.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, local(event));
      if (pointers.size === 2) {
        stroke = null;
        clearGuide();
        const [a,b] = pointers.values();
        pinch = {scale, distance:separation(a,b), anchor:imagePoint(midpoint(a,b))};
      } else {
        const p = imagePoint(local(event));
        if (!inside(p)) return;
        stroke = [p];
        if (!picking) trace(p,p);
      }
    };
    stage.onpointermove = event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, local(event));
      if (pinch && pointers.size === 2) {
        const [a,b] = pointers.values(), mid = midpoint(a,b);
        scale = Math.max(fitScale(), Math.min(fitScale() * 10, pinch.scale * separation(a,b) / pinch.distance));
        x = mid.x - pinch.anchor.x * scale;
        y = mid.y - pinch.anchor.y * scale;
        position();
      } else if (stroke && !picking) {
        const p = imagePoint(local(event));
        if (inside(p)) {
          trace(stroke[stroke.length - 1], p);
          stroke.push(p);
        }
      }
    };
    function release(event) {
      if (!pointers.delete(event.pointerId)) return;
      if (!pointers.size) pinch = null;
      const points = stroke;
      stroke = null;
      clearGuide();
      if (event.type !== 'pointerup' || !points) return;
      const end = imagePoint(local(event));
      if (picking) {
        if (!inside(end) || separation(points[0], end) * scale > 12) return;
        const pixel = ctx.getImageData(Math.floor(end.x), Math.floor(end.y), 1, 1).data;
        if (!pixel[3]) { status('Tippe auf eine sichtbare Farbe.'); return; }
        rgb = [...pixel.subarray(0,3)];
        get('swatch').style.background = `rgb(${rgb.join(',')})`;
        picking = false;
        status('Streiche über die Farbe, die du entfernen möchtest.');
      } else {
        if (inside(end)) points.push(end);
        const patch = heal(ctx, points, radius(), rgb, Number(get('tolerance').value) * 2.55);
        if (patch) {
          history.push(patch);
          historyBytes += patch.before.data.byteLength;
          while (history.length > 1 && (history.length > 10 || historyBytes > 48 * 1024 * 1024)) {
            historyBytes -= history.shift().before.data.byteLength;
          }
          editCount++;
          status('Stelle mit benachbarten Farben aufgefüllt.');
        } else {
          status('Keine passende Stelle mit geeigneter Füllfarbe gefunden.');
        }
      }
      sync();
    }
    stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = release;
    get('fit').onclick = fit;
    get('pick').onclick = () => { picking = true; sync(); status('Tippe die gewünschte Farbe im Bild an.'); };
    for (const [key, unit] of [['size',' px'], ['tolerance',' %']]) {
      get(key).oninput = () => { get(key + '-value').value = get(key).value + unit; };
    }
    get('undo').onclick = () => {
      const patch = history.pop();
      if (!patch) return;
      ctx.putImageData(patch.before, patch.left, patch.top);
      editCount--;
      historyBytes -= patch.before.data.byteLength;
      sync();
      status('Letzten Strich zurückgenommen.');
    };
    get('close').onclick = () => dialog.close();
    get('apply').onclick = async () => {
      if (saving || !editCount) return;
      saving = true;
      sync();
      try { await apply(bitmap); dialog.close(); }
      catch (error) { status(error.message); saving = false; sync(); }
    };
    dialog.oncancel = event => { if (saving) event.preventDefault(); };
    dialog.onclose = () => { observer.disconnect(); dialog.remove(); };
    document.body.append(dialog);
    dialog.showModal();
    observer.observe(stage);
    fit();
  }

  return {open};
})();

document.head.insertAdjacentHTML('beforeend', `<style>
.atelier-color-eraser { box-sizing:border-box; width:100%; height:100%; max-width:none; max-height:none; margin:0; border:0; padding:10px; background:#222; color:#fff; }
.atelier-color-eraser[open] { display:grid; grid-template-rows:auto auto auto minmax(0,1fr); gap:8px; }
.atelier-color-eraser .eraser-head { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.atelier-color-eraser .eraser-head > strong { margin-right:4px; }
.atelier-color-eraser label { display:flex; align-items:center; gap:6px; }
.atelier-color-eraser input { width:clamp(72px,14vw,150px); }
.atelier-color-eraser output { min-width:43px; }
.atelier-color-eraser p { margin:0; font-size:14px; }
.atelier-color-eraser [data-swatch] { width:24px; height:24px; border:1px solid #aaa; border-radius:4px; }
.atelier-color-eraser [data-stage] { position:relative; overflow:hidden; touch-action:none; background:#454545; }
.atelier-color-eraser canvas { position:absolute; inset:auto; top:0; left:0; width:auto; height:auto; max-width:none; max-height:none; transform-origin:0 0; pointer-events:none; }
</style>`);
