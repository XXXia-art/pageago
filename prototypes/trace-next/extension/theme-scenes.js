/* PageAgo's three original miniature sets. All artwork is drawn locally at 320 × 172. */
(() => {
  'use strict';
  const width = 320, height = 172, tau = Math.PI * 2;
  const clamp = value => Math.max(0, Math.min(1, value));
  const interpolate = (a, b, t) => a + (b - a) * t;
  const random = seed => {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  function mix(a, b, t) {
    const channel = shift => Math.round(interpolate((a >> shift) & 255, (b >> shift) & 255, t));
    return `rgb(${channel(16)},${channel(8)},${channel(0)})`;
  }

  // Night → sunrise → day → sunset → night. Each scenic material follows its own swatches.
  const stops = [[0,0],[270,0],[380,1],[450,1],[590,2],[920,2],[1055,3],[1100,3],[1240,0],[1440,0]];
  function lightAt(minute) {
    let index = 1;
    while (index < stops.length - 1 && minute > stops[index][0]) index++;
    const [start, a] = stops[index - 1], [end, b] = stops[index];
    const t = clamp((minute - start) / (end - start));
    const k = t * t * (3 - 2 * t);
    return {
      color: (...colors) => mix(colors[a], colors[b], k),
      night: interpolate(Number(a === 0), Number(b === 0), k),
      minute,
    };
  }

  function tools(ctx) {
    return {
      ctx,
      rect(color, x, y, w, h) {
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
      },
      poly(color, points) {
        ctx.beginPath(); ctx.moveTo(points[0], points[1]);
        for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
        ctx.closePath(); ctx.fillStyle = color; ctx.fill();
      },
      line(color, points, size = 1) {
        ctx.beginPath(); ctx.moveTo(points[0] + .5, points[1] + .5);
        for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i] + .5, points[i + 1] + .5);
        ctx.strokeStyle = color; ctx.lineWidth = size; ctx.stroke();
      },
      oval(color, x, y, rx, ry) {
        ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, tau); ctx.fillStyle = color; ctx.fill();
      },
      wash(top, bottom, x, y, w, h) {
        const fill = ctx.createLinearGradient(0, y, 0, y + h);
        fill.addColorStop(0, top); fill.addColorStop(1, bottom);
        ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
      },
    };
  }

  function sky(p, light, top, bottom, horizon, sunColor, orbit = 0) {
    p.wash(top, bottom, 0, 0, width, horizon);
    const day = clamp((light.minute - 340) / 775);
    if (light.minute >= 340 && light.minute <= 1115) {
      const x = 39 + day * 239, y = horizon - 8 - Math.sin(day * Math.PI) * (horizon - 22);
      p.oval(sunColor, x + orbit, y, 9, 9);
    } else {
      const midnight = ((light.minute + 300) % 1440) / 1440;
      const x = 70 + 110 * midnight;
      p.oval('#d9dbd7', x, 20, 5, 5); p.oval(top, x - 2, 18, 4.6, 4.6);
    }
    if (light.night > .01) {
      p.ctx.globalAlpha = light.night * .75;
      for (let i = 1; i <= 42; i++) p.rect('#e0ded4', 8 + random(i) * 306, 3 + random(200 + i) * 44, 1, 1);
      p.ctx.globalAlpha = 1;
    }
  }

  function tower(p, x, y, w, bottom, colors, seed, light) {
    const side = Math.max(3, Math.round(w * .24));
    p.rect(colors.side, x, y + 2, w, bottom - y);
    p.rect(colors.face, x + side, y, w - side, bottom - y);
    p.rect(colors.trim, x + side - 1, y, 1, bottom - y);
    p.rect(colors.side, x + 4, y - 3, w - 7, 4);
    if (seed % 3 === 0) {
      p.rect(colors.face, x + w / 2, y - 8, 3, 6);
      p.line(colors.side, [x + w / 2 + 1, y - 12, x + w / 2 + 1, y - 8]);
    }
    for (let yy = y + 5; yy < bottom - 1; yy += 6) {
      for (let xx = x + side + 3; xx < x + w - 2; xx += 5) {
        const cell = random(seed * 99 + xx * 17 + yy);
        p.rect(cell < .3 * light.night ? colors.lamp : colors.glass, xx, yy, 2, 2);
      }
      if ((yy - y - 5) % 18 === 0) p.rect(colors.side, x + side, yy + 4, w - side, 1);
    }
  }

  function terminalCity(p, light) {
    const c = light.color;
    const top = c(0x10192e,0x64799a,0x48809b,0x665474);
    const horizon = c(0x39405e,0xf4bc9d,0xb9d8d6,0xffb28a);
    sky(p, light, top, horizon, 103, c(0xd2e3dc,0xffe4bd,0xffedc4,0xffbc85));
    const distant = c(0x35415c,0x9298ac,0x8eafb6,0x967a8b);
    let x = -1;
    for (let i = 0; x < width; i++) {
      const w = 7 + Math.floor(random(i + 7) * 12), y = 38 + Math.floor(random(i + 85) * 43);
      p.rect(distant,x,y,w,105-y);
      if (i % 4 === 1) p.rect(distant,x+2,y-4,w-4,5);
      x += w + 2;
    }
    const facade = {
      face: c(0x28394e,0x657685,0x628391,0x705a68), side: c(0x1c293e,0x46566a,0x48616f,0x4e4355),
      glass: c(0x455773,0x9ca7ac,0x9dbec3,0xb18b88), trim: c(0x51627a,0x899196,0x8ca5aa,0x947580),
      lamp: c(0xf9b17e,0xdda786,0xa0b0ac,0xf5b681),
    };
    [[-9,25,37],[22,48,29],[54,40,27],[92,60,19],[119,44,23],
      [153,32,29],[190,48,20],[218,25,29],[269,54,24],[295,39,30]]
      .forEach(([tx,ty,w], i) => tower(p,tx,ty,w,107,facade,i+1,light));
    // Individual annexes, a maintenance bridge and a vertical departure board.
    p.poly(facade.face,[11,37,16,32,32,32,35,35,35,66,11,66]);
    p.rect(facade.side,12,39,6,26);
    for(let i=0;i<4;i++){
      p.rect(facade.glass,19,37+i*5,11,1);p.rect(facade.side,19,38+i*5,11,1);
    }
    p.line(facade.trim,[57,80,57,67,60,64,60,52]); p.rect(facade.side,55,77,6,3);
    p.rect(facade.side,133,50,11,29);p.rect(facade.trim,134,51,9,27);
    p.rect(c(0x395260,0x9caba9,0xa2b6af,0xb19a95),135,52,7,25);
    for(let i=0;i<3;i++){
      const yy=54+i*8;
      p.line(c(0xafd4c8,0x657775,0x547773,0x876e70),[136,yy,139,yy,139,yy+5,136,yy+5,136,yy+2,140,yy+2]);
    }
    p.rect(facade.face,186,70,30,8);p.line(facade.glass,[187,72,215,72]);
    for(let i=0;i<5;i++)p.line(facade.side,[189+i*5,73,193+i*5,77]);
    // A stepped tower, slim aerials and aircraft beacon define the skyline at every hour.
    p.poly(facade.side,[77,105,77,45,81,45,81,28,85,28,85,18,97,18,97,27,101,27,101,45,104,45,104,105]);
    p.rect(facade.face,87,19,9,84); p.rect(facade.glass,88,25,2,75);
    p.line(facade.trim,[91,18,91,6]); p.rect('#f59a81',91,5,1,2);
    p.ctx.globalAlpha=.55;
    for(let yy=34;yy<101;yy+=4) p.rect(facade.trim,81,yy,17,1);
    p.ctx.globalAlpha=1;
    // Elevated railway / cable trays against a wet, blue canal.
    p.wash(c(0x3d4b61,0xafaaa6,0x97b9b9,0xc19391),c(0x192637,0x5f7580,0x607e88,0x6c616e),0,103,320,41);
    for(let i=0;i<100;i++) {
      const xx=random(i+10)*width, yy=104+random(i+121)*35;
      p.ctx.globalAlpha=.10+.22*random(i+348);
      p.rect(i%4 ? facade.glass : facade.lamp,xx,yy,2+random(i+314)*12,1);
    }
    p.ctx.globalAlpha=1;
    p.poly('#283547',[0,91,320,88,320,92,0,97]);
    for(let i=0;i<11;i++){const x=i*34; p.line('#344254',[x,94,x+12,105,x+28,94]);}
    p.line(facade.trim,[0,91,320,88]); p.rect(facade.side,145,95,5,28); p.rect(facade.side,67,96,4,25);

    // Foreground service gantry: corrugated canopy, dark mullions, control console.
    const ink = c(0x111b2b,0x3f4651,0x334751,0x3c3547);
    const steel = c(0x28374a,0x667278,0x5b7179,0x645765);
    p.poly(ink,[0,0,320,0,320,7,272,11,250,10,249,14,66,15,61,11,0,20]);
    p.line(steel,[0,17,66,9,241,9,276,7,320,4],2);
    for(let i=0;i<22;i++)p.line(steel,[i*16,0,i*16-8,7]);
    p.poly(ink,[0,0,9,0,7,92,17,114,17,146,0,146]); p.rect(steel,6,17,2,74);
    p.poly(ink,[0,143,183,134,236,121,320,115,320,172,0,172]);
    p.poly(steel,[0,143,184,133,236,120,320,114,320,118,236,125,184,138,0,148]);
    for(let i=0;i<21;i++)p.line(steel,[i*19,148+(i%3),i*19-9,161+(i%3)]);
    p.line(steel,[0,159,183,146,254,134,320,129]); p.line(ink,[0,160,183,147,254,135,320,130]);
    p.poly(ink,[0,159,47,155,54,159,47,166,0,170]);
    for(let i=0;i<8;i++)p.line(steel,[2+i*6,161-i*.45,5+i*6,166-i*.45],2);
    p.poly(ink,[73,152,144,148,150,151,141,158,69,163]);
    p.line(steel,[72,161,141,156,146,151]);p.line(facade.trim,[73,152,142,148]);
    p.poly(ink,[272,145,320,140,320,145,275,151]);
    p.line(steel,[274,146,320,141],2);
    p.line(ink,[5,20,36,29,66,30,91,25,118,15]); p.line(ink,[0,23,29,33,54,35,76,33]);
    // Suspended display with stepped side housing, glass terminal and physical keys.
    p.poly(ink,[219,66,225,59,288,56,296,60,296,124,278,134,216,137]);
    p.poly(steel,[218,65,225,61,287,58,291,62,287,116,218,123]);
    p.poly('#111f31',[225,68,282,64,279,106,223,111]);
    p.poly('#214452',[227,70,280,67,278,104,225,108]);
    p.line('#78979a',[226,69,281,65,279,106]);
    p.line('#609da4',[231,80,243,79,246,74,249,85,252,78,258,78,261,73,265,79,275,78]);
    for(let i=0;i<5;i++)p.rect(i%2?'#739296':'#82bcc0',230,88+i*3,10+(i*11)%21,1);
    for(let i=0;i<6;i++)p.rect('#45636d',263+i*2,98-(i*7%8),1,2+(i*7%8));
    p.poly(ink,[220,116,286,110,281,125,212,132]);
    for(let i=0;i<7;i++)p.poly(i===6?'#c78663':'#526370',[223+i*8,119-i*.7,228+i*8,118-i*.7,226+i*8,122-i*.7,221+i*8,123-i*.7]);
    p.rect('#566575',293,66,4,19); p.rect('#1a2938',296,70,3,34);
    p.line(ink,[300,103,305,111,307,131,315,141],3);
    p.rect(ink,27,107,2,31); p.rect(ink,100,103,2,32); p.line(steel,[9,109,169,100],2);
    for(let i=0;i<6;i++)p.line('#b48b60',[13+i*5,150,16+i*5,147]);
    // Folding operator's seat with a narrow tubular frame.
    p.poly(ink,[269,140,278,135,298,135,305,138,296,143,280,144]);
    p.line(steel,[272,139,281,136,298,136]);
    p.line(ink,[284,142,283,154,272,162],3);p.line(steel,[283,153,296,159],2);
    p.line(steel,[281,135,278,125,289,121],2);p.poly(ink,[276,122,286,116,302,115,304,120,281,129]);
    p.line(steel,[277,122,286,117,299,116]);
  }

  function cityMotion(p, light, beat) {
    const minute = light.minute, dark=light.night;
    // The train runs behind the foreground terminal, never over its screen.
    const travel= ((minute * (335 * 3 / 1440) + beat*1.5) % 335)-58;
    p.ctx.save(); p.ctx.beginPath(); p.ctx.rect(10,74,205,19); p.ctx.clip();
    const trainY=85-travel*.01;
    p.poly('#324958',[travel,trainY,travel+31,trainY,travel+36,trainY+4,travel+36,trainY+6,travel-5,trainY+6]);
    for(let i=0;i<7;i++)p.rect(dark>.4?'#e8b786':'#9cb4b5',travel+i*4.4,trainY+2,3,2);
    p.ctx.restore();
    p.rect(beat%9<6?'#9ee0d0':'#46716f',230,101,3,1);
    if(dark>.01) {
      p.ctx.globalAlpha=dark;
      p.rect('#71c8c5',156,42,2,31); p.rect('#e995a8',229,34,8,2);
      p.rect('#f9a47d',277,111,3,1); p.rect('#72b9be',31,135,13,1);
      p.ctx.globalAlpha=1;
    }
    // Rain picks up after evening, with the same weather on both sides of midnight.
    const rain=clamp((minute-1190)/110)+clamp((260-minute)/110);
    if(rain>0) {
      p.ctx.save(); p.ctx.beginPath(); p.ctx.rect(11,16,203,116); p.ctx.clip();
      p.ctx.globalAlpha=rain*.37;
      for(let i=0;i<40;i++){
        const xx=(random(i+17)*226-beat*2+576)%226;
        const yy=(random(i+182)*124+beat*8)%124;
        p.line('#bad8de',[xx,yy,xx-2,yy+5]);
      }
      p.ctx.restore();
    }
  }

  function mountains(p, baseline, color, silhouette) {
    p.poly(color, [0,baseline, ...silhouette, width,baseline]);
  }

  function roof(p, x, y, size, tiles, edge, under) {
    const pt=(coords)=>coords.map((v,i)=>i%2?y+v*size:x+v*size);
    const slope=[0,17,9,18,19,15,34,3,38,0,44,2,55,11,70,17,78,16,82,13,79,20,68,22,12,24,1,21];
    p.poly(under,pt(slope));
    p.poly(tiles,pt([1,17,10,18,19,14,34,2,38,0,42,2,55,11,70,17,78,16,82,13,76,19,67,20,11,22,3,20]));
    for(let i=0;i<17;i++) {
      const xx=6+i*4, ridgeY=xx<38?19-(xx-6)*.48:3+(xx-38)*.44;
      p.line(edge,pt([xx,ridgeY,xx+4,19-(xx/58)]));
    }
    p.line(edge,pt([0,17,8,19,18,16,35,2,39,0,44,3,59,13,71,17,79,16]));
    p.line(under,pt([0,21,9,23,70,21,79,19]),size*1.25);
  }

  function riverInn(p, light) {
    const c=light.color;
    const skyTop=c(0x273d50,0xadbcba,0xa1c5c2,0xc4a69a), skyBase=c(0x869691,0xf0ded0,0xe8e3c8,0xf5d3a4);
    const far=c(0x546c75,0xc0c6bc,0xb4c5b4,0xb6a79c), mid=c(0x405965,0xa2b3ab,0x92ad9b,0xa59986);
    const near=c(0x354c53,0x788e87,0x748b77,0x867e69), wood=c(0x302d2c,0x73614c,0x756247,0x705440);
    const dark=c(0x252a2b,0x424d49,0x3f4f44,0x4a4339), woodLight=c(0x65574b,0xb39777,0xb99b6b,0xb18460);
    const white=c(0x5c6765,0xe6d7ba,0xe5d8b7,0xe8c6a0);
    sky(p,light,skyTop,skyBase,104,c(0xe5e1b6,0xf9ebc5,0xf4ebcd,0xffdfad),-3);
    mountains(p,105,far,[0,64,13,53,24,58,40,35,52,32,64,51,72,38,82,42,95,63,112,53,129,64,145,49,155,32,165,25,180,46,191,50,206,36,224,52,237,40,258,34,278,53,293,42,320,50]);
    mountains(p,105,mid,[0,69,10,64,17,66,30,47,41,43,51,56,64,61,74,72,90,65,102,73,122,68,136,72,155,54,168,45,176,51,184,64,202,59,216,64,235,48,251,55,268,49,284,60,300,55,320,47]);
    // Broken diagonal rock facets suggest ink washes rather than outlines.
    p.ctx.globalAlpha=.47;
    for(const [x,y] of [[31,47],[158,54],[170,46],[237,49],[269,49]]) {
      for(let j=0;j<5;j++)p.line(near,[x+j*2,y+j*1.6,x-2+j*2,y+8+j,x-7+j,y+14+j]);
    }
    p.ctx.globalAlpha=1;
    mountains(p,106,near,[0,87,13,79,28,84,48,79,58,84,76,88,97,84,120,89,138,87,155,89,175,80,193,83,213,75,234,83,260,77,282,82,303,76,320,79]);
    p.wash(c(0x718a8b,0xcdd2bd,0xcdcfab,0xdbc2a3),c(0x304952,0x8da49e,0x859f91,0xa38e77),0,93,320,79);
    // Banks of morning mist pass between rocks, darkest mountain and water.
    p.ctx.globalAlpha=.15+.23*(1-Math.min(1,Math.abs(light.minute-392)/180));
    for(let i=0;i<23;i++) {
      const x=random(i+91)*310, y=60+random(i+123)*35;
      p.oval(skyBase,x,y,14+random(i+24)*28,1+random(i+17)*1.4);
    }
    p.ctx.globalAlpha=1;
    for(let i=0;i<95;i++) {
      p.ctx.globalAlpha=.13+.17*random(i+220);
      p.rect(i%3?white:near,random(i+76)*width,95+random(i+70)*74,2+random(i+320)*15,1);
    }
    p.ctx.globalAlpha=1;
    // Far bank, miniature bridge with a cut-out arch and several timber houses.
    p.poly(near,[0,95,33,92,56,93,80,90,112,91,138,95,102,95,72,94,39,96,0,99]);
    for(const [x,y,s] of [[24,85,.27],[44,83,.22],[72,84,.25]]) {
      p.rect(white,x+2,y+3,15,5); roof(p,x-2,y-2,s,dark,near,wood);
      p.rect(wood,x+8,y+5,3,3);
    }
    p.line(near,[103,96,112,92,126,91,135,94,140,94],2);
    for(let i=0;i<5;i++)p.rect(near,107+i*7,95,1,3);
    // Right bank and a fixed, stilted teahouse facing the river.
    p.poly(dark,[170,144,192,131,214,125,242,113,273,114,320,105,320,172,160,172]);
    p.poly(near,[158,158,182,143,198,143,214,133,251,128,278,118,320,114,320,172,150,172]);
    for(let i=0;i<27;i++) {
      const x=185+random(i+31)*135,y=144+random(i+33)*28,w=2+random(i+537)*9;
      p.poly(i%3?wood:dark,[x,y,x+w*.4,y-2,x+w,y-3,x+w*.8,y-1,x+1,y+1]);
    }
    for(let i=0;i<6;i++){
      const x=287+i*1.5,y=154-i*3;
      p.line(woodLight,[x,y,x+16,y-4]);p.line(dark,[x,y+1,x+17,y-3]);
    }
    p.poly(white,[218,65,267,63,285,69,284,119,214,128]);
    p.poly(woodLight,[267,65,291,72,287,118,267,120]);
    p.poly(white,[211,57,238,38,270,55,268,81,211,84]);
    for(let i=0;i<3;i++) {
      const x=220+i*13;
      p.rect(wood,x,59,10,14);
      p.rect(c(0xf6c481,0xad9279,0x9b9377,0xe3a775),x+1,61,8,11);
      p.line(wood,[x+5,60,x+5,73]); p.line(wood,[x,65,x+9,65]);
    }
    roof(p,186,29,1.35,dark,near,wood);
    roof(p,188,66,1.38,dark,near,wood);
    p.poly(wood,[196,98,285,91,287,93,198,101]);
    p.poly(wood,[235,99,252,98,252,122,235,123]);
    p.poly(dark,[238,101,250,100,250,121,238,122]);p.rect(woodLight,247,108,1,3);
    for(const x of [219,258]) {
      p.rect(wood,x,99,9,13);
      for(let i=0;i<3;i++)p.rect(woodLight,x+1+i*3,100,1,10);
      p.rect(woodLight,x+1,105,7,1);
    }
    for(let i=0;i<6;i++) {
      const x=200+i*15;
      p.rect(wood,x,95-i*.9,3,36-i*.65);
      p.rect(woodLight,x+1,98-i*.9,1,31-i*.65);
    }
    p.poly(wood,[197,125,285,118,291,122,192,133]);
    for(let i=0;i<7;i++){p.rect(wood,199+i*12,118-i,1,8);p.rect(wood,194+i*14,131-i,3,10);}
    p.line(woodLight,[194,119,282,112],2);
    // The dock reaches out toward the empty left half of the water.
    p.poly(wood,[122,151,202,134,210,138,129,157]);
    p.line(woodLight,[122,151,202,134],2);
    for(let i=0;i<13;i++) p.line(woodLight,[128+i*6,150-i*1.25,132+i*6,153-i*1.25]);
    for(const [x,y] of [[130,151],[162,144],[194,137]]) {
      p.rect(wood,x,y-5,3,17);p.rect(woodLight,x,y-5,3,2);
    }
    // A length of cloth and lanterns are small warm accents against the roof's ink.
    p.oval(dark,169,134,2,2);p.poly(woodLight,[164,133,168,130,170,130,174,133]);
    p.poly(dark,[167,136,171,136,173,141,165,142]);p.rect(wood,167,142,1,2);p.rect(wood,171,141,1,2);
    p.line(wood,[164,136,174,142]);
    p.poly('#965847',[282,74,291,74,290,101,287,98,283,102]);
    p.line(wood,[276,73,294,73]);p.line('#d8bf93',[286,80,288,80,286,85,288,87,285,90]);
    for(const [x,y] of [[207,97],[267,92]]) {
      p.rect(wood,x,y-2,1,4);p.oval(c(0xe89f66,0xad705b,0xa8684d,0xd79355),x,y+6,3.5,5);
      p.rect(wood,x-2,y+1,4,1);p.rect(wood,x-2,y+10,4,1);p.rect(woodLight,x,y+11,1,3);
    }
    // A cropped willow frames the scene without closing off the distant view.
    p.poly(dark,[0,0,18,0,23,3,37,6,54,3,66,0,73,0,60,6,44,9,56,11,62,15,54,13,37,11,19,9,0,17]);
    for(let i=0;i<40;i++) {
      const x=random(i+611)*64,y=4+random(i+613)*8,length=7+random(i+677)*25;
      p.line(near,[x,y,x+1,y+length*.48,x-3,y+length]);
      for(let j=4;j<length;j+=5)p.poly(near,[x,j+y,x-4,j+y+4,x-2,j+y+1]);
    }
    // River reeds / stones at the near left edge.
    p.poly(dark,[0,156,6,154,15,160,28,160,37,164,63,167,72,172,0,172]);
    for(let i=0;i<33;i++) {
      const x=random(i+35)*67,y=161+x*.13;
      p.line(i%3?near:woodLight,[x,y+3,x+random(i+720)*8-3,y-1-random(i+721)*15]);
    }
  }

  function innMotion(p, light, beat) {
    const outward=clamp((light.minute-300)/870), homeward=clamp((light.minute-1170)/270);
    const x=30+(outward-homeward)*103+Math.sin(beat*.09)*.6;
    const y=110+Math.sin(beat*.19)*.65, wood=light.color(0x293b40,0x6c6150,0x5c5a47,0x6d5242);
    const sails=light.color(0x748582,0xd8cdb1,0xe8d9af,0xe9c79b);
    p.poly(wood,[x-16,y+2,x+14,y+2,x+20,y-1,x+15,y+5,x-8,y+6]);
    p.line(wood,[x-3,y+1,x-3,y-20]);p.poly(sails,[x-4,y-18,x-4,y-2,x-16,y-2,x-11,y-9]);
    p.line(wood,[x-14,y-5,x-5,y-6]); p.line(wood,[x-12,y-10,x-5,y-11]);p.line(wood,[x-9,y-15,x-5,y-15]);
    p.oval(wood,x+6,y-5,1.4,1.4);p.line(wood,[x+6,y-3,x+7,y+2]);p.line(wood,[x+5,y-2,x+17,y+7]);
    p.ctx.globalAlpha=.35+.12*Math.sin(beat*.27);
    p.line(sails,[x-12,y+9,x+8,y+9]);p.line(wood,[x-6,y+11,x+14,y+11]);p.ctx.globalAlpha=1;
    if(light.night>.05) {
      for(const [x,y] of [[207,103],[267,98]]) {
        p.ctx.globalAlpha=.10*light.night;
        p.oval('#ffc879',x,y,8,9);
        p.ctx.globalAlpha=.85*light.night;
        p.rect('#ffdc86',x-1,y-2,2,4);
      }
      p.ctx.globalAlpha=light.night*.45;
      for(let i=0;i<5;i++)p.rect('#f6c188',188+i*2+Math.sin(beat*.28+i)*2,140+i,5-i*.5,1);
    } else {
      p.ctx.globalAlpha=.56;
      for(let i=0;i<3;i++){
        const bx=104+i*7+Math.sin(beat*.14+i)*2, by=33+i%2*3;
        p.line(wood,[bx-2,by,bx,by+1,bx+2,by-1]);
      }
    }
    p.ctx.globalAlpha=1;
  }

  // Hand-built top-down laboratory: original sprites, furniture and device markings.
  function fieldLab(p, light) {
    const c=light.color;
    const wall=c(0x717e86,0xd3c7a7,0xe6ddbb,0xdab8a3), shadow=c(0x3f5261,0x9b988b,0x9ca996,0xab8f8b);
    const outline=c(0x26394c,0x51585e,0x444f56,0x634f59), trim=c(0x49777b,0x779f96,0x8aafa2,0x8e9c8e);
    const face=c(0x879a99,0xe0ceb4,0xf1e8cd,0xe9cfb7), floor=c(0x6d7d82,0xc4b6a4,0xd2c6b1,0xc4a796);
    const coral=c(0xaa6e68,0xc78570,0xce8673,0xc97d70);
    p.rect(wall,0,0,320,99);p.rect(floor,0,99,320,75);
    for(let i=-1;i<11;i++) {
      p.rect(shadow,i*32,97,1,76);
      for(let j=0;j<4;j++) {
        const y=98+j*20;
        p.rect(shadow,0,y,320,1);
        if((i+j)%2===0)p.rect(face,i*32+2,y+2,2,1);
      }
    }
    p.rect(shadow,0,92,320,6);p.rect(outline,0,97,320,2);
    // Light from the four greenhouse panes travels across the tiles.
    const sunShift=interpolate(-32,34,clamp((light.minute-350)/770));
    p.ctx.globalAlpha=(1-light.night)*.21;
    for(let row=0;row<2;row++)for(let col=0;col<2;col++) {
      const x=63+sunShift+col*24-row*8,y=99+row*10;
      p.poly('#fff4ca',[x,y,x+21,y,x+16,y+8,x-5,y+8]);
    }
    p.ctx.globalAlpha=1;
    p.rect(trim,0,6,320,2);p.rect(shadow,0,9,320,1);
    for(let i=0;i<9;i++)p.rect(shadow,i*40+7,10,1,80);
    // Large greenhouse window with a stepped surround, mullions and a garden view.
    p.poly(outline,[69,64,69,20,76,13,173,13,180,20,180,64]);
    p.poly(trim,[72,61,72,21,78,16,171,16,177,21,177,61]);
    p.ctx.save();p.ctx.beginPath();p.ctx.rect(76,20,97,39);p.ctx.clip();
    p.wash(c(0x334861,0xe3b79b,0x9ccfce,0xdba78e),c(0x8899a0,0xf3d6aa,0xd9e4b5,0xefc09d),76,19,98,39);
    const orbX=81+clamp((light.minute-340)/760)*81;
    p.oval(light.night>.5?'#d0dab8':'#fce2a2',light.night>.5?146:orbX,29,5,5);
    p.poly(shadow,[72,57,82,46,90,47,101,34,111,43,118,37,126,46,146,38,161,45,180,32,180,62]);
    p.poly(trim,[73,56,89,48,102,52,118,45,128,50,145,44,157,50,181,41,181,63,73,63]);
    for(let i=0;i<15;i++)p.oval(outline,78+i*7,59+random(i+501)*2,5,3);
    p.ctx.restore();
    p.rect(outline,125,19,2,40);p.rect(face,77,40,95,2);p.rect(outline,77,42,95,1);
    p.rect(outline,66,62,117,4);p.rect(face,67,61,114,2);
    for(let i=0;i<3;i++){
      const x=86+i*5;
      p.rect(coral,x,57-i%2,4,4+i%2);p.line(outline,[x+1,57,x,53-i]);
      p.oval(trim,x+2,53-i,2,1);p.oval(trim,x-1,54-i,2,1);
    }
    // Specimen cabinet with individual glass jars on two shelves.
    p.rect(outline,10,23,45,65);p.rect(shadow,12,25,41,60);p.rect(trim,15,27,36,50);
    for(let row=0;row<2;row++)for(let col=0;col<3;col++) {
      const x=17+col*11,y=35+row*21;
      p.rect(outline,x+1,y-3,6,2);p.rect(face,x,y,8,12);p.rect(shadow,x+1,y+2,6,8);
      p.rect([coral,trim,'#a69b69'][(col+row)%3],x+2,y+5,4,4);p.rect('#e9e5c9',x+1,y+1,1,4);
    }
    p.rect(outline,14,48,38,3);p.rect(outline,14,69,38,3);p.rect(face,15,49,35,1);
    p.rect(face,11,79,42,4);p.rect(outline,15,87,4,5);p.rect(outline,47,87,4,5);
    p.poly(shadow,[11,88,52,88,60,94,20,94]);
    p.rect(outline,59,68,7,14);p.rect(face,60,69,5,11);p.rect(coral,61,71,3,2);p.rect(trim,61,76,3,2);
    // Slanted worktop and its inset analyzer, notebooks, desk lamp and sample vial.
    p.poly(outline,[79,77,169,77,177,85,175,99,79,99,74,94,74,84]);
    p.poly(face,[78,79,168,79,173,85,76,85]);p.rect(shadow,77,87,96,10);
    p.rect(trim,81,89,24,6);p.rect(trim,144,89,26,6);
    p.rect(outline,79,99,4,5);p.rect(outline,168,99,4,5);
    p.rect(outline,102,64,27,17);p.rect(trim,104,66,23,12);p.rect(outline,106,67,19,9);
    p.line('#99d2a8',[107,73,111,73,113,69,115,74,118,71,123,71]);
    p.rect(outline,113,80,5,2);p.rect(shadow,109,82,13,1);p.rect(shadow,106,84,19,1);
    p.rect(coral,83,80,11,3);p.rect(face,85,81,8,1);
    p.rect(outline,150,80,9,2);p.line(outline,[155,79,158,69,151,65],2);
    p.poly(coral,[143,66,150,63,154,65,154,69,143,69]);p.rect('#efd5a2',144,69,8,1);
    p.rect(face,134,75,4,7);p.rect(outline,134,74,4,1);p.rect(trim,135,79,2,3);
    // Field map in a rust-red frame; modular habitat tank below.
    p.rect(outline,206,16,35,30);p.rect(coral,208,18,31,26);p.rect(face,210,20,27,22);
    p.poly(trim,[212,33,218,25,224,27,231,24,236,28,232,31,228,30,224,35,218,36,215,39,212,39]);
    p.rect(coral,224,26,3,3);
    p.rect(outline,251,19,42,33);p.rect(trim,253,21,38,29);
    for(let i=0;i<4;i++) {
      p.rect(face,256+i*8,26,6,17);p.rect(shadow,257+i*8,31+i%3*2,4,11-i%3*2);
    }
    p.rect(outline,216,60,71,35);p.rect(trim,218,62,67,31);
    p.rect(shadow,223,65,57,18);p.rect(face,225,67,53,14);
    for(let i=0;i<5;i++) {
      p.oval(trim,233+i*8,78-i%2*3,4,4);p.rect(shadow,233+i*8,77-i%2*3,1,5);
    }
    p.line('#d4e7d5',[227,75,232,70,236,70]);p.rect(outline,219,85,65,2);
    p.rect(outline,224,94,3,6);p.rect(outline,277,94,3,6);
    p.line(shadow,[287,91,291,92,294,89,294,75,299,75]);p.rect(outline,299,73,4,4);
    p.rect(coral,217,53,13,6);p.rect(face,219,54,3,3);p.rect(trim,224,54,4,1);
    // Woven training mat is a recognizable landmark for the companion's daily route.
    p.poly(outline,[101,118,107,114,215,114,221,118,221,149,215,154,107,154,101,149]);
    p.rect(coral,104,118,114,32);p.rect(coral,109,116,104,36);
    p.rect(face,108,120,106,2);p.rect(face,108,146,106,2);
    p.line(face,[111,126,114,123,117,126,114,129,111,126]);
    p.line(face,[206,140,209,137,212,140,209,143,206,140]);
    // Foreground seed bench and a compact hydration station anchor opposite corners.
    p.poly(outline,[0,132,30,132,39,140,39,158,0,158]);
    p.poly(face,[0,134,29,134,35,139,0,139]);p.rect(trim,0,141,36,14);
    for(const [x,y] of [[9,131],[18,131]]) {
      p.rect(coral,x-2,y-4,6,6);p.line(outline,[x+1,y-4,x+1,y-11]);
      p.oval(trim,x-2,y-10,3,2);p.oval(trim,x+3,y-12,3,2);
    }
    p.rect(outline,280,118,28,28);p.rect(trim,282,120,24,24);
    p.oval(outline,294,129,8,6);p.oval(face,294,128,7,4);p.oval(shadow,294,129,5,2);
    p.rect(outline,286,145,2,3);p.rect(outline,301,145,2,3);
    p.poly(outline,[65,162,81,162,90,172,63,172]);p.rect(trim,65,164,14,6);p.rect(face,66,165,9,1);
    p.poly(outline,[233,164,265,164,271,171,271,172,230,172]);
    p.poly(shadow,[234,165,264,165,267,169,232,169]);
    for(let i=0;i<5;i++)p.rect(trim,237+i*5,167,3,1);
    // Side windows cast long bars across the floor in the evening.
    p.ctx.globalAlpha=.06+.10*light.night;
    p.poly(outline,[0,106,68,106,52,122,0,122]);p.poly(outline,[283,153,320,148,320,168,265,169]);
    p.ctx.globalAlpha=1;
  }

  // Reedling: a small seed-backed marsh animal, with a split seed husk and two long whiskers.
  const companion = [
    '         aa       ', '       aabba  aa  ', '     abbcbba abcda', '     abbccbaabcda ',
    '      abbcbabdda  ', '     aabbbbaaa    ', '   aaeeeefffaa    ', '  aeeeefffffefa   ',
    ' aeeegefffgffefa  ', ' aeeghefffhgffefa ', ' aeeiiiefeiiieefa ', '  aeefeeeefeeffa  ',
    '   aeeefffffffa   ', ' aaabbbffffbbba   ', ' abbaaaaeeaabba   ', '  aa   aa   aa    ',
  ];
  const sleeping = [
    '      aa   aa        ', '    aabbaaabbaa      ', '   abbcbbabccbaaa    ',
    '   abbcbbbccbaeffaa  ', '    aabbbbbaefffffa  ', '   aaeefffeefffffffa ',
    '  aeeeefffefffffffaa ', ' aeeeggeffeggfffffaa ', ' aeeiiieeeiiiefffa   ',
    '  aaeeeefffffbbba    ', '   aabbbbaaaaaaaa    ',
  ];
  function labMotion(p, light, beat) {
    const minute=light.minute, c=light.color;
    const sleep=minute<365||minute>=1150;
    const walk=Math.sin(clamp((minute-390)/670)*Math.PI);
    const x=139+walk*35;
    const bob=sleep ? (beat%12===6 ? 1 : 0) : (beat%8===4 || beat%8===5 ? -1 : 0);
    const y=(sleep?142:140)+bob;
    const pixels=sleep?sleeping:companion, scale=2;
    const inks={a:c(0x273b45,0x455651,0x384b48,0x584e4b),b:'#697f62',c:'#90ac74',d:'#c4c88a',
      e:c(0xa3a493,0xe0c9a6,0xe9d6b1,0xe6c29f),f:c(0x8d9389,0xd5b693,0xdfc6a4,0xd9aa90),
      g:'#435751',h:'#f9e9ca',i:'#c8977c'};
    p.ctx.globalAlpha=.20;p.oval(inks.a,x+18,143,15,3);p.ctx.globalAlpha=1;
    pixels.forEach((row,dy)=>{
      for(let dx=0;dx<row.length;dx++) {
        let color=inks[row[dx]];
        if(row[dx]==='h' && beat%21===13)color=inks.g;
        if(color) p.rect(color,x+dx*scale,y-(pixels.length-1-dy)*scale,scale,scale);
      }
    });
    p.rect(beat%7<5?'#e6de9a':'#8aab94',271,89,4,2);
    if(!sleep) {
      const tx=228+(Math.floor(beat/4)%9)*4;
      p.rect('#b98c67',tx,74,3,2);p.rect('#7b8b6a',tx-1,73,1,1);
    } else {
      p.ctx.globalAlpha=.35;
      p.wash('rgba(249,220,151,.65)','rgba(249,220,151,0)',139,70,20,14);
      p.ctx.globalAlpha=1;
      p.ctx.globalAlpha=.32+.13*Math.sin(beat*.33);
      p.rect('#f2d69a',146,69,5,1);p.rect('#e3d9b0',110,83,7,1);
      p.ctx.globalAlpha=1;
    }
  }

  const scenes={
    cyberpunk:[terminalCity,cityMotion],
    jianghu:[riverInn,innMotion],
    pokedex:[fieldLab,labMotion],
  };
  function create(doc) {
    const base=doc.createElement('canvas'), cel=doc.createElement('canvas');
    base.width=cel.width=width; base.height=cel.height=height;
    const still=tools(base.getContext('2d')), moving=tools(cel.getContext('2d'));
    let previousTheme='', previousMinute=-1, light;
    return {
      has: theme => Object.hasOwn(scenes,theme),
      draw(ctx, theme, minute, beat) {
        const [paint,animate]=scenes[theme];
        if (previousTheme!==theme || previousMinute!==minute) {
          light=lightAt(minute); paint(still,light);
          previousTheme=theme; previousMinute=minute;
        }
        moving.ctx.drawImage(base,0,0); animate(moving,light,beat);
        ctx.save(); ctx.resetTransform(); ctx.imageSmoothingEnabled=false;
        ctx.drawImage(cel,0,0,ctx.canvas.width,ctx.canvas.height); ctx.restore();
      },
    };
  }
  window.TraceThemeScenes=Object.freeze({create});
})();
