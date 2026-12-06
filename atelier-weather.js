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

  function crystal(ctx, x, y, radius, rotation, alpha, branched) {
    ctx.strokeStyle = white(alpha);
    ctx.lineWidth = Math.max(.45, radius * .12);
    ctx.beginPath();
    for (let arm = 0; arm < 6; arm++) {
      const angle = rotation + arm * tau / 6;
      const dx = Math.cos(angle), dy = Math.sin(angle);
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx * radius, y + dy * radius);
      if (!branched) continue;
      for (const sign of [-1, 1]) {
        ctx.moveTo(x + dx * radius * .57, y + dy * radius * .57);
        ctx.lineTo(x + radius * (dx * .8 - dy * sign * .24),
          y + radius * (dy * .8 + dx * sign * .24));
      }
    }
    ctx.stroke();
  }

  function particles(ctx, w, h, unit, random, {kind, density, size, angle, speed, time}) {
    const rain = kind === 'rain';
    const count = Math.round(density * (rain ? 1250 : 780));
    const depths = 3;
    const margin = 180 * unit * size;
    for (let i = 0; i < count; i++) {
      // Draw foreground last so close flakes can overlap the finer snow behind them.
      const distance = (Math.floor(i * depths / count) + random()) / depths;
      const originX = random() * w, originY = random() * h;
      const radius = unit * size * (.5 + (rain ? 3.2 : 8) * distance ** 2) * (.55 + random() * .85);
      const alpha = (.24 + random() * .58) * (.52 + distance * .48);
      const type = random();
      const phase = random() * tau;
      const direction = angle + (type - .5) * (rain ? .29 : .65);
      const travel = unit * (rain ? 160 + distance * 510 : 21 + distance * 88) * time;
      const flutter = rain ? 0 : (Math.sin(phase + time * (1.3 + type * 3)) - Math.sin(phase)) * radius * 2.4;
      const x = wrapped(originX + Math.sin(direction) * travel + flutter, w, margin);
      const y = wrapped(originY + Math.cos(direction) * travel, h, margin);
      if (rain) {
        const length = Math.max(.6, radius * (7 + phase * 1.5) * (.58 + speed * .42));
        const dx = Math.sin(direction) * length, dy = Math.cos(direction) * length;
        const streak = ctx.createLinearGradient(x - dx, y - dy, x, y);
        streak.addColorStop(0, white(0));
        streak.addColorStop(.7, white(alpha * .55));
        streak.addColorStop(.93, white(alpha));
        streak.addColorStop(1, white(alpha * .4));
        ctx.strokeStyle = streak;
        ctx.lineWidth = Math.max(.38, radius * (.26 + type * .28));
        ctx.beginPath();
        ctx.moveTo(x - dx, y - dy);
        ctx.lineTo(x, y);
        ctx.stroke();
      } else if (type > .53 && distance > .57 && radius > 2.4) {
        crystal(ctx, x, y, radius, phase + time * (type - .74), alpha, type > .74);
      } else {
        const large = type > .24 && distance > .45;
        const light = ctx.createRadialGradient(x, y, 0, x, y, Math.max(.1, radius));
        light.addColorStop(0, white(alpha));
        light.addColorStop(large ? .36 : .7, white(alpha * .71));
        light.addColorStop(1, white(0));
        ctx.fillStyle = light;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        if (large && type < .43) {
          ctx.fillStyle = white(alpha * .45);
          oval(ctx, x + radius * .4, y - radius * .28, radius * .53, radius * .38);
          ctx.fill();
        }
      }
    }
  }

  function mist(ctx, w, h, random, {density, size, level}) {
    for (let i = 0; i < 80; i++) {
      const x = random() * w;
      const y = h * (level + (random() - .28) * .28 * size);
      const rx = w * (.12 + random() * .29);
      const ry = h * (.02 + random() * .1) * size;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      cloud.addColorStop(0, white(density * (.065 + random() * .075)));
      cloud.addColorStop(.45, white(density * .04));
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
    const haze = ctx.createLinearGradient(0, 0, 0, h);
    haze.addColorStop(0, white(density * .74));
    haze.addColorStop(.55, white(density * .45));
    haze.addColorStop(1, white(density * .64));
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < density * 950; i++) {
      const radius = unit * size * (.4 + random() ** 3 * 1.6);
      ctx.fillStyle = white(.1 + random() * .16);
      oval(ctx, random() * w, random() * h, radius, radius * 1.25);
      ctx.fill();
    }
  }

  function draw(out, source, {speed = 1, time = 0, runoff = .24, ...settings}) {
    const options = {...settings, speed, time, runoff};
    const ctx = out.getContext('2d');
    const {width: w, height: h} = out;
    ctx.clearRect(0, 0, w, h);
    const unit = Math.min(w, h) / 850;
    const random = randomFrom(options.seed);
    if (options.kind === 'mist') mist(ctx, w, h, random, options);
    else if (options.kind === 'wet') wetGlass(ctx, w, h, unit, source, random, options);
    else if (options.kind === 'frost') condensation(ctx, w, h, unit, source, random, options);
    else particles(ctx, w, h, unit, random, options);
    return out;
  }

  return {draw};
})();
