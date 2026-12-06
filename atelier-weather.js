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

  function particles(ctx, w, h, unit, random, {kind, density, size, angle}) {
    const rain = kind === 'rain';
    const count = Math.round(density * (rain ? 2200 : 1400));
    for (let i = 0; i < count; i++) {
      const depth = random() ** 2;
      const x = random() * w, y = random() * h;
      const radius = unit * size * (.35 + 4.5 * depth) * (.6 + random() * .8);
      const alpha = (.12 + random() * .48) * (.65 + depth * .35);
      if (rain) {
        const length = radius * (7 + random() * 12);
        const dx = Math.sin(angle) * length, dy = Math.cos(angle) * length;
        const streak = ctx.createLinearGradient(x, y, x + dx, y + dy);
        streak.addColorStop(0, white(0));
        streak.addColorStop(.8, white(alpha));
        streak.addColorStop(1, white(alpha * .18));
        ctx.strokeStyle = streak;
        ctx.lineWidth = Math.max(.45, radius * .44);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dx, y + dy);
        ctx.stroke();
      } else {
        const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
        light.addColorStop(0, white(alpha));
        light.addColorStop(depth > .65 ? .3 : .68, white(alpha * .7));
        light.addColorStop(1, white(0));
        ctx.fillStyle = light;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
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

  function wetGlass(ctx, w, h, unit, source, random, {density, size}) {
    for (let i = 0; i < Math.round(570 * density); i++) {
      const x = random() * w, y = random() * h;
      const rx = unit * size * (1.3 + random() ** 3 * 13);
      const ry = rx * (1 + random() * .65);
      if (i % 15 === 0) {
        const length = ry * (3 + random() * 12);
        const trail = ctx.createLinearGradient(x, y - length, x, y);
        trail.addColorStop(0, white(0));
        trail.addColorStop(1, white(.39));
        ctx.strokeStyle = trail;
        ctx.lineWidth = Math.max(.5, rx * .35);
        ctx.beginPath();
        ctx.moveTo(x - rx * .3, y - length);
        ctx.bezierCurveTo(x + rx * .45, y - length * .65, x - rx * .5, y - ry, x, y);
        ctx.stroke();
      }
      ctx.save();
      oval(ctx, x, y, rx, ry);
      ctx.clip();
      const magnification = 1.65 + random() * .65;
      ctx.translate(x, y);
      ctx.scale(magnification, magnification);
      ctx.drawImage(source, -x - rx * .68, -y + ry * .45, w, h);
      ctx.restore();
      const shade = ctx.createLinearGradient(x, y - ry, x, y + ry);
      shade.addColorStop(0, 'rgba(12,23,34,.55)');
      shade.addColorStop(.48, white(0));
      shade.addColorStop(1, white(.44));
      ctx.fillStyle = shade;
      oval(ctx, x, y, rx, ry);
      ctx.fill();
      ctx.fillStyle = white(.76);
      oval(ctx, x - rx * .36, y - ry * .48, rx * .28, ry * .12);
      ctx.fill();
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

  function draw(out, source, options) {
    const ctx = out.getContext('2d');
    const {width: w, height: h} = out;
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
