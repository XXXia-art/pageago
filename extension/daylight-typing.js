/* Animate the two painted hands in the light of the current study frame. */
(() => {
  'use strict';

  const artWidth = 1944, artHeight = 809;
  const area = {left:1503, top:408, right:1618, bottom:458};
  // Upper and lower edges of the two overlapping sleeves and hands. The
  // last few points follow the fingertips down to the back row of keys.
  const outline = [
    [1502,397,473],[1510,406,470],[1516,414,467],[1522,425.2,465],
    [1528,425.4,464],[1536,425.7,463],[1542,428.2,461],[1547,426,459],
    [1554,423.5,457],[1560,424,454],[1566,425.8,452],[1572,430.4,450],
    [1574,432.7,448.5],[1578,430.9,446.7],[1583,429,445.8],
    [1587,428.7,443.6],[1591,430.7,441.8],[1595,432.6,442.2],
    [1599,435.2,443.7],[1601,437.2,443.6],[1603.8,440,442.1],[1605,441,441]
  ];
  const phraseLength = 6.8;
  const typingPlaybackRate = 0.5;
  // Note onset (seconds), finger row, accent. The two hands share the same
  // phrase so an Enter stroke can end a burst and both hands can rest.
  const farNotes = [
    [.21,1,.82], [.54,0,.9], [.86,1,.75], [1.61,0,.85],
    [1.96,1,.95], [2.48,0,.77], [3.19,1,.8], [3.46,0,.69],
    [4.83,0,.92], [5.11,1,.78], [5.44,0,.83]
  ];
  const nearNotes = [
    [.035,0,.93], [.38,1,.80], [.71,0,.97], [1.05,1,.83],
    [1.44,1,.9], [1.79,0,.81], [2.16,1,.87], [2.68,0,1],
    [3.32,0,.84], [3.66,1,.88], [4.62,1,.84], [4.98,0,.95],
    [5.30,1,.85], [5.73,0,1.12]
  ];

  function ease(a,b,x) {
    const t = Math.max(0,Math.min(1,(x-a)/(b-a)));
    return t*t*(3-2*t);
  }

  function handAt(notes, time) {
    const hand = {wrist:0, reach:0, upper:0, lower:0, moving:false};
    for (const [onset, row, accent] of notes) {
      const t = time-onset;
      if (t < 0 || t >= .29) continue;
      hand.moving = true;
      // Lift from the knuckles, strike briefly, then unload the wrist.
      const lift = t < .10 ? ease(0,.10,t) : 1-ease(.10,.165,t);
      const pressure = ease(.105,.162,t)*(1-ease(.182,.29,t));
      const travel = ease(0,.113,t)*(1-ease(.164,.29,t));
      const curl = accent*(2.4*pressure-6.0*lift);
      hand.upper += row === 0 ? curl : curl*.32;
      hand.lower += row === 1 ? curl : curl*.28;
      hand.wrist += accent*(.85*pressure-2.55*lift);
      hand.reach += accent*(row === 0 ? 2.45 : -1.85)*travel;
    }
    return hand;
  }

  // Skin, cuff and forearm share a continuous deformation field. At the
  // elbows and the keyboard's front lip every weight falls to zero. These
  // coordinates follow the silhouette in apartment-day.webp.
  function measures(x,y,front) {
    const wristX = front ? 1573 : 1543;
    const end = front ? 1604 : 1572;
    const cutoff = 1-ease(end+1,end+12,x);
    const line = front ? 431+.56*(x-1583) : 425+.47*(x-1553);
    const armY = front ? 444 - .045*(x-1535) : 430;
    const arm = ease(wristX-54,wristX+6,x)*cutoff*
      ease(armY-17,armY-7,y)*(1-ease(armY+6,armY+14,y));
    const fingers = ease(wristX+5,end-5,x)*cutoff*
      ease(line-14,line-5,y)*(1-ease(line+6,line+12,y));
    const lower = ease(-1,4.2,y-line);
    return [arm, fingers*(1-lower), fingers*lower];
  }

  function create(doc) {
    const clean = doc.createElement('canvas'), warped = doc.createElement('canvas');
    const reader = clean.getContext('2d',{willReadFrequently:true});
    const writer = warped.getContext('2d');
    let left, top, scaleX, scaleY, weights, coverage, source, background, pixels, nonNeutral = false;

    function capture(ctx) {
      const sx = ctx.canvas.width/artWidth, sy = ctx.canvas.height/artHeight;
      if (!sx || !sy) return;
      if (scaleX !== sx || scaleY !== sy) {
        scaleX = sx; scaleY = sy;
        left = Math.floor(area.left*sx);
        top = Math.floor(area.top*sy);
        const w = clean.width = warped.width = Math.ceil(area.right*sx)-left;
        const h = clean.height = warped.height = Math.ceil(area.bottom*sy)-top;
        pixels = writer.createImageData(w,h);
        source = new Uint8ClampedArray(w*h*4);
        background = new Uint8ClampedArray(w*h*4);
        weights = new Float32Array(w*h*6);
        coverage = new Float32Array(w*h);
        for (let y=0; y<h; y++) {
          for (let x=0; x<w; x++) {
            const u = (left+x+.5)/sx, v = (top+y+.5)/sy;
            const index = (y*w+x)*6;
            weights.set(measures(u,v,false),index);
            weights.set(measures(u,v,true),index+3);
            const edge = outline.findIndex(p => p[0]>=u);
            if (edge > 0) {
              const a = outline[edge-1], b = outline[edge];
              const fraction = (u-a[0])/(b[0]-a[0]);
              const upper = a[1]+(b[1]-a[1])*fraction;
              const lower = a[2]+(b[2]-a[2])*fraction;
              const feather = Math.max(.85,.58/sy);
              coverage[y*w+x] = ease(upper-feather,upper+feather,v)*
                (1-ease(lower-feather,lower+feather,v));
            }
          }
        }
      }
      const w = clean.width, h = clean.height;
      reader.drawImage(ctx.canvas,left,top,w,h,0,0,w,h);
      const original = reader.getImageData(0,0,w,h).data;
      background.set(original);
      // Reconstruct the sliver of wall or keyboard uncovered by a lift,
      // sampling the same painted row in the current light. The hand layer
      // is premultiplied against this backing; the keyboard stays rigid.
      for (let y=0; y<h; y++) {
        for (let x=0; x<w; x++) {
          const n = y*w+x, i = n*4, alpha = coverage[n];
          source[i+3] = Math.round(alpha*255);
          if (!alpha) {
            source[i] = source[i+1] = source[i+2] = 0;
            continue;
          }
          const u = (left+x+.5)/sx;
          const sampleX = Math.max(0,Math.min(w-1,Math.round((1608.5 + (u%5))*sx-left)));
          const sample = 4*(y*w+sampleX);
          for (let c=0; c<3; c++) {
            const back = original[sample+c];
            const ink = Math.max(0,Math.min(255*alpha,original[i+c]-(1-alpha)*back));
            source[i+c] = ink;
            background[i+c] = alpha<.995 ? (original[i+c]-ink)/(1-alpha) : back;
          }
        }
      }
      nonNeutral = false;
    }

    function draw(ctx,seconds) {
      if (!source) return;
      const time = (Math.max(0, seconds) * typingPlaybackRate) % phraseLength;
      const far = handAt(farNotes,time), near = handAt(nearNotes,time);
      const active = far.moving || near.moving;
      if (!active && !nonNeutral) return;
      if (active) {
        const w = clean.width, h = clean.height, out = pixels.data;
        for (let y=0, n=0; y<h; y++) {
          for (let x=0; x<w; x++,n++) {
            const k = n*6;
            const a = weights[k], b = weights[k+1], c = weights[k+2];
            const d = weights[k+3], e = weights[k+4], f = weights[k+5];
            const dx = far.reach*(a*.48+b+c) + near.reach*(d*.48+e+f);
            const dy = far.wrist*a + far.upper*b + far.lower*c +
              near.wrist*d + near.upper*e + near.lower*f;
            const u = Math.max(0,Math.min(w-1,x-scaleX*dx));
            const v = Math.max(0,Math.min(h-1,y-scaleY*dy));
            const xx = Math.floor(u), yy = Math.floor(v);
            const ix = 4*(yy*w+xx), right = xx+1 < w ? ix+4 : ix;
            const row = yy+1 < h ? w*4 : 0;
            const fx = u-xx, fy = v-yy;
            const A=(1-fx)*(1-fy), B=fx*(1-fy), C=(1-fx)*fy, D=fx*fy;
            const clear = 1-(source[ix+3]*A + source[right+3]*B
              + source[ix+row+3]*C + source[right+row+3]*D)/255;
            for (let channel=0; channel<3; channel++) {
              const i = ix+channel, j = right+channel;
              out[n*4+channel] = source[i]*A + source[j]*B +
                source[i+row]*C + source[j+row]*D + background[n*4+channel]*clear;
            }
            out[n*4+3] = 255;
          }
        }
        writer.putImageData(pixels,0,0);
      }
      ctx.save();
      ctx.resetTransform();
      ctx.drawImage(active ? warped : clean,left,top);
      ctx.restore();
      nonNeutral = active;
    }
    return {capture,draw};
  }

  window.TraceStudyTyping = Object.freeze({create});
})();
