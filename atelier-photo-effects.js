'use strict';

window.AtelierPhotoEffects = (() => {
  const tau = 2 * Math.PI;
  const clamp = (x, max = 1) => Math.min(max, Math.max(0, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = t => t * t * (3 - 2 * t);
  const luminance = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;

  function hue(r, g, b, max, delta) {
    if (!delta) return 0;
    const h = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
    return (h * 60 + 360) % 360;
  }

  function chroma(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    return [hue(r, g, b, max, max - min), max - min];
  }

  function noise(x, y) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function draw(out, source, {kind, strength, detail, color}) {
    const {width: w, height: h} = source;
    const input = source.getContext('2d').getImageData(0, 0, w, h);
    const ctx = out.getContext('2d');
    const result = ctx.createImageData(w, h);
    const src = input.data, dst = result.data;
    const rgb = Number.parseInt(color.slice(1), 16);
    const [keyHue, keyChroma] = chroma(rgb >> 16, (rgb >> 8) & 255, rgb & 255);
    const tolerance = 7 + detail * 85;
    const pixel = Math.max(1, Math.round(Math.min(w, h) * (.004 + detail * detail * .115)));
    const shift = Math.round(w * strength * (.004 + detail * .05));
    const bands = Math.max(1, Math.round(h * (.008 + .04 * detail)));
    const cx = (w - 1) / 2, cy = (h - 1) / 2;
    const sector = tau / Math.round(4 + detail * 16);
    const phi = .26;
    const horizon = Math.max(1, Math.min(h, Math.round(h * (.25 + .65 * detail))));
    const sample = (x, y) => (Math.round(clamp(y, h - 1)) * w + Math.round(clamp(x, w - 1))) * 4;
    const reflected = value => {
      const wrapped = ((value + 1) % 4 + 4) % 4;
      return 1 - Math.abs(wrapped - 2);
    };

    for (let y = 0; y < h; y++) {
      const band = Math.floor(y / bands);
      const tear = noise(band, 14) > .67 ? (noise(band, 9) * 2 - 1) * shift * 3 : 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        let j = i;
        let blend = strength;
        if (kind === 'pixel') {
          j = sample(Math.floor(x / pixel) * pixel + (pixel - 1) / 2, Math.floor(y / pixel) * pixel + (pixel - 1) / 2);
        } else if (kind === 'mirrorX' && (detail < .5 ? x > cx : x < cx)) {
          j = sample(w - 1 - x, y);
        } else if (kind === 'mirrorY' && (detail < .5 ? y > cy : y < cy)) {
          j = sample(x, h - 1 - y);
        } else if (kind === 'water' && y >= horizon) {
          const depth = (y - horizon) / Math.max(1, h - horizon - 1);
          const ripple = Math.sin(depth * (55 - depth * 20)) * w * .015 * depth;
          j = sample(x + ripple, (horizon - 1) * (1 - depth));
          blend *= 1 - .52 * depth;
        } else if (kind === 'kaleidoscope') {
          const dx = (x - cx) / Math.max(1, cx), dy = (y - cy) / Math.max(1, cy);
          const radius = Math.hypot(dx, dy);
          const wedge = ((Math.atan2(dy, dx) % sector) + sector) % sector;
          const angle = phi + Math.min(wedge, sector - wedge);
          j = sample(cx * (1 + reflected(radius * Math.cos(angle))), cy * (1 + reflected(radius * Math.sin(angle))));
        } else if (kind === 'glitch') {
          j = sample(x + tear, y);
        }

        let r = src[j], g = src[j + 1], b = src[j + 2];
        const gray = luminance(r, g, b);
        switch (kind) {
          case 'key': {
            const [angle, saturation] = chroma(r, g, b);
            const delta = Math.abs(angle - keyHue);
            const distance = Math.min(delta, 360 - delta);
            const weight = keyChroma < 18
              ? 1 - smooth(clamp((saturation - 8) / (10 + detail * 85)))
              : smooth(clamp(saturation / 28)) * (1 - smooth(clamp((distance - tolerance * .6) / (tolerance * .65))));
            r = mix(gray, r, weight);
            g = mix(gray, g, weight);
            b = mix(gray, b, weight);
            break;
          }
          case 'mono': {
            const tone = gray / 255;
            const curve = mix(tone, smooth(tone), detail);
            r = g = b = 255 * curve;
            break;
          }
          case 'low': {
            const tone = Math.max(0, (gray / 255 - detail * .24) / (1 - detail * .24));
            r = g = b = 255 * Math.pow(tone, 1.45 + detail * 2.4);
            break;
          }
          case 'vintage': {
            const faded = 20 + gray * .83;
            r = mix(r, faded + 22, .82);
            g = mix(g, faded + 7, .82);
            b = mix(b, faded - 12, .82);
            const edge = clamp(Math.hypot((x - cx) / Math.max(1, cx), (y - cy) / Math.max(1, cy)) - .3);
            r -= edge * detail * 58;
            g -= edge * detail * 58;
            b -= edge * detail * 58;
            break;
          }
          case 'retro':
            r = 18 + .95 * r + .10 * gray;
            g = 7 + 1.03 * g;
            b = 26 + .73 * b + .06 * gray;
            r = mix(r, Math.round(r / 24) * 24, detail);
            g = mix(g, Math.round(g / 24) * 24, detail);
            b = mix(b, Math.round(b / 24) * 24, detail);
            break;
          case 'analog': {
            const grain = (noise(x, y) - .5) * (5 + detail * 74);
            r = 10 + r * .93 + grain;
            g = 7 + g * .94 + grain;
            b = 12 + b * .90 + grain;
            break;
          }
          case 'glitch': {
            const red = sample(x + tear + shift, y);
            const blue = sample(x + tear - shift, y);
            const line = Math.floor(y * 400 / h) % 4 === 0 ? 1 - detail * .32 : 1;
            r = mix(r, src[red], src[red + 3] / 255) * line;
            g *= line;
            b = mix(b, src[blue + 2], src[blue + 3] / 255) * line;
            break;
          }
        }
        // Blend premultiplied samples so edges retain their color next to transparency.
        const original = src[i + 3] * (1 - blend);
        const effect = src[j + 3] * blend;
        const alpha = original + effect;
        if (!alpha) continue;
        dst[i] = (src[i] * original + r * effect) / alpha;
        dst[i + 1] = (src[i + 1] * original + g * effect) / alpha;
        dst[i + 2] = (src[i + 2] * original + b * effect) / alpha;
        dst[i + 3] = alpha;
      }
    }
    ctx.putImageData(result, 0, 0);
    return out;
  }

  return {draw};
})();
