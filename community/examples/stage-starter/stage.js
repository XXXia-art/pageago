/* Plain warm-paper Three.js starter stage for PageAgo.
   Receives anonymized { minute, scrubbing, activityLevel, reducedMotion } via postMessage. */
(() => {
  'use strict';

  const state = {
    minute: 720,
    scrubbing: false,
    activityLevel: 1,
    reducedMotion: false,
  };

  let targetYaw = 0.35, targetPitch = 0.25, yaw = 0.35, pitch = 0.25;
  let dragging = false, lastX = 0, lastY = 0, moved = 0, pulse = 0;
  const hud = document.getElementById('hud');

  function formatClock(m) {
    const total = Math.round(m) % 1440;
    const hh = String(Math.floor(total / 60)).padStart(2, '0');
    const mm = String(total % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  window.addEventListener('message', event => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    const next = data.type === 'pageago:init' ? data.state : data.type === 'pageago:state' ? data : null;
    if (!next) return;
    if (Number.isFinite(next.minute)) state.minute = next.minute;
    if (typeof next.scrubbing === 'boolean') state.scrubbing = next.scrubbing;
    if (Number.isInteger(next.activityLevel)) state.activityLevel = next.activityLevel;
    if (typeof next.reducedMotion === 'boolean') state.reducedMotion = next.reducedMotion;
    if (hud) hud.textContent = `${formatClock(state.minute)} · 拖动旋转视角 · 点击轻触`;
  });

  window.addEventListener('pointerdown', e => {
    dragging = true;
    moved = 0;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    moved += Math.hypot(dx, dy);
    targetYaw += dx * 0.008;
    targetPitch = Math.max(-0.6, Math.min(0.85, targetPitch + dy * 0.006));
  });
  window.addEventListener('pointerup', () => {
    if (dragging && moved < 6) {
      pulse = 1;
      window.parent.postMessage({type: 'pageago:stage-sound', cue: 'select'}, '*');
    }
    dragging = false;
  });

  if (typeof window.THREE === 'object') {
    const THREE = window.THREE;
    const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    document.body.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 2.4, 0.1, 100);

    const dialPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(1.65, 1.72, 0.14, 48),
      new THREE.MeshStandardMaterial({color: 0xf4eee3, roughness: 0.78})
    );
    dialPlate.position.y = -0.55;
    scene.add(dialPlate);

    const gnomon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.68, 0),
      new THREE.MeshStandardMaterial({color: 0x8c7358, roughness: 0.48, flatShading: true})
    );
    gnomon.position.y = 0.25;
    scene.add(gnomon);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.32, 0.025, 12, 72),
      new THREE.MeshBasicMaterial({color: 0x695640})
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.47;
    scene.add(ring);

    const ambient = new THREE.AmbientLight(0xe8dfd0, 1.35);
    const sun = new THREE.DirectionalLight(0xfff4df, 1.9);
    scene.add(ambient, sun);

    function resize() {
      const w = window.innerWidth || 600, h = window.innerHeight || 250;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
    window.addEventListener('resize', resize);
    resize();

    let spin = 0;
    function tick() {
      const dayAngle = (state.minute / 1440) * Math.PI * 2 - Math.PI / 2;
      sun.position.set(Math.cos(dayAngle) * 5, Math.max(0.6, Math.sin(dayAngle) * 4 + 1.5), 3.5);

      yaw += (targetYaw - yaw) * 0.1;
      pitch += (targetPitch - pitch) * 0.1;
      camera.position.set(Math.sin(yaw) * 4.8, Math.sin(pitch) * 3.0 + 1.1, Math.cos(yaw) * 4.8);
      camera.lookAt(0, -0.1, 0);

      if (!state.reducedMotion) {
        spin += state.scrubbing ? 0.04 : 0.004;
        gnomon.rotation.y = spin;
      }
      pulse = Math.max(0, pulse - 0.04);
      gnomon.scale.setScalar(1 + Math.sin(pulse * Math.PI) * 0.18);

      renderer.render(scene, camera);
      requestAnimationFrame(tick);
    }
    tick();
  }

  window.parent.postMessage({type: 'pageago:stage-ready'}, '*');
})();
