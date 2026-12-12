'use strict';

window.AtelierPaint = (() => {
  const tau = Math.PI * 2;
  const bound = (x, min, max) => Math.max(min, Math.min(max, x));

  function randomFrom(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function sampler(image, width, height) {
    const sx = image.width / width, sy = image.height / height;
    return (x, y) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return null;
      const i = (Math.floor(y * sy) * image.width + Math.floor(x * sx)) * 4;
      const d = image.data;
      return d[i + 3] < 16 ? null : [d[i], d[i + 1], d[i + 2], d[i + 3]];
    };
  }

  function rgb(color, offset = 0, opacity = 1) {
    const [r, g, b] = color.map(v => Math.round(bound(v + offset, 0, 255)));
    return 'rgba(' + [r, g, b, bound(opacity, 0, 1)].join(',') + ')';
  }

  function dot(ctx, x, y, rx, ry, angle, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(.25, rx), Math.max(.25, ry), angle, 0, tau);
    ctx.fill();
  }

  function blendWet(loaded, picked, fraction) {
    return loaded.map((v, k) => v + (picked[k] - v) * fraction);
  }

  const lightness = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;

  function echoPoints(sample, {width, height}, origin, color) {
    const candidates = [], separation = Math.min(width, height) * .27;
    for (let row = 1; row < 9; row++) {
      for (let col = 1; col < 9; col++) {
        const x = col * width / 9, y = row * height / 9;
        if (Math.hypot(x - origin.x, y - origin.y) < separation) continue;
        const pixel = sample(x, y);
        if (!pixel) continue;
        const y0 = lightness(pixel), y1 = lightness(color);
        const hueDifference = Math.hypot(...color.slice(0, 3).map((v, i) => (v - y1) - (pixel[i] - y0)));
        const score = Math.abs(hueDifference - 40) + .25 * Math.abs(y0 - y1);
        candidates.push({x, y, score, pressure:.65, time:0});
      }
    }
    const selected = [];
    for (const point of candidates.sort((a, b) => a.score - b.score)) {
      if (selected.every(p => Math.hypot(p.x - point.x, p.y - point.y) >= separation)) selected.push(point);
      if (selected.length === 3) break;
    }
    return selected;
  }

  function directionalPull(ctx, sample, first, radius, strength, random) {
    const pigment = sample(first.x, first.y);
    const lanes = Array.from({length: 9}, (_, index) => ({
      offset: (index - 4) / 4,
      width: .075 + random() * .035,
      load: .60 + random() * .40,
    }));
    let travelled = 0, marked = false;
    const reach = radius * (1.3 + 5.2 * strength);
    const loadAt = distance => {
      const pickup = Math.min(1, distance / Math.max(1, radius * .24));
      return strength * pickup * Math.exp(-distance / reach);
    };
    return {
      move(from, to, angle, distance) {
        if (!pigment || !strength || travelled > reach * 6) return;
        // Bound each segment so sparse Pencil events still produce a gradual fade.
        const pieces = Math.ceil(distance / Math.max(1, radius * .32));
        const nx = -Math.sin(angle), ny = Math.cos(angle);
        for (let i = 0; i < pieces; i++) {
          const t0 = i / pieces, t1 = (i + 1) / pieces;
          const x0 = from.x + (to.x - from.x) * t0, y0 = from.y + (to.y - from.y) * t0;
          const x1 = from.x + (to.x - from.x) * t1, y1 = from.y + (to.y - from.y) * t1;
          const d0 = travelled + distance * t0, d1 = travelled + distance * t1;
          const a0 = loadAt(d0), a1 = loadAt(d1);
          if (Math.max(a0, a1) < .002) continue;
          const widthAt = (t, d) => radius * (.57 + .43 * (from.pressure + (to.pressure - from.pressure) * t))
            * (.34 + .66 * Math.exp(-d / (2 * reach)));
          const w0 = widthAt(t0, d0), w1 = widthAt(t1, d1);
          for (const lane of lanes) {
            const opacity = lane.load * (.85 - .44 * Math.abs(lane.offset));
            const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
            gradient.addColorStop(0, rgb(pigment, 0, a0 * opacity));
            gradient.addColorStop(1, rgb(pigment, 0, a1 * opacity));
            const low = lane.offset - lane.width, high = lane.offset + lane.width;
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.moveTo(x0 + nx * w0 * low, y0 + ny * w0 * low);
            ctx.lineTo(x1 + nx * w1 * low, y1 + ny * w1 * low);
            ctx.lineTo(x1 + nx * w1 * high, y1 + ny * w1 * high);
            ctx.lineTo(x0 + nx * w0 * high, y0 + ny * w0 * high);
            ctx.closePath();
            ctx.fill();
          }
          marked = true;
        }
        travelled += distance;
      },
      finish() { return marked; },
    };
  }

  function softenEdge(sample, pixel, x, y, reach) {
    // All weights are positive. A flat patch stays flat, and the result cannot
    // overshoot the dark or light colors sampled beside a contour.
    const total = pixel.slice(0, 3).map(v => 4 * v);
    for (let row = -1; row <= 1; row++) {
      for (let col = -1; col <= 1; col++) {
        if (!row && !col) continue;
        const neighbor = sample(x + col * reach, y + row * reach) || pixel;
        const weight = row && col ? 1 : 2;
        for (let channel = 0; channel < 3; channel++) total[channel] += weight * neighbor[channel];
      }
    }
    return total.map(v => v / 16);
  }

  function tonalBrush(ctx, sample, mode, color) {
    const stamp = ctx.canvas.ownerDocument.createElement('canvas');
    const ink = stamp.getContext('2d');
    return (x, y, r, pressure, strength) => {
      const opacity = strength * (.46 + .25 * pressure);
      if (opacity < .001) return false;
      const size = 2 * Math.ceil(r) + 1;
      if (stamp.width !== size || stamp.height !== size) stamp.width = stamp.height = size;
      const image = ink.createImageData(size, size), data = image.data;
      const left = Math.round(x) - (size >> 1), top = Math.round(y) - (size >> 1);
      const reach = bound(r * .17, 1, 4);
      const tintLight = lightness(color);
      let visible = false;
      for (let v = 0; v < size; v++) {
        for (let u = 0; u < size; u++) {
          const px = left + u, py = top + v;
          const weight = 1 - ((px - x)**2 + (py - y)**2) / r**2;
          if (weight <= 0) continue;
          const pixel = sample(px, py);
          if (!pixel) continue;
          const luminance = lightness(pixel);
          let target;
          if (mode === 'bounce') {
            const lift = Math.min(42, Math.max(0, tintLight - luminance)) * (1 - luminance / 255);
            target = color.map(v => luminance + lift + (v - tintLight) * .8);
          } else if (mode === 'echo') {
            target = color.map(v => luminance + (v - tintLight) * .85);
          } else {
            target = softenEdge(sample, pixel, px, py, reach);
            if (target.every((value, channel) => Math.abs(value - pixel[channel]) < 1)) continue;
          }
          const i = (v * size + u) * 4;
          data[i] = target[0];
          data[i + 1] = target[1];
          data[i + 2] = target[2];
          data[i + 3] = 255 * opacity * weight**2 * (pixel[3] / 255);
          visible ||= data[i + 3] > 0;
        }
      }
      if (visible) {
        ink.putImageData(image, 0, 0);
        ctx.drawImage(stamp, left, top);
      }
      return visible;
    };
  }

  function surroundStroke(ctx, options, sample, first) {
    const {radius, strength, distance, soft, areas} = options;
    const offsets = Array.from({length: 8}, (_, i) =>
      [Math.cos(i * tau / 8) * distance, Math.sin(i * tau / 8) * distance]);
    let mask;
    if (areas.length) {
      const canvas = document.createElement('canvas');
      canvas.width = ctx.canvas.width;
      canvas.height = ctx.canvas.height;
      mask = canvas.getContext('2d', {willReadFrequently: true});
      for (const area of areas) {
        mask.beginPath();
        for (const point of area) mask.lineTo(point.x, point.y);
        mask.closePath();
        mask.fill('evenodd');
      }
    }
    let previous = first, marked = false;
    function move(point) {
      const start = previous;
      previous = point;
      const left = Math.max(0, Math.floor(Math.min(start.x, point.x) - radius));
      const top = Math.max(0, Math.floor(Math.min(start.y, point.y) - radius));
      const right = Math.min(ctx.canvas.width, Math.ceil(Math.max(start.x, point.x) + radius));
      const bottom = Math.min(ctx.canvas.height, Math.ceil(Math.max(start.y, point.y) + radius));
      const width = right - left, height = bottom - top;
      if (width <= 0 || height <= 0 || !strength) return;
      const pixels = ctx.getImageData(left, top, width, height);
      const protectedPixels = mask?.getImageData(left, top, width, height).data;
      const dx = point.x - start.x, dy = point.y - start.y;
      const lengthSquared = dx * dx + dy * dy;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const i = ((y - top) * width + x - left) * 4;
          if (protectedPixels?.[i + 3]) continue;
          const vx = x + .5 - start.x, vy = y + .5 - start.y;
          const t = lengthSquared ? bound((vx * dx + vy * dy) / lengthSquared, 0, 1) : 0;
          const reach = 1 - Math.hypot(vx - t * dx, vy - t * dy) / radius;
          if (reach <= 0) continue;
          const alpha = Math.round(255 * strength * (soft ? Math.min(1, reach / soft) : 1));
          if (alpha <= pixels.data[i + 3]) continue;
          let red = 0, green = 0, blue = 0, weight = 0;
          for (const [ox, oy] of offsets) {
            const color = sample(x + .5 + ox, y + .5 + oy);
            if (!color) continue;
            red += color[0] * color[3];
            green += color[1] * color[3];
            blue += color[2] * color[3];
            weight += color[3];
          }
          if (!weight) continue;
          pixels.data.set([red / weight, green / weight, blue / weight, alpha], i);
          marked = true;
        }
      }
      ctx.putImageData(pixels, left, top);
    }
    move(first);
    return {move, finish: () => marked};
  }

  function newStroke(ctx, options, sample, first, seed) {
    if (options.mode === 'surround') return surroundStroke(ctx, options, sample, first);
    const {mode, style, radius, strength, color, useImage} = options;
    const random = randomFrom(seed);
    const pull = mode === 'carry' ? directionalPull(ctx, sample, first, radius, strength, random) : null;
    const startPoint = first;
    const initial = sample(first.x, first.y);
    const carried = Array.from({length: 7}, () => initial);
    const step = Math.max(.75, radius * (mode === 'spray' ? .85 : mode === 'pull' ? .16 : .35));
    const tonal = ['bounce', 'lost', 'echo'].includes(mode)
      ? tonalBrush(ctx, sample, mode, color) : null;
    let last = first, lastMark = first, remainder = 0, marked = false, didMove = false;

    function spot(p, angle, speed) {
      const {x, y} = p;
      const c = Math.cos(angle), s = Math.sin(angle), pressure = p.pressure || .65;
      const r = Math.max(.75, radius * (.66 + pressure * .48));

      if (tonal) {
        if (strength && tonal(x, y, r, pressure, strength)) marked = true;
        return;
      }

      if (mode === 'paletteScrape') {
        if (!strength) return;
        const blade = r * (.22 + pressure * .95);
        const tracks = 2 + Math.floor(pressure * 6);
        for (let j = 0; j < tracks; j++) {
          const offset = (j / (tracks - 1) - .5) * blade;
          dot(ctx, x - s * offset, y + c * offset, r * (.24 + random() * .28),
            blade * (.035 + random() * (.05 + pressure * .14)), angle,
            rgb([0, 0, 0], 0, strength * (.42 + pressure * .58)));
        }
        marked = true;
        return;
      }

      if (mode === 'pull') {
        const comb = style === 'comb', count = comb ? carried.length : 1;
        for (let lane = 0; lane < count; lane++) {
          const offset = comb ? (lane - 3) * r * .26 : 0;
          const px = x - s * offset, py = y + c * offset;
          const picked = sample(px, py);
          if (!carried[lane]) carried[lane] = picked;
          if (!carried[lane]) continue;
          if (picked) {
            const pickup = 1 - Math.exp(-step / (r * (.13 + 19 * strength ** 2)));
            carried[lane] = blendWet(carried[lane], picked, pickup);
          }
          const pigment = carried[lane];
          if (comb) {
            dot(ctx, px, py, step * 1.15, r * (.055 + .035 * random()), angle,
              rgb(pigment, (lane - 3) * 2.4, .44 + pressure * .37));
          } else {
            const grad = ctx.createRadialGradient(px, py, 0, px, py, r);
            grad.addColorStop(0, rgb(pigment, 0, .38 + pressure * .28));
            grad.addColorStop(.6, rgb(pigment, 0, .29));
            grad.addColorStop(1, rgb(pigment, 0, 0));
            dot(ctx, px, py, r, r, angle, grad);
          }
          marked = true;
        }
        return;
      }

      if (mode === 'spray') {
        if (!strength) return;
        const fine = style === 'mist', wet = style === 'wet';
        const count = Math.max(1, Math.round(strength * (fine ? 58 : wet ? 14 : 27)));
        const extent = r * (fine ? 6.8 : 5.2) * (1 + Math.min(1.7, speed * 1.5));
        for (let j = 0; j < count; j++) {
          const a = didMove ? angle + (random() - .5) * 2.14 : random() * tau;
          const distance = extent * (wet ? random() ** 2.2 : random() ** .85);
          const cx = x + Math.cos(a) * distance, cy = y + Math.sin(a) * distance;
          const picked = useImage
            ? sample(startPoint.x + (random() - .5) * r * 2.6, startPoint.y + (random() - .5) * r * 2.6) || initial
            : color;
          if (!picked) continue;
          const size = r * (fine ? .035 + random() ** 2 * .18 : wet ? .13 + random() ** 3 * .97 : .055 + random() ** 2.2 * .52);
          dot(ctx, cx, cy, size * (1 + .6 * random()), size, a, rgb(picked, random() * 10 - 5, fine ? .24 + random() * .52 : .66 + random() * .33));
          if (wet && size > r * .48) {
            dot(ctx, cx, cy + size * .3, size * .85, size * .66, a, rgb(picked, -17, .55));
            for (let h = 0; h < 3; h++) {
              const b = random() * tau, gap = size * (1.3 + random() * 2);
              dot(ctx, cx + Math.cos(b) * gap, cy + Math.sin(b) * gap, size * .18, size * .13, b, rgb(picked, -5, .76));
            }
          }
          marked = true;
        }
        return;
      }

      if (!strength) return;
      if (mode === 'scrape') {
        for (let j = -3; j <= 3; j++) {
          const lane = j * r * .23;
          dot(ctx, x - s * lane, y + c * lane, r * (.33 + random() * .22),
            r * (j === 0 ? .25 : .075 + random() * .13), angle,
            rgb([0, 0, 0], 0, Math.min(1, strength * (1.32 - Math.abs(j) * .17))));
        }
        marked = true;
        return;
      }

      if (mode === 'knife') {
        const picked = useImage ? sample(x, y) : color;
        if (!picked) return;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        const grad = ctx.createLinearGradient(0, -r * .34, 0, r * .46);
        grad.addColorStop(0, rgb(picked, 40, strength));
        grad.addColorStop(.23, rgb(picked, 11, strength));
        grad.addColorStop(.64, rgb(picked, -13, strength * .78));
        grad.addColorStop(1, rgb(picked, -30, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-r * .47, -r * .25);
        ctx.lineTo(r * (.50 + random() * .38), -r * .34);
        ctx.lineTo(r * .39, r * .32);
        ctx.lineTo(-r * .5, r * .45);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        marked = true;
        return;
      }

      // Each impression uses the image colors under its pores or grain.
      const count = Math.round(mode === 'edge' ? 45 : 55 + r * .55);
      const contrast = (a, b) => {
        if (!a || !b) return a || b ? .75 : 0;
        return bound((Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) - 14) / 86, 0, 1);
      };
      for (let i = 0; i < count; i++) {
        const theta = random() * tau, dist = r * Math.sqrt(random());
        const px = x + Math.cos(theta) * dist, py = y + Math.sin(theta) * dist;
        const picked = useImage ? sample(px, py) : color;
        if (!picked) continue;
        const fade = 1 - (dist / r) ** 2;
        if (mode === 'edge') {
          const edge = Math.max(contrast(sample(px - 2, py), sample(px + 2, py)),
            contrast(sample(px, py - 2), sample(px, py + 2)));
          if (edge < .06) continue;
          dot(ctx, px, py, .8 + random() * r * .09, .65 + random() * r * .055, theta,
            rgb(picked, -25 - random() * 28, strength * fade * edge));
        } else if (mode === 'print') {
          if (Math.sin(px * .19 + Math.sin(py * .12) * 1.7) + random() < -.24) continue;
          const size = .8 + r * (.028 + random() ** 2 * .11);
          dot(ctx, px, py, size * 1.6, size, -.24, rgb(picked, -18 + random() * 36, strength * (.42 + fade * .56)));
        } else if (mode === 'canvas') {
          const pitch = Math.max(2, Math.round(r * .13));
          const gx = Math.round(px / pitch) * pitch + (Math.round(py / pitch) % 2) * pitch * .32;
          const gy = Math.round(py / pitch) * pitch;
          dot(ctx, gx, gy, pitch * (.25 + random() * .15), pitch * .16,
            Math.round(py / pitch) % 2 ? Math.PI / 2 : 0, rgb(picked, 10 + random() * 26, strength * fade));
        } else {
          const size = .65 + r * random() ** 2 * .12;
          dot(ctx, px, py, size * 1.35, size, theta, rgb(picked, -22 + random() * 44, strength * fade));
        }
        marked = true;
      }
    }

    return {
      move(p) {
        const dx = p.x - last.x, dy = p.y - last.y, distance = Math.hypot(dx, dy);
        if (distance < .02) return;
        const angle = Math.atan2(dy, dx);
        if (pull) {
          pull.move(last, p, angle, distance);
          last = p;
          return;
        }
        const speed = distance / Math.max(8, p.time - last.time) / Math.max(1, radius / 5);
        if (!didMove) { didMove = true; spot(last, angle, speed); }
        for (let next = step - remainder; next <= distance; next += step) {
          const t = next / distance;
          lastMark = {x:last.x + dx * t, y:last.y + dy * t, pressure:last.pressure + (p.pressure - last.pressure) * t};
          spot(lastMark, angle, speed);
        }
        remainder = (remainder + distance) % step;
        last = p;
      },
      finish() {
        if (pull) return pull.finish();
        if (!didMove && mode !== 'pull' && mode !== 'lost') spot(last, 0, 0);
        else if (didMove && remainder > step * .35) spot(last, Math.atan2(last.y - lastMark.y, last.x - lastMark.x), 0);
        return marked;
      },
    };
  }

  return {newStroke, sampler, echoPoints};
})();
