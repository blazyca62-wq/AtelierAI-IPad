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

  function newStroke(ctx, options, sample, first, seed) {
    const {mode, style, radius, strength, color, useImage} = options;
    const random = randomFrom(seed);
    const startPoint = first;
    const initial = sample(first.x, first.y);
    const carried = Array.from({length: 7}, () => initial);
    const step = Math.max(.75, radius * (mode === 'spray' ? .85 : mode === 'pull' ? .16 : .35));
    let last = first, lastMark = first, remainder = 0, marked = false, didMove = false;

    function spot(p, angle, speed) {
      const {x, y} = p;
      const c = Math.cos(angle), s = Math.sin(angle), pressure = p.pressure || .65;
      const r = Math.max(.75, radius * (.66 + pressure * .48));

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
        if (!didMove && mode !== 'pull') spot(last, 0, 0);
        else if (didMove && remainder > step * .35) spot(last, Math.atan2(last.y - lastMark.y, last.x - lastMark.x), 0);
        return marked;
      },
    };
  }

  return {newStroke, sampler};
})();
