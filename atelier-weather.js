'use strict';

window.AtelierWeather = (() => {
  const tau = 2 * Math.PI;
  const white = alpha => 'rgba(242,249,255,' + alpha + ')';

  function randomFrom(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function oval(ctx, x, y, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, tau);
  }

  function wrapped(value, span, margin) {
    const range = span + margin * 2;
    return ((value + margin) % range + range) % range - margin;
  }

  function snowEdge(light, w, h, x, y) {
    if (!light) return 0;
    const px = Math.max(0, Math.min(light.width - 1, Math.floor(x * light.width / w)));
    const py = Math.max(0, Math.min(light.height - 1, Math.floor(y * light.height / h)));
    const i = (py * light.width + px) * 4;
    const d = light.data;
    const luminance = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
    return Math.max(0, (luminance - 178) / 77) * d[i + 3] / 255;
  }

  function snowColor(contrast) {
    if (!contrast) return white;
    const rgb = [Math.round(242 - 86 * contrast), Math.round(249 - 69 * contrast),
      Math.round(255 - 49 * contrast)].join(',');
    return alpha => 'rgba(' + rgb + ',' + alpha + ')';
  }

  function snowFlake(ctx, x, y, radius, alpha, near, type, drift, contrast) {
    const color = snowColor(contrast);
    const slope = drift + type * tau;
    const skew = radius * (.09 + type * .19);
    const light = ctx.createRadialGradient(x + Math.cos(slope) * skew,
      y + Math.sin(slope) * skew, 0, x, y, radius);
    light.addColorStop(0, color(alpha));
    light.addColorStop(near ? .33 : .56, color(alpha * .68));
    light.addColorStop(1, color(0));
    ctx.fillStyle = light;
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    if (!near || radius < 2.2 || type < .27) return;
    // Near flakes can tumble as loose, asymmetrical clumps.
    for (let lobe = 0; lobe < (type > .65 ? 3 : 2); lobe++) {
      const angle = slope + lobe * 2.35;
      const offset = radius * (.39 + lobe * .1);
      const px = x + Math.cos(angle) * offset, py = y + Math.sin(angle) * offset;
      const edge = radius * (.57 - lobe * .08);
      const soft = ctx.createRadialGradient(px, py, 0, px, py, edge);
      soft.addColorStop(0, color(alpha * (.62 - lobe * .11)));
      soft.addColorStop(.4, color(alpha * (.38 - lobe * .08)));
      soft.addColorStop(1, color(0));
      ctx.fillStyle = soft;
      ctx.fillRect(px - edge, py - edge, 2 * edge, 2 * edge);
    }
  }

  function sampleLight(source) {
    if (!source) return null;
    const sample = document.createElement('canvas');
    const scale = 180 / Math.max(source.width, source.height);
    sample.width = Math.max(1, Math.round(source.width * scale));
    sample.height = Math.max(1, Math.round(source.height * scale));
    const ctx = sample.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(source, 0, 0, sample.width, sample.height);
    return ctx.getImageData(0, 0, sample.width, sample.height);
  }

  function rainStreak(ctx, light, w, h, x, y, length, width, direction, alpha, variant) {
    const dx = Math.sin(direction) * length, dy = Math.cos(direction) * length;
    let r = 151, g = 158, b = 168;
    if (light) {
      const px = Math.max(0, Math.min(light.width - 1, Math.floor((x - dx * .46) * light.width / w)));
      const py = Math.max(0, Math.min(light.height - 1, Math.floor((y - dy * .46) * light.height / h)));
      const i = (py * light.width + px) * 4;
      const d = light.data;
      if (d[i + 3] > 30) {
        const luminance = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
        const shade = Math.min(68, Math.abs(157 - luminance) * .56) * (luminance < 157 ? 1 : -.85);
        r = Math.round(d[i] * .83 + luminance * .17 + shade);
        g = Math.round(d[i + 1] * .83 + luminance * .17 + shade);
        b = Math.round(d[i + 2] * .83 + luminance * .17 + shade);
      }
    }
    const rgb = [r,g,b].map(v=>Math.max(0,Math.min(255,v))).join(',');
    const color = a => 'rgba(' + rgb + ',' + a * alpha + ')';
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(-direction);
    const streak = ctx.createLinearGradient(0,-length,0,0);
    streak.addColorStop(0,color(0));
    streak.addColorStop(.3,color(.25 + variant * .27));
    streak.addColorStop(.56,color(.39 + variant * .24));
    streak.addColorStop(.77,color(.86));
    streak.addColorStop(1,color(0));
    ctx.fillStyle=streak;
    ctx.beginPath();
    ctx.moveTo(0,-length);
    ctx.bezierCurveTo(width*.21,-length*.78,width*.56,-length*.25,0,0);
    ctx.bezierCurveTo(-width*.56,-length*.25,-width*.21,-length*.78,0,-length);
    ctx.fill();
    ctx.restore();
  }

  function stormVeil(ctx, w, h, settings) {
    const {kind, density, angle, time, storm} = settings;
    const power = storm * Math.min(1, density / 4.5);
    const rain = kind === 'rain';
    if (power <= 0) return;
    if (rain) {
      ctx.fillStyle = 'rgba(24,38,53,' + power * .24 + ')';
      ctx.fillRect(0, 0, w, h);
    }
    const nx = Math.cos(angle), ny = -Math.sin(angle);
    const span = (Math.abs(nx) * w + Math.abs(ny) * h) * .5;
    const bands = ctx.createLinearGradient(w / 2 - nx * span, h / 2 - ny * span,
      w / 2 + nx * span, h / 2 + ny * span);
    for (let i = 0; i <= 28; i++) {
      const along = i / 28;
      const billow = .5 + .5 * Math.sin(along * tau * 3.2 + time * .36
        + .8 * Math.sin(along * tau * 2 - time * .24));
      const opacity = power * (rain ? .04 + .14 * billow ** 2 : .13 + .41 * billow ** 2);
      bands.addColorStop(along, rain ? 'rgba(180,198,215,' + opacity + ')' : white(opacity));
    }
    ctx.fillStyle = bands;
    ctx.fillRect(0, 0, w, h);
  }

  function blowingSnow(ctx, x, y, radius, alpha, direction, length, contrast) {
    const dx = Math.sin(direction) * length, dy = Math.cos(direction) * length;
    const trace = ctx.createLinearGradient(x - dx, y - dy, x, y);
    const color = snowColor(contrast);
    trace.addColorStop(0, color(0));
    trace.addColorStop(.7, color(alpha * .66));
    trace.addColorStop(.9, color(alpha));
    trace.addColorStop(1, color(0));
    const sideX = Math.cos(direction) * radius * .53;
    const sideY = -Math.sin(direction) * radius * .53;
    ctx.fillStyle = trace;
    ctx.beginPath();
    ctx.moveTo(x - dx, y - dy);
    ctx.bezierCurveTo(x - dx * .68 + sideX * .27, y - dy * .68 + sideY * .27,
      x + sideX, y + sideY, x, y);
    ctx.bezierCurveTo(x - sideX, y - sideY,
      x - dx * .68 - sideX * .27, y - dy * .68 - sideY * .27, x - dx, y - dy);
    ctx.fill();
  }

  function particles(ctx, w, h, unit, random, {kind, density, size, angle, speed, time, light, strength, storm}) {
    const rain = kind === 'rain';
    const count = Math.round(density * (rain ? 950 : 780));
    const margin = (180 + storm * 190) * unit * size;
    for (let i = 0; i < count; i++) {
      // More particles lie in the distance; the closest pass in front of both other groups.
      const position = i / count;
      const plane = position < .53 ? 0 : position < .85 ? 1 : 2;
      const variation = random();
      const originX = random() * w, originY = random() * h;
      const layerSize = rain ? [.62, 1.48, 3.35][plane] : [1, 3.4, 8.3][plane];
      const radius = unit * size * layerSize * (.58 + variation * .66) * (.8 + random() * .48);
      const alpha = (.24 + random() * .46) * [.48, .72, .91][plane] * (1 + storm * .66);
      const type = random();
      const phase = random() * tau;
      const band = .5 + .5 * Math.sin((originX / w * .79 - originY / h * .33) * tau * 2.4 + time * .75);
      const gust = storm * (.31 + .69 * band);
      const direction = angle + (type - .5) * ((rain ? .29 : .65) + gust * .41);
      const layerSpeed = rain ? [106, 282, 635][plane] : [16, 44, 102][plane];
      const travel = unit * layerSpeed * (.78 + variation * .44) * (1 + storm * .63) * time;
      const flutter = rain ? 0 : (Math.sin(phase + time * (1.3 + type * 3)) - Math.sin(phase)) * radius * 2.4;
      const x = wrapped(originX + Math.sin(direction) * travel + flutter, w, margin);
      const y = wrapped(originY + Math.cos(direction) * travel, h, margin);
      if (rain) {
        const length = Math.max(.55, radius * (11 + phase * 2.8) * (.59 + speed * .41) * (1 + gust * 1.65));
        const width = Math.max(.52, radius * (.62 + type * .54));
        rainStreak(ctx, light, w, h, x, y, length, width, direction,
          Math.min(.9, alpha * strength * 2.2), type);
      } else {
        const contrast = snowEdge(light, w, h, x, y);
        const opacity = Math.min(.95, alpha);
        if (gust > .22 && type < .46 && plane > 0) {
          const length = Math.max(.7, radius * (1.2 + gust * (1.65 + type * 2.35)) * (.72 + speed * .32));
          blowingSnow(ctx, x, y, radius, opacity, direction, length, contrast);
        } else {
          snowFlake(ctx, x, y, Math.max(.1, radius), opacity, plane > 0, type, phase + time * (type - .6), contrast);
        }
      }
    }
  }

  function mist(ctx, w, h, random, {density, size, level}) {
    const count = Math.round(80 * Math.max(1, density));
    const opacity = Math.min(1, density);
    for (let i = 0; i < count; i++) {
      const x = random() * w;
      const y = h * (level + (random() - .28) * .28 * size);
      const rx = w * (.12 + random() * .29);
      const ry = h * (.02 + random() * .1) * size;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      cloud.addColorStop(0, white(opacity * (.065 + random() * .075)));
      cloud.addColorStop(.45, white(opacity * .04));
      cloud.addColorStop(1, white(0));
      ctx.fillStyle = cloud;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
  }

  function dropShape(ctx, rx, ry, uneven) {
    ctx.beginPath();
    ctx.moveTo(0, -ry);
    ctx.bezierCurveTo(rx * uneven, -ry * .91, rx * 1.33, ry * .43, rx * .64, ry * .78);
    ctx.bezierCurveTo(rx * .19, ry * 1.25, -rx * .94, ry * .98, -rx, ry * .24);
    ctx.bezierCurveTo(-rx * 1.08, -ry * .36, -rx * .55, -ry * .98, 0, -ry);
    ctx.closePath();
  }

  function wetGlass(ctx, w, h, unit, source, random, {density, size, runoff, time}) {
    for (let i = 0; i < Math.round(500 * density); i++) {
      const originX = random() * w, originY = random() * h;
      const scale = random(), form = random(), variation = random();
      const flowing = form < runoff;
      const rx = unit * size * (.75 + scale ** 3 * 12) * (flowing ? 1.22 : 1);
      const ry = rx * (flowing ? 1.65 + variation : .82 + variation * .42);
      const travel = flowing ? time * unit * (15 + scale * 73) : 0;
      const x = originX + (flowing ? Math.sin(variation * tau + travel / Math.max(unit * 40, 1)) * rx * .4 : 0);
      const length = ry * (2 + variation * 10);
      const y = wrapped(originY + travel, h, length + ry);
      if (flowing) {
        const trail = ctx.createLinearGradient(x, y - length, x, y);
        trail.addColorStop(0, white(0));
        trail.addColorStop(.66, white(.15));
        trail.addColorStop(1, white(.48));
        ctx.strokeStyle = trail;
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(.36, rx * (.19 + variation * .2));
        ctx.beginPath();
        ctx.moveTo(x - rx * .68, y - length);
        ctx.bezierCurveTo(x + rx * .9, y - length * .68, x - rx * .86, y - length * .33, x, y);
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(x, y);
      dropShape(ctx, rx, ry, .55 + variation * .58);
      ctx.clip();
      const zoom = 1.7 + variation * .95;
      const sx = w / source.width, sy = h / source.height;
      const left = Math.max(0, (x + rx * .38 - rx * 1.25 / zoom) / sx);
      const top = Math.max(0, (y - ry * .35 - ry / zoom) / sy);
      const right = Math.min(source.width, (x + rx * .38 + rx * 1.25 / zoom) / sx);
      const bottom = Math.min(source.height, (y - ry * .35 + ry * 1.14 / zoom) / sy);
      if (right > left && bottom > top) {
        ctx.drawImage(source, left, top, right - left, bottom - top,
          (left * sx - x - rx * .38) * zoom, (top * sy - y + ry * .35) * zoom,
          (right - left) * sx * zoom, (bottom - top) * sy * zoom);
      }
      const shade = ctx.createLinearGradient(-rx * .5, -ry, rx * .6, ry);
      shade.addColorStop(0, 'rgba(11,21,30,.66)');
      shade.addColorStop(.43, white(0));
      shade.addColorStop(.95, white(.55));
      shade.addColorStop(1, 'rgba(16,25,32,.42)');
      ctx.fillStyle = shade;
      ctx.fillRect(-rx * 1.2, -ry, rx * 2.4, ry * 2.2);
      ctx.fillStyle = white(.65 + variation * .28);
      oval(ctx, -rx * .37, -ry * .47, rx * .25, ry * .12);
      ctx.fill();
      if (scale > .65) {
        ctx.fillStyle = white(.43);
        oval(ctx, rx * .31, ry * .61, rx * .18, ry * .075);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // The fine condensation stays on the pane while the large drops move.
  const wetFogCache = new WeakMap();

  function wetFog(source, width, height, amount, seed) {
    const cached = wetFogCache.get(source);
    if (cached?.amount === amount && cached.seed === seed &&
        cached.image.width === width && cached.image.height === height) return cached.image;
    const image = document.createElement('canvas');
    image.width = width;
    image.height = height;
    const ctx = image.getContext('2d');
    const random = randomFrom(seed ^ 0x9e3779b9);
    const unit = Math.min(width, height) / 850;
    const soften = document.createElement('canvas');
    const ratio = 1 / Math.max(2, (14 + amount * 95) * unit);
    soften.width = Math.max(1, Math.round(width * ratio));
    soften.height = Math.max(1, Math.round(height * ratio));
    let reduced = source;
    while (reduced.width > soften.width * 2 || reduced.height > soften.height * 2) {
      const step = document.createElement('canvas');
      step.width = Math.max(soften.width, Math.ceil(reduced.width / 2));
      step.height = Math.max(soften.height, Math.ceil(reduced.height / 2));
      const stepCtx = step.getContext('2d');
      stepCtx.imageSmoothingQuality = 'high';
      stepCtx.drawImage(reduced, 0, 0, step.width, step.height);
      reduced = step;
    }
    const blurCtx = soften.getContext('2d');
    blurCtx.imageSmoothingQuality = 'high';
    blurCtx.drawImage(reduced, 0, 0, soften.width, soften.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = white(.77 + amount * .23);
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = .72 - amount * .42;
    ctx.drawImage(soften, 0, 0, width, height);
    ctx.globalAlpha = 1;

    const mask = document.createElement('canvas');
    mask.width = 180;
    mask.height = 180;
    const fog = mask.getContext('2d');
    fog.fillStyle = white(1 - (1 - amount) ** 2.45);
    fog.fillRect(0, 0, 180, 180);
    for (let i = 0; i < 32; i++) {
      const x = random() * 180, y = random() * 180, radius = 23 + random() * 66;
      const patch = fog.createRadialGradient(x, y, 0, x, y, radius);
      patch.addColorStop(0, white(amount * (.31 + random() * .25)));
      patch.addColorStop(.55, white(amount * .2));
      patch.addColorStop(1, white(0));
      fog.fillStyle = patch;
      fog.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';

    for (let i = 0; i < 5200 * amount; i++) {
      const x = random() * width, y = random() * height;
      const radius = Math.max(.19, unit * (.34 + random() ** 3 * 2.1));
      ctx.fillStyle = 'rgba(27,36,46,' + amount * .18 + ')';
      oval(ctx, x + radius * .32, y + radius * .25, radius, radius * 1.09);
      ctx.fill();
      ctx.fillStyle = white(amount * (.22 + random() * .26));
      oval(ctx, x, y, radius * .86, radius * .9);
      ctx.fill();
    }
    wetFogCache.set(source, {amount, seed, image});
    return image;
  }

  function condensation(ctx, w, h, unit, source, random, {density, size}) {
    // Downsampling gives a soft pane on browsers without Canvas filter support.
    const soft = document.createElement('canvas');
    const scale = 1 / Math.max(2, 19 * unit * size);
    soft.width = Math.max(1, Math.round(w * scale));
    soft.height = Math.max(1, Math.round(h * scale));
    const blur = soft.getContext('2d');
    blur.imageSmoothingQuality = 'high';
    blur.drawImage(source, 0, 0, soft.width, soft.height);
    ctx.globalAlpha = Math.min(1, density * 1.6);
    ctx.drawImage(soft, 0, 0, w, h);
    ctx.globalAlpha = 1;
    const coating = density <= 1 ? density : 1 + .26 * (1 - Math.exp(1 - density));
    const haze = ctx.createLinearGradient(0, 0, 0, h);
    haze.addColorStop(0, white(coating * .74));
    haze.addColorStop(.55, white(coating * .45));
    haze.addColorStop(1, white(coating * .64));
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < density * 950; i++) {
      const radius = unit * size * (.4 + random() ** 3 * 1.6);
      ctx.fillStyle = white(.1 + random() * .16);
      oval(ctx, random() * w, random() * h, radius, radius * 1.25);
      ctx.fill();
    }
  }

  function draw(out, source, {speed = 1, time = 0, runoff = .24, strength = .55, storm = 0, ...settings}) {
    const options = {...settings, speed, time, runoff, strength, storm};
    const ctx = out.getContext('2d');
    const {width: w, height: h} = out;
    ctx.clearRect(0, 0, w, h);
    const unit = Math.min(w, h) / 850;
    const random = randomFrom(options.seed);
    if (options.kind === 'mist') mist(ctx, w, h, random, options);
    else if (options.kind === 'wet') {
      const fog = Math.max(0, Math.min(1, Number(options.fog) || 0));
      if (fog) ctx.drawImage(wetFog(source, w, h, fog, options.seed), 0, 0);
      wetGlass(ctx, w, h, unit, source, random, options);
    }
    else if (options.kind === 'frost') condensation(ctx, w, h, unit, source, random, options);
    else {
      stormVeil(ctx,w,h,options);
      particles(ctx,w,h,unit,random,options);
    }
    if (source) {
      // Preserve holes and transparent space around the existing composition.
      ctx.save();
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(source, 0, 0, w, h);
      ctx.restore();
    }
    return out;
  }

  return {draw, sampleLight};
})();
