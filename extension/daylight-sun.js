/* Direct light on the floor, in the apartment illustration's 1944 × 809 space. */
(() => {
  'use strict';

  const floorTop = 631, roomWidth = 1944, floorHeight = 178;
  const maskScale = .5;
  const sunrise = 315, sunset = 1100;

  function smooth(a, b, value) {
    const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  // The fixed window has a single large pane. The edges of the sheer drapes
  // admit striped, softer light. Store its transmission once in window space:
  // it can then be projected onto the floor at any sun angle with one blit.
  function windowTransmission(doc) {
    const image = doc.createElement('canvas');
    const w = image.width = 448, h = image.height = 144;
    const ctx = image.getContext('2d'), field = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const v = (y + .5) / h;
      for (let x = 0; x < w; x++) {
        const u = (x + .5) / w;
        const edge = Math.min(u, 1 - u);
        const drape = 1 - smooth(.025, .105 + .014 * Math.cos(4 * v), edge);
        const fold = .5 + .5 * Math.cos(222 * edge + 1.8 * v);
        const sides = smooth(0, .026, edge);
        const depth = smooth(0, .065, v) * smooth(0, .10, 1 - v);
        const i = 4 * (y * w + x);
        field.data[i] = field.data[i + 1] = field.data[i + 2] = 255;
        const transmission = (1 - .11 * v) * (1 - drape * (.21 + .35 * fold));
        field.data[i + 3] = Math.round(255 * sides * depth * transmission);
      }
    }
    ctx.putImageData(field, 0, 0);
    return image;
  }

  // A box occupies a footprint in floor coordinates and a band of heights
  // above it. Project its six-sided silhouette along the same ray as the
  // window. Raised objects, such as the bench seat, leave light underneath.
  const furniture = [
    [0, 489, 637, 684, 0, 185],         // bed
    [543, 957, 632, 658, 0, 153],       // closed piano back
    [540, 962, 642, 663, 152, 186],     // keys and fallboard
    [608, 822, 657, 678, 102, 128],     // padded bench seat
    [610, 623, 670, 678, 0, 112],
    [808, 820, 670, 678, 0, 112],
    [1315, 1881, 634, 649, 174, 190],   // desk
    [1318, 1330, 635, 648, 0, 179],
    [1689, 1877, 640, 677, 0, 179]      // drawer pedestal
  ];

  function castBox(ctx, box, side, depth) {
    const [left, right, back, front, low, high] = box;
    const nearX = side * low, farX = side * high;
    const nearY = depth * low, farY = depth * high;
    // Keep all outlines clockwise so overlapping pieces have a solid union.
    ctx.moveTo(left + nearX, back + nearY);
    ctx.lineTo(right + nearX, back + nearY);
    if (side >= 0) ctx.lineTo(right + farX, back + farY);
    else ctx.lineTo(right + nearX, front + nearY);
    ctx.lineTo(right + farX, front + farY);
    ctx.lineTo(left + farX, front + farY);
    if (side >= 0) ctx.lineTo(left + nearX, front + nearY);
    else ctx.lineTo(left + farX, back + farY);
    ctx.closePath();
  }

  function castBedsideGear(ctx, side, depth) {
    // The basketball is a sphere touching the boards. Under a slanted ray
    // its projected disk becomes an ellipse displaced from its contact point.
    const radius = 40, x = 375 + radius * side, y = 694 + radius * depth;
    const xx = 1 + side * side, yy = .19 ** 2 + depth * depth, xy = side * depth;
    const difference = Math.hypot(xx - yy, 2 * xy);
    const wide = radius * Math.sqrt((xx + yy + difference) / 2);
    const narrow = radius * Math.sqrt((xx + yy - difference) / 2);
    const tilt = .5 * Math.atan2(2 * xy, xx - yy);
    ctx.moveTo(x + wide * Math.cos(tilt), y + wide * Math.sin(tilt));
    ctx.ellipse(x, y, wide, narrow, tilt, 0, 2 * Math.PI);
    ctx.closePath();

    // Upright deck, leaning left against the bed. Its rounded nose near
    // the pillow is the far tip of the shadow cast on the evening floor.
    ctx.moveTo(448, 695);
    ctx.lineTo(484, 695);
    ctx.lineTo(469 + 143 * side, 690 + 143 * depth);
    ctx.quadraticCurveTo(462 + 192 * side, 687 + 192 * depth,
      437 + 191 * side, 686 + 191 * depth);
    ctx.quadraticCurveTo(403 + 190 * side, 686 + 190 * depth,
      407 + 155 * side, 687 + 155 * depth);
    ctx.lineTo(448, 695);
    ctx.closePath();
  }

  // The light mask belongs to the timber only. Follow the furniture bases
  // along the back of the floor and reserve the separate woven rug surface.
  function clipFloor(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, 689);
    ctx.lineTo(337, 689);
    ctx.quadraticCurveTo(371, 714, 414, 693);
    ctx.lineTo(436, 691);
    ctx.quadraticCurveTo(454, 706, 489, 699);
    ctx.lineTo(500, 682);
    ctx.lineTo(502, 639);
    ctx.lineTo(538, 639);
    ctx.lineTo(539, 663);
    ctx.lineTo(963, 665);
    ctx.lineTo(966, 639);
    ctx.lineTo(1317, 639);
    ctx.lineTo(1317, 649);
    ctx.lineTo(1397, 649);
    ctx.lineTo(1397, 660);
    ctx.lineTo(1644, 660);
    ctx.lineTo(1645, 642);
    ctx.lineTo(1685, 642);
    ctx.lineTo(1685, 679);
    ctx.lineTo(roomWidth, 682);
    ctx.lineTo(roomWidth, floorTop + floorHeight);
    ctx.lineTo(0, floorTop + floorHeight);
    ctx.closePath();
    ctx.moveTo(1693, 723);
    ctx.ellipse(1539, 723, 154, 33, 0, 0, 2 * Math.PI);
    ctx.clip('evenodd');
  }

  function castCat(ctx, cat, side, depth) {
    // A cel pixel above the paws intercepts the same ray as a furniture
    // edge of that height. Facing changes its lateral position only.
    const horizontal = cat.scale * cat.facing;
    const height = 78 * cat.scale;
    const left = cat.x - cat.image.width * .5 * horizontal + height * side;
    const top = cat.y + height * depth;
    ctx.save();
    ctx.setTransform(horizontal * maskScale, 0, -side * cat.scale * maskScale,
      -depth * cat.scale * maskScale, left * maskScale, (top - floorTop) * maskScale);
    ctx.globalAlpha = .28;
    ctx.drawImage(cat.image, 0, 0);
    ctx.restore();
  }

  function create(doc) {
    const aperture = windowTransmission(doc);
    const mask = doc.createElement('canvas');
    mask.width = roomWidth * maskScale;
    mask.height = Math.ceil(floorHeight * maskScale);
    const ink = mask.getContext('2d');

    function draw(ctx, minute, catShadow) {
      if (minute <= sunrise || minute >= sunset) return;
      const angle = Math.PI * (minute - sunrise) / (sunset - sunrise);
      const elevation = Math.sin(angle), bearing = Math.cos(angle);
      const side = 1.21 * bearing;
      // The fixed front elevation foreshortens depth. Long, low-angle
      // shadows sweep across the planks without losing the whole far edge.
      const depth = .183 + .128 * bearing * bearing;
      const intensity = (.55 + .38 * elevation) *
        smooth(sunrise, 396, minute) * (1 - smooth(1050, sunset, minute));
      const sillHeight = 173, openingHeight = 409;
      const x = 474 + side * sillHeight, y = floorTop + depth * sillHeight;
      ink.resetTransform();
      ink.clearRect(0, 0, mask.width, mask.height);
      ink.save();
      ink.setTransform(maskScale, 0, 0, maskScale, 0, -floorTop * maskScale);
      clipFloor(ink);
      ink.save();
      ink.transform(656 / aperture.width, 0, side * openingHeight / aperture.height,
        depth * openingHeight / aperture.height, x, y);
      ink.drawImage(aperture, 0, 0);
      ink.restore();

      ink.globalCompositeOperation = 'destination-out';
      // The rays spread across a small penumbra with distance from the
      // objects, while their contact shadows stay attached to the floor.
      for (let ray = -2; ray <= 2; ray++) {
        const offset = ray * (.014 + .012 * Math.abs(bearing));
        ink.globalAlpha = .49;
        ink.beginPath();
        const rayX = side + offset, rayY = depth + offset * .32;
        for (const box of furniture) castBox(ink, box, rayX, rayY);
        castBedsideGear(ink, rayX, rayY);
        ink.fill();
        if (catShadow) castCat(ink, catShadow, rayX, rayY);
      }
      ink.globalAlpha = 1;
      ink.globalCompositeOperation = 'source-in';
      const red = Math.round(147 - 12 * elevation);
      const green = Math.round(116 + 18 * elevation);
      const blue = Math.round(79 + 44 * elevation);
      ink.fillStyle = `rgb(${red},${green},${blue})`;
      ink.fillRect(0, floorTop, roomWidth, floorHeight);
      ink.restore();

      ctx.save();
      // Exposure multiplies the wood's reflected colour, including its dark
      // grain and board joints. A small diffuse component lifts the shade.
      ctx.globalCompositeOperation = 'color-dodge';
      ctx.globalAlpha = intensity;
      ctx.drawImage(mask, 0, floorTop, roomWidth, floorHeight);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = intensity * .12;
      ctx.drawImage(mask, 0, floorTop, roomWidth, floorHeight);
      ctx.restore();
    }

    return {draw};
  }

  window.TraceStudySun = Object.freeze({create});
})();
