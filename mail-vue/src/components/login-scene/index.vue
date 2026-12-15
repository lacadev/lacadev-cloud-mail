<template>
  <!-- Cảnh thiên nhiên trang đăng nhập — port từ theme lacadev-client (theme/functions.php + styles/login) -->
  <div class="login-scene" aria-hidden="true" :style="{'--orb-x': sky.x + '%', '--orb-y': sky.y + '%'}">
    <svg class="ls-defs" width="0" height="0" focusable="false">
      <defs>
        <path id="ls-cloud-a" d="M18 58 C2 58 0 40 16 36 C14 20 34 12 48 22 C54 6 82 0 96 16 C104 6 126 6 134 22 C150 16 170 26 166 42 C184 42 188 58 172 58 Z"/>
        <path id="ls-cloud-b" d="M10 58 C-2 58 2 46 14 44 C16 34 32 30 42 36 C50 24 70 22 80 32 C92 24 112 26 118 38 C134 32 154 38 156 48 C170 46 178 58 166 58 Z"/>
        <path id="ls-cloud-c" d="M24 58 C8 58 6 44 22 40 C20 26 38 18 52 26 C60 12 86 10 98 24 C112 16 132 22 134 36 C150 34 160 46 152 58 Z"/>
        <linearGradient id="ls-mist-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" class="ls-mist-stop" stop-opacity="0"/>
          <stop offset="1" class="ls-mist-stop" stop-opacity="0.75"/>
        </linearGradient>
      </defs>
    </svg>

    <div class="alp-stars">
      <div v-for="(s, i) in stars" :key="'s' + i" class="alp-star"
           :style="{left: s.left + '%', top: s.top + '%', width: s.size + 'px', height: s.size + 'px', '--d': s.dur + 's', animationDelay: s.delay + 's'}"></div>
    </div>

    <div class="ls-orb" :class="sky.isDay ? 'is-sun' : 'is-moon'"></div>

    <div class="alp-clouds">
      <svg v-for="(c, i) in clouds" :key="'c' + i" class="alp-cloud" viewBox="0 0 190 60" focusable="false"
           :style="{top: c.top + '%', '--x': c.x + 'vw', '--s': c.scale, '--o': c.op, animationDuration: c.dur + 's', animationDelay: c.delay + 's'}">
        <use :href="'#' + c.shape"/>
      </svg>
    </div>

    <svg class="ls-land" viewBox="0 0 1600 500" preserveAspectRatio="xMidYMax slice" focusable="false">
      <template v-for="(layer, i) in land.layers" :key="'r' + i">
        <path :class="'ls-ridge ls-ridge-' + i" :d="layer.d"/>
        <rect v-if="i < 3" class="ls-mist" x="0" :y="240 + i * 55" width="1600" :height="120 - i * 20" fill="url(#ls-mist-grad)"/>
        <path v-if="i === 3" class="ls-forest-far" :d="land.forestFar"/>
      </template>
      <path class="ls-forest-near" :d="land.forestNear"/>
    </svg>

    <!-- Khu cắm trại góc dưới trái: lều + lửa trại -->
    <div class="ls-camp">
      <div class="ls-fire-glow"></div>
      <svg class="ls-camp-art" viewBox="0 0 240 120" focusable="false">
        <g class="ls-grass">
          <path d="M4 114 l3 -10 l2 10 l3 -13 l2 13 l3 -9 l2 9 Z"/>
          <path d="M140 114 l2 -8 l2 8 l3 -11 l2 11 l2 -7 l2 7 Z"/>
          <path d="M214 114 l3 -9 l2 9 l3 -12 l2 12 l3 -8 l2 8 Z"/>
        </g>
        <g class="ls-tent">
          <line class="ls-rope" x1="75" y1="30" x2="6" y2="112"/>
          <line class="ls-rope" x1="75" y1="30" x2="146" y2="112"/>
          <path class="ls-tent-body" d="M75 28 L20 112 L130 112 Z"/>
          <path class="ls-tent-shade" d="M75 28 L130 112 L98 112 Z"/>
          <path class="ls-tent-door" d="M75 50 Q70 84 58 112 L92 112 Q80 84 75 50 Z"/>
          <path class="ls-tent-flap" d="M75 50 Q66 86 50 112 L58 112 Q70 84 75 50 Z"/>
          <line class="ls-pole" x1="75" y1="20" x2="75" y2="30"/>
        </g>
        <g class="ls-campfire">
          <ellipse class="ls-stone" cx="166" cy="112" rx="6" ry="4"/>
          <ellipse class="ls-stone" cx="204" cy="112" rx="6" ry="4"/>
          <ellipse class="ls-stone" cx="185" cy="114" rx="7" ry="3.5"/>
          <g class="ls-flames">
            <path class="ls-flame ls-flame-1" d="M185 62 C175 78 167 86 169 98 C170 106 177 111 185 111 C193 111 200 106 201 98 C203 86 195 78 185 62 Z"/>
            <path class="ls-flame ls-flame-2" d="M186 74 C179 84 174 90 176 100 C177 106 181 110 186 110 C191 110 195 106 196 100 C197 91 192 84 186 74 Z"/>
            <path class="ls-flame ls-flame-3" d="M185 86 C181 92 179 96 180 102 C181 106 183 109 185 109 C188 109 190 106 190 102 C191 97 189 92 185 86 Z"/>
          </g>
          <rect class="ls-log" x="165" y="104" width="42" height="7" rx="3.5" transform="rotate(-16 186 107.5)"/>
          <rect class="ls-log" x="163" y="104" width="42" height="7" rx="3.5" transform="rotate(16 184 107.5)"/>
        </g>
      </svg>
      <div class="ls-smoke">
        <span v-for="(s, i) in smoke" :key="'k' + i" :style="{'--dx': s.dx + 'px', animationDelay: s.delay + 's'}"></span>
      </div>
      <div class="ls-sparks">
        <span v-for="(s, i) in sparks" :key="'p' + i"
              :style="{'--dx': s.dx + 'px', '--rise': s.rise + 'px', animationDuration: s.dur + 's', animationDelay: s.delay + 's'}"></span>
      </div>
    </div>
  </div>
</template>

<script setup>
import {onMounted, onUnmounted, reactive} from "vue";

// Khung giờ ban ngày [bắt đầu, kết thúc) — giống laca_login_day_hours mặc định
const props = defineProps({
  dayStart: {type: Number, default: 6},
  dayEnd: {type: Number, default: 18}
})
const emit = defineEmits(['phase'])

/* ---------- Vị trí mặt trời / mặt trăng + buổi (cùng công thức với laca_login_sky_state) ---------- */
function skyState(start, end) {
  const now = new Date()
  const hour = now.getHours() + now.getMinutes() / 60
  const isDay = hour >= start && hour < end
  const dayLen = end - start
  const progress = isDay ? (hour - start) / dayLen : ((hour - end + 24) % 24) / (24 - dayLen)
  let phase = isDay ? 'day' : 'night'
  if (Math.abs(hour - start) < 1) phase = 'dawn'
  else if (Math.abs(hour - end) < 1) phase = 'dusk'
  return {
    isDay,
    phase,
    x: +(6 + progress * 88).toFixed(2),
    y: +(76 - Math.sin(Math.PI * progress) * 69).toFixed(2)
  }
}

const sky = reactive(skyState(props.dayStart, props.dayEnd))

function updateSky() {
  Object.assign(sky, skyState(props.dayStart, props.dayEnd))
  emit('phase', sky.phase)
}

/* ---------- Núi, rừng: seed cố định để mỗi lần tải giống nhau ---------- */
function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const f1 = (n) => n.toFixed(1)

function buildLand() {
  const rnd = seeded(20261109)
  const randInt = (min, max) => Math.floor(rnd() * (max - min + 1)) + min

  // Một dải núi: tổng 3 sóng sin, $sharp trộn đỉnh nhọn (núi) và sóng tròn (đồi)
  function ridge(base, amp, sharp) {
    const fr1 = randInt(140, 260) / 100, fr2 = randInt(380, 620) / 100, fr3 = randInt(1100, 1600) / 100
    const p1 = randInt(0, 628) / 100, p2 = randInt(0, 628) / 100, p3 = randInt(0, 628) / 100
    const points = []
    for (let x = -40; x <= 1640; x += 16) {
      const t = x / 1600 * 2 * Math.PI
      const peak = (1 - Math.abs(Math.sin(t * fr1 / 2 + p1))) * 2 - 1
      const wave = Math.sin(t * fr1 + p1)
      const y = base - amp * ((peak * sharp + wave * (1 - sharp)) * 0.65 + Math.sin(t * fr2 + p2) * 0.25 + Math.sin(t * fr3 + p3) * 0.1)
      points.push([x, y])
    }
    let d = `M${f1(points[0][0])} 500 L${f1(points[0][0])} ${f1(points[0][1])}`
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i][0] + points[i + 1][0]) / 2
      const my = (points[i][1] + points[i + 1][1]) / 2
      d += ` Q${f1(points[i][0])} ${f1(points[i][1])} ${f1(mx)} ${f1(my)}`
    }
    const last = points[points.length - 1]
    d += ` L${f1(last[0])} ${f1(last[1])} L${f1(last[0])} 500 Z`
    return {points, d}
  }

  function ridgeY(points, x) {
    let i = Math.floor((x + 40) / 16)
    i = Math.max(0, Math.min(points.length - 2, i))
    const [x0, y0] = points[i]
    const [x1, y1] = points[i + 1]
    return y0 + (y1 - y0) * ((x - x0) / (x1 - x0))
  }

  // Cây thông nhiều tầng, mép tầng hơi rủ
  function pine(x, base, h, tiers = 3) {
    const trunk = h * 0.1
    const crown = h - trunk
    let d = `M${f1(x - h * 0.025)} ${f1(base)} h${f1(h * 0.05)} v${f1(-trunk - 2)} h${f1(-h * 0.05)} Z `
    for (let i = 0; i < tiers; i++) {
      const top = base - trunk - crown + i * crown * (0.62 / tiers) * 1.35
      const bottom = base - trunk - (tiers - 1 - i) * crown * 0.16
      const w = h * (0.16 + 0.1 * (i + 1) / tiers)
      const sag = (bottom - top) * 0.18
      d += `M${f1(x)} ${f1(top)} Q${f1(x + w * 0.35)} ${f1(bottom - sag)} ${f1(x + w)} ${f1(bottom)} ` +
          `Q${f1(x)} ${f1(bottom - sag * 0.6)} ${f1(x - w)} ${f1(bottom)} ` +
          `Q${f1(x - w * 0.35)} ${f1(bottom - sag)} ${f1(x)} ${f1(top)} Z `
    }
    return d
  }

  // Cây tán tròn điểm xuyết
  function roundTree(x, base, h) {
    const r = h * 0.3
    const cy = base - h + r
    let d = `M${f1(x - h * 0.03)} ${f1(base)} h${f1(h * 0.06)} v${f1(-(base - cy))} h${f1(-h * 0.06)} Z `
    for (const [dx, dy, k] of [[0, 0, 1], [-0.7, 0.45, 0.75], [0.7, 0.45, 0.75], [0, 0.6, 0.8]]) {
      const rr = r * k
      const cx = x + dx * r
      const cyy = cy + dy * r
      d += `M${f1(cx - rr)} ${f1(cyy)} a${f1(rr)} ${f1(rr)} 0 1 0 ${f1(rr * 2)} 0 a${f1(rr)} ${f1(rr)} 0 1 0 ${f1(-rr * 2)} 0 Z `
    }
    return d
  }

  // [độ cao nền, biên độ, độ nhọn] từ xa → gần
  const layers = [
    ridge(150, 125, 0.9),
    ridge(228, 88, 0.7),
    ridge(298, 56, 0.4),
    ridge(362, 36, 0.2),
    ridge(430, 26, 0.0)
  ]

  let forestFar = ''
  for (let x = -20; x < 1620; x += randInt(7, 13)) {
    forestFar += pine(x, ridgeY(layers[3].points, x) + 4, randInt(16, 30), 2)
  }

  let forestNear = ''
  for (let x = -20; x < 1620; x += randInt(16, 34)) {
    const base = ridgeY(layers[4].points, x) + 8
    forestNear += randInt(1, 100) <= 8
        ? roundTree(x, base, randInt(40, 70))
        : pine(x, base, randInt(55, 130), randInt(3, 4))
  }

  return {layers, forestFar: forestFar.trim(), forestNear: forestNear.trim()}
}

const land = buildLand()

/* ---------- Sao, mây, khói, tia lửa: ngẫu nhiên mỗi lần tải ---------- */
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min
const stars = Array.from({length: 80}, () => ({
  size: rand(10, 28) / 10, left: rand(0, 10000) / 100, top: rand(0, 6000) / 100,
  dur: rand(20, 50) / 10, delay: rand(0, 50) / 10
}))
const cloudShapes = ['ls-cloud-a', 'ls-cloud-b', 'ls-cloud-c']
const clouds = Array.from({length: 6}, () => {
  const dur = rand(90, 170)
  return {
    top: rand(5, 40), scale: rand(60, 140) / 100, dur, delay: -rand(0, dur),
    op: rand(65, 95) / 100, x: rand(0, 85), shape: cloudShapes[rand(0, 2)]
  }
})
const smoke = Array.from({length: 4}, (_, i) => ({dx: rand(-30, 30), delay: i * 1.3}))
const sparks = Array.from({length: 8}, () => ({
  dx: rand(-26, 26), rise: rand(50, 95), dur: rand(12, 24) / 10, delay: rand(0, 20) / 10
}))

let timer = null
onMounted(() => {
  emit('phase', sky.phase)
  timer = setInterval(updateSky, 60 * 1000)
})
onUnmounted(() => clearInterval(timer))
</script>

<style scoped lang="scss">
.login-scene {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: linear-gradient(180deg, var(--ls-sky-top) 0%, var(--ls-sky-mid) 55%, var(--ls-sky-bottom) 100%);
  transition: background 0.6s ease;
  z-index: 0;

  .alp-stars {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    opacity: var(--ls-stars);
  }

  .alp-star {
    position: absolute;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 0 4px 1px rgba(255, 255, 255, 0.8);
    animation: alpTwinkle var(--d, 3s) ease-in-out infinite;
    opacity: 0.15;
  }

  // Mặt trời / mặt trăng — toạ độ qua --orb-x, --orb-y
  .ls-orb {
    position: absolute;
    left: var(--orb-x, 80%);
    top: var(--orb-y, 15%);
    width: 72px;
    height: 72px;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    transition: left 60s linear, top 60s linear;
    z-index: 2;

    &.is-sun {
      background: radial-gradient(circle, #fffbe6 0%, #ffe27a 55%, #ffc93c 100%);
      box-shadow: 0 0 40px 12px rgba(255, 220, 110, 0.55), 0 0 120px 50px rgba(255, 236, 160, 0.35);
      animation: alpSunGlow 6s ease-in-out infinite;
    }

    &.is-moon {
      width: 56px;
      height: 56px;
      background: radial-gradient(circle at 40% 38%, #fff 0%, #eef2ff 55%, #c7d2fe 100%);
      box-shadow: 0 0 24px 6px rgba(224, 231, 255, 0.45), 0 0 80px 30px rgba(165, 180, 252, 0.2);
    }
  }

  .alp-clouds {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
  }

  .alp-cloud {
    position: absolute;
    left: 0;
    width: 190px;
    height: 60px;
    overflow: visible;
    fill: var(--ls-cloud);
    opacity: calc(var(--o, 0.9) * var(--ls-cloud-alpha, 1));
    filter: blur(0.6px);
    transform: translateX(var(--x, 0)) scale(var(--s, 1));
    transform-origin: left center;
    animation-name: alpCloudDrift;
    animation-timing-function: linear;
    animation-iteration-count: infinite;
  }

  .ls-mist-stop {
    stop-color: var(--ls-mist);
  }

  .ls-defs {
    position: absolute;
    width: 0;
    height: 0;
    overflow: hidden;
  }

  // 5 lớp núi đồi: xa nhạt → gần đậm
  .ls-land {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 100%;
    height: 58vh;
    min-height: 260px;
    z-index: 4;

    .ls-mist {
      opacity: 0.55;
    }

    .ls-forest-far {
      fill: color-mix(in srgb, var(--ls-near) 85%, var(--ls-far));
    }

    .ls-forest-near {
      fill: var(--ls-forest);
    }

    @for $i from 0 through 4 {
      .ls-ridge-#{$i} {
        fill: color-mix(in srgb, var(--ls-near) #{$i * 25%}, var(--ls-far));
      }
    }
  }

  .ls-camp {
    position: absolute;
    left: clamp(8px, 5vw, 96px);
    bottom: 2vh;
    width: clamp(170px, 17vw, 260px);
    aspect-ratio: 2 / 1;
    z-index: 5;
    pointer-events: none;
  }

  .ls-camp-art {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;

    .ls-grass { fill: color-mix(in srgb, var(--ls-forest) 70%, var(--ls-near)); }
    .ls-rope { stroke: color-mix(in srgb, var(--ls-tent-shade) 60%, #000); stroke-width: 1; }
    .ls-pole { stroke: var(--ls-log); stroke-width: 2.5; stroke-linecap: round; }
    .ls-tent-body { fill: var(--ls-tent); }
    .ls-tent-shade { fill: var(--ls-tent-shade); }
    .ls-tent-door { fill: var(--ls-tent-door); }
    .ls-tent-flap { fill: var(--ls-tent-shade); }
    .ls-stone { fill: var(--ls-stone); }
    .ls-log { fill: var(--ls-log); }

    .ls-flame {
      transform-box: fill-box;
      transform-origin: 50% 100%;
      animation: lsFlicker 0.6s ease-in-out infinite alternate;
    }

    .ls-flame-1 { fill: #ff7a1a; }
    .ls-flame-2 { fill: #ffb22e; animation-duration: 0.45s; animation-delay: -0.2s; }
    .ls-flame-3 { fill: #fff1b0; animation-duration: 0.35s; animation-delay: -0.1s; }
  }

  .ls-fire-glow {
    position: absolute;
    left: 77%;
    bottom: -18%;
    width: 130%;
    aspect-ratio: 1;
    transform: translateX(-50%);
    border-radius: 50%;
    background: radial-gradient(circle, rgba(255, 150, 60, var(--ls-fire-glow)) 0%, rgba(255, 120, 40, 0) 60%);
    animation: lsGlow 2.4s ease-in-out infinite;
  }

  .ls-sparks span {
    position: absolute;
    left: 77%;
    bottom: 22%;
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: #ffd27a;
    box-shadow: 0 0 6px 2px rgba(255, 170, 60, 0.8);
    opacity: 0;
    animation: lsSpark 1.8s ease-out infinite;
  }

  .ls-smoke span {
    position: absolute;
    left: calc(77% - 10px);
    bottom: 46%;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--ls-smoke);
    filter: blur(5px);
    opacity: 0;
    animation: lsSmoke 5.2s ease-out infinite;
  }
}

@keyframes alpTwinkle {
  0%, 100% { opacity: 0.2; transform: scale(0.8); }
  50% { opacity: 0.8; transform: scale(1.2); }
}

@keyframes alpCloudDrift {
  from { transform: translateX(-260px) scale(var(--s, 1)); }
  to { transform: translateX(calc(100vw + 60px)) scale(var(--s, 1)); }
}

@keyframes alpSunGlow {
  0%, 100% { transform: translate(-50%, -50%) scale(1); }
  50% { transform: translate(-50%, -50%) scale(1.06); }
}

@keyframes lsFlicker {
  0% { transform: scale(1, 1) skewX(0deg); }
  35% { transform: scale(0.94, 1.08) skewX(3deg); }
  70% { transform: scale(1.04, 0.93) skewX(-2deg); }
  100% { transform: scale(0.97, 1.05) skewX(1deg); }
}

@keyframes lsGlow {
  0%, 100% { opacity: 1; transform: translateX(-50%) scale(1); }
  50% { opacity: 0.8; transform: translateX(-50%) scale(0.94); }
}

@keyframes lsSpark {
  0% { opacity: 0; transform: translate(0, 0); }
  10% { opacity: 1; }
  100% { opacity: 0; transform: translate(var(--dx, 0), calc(var(--rise, 70px) * -1)); }
}

@keyframes lsSmoke {
  0% { opacity: 0; transform: translate(0, 0) scale(0.5); }
  15% { opacity: 0.55; }
  100% { opacity: 0; transform: translate(var(--dx, 0), -120px) scale(2.6); }
}

@media (prefers-reduced-motion: reduce) {
  .alp-cloud,
  .ls-orb,
  .alp-star,
  .ls-flame,
  .ls-fire-glow {
    animation: none !important;
  }

  .ls-sparks,
  .ls-smoke {
    display: none;
  }

  .ls-orb {
    transition: none;
  }
}
</style>
