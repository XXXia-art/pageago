/* Six side-view pixel cels of the same tabby share one foot line. */
(() => {
  'use strict';

  const cellWidth = 96;
  const cellHeight = 80;
  const feet = 78;
  const seatedHeight = 65;
  const cel = {stretch: 0, sit: 1, walkA: 2, walkB: 3, crouch: 4, sleep: 5};
  const layers = new WeakMap();

  // Position along the floor runs from the window (0) to the woven mat (1).
  // The first and last poses match across midnight. Scrubbing in either
  // direction always reconstructs the same activity and position at that time.
  const cues = [
    {end: 319, pose: 'sleep', from: 1, to: 1, facing: -1},
    {end: 338, pose: 'crouch', from: 1, to: 1, facing: -1},
    {end: 360, pose: 'stretch', from: 1, to: 1, facing: -1},
    {end: 435, pose: 'walk', from: 1, to: 0, facing: -1},
    {end: 610, pose: 'sit', from: 0, to: 0, facing: -1},
    {end: 635, pose: 'stretch', from: 0, to: 0, facing: 1},
    {end: 674, pose: 'walk', from: 0, to: .22, facing: 1},
    {end: 845, pose: 'crouch', from: .22, to: .22, facing: 1},
    {end: 1025, pose: 'sit', from: .22, to: .22, facing: 1},
    {end: 1140, pose: 'walk', from: .22, to: 1, facing: 1},
    {end: 1235, pose: 'sit', from: 1, to: 1, facing: -1},
    {end: 1275, pose: 'crouch', from: 1, to: 1, facing: -1},
    {end: 1440, pose: 'sleep', from: 1, to: 1, facing: -1}
  ];
  function smooth(start, end, x) {
    const t = Math.max(0, Math.min(1, (x - start) / (end - start)));
    return t * t * (3 - 2 * t);
  }

  function prepareCel(ctx, atlas, index, minute) {
    let cached = layers.get(atlas);
    if (!cached) {
      const canvas = ctx.canvas.ownerDocument.createElement('canvas');
      canvas.width = cellWidth;
      canvas.height = cellHeight;
      cached = {canvas};
      layers.set(atlas, cached);
    }
    const {canvas} = cached;
    const lightMinute = Math.floor(minute);
    if (cached.index === index && cached.minute === lightMinute) return canvas;
    cached.index = index;
    cached.minute = lightMinute;
    const layer = canvas.getContext('2d');
    layer.clearRect(0, 0, cellWidth, cellHeight);
    const sx = index % 3 * cellWidth, sy = Math.floor(index / 3) * cellHeight;
    layer.drawImage(atlas, sx, sy, cellWidth, cellHeight, 0, 0, cellWidth, cellHeight);
    const dusk = 1 - smooth(315, 430, lightMinute) + smooth(1055, 1150, lightMinute);
    const night = 1 - smooth(300, 390, lightMinute) + smooth(1150, 1250, lightMinute);
    const amber = smooth(912, 1030, lightMinute) * (1 - smooth(1080, 1185, lightMinute));
    layer.globalCompositeOperation = 'source-atop';
    if (amber) {
      layer.fillStyle = `rgba(224, 140, 83, ${amber * .21})`;
      layer.fillRect(0, 0, cellWidth, cellHeight);
    }
    if (dusk) {
      // The cat shares the floor's cool ambient light. On the woven mat,
      // a little warm spill reaches the top of its coat from the desk.
      const strength = dusk * .48 + night * .33;
      const shade = layer.createLinearGradient(0, 15, 0, feet);
      shade.addColorStop(0, `rgba(33, 27, 29, ${strength * .94})`);
      shade.addColorStop(1, `rgba(12, 14, 22, ${strength})`);
      layer.fillStyle = shade;
      layer.fillRect(0, 0, cellWidth, cellHeight);
    }
    layer.globalCompositeOperation = 'source-over';
    return canvas;
  }

  function poseAt(ctx, atlas, minute, placement) {
    if (!atlas?.naturalWidth || !placement?.height) return;
    minute = Math.max(0, Math.min(1440, minute));
    const i = cues.findIndex(cue => minute <= cue.end);
    const cue = cues[i];
    const start = i ? cues[i - 1].end : 0;
    const part = smooth(start, cue.end, minute);
    const along = cue.from + (cue.to - cue.from) * part;
    const [wx, wy] = placement.morning;
    const [bx, by] = placement.bed;
    const scale = placement.height / seatedHeight;
    // Curve slightly toward the front of the room when passing the desk.
    const x = wx + (bx - wx) * along;
    const y = wy + (by - wy) * along + Math.sin(Math.PI * along) * placement.height * .25;
    let index = cel[cue.pose];
    if (cue.pose === 'walk') {
      const distance = Math.abs(along - cue.from) * Math.hypot(bx - wx, by - wy);
      const step = Math.floor(distance / (placement.height * .24));
      index = step % 2 ? cel.walkB : cel.walkA;
    }
    return {x, y, scale, facing:cue.facing, pose:cue.pose, image:prepareCel(ctx, atlas, index, minute)};
  }

  function draw(ctx, cat) {
    if (!cat) return;
    const {x, y, scale, facing, pose, image} = cat;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(24, 24, 34, .19)';
    ctx.beginPath();
    ctx.ellipse(0, -scale, (pose === 'walk' ? 28 : 18) * scale,
      2.2 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.scale(facing * scale, scale);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, -cellWidth / 2, -feet);
    ctx.restore();
  }

  window.TraceDaylightCat = Object.freeze({poseAt, draw});
})();
