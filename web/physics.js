const YuanPhysics = (() => {
  "use strict";
  // 480×480 逻辑坐标。由底向上六边形排布，初态不重叠，底部留出出球口。
  function setupBalls(m) {
    const r = m.r = Math.min(36, 144 / Math.sqrt(m.balls.length || 1));
    const bodies = m.bodies = [], limit = 212 - r;
    for (let row = 0; bodies.length < m.balls.length; row++) {
      const y = limit - row * Math.sqrt(3) * r;
      const half = Math.sqrt(Math.max(0, limit * limit - y * y));
      const max = Math.floor((half / r - row % 2) / 2);
      for (let j = 0; j <= 2 * max + row % 2 && bodies.length < m.balls.length; j++) {
        const x = (j % 2 ? -1 : 1) * (2 * Math.floor((j + 1 - row % 2) / 2) + row % 2) * r;
        bodies.push({ x, y, vx: 0, vy: 0, number: m.balls[bodies.length] });
      }
    }
    m.side = Math.ceil(480 / (2 * r)) + 2;
    m.head = new Int32Array(m.side * m.side);
    m.next = new Int32Array(bodies.length);
  }
  // 空间网格只检查相邻九格，法向冲量处理等质量球的弹性碰撞。
  function stepBalls(m, dt, drive) {
    const { r, bodies, side, head, next } = m, diameter = 2 * r, limit = 212 - r;
    head.fill(-1);
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (a === m.out) continue;
      // 罐底气流将落下的小球重新吹起，停机后仅受重力、阻尼和碰撞作用。
      if (a.y > limit * .64 && a.vy >= 0 && drive > 0) {
        a.vy = -(840 + Math.random() * 340) * drive;
        a.vx += (Math.random() - .5) * 940 * drive;
      }
      a.vy += 1650 * dt;
      const drag = Math.min(1 - dt * .45, 1150 / (Math.hypot(a.vx, a.vy) || 1));
      a.vx *= drag; a.vy *= drag;
      a.x += a.vx * dt; a.y += a.vy * dt;
      const cell = (Math.floor((a.y + 240) / diameter) + 1) * side + Math.floor((a.x + 240) / diameter) + 1;
      for (let row = cell - side; row <= cell + side; row += side) {
        for (let k = row - 1; k <= row + 1; k++) {
          for (let j = head[k]; j >= 0; j = next[j]) {
            const b = bodies[j], dx = a.x - b.x, dy = a.y - b.y;
            const d2 = dx * dx + dy * dy;
            if (d2 >= diameter * diameter) continue;
            const d = Math.sqrt(d2), nx = d ? dx / d : 1, ny = d ? dy / d : 0;
            const overlap = (diameter - d) * .5;
            a.x += overlap * nx; a.y += overlap * ny;
            b.x -= overlap * nx; b.y -= overlap * ny;
            const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
            if (approach < 0) {
              const impulse = -.91 * approach;
              a.vx += impulse * nx; a.vy += impulse * ny;
              b.vx -= impulse * nx; b.vy -= impulse * ny;
            }
          }
        }
      }
      next[i] = head[cell]; head[cell] = i;
    }
    for (const a of bodies) {
      const d = Math.hypot(a.x, a.y);
      if (a === m.out || d <= limit) continue;
      const nx = a.x / d, ny = a.y / d;
      a.x = nx * limit; a.y = ny * limit;
      const v = a.vx * nx + a.vy * ny;
      if (v > 0) { a.vx -= 1.79 * v * nx; a.vy -= 1.79 * v * ny; }
    }
  }
  return Object.freeze({ setupBalls, stepBalls });
})();
