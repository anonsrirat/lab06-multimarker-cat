// ===========================================================================
// พื้นผิวสำเร็จรูป: สร้างจาก canvas 2D จึงไม่ต้องโหลดไฟล์ภาพเพิ่ม
// ===========================================================================
let softPuffTexture = null;
let glowTexture = null;

function makeGradientTexture(stops) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const half = size / 2;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  stops.forEach(([offset, alpha]) => gradient.addColorStop(offset, `rgba(255, 255, 255, ${alpha})`));
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// พัฟควัน: ทึบกลาง ค่อยๆ จางที่ขอบ
function getSoftPuffTexture() {
  if (!softPuffTexture) {
    softPuffTexture = makeGradientTexture([[0, 0.95], [0.45, 0.4], [0.78, 0.1], [1, 0]]);
  }
  return softPuffTexture;
}

// วงแสง: จางเร็วกว่า เหมาะกับ halo ประกาย และคอนเฟตตี
function getGlowTexture() {
  if (!glowTexture) {
    glowTexture = makeGradientTexture([[0, 0.9], [0.3, 0.45], [0.62, 0.12], [1, 0]]);
  }
  return glowTexture;
}

// ===========================================================================
// green-smoke: ควันเขียวแบบพาร์ติเคิลที่ลอยขึ้นจากตัวแมวแล้วจางหาย
// เปิด/ปิดด้วย property active ซึ่ง render() สั่งตามการ์ดที่เห็นอยู่
// วางซ้อนกันสองตัว (ชั้นบางเร็ว + ชั้นหนาช้า) ให้ควันดูมีมวล
// ===========================================================================
AFRAME.registerComponent('green-smoke', {
  schema: {
    active: { type: 'boolean', default: false },
    count: { type: 'int', default: 22 },        // จำนวนพัฟควันที่วนซ้ำ
    color: { type: 'string', default: '#5fe38a' },
    rise: { type: 'number', default: 0.5 },     // ระยะที่ลอยขึ้น (หน่วยของการ์ด)
    spread: { type: 'number', default: 0.12 },  // รัศมีวงที่ปล่อยควันรอบตัวแมว
    size: { type: 'number', default: 0.18 },    // ขนาดพัฟเริ่มต้น
    grow: { type: 'number', default: 1.7 },     // ขยายตัวระหว่างลอยขึ้น
    opacity: { type: 'number', default: 0.42 },
    speed: { type: 'number', default: 0.5 },    // รอบชีวิตต่อวินาที
    swirl: { type: 'number', default: 0.05 },   // แกว่งซ้ายขวาให้ดูเป็นควัน
    hue: { type: 'number', default: 0.06 }      // สุ่มเฉดสีเล็กน้อยให้ควันไม่แบน
  },

  init() {
    const data = this.data;
    this.level = 0;   // ความเข้มรวมของควัน 0 = โปร่งใสสนิท
    this.clock = 0;

    this.group = new THREE.Group();
    this.group.visible = false;
    this.el.object3D.add(this.group);

    const texture = getSoftPuffTexture();
    const baseColor = new THREE.Color(data.color);
    this.particles = [];

    for (let i = 0; i < data.count; i++) {
      // sprite หันหน้าเข้าหากล้องเสมอ แยก material ต่อพัฟเพื่อให้จางหายคนละจังหวะ
      const color = baseColor.clone().offsetHSL((Math.random() - 0.5) * data.hue, 0, (Math.random() - 0.5) * 0.08);
      const material = new THREE.SpriteMaterial({
        map: texture,
        color: color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        // ไม่ทดสอบความลึก ควันจึงลอยทับตัวแมวได้ ไม่ถูกโมเดลบังจนดูเหมือนหมอกอยู่ข้างหลัง
        depthTest: false,
        rotation: Math.random() * Math.PI * 2
      });
      const mesh = new THREE.Sprite(material);
      mesh.renderOrder = 5;   // วาดหลังโมเดลหลักและวงแหวน
      this.group.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      this.particles.push({
        mesh: mesh,
        material: material,
        angle: angle,
        // กระจายจุดกำเนิดแบบสุ่มในวงกลม เพื่อไม่ให้ควันขึ้นเป็นเส้นตรงเส้นเดียว
        radius: data.spread * Math.sqrt(Math.random()) + 0.02,
        phase: Math.random(),            // คนละช่วงชีวิต ควันจึงต่อเนื่องไม่พร้อมกัน
        scale: 0.75 + Math.random() * 0.5,
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 1.4  // หมุนช้าๆ ช่วยให้ดูไม่ซ้ำกัน
      });
    }
  },

  update() {
    // เปลี่ยนสีได้ระหว่างรัน โดยไม่ต้องสร้างพาร์ติเคิลใหม่
    if (!this.particles) return;
    const color = new THREE.Color(this.data.color);
    this.particles.forEach((particle) => particle.material.color.copy(color));
  },

  tick(now, deltaTime) {
    if (!this.particles) return;

    const data = this.data;
    const dt = Math.min(deltaTime, 100) / 1000;
    const target = data.active ? 1 : 0;

    // ค่อย ๆ เพิ่ม/ลดความเข้มรวม ควันจึงไม่โผล่หรือหายวับในเฟรมเดียว
    this.level += (target - this.level) * Math.min(1, dt * 6);
    if (Math.abs(target - this.level) < 0.01) this.level = target;
    this.group.visible = this.level > 0.01;
    if (!this.group.visible) return;

    this.clock += dt;

    this.particles.forEach((particle) => {
      // t = อายุของพัฟ 0 → 1 แล้ววนกลับไปเริ่มใหม่
      const t = (this.clock * data.speed + particle.phase) % 1;
      const wobble = Math.sin(t * 6.283 + particle.angle * 3) * data.swirl;
      const spreadRadius = particle.radius * (1 + t * 0.9);

      particle.mesh.position.set(
        Math.cos(particle.angle) * spreadRadius + wobble,
        t * data.rise,
        Math.sin(particle.angle) * spreadRadius
      );

      // sprite ขยายได้สองแกน (แกน z ไม่มีผล) จึงกำหนดความกว้าง-สูงเท่ากัน
      const currentSize = data.size * (1 + data.grow * t) * particle.scale;
      particle.mesh.scale.set(currentSize, currentSize, 1);
      particle.material.rotation = particle.rotation + t * particle.spin;

      // จางเข้าเร็วตอนเกิด แล้วค่อยๆ จางตอนลอยสูง (t = 0 → 1) ให้พัฟบนยังมองเห็นได้นาน
      particle.material.opacity = data.opacity * this.level * Math.min(1, t * 5) * Math.pow(1 - t, 0.55);
    });
  }
});

// ===========================================================================
// halo-glow: วงแสงนุ่มด้านหลังวัตถุ เต้นเป็นจังหวะเหมือนแสงเรือง
// ===========================================================================
AFRAME.registerComponent('halo-glow', {
  schema: {
    active: { type: 'boolean', default: false },
    color: { type: 'string', default: '#ffd04e' },
    radius: { type: 'number', default: 0.5 },
    opacity: { type: 'number', default: 0.5 },
    speed: { type: 'number', default: 1.1 }
  },

  init() {
    this.level = 0;
    this.material = new THREE.MeshBasicMaterial({
      map: getGlowTexture(),
      color: new THREE.Color(this.data.color),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    // ไม่หมุนระนาบ เพราะการ์ด AR อยู่ในระนาบ XY — halo จึงเป็นแสงเรืองด้านหลังวัตถุที่หันเข้าหากล้อง
    this.mesh.visible = false;
    this.el.object3D.add(this.mesh);
  },

  update() {
    if (this.material) this.material.color.set(this.data.color);
  },

  tick(now, deltaTime) {
    if (!this.mesh) return;
    const dt = Math.min(deltaTime, 100) / 1000;
    const target = this.data.active ? 1 : 0;
    this.level += (target - this.level) * Math.min(1, dt * 5);

    const pulse = 0.9 + 0.1 * Math.sin((now / 1000) * this.data.speed * 3);
    this.mesh.visible = this.level > 0.02;
    if (!this.mesh.visible) return;

    this.mesh.scale.setScalar(this.data.radius * 2 * pulse);
    this.material.opacity = this.data.opacity * this.level * pulse;
  }
});

// ===========================================================================
// orbit-ticks: ขีดบอกองศารอบวงแหวน หมุนช้าๆ ให้กรอบดูมีชีวิต
// ===========================================================================
AFRAME.registerComponent('orbit-ticks', {
  schema: {
    count: { type: 'int', default: 16 },
    radius: { type: 'number', default: 0.5 },
    size: { type: 'number', default: 0.03 },
    color: { type: 'string', default: '#ffd04e' },
    speed: { type: 'number', default: 0.4 },   // เรเดียนต่อวินาที
    opacity: { type: 'number', default: 0.85 }
  },

  init() {
    this.group = new THREE.Group();
    this.el.object3D.add(this.group);

    this.ticks = [];
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < this.data.count; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.data.color),
        transparent: true,
        opacity: this.data.opacity
      });
      const angle = (i / this.data.count) * Math.PI * 2;
      const tick = new THREE.Mesh(geometry, material);
      tick.position.set(Math.cos(angle) * this.data.radius, Math.sin(angle) * this.data.radius, 0.02);
      tick.rotation.z = angle - Math.PI / 2;   // ให้ขีดชี้เข้าหาศูนย์กลาง
      tick.scale.set(this.data.size * 0.32, this.data.size, this.data.size * 0.32);
      this.group.add(tick);
      this.ticks.push(tick);
    }
  },

  update() {
    if (!this.ticks) return;
    const color = new THREE.Color(this.data.color);
    this.ticks.forEach((tick) => tick.material.color.copy(color));
  },

  tick(now, deltaTime) {
    if (!this.group) return;
    this.group.rotation.z += (Math.min(deltaTime, 100) / 1000) * this.data.speed;
  }
});

// ===========================================================================
// sparkle-field: ประกายวิบวับโคจรรอบวัตถุ ใช้ยืนยันว่าเห็นการ์ดใบนั้นแล้ว
// ===========================================================================
AFRAME.registerComponent('sparkle-field', {
  schema: {
    active: { type: 'boolean', default: true },
    color: { type: 'string', default: '#ffd98a' },
    count: { type: 'int', default: 16 },
    radius: { type: 'number', default: 0.2 },
    height: { type: 'number', default: 0.18 },
    size: { type: 'number', default: 0.045 },
    speed: { type: 'number', default: 0.45 },
    opacity: { type: 'number', default: 0.85 }
  },

  init() {
    this.level = 0;
    this.clock = 0;
    this.group = new THREE.Group();
    this.el.object3D.add(this.group);

    const texture = getGlowTexture();
    this.particles = [];

    for (let i = 0; i < this.data.count; i++) {
      const material = new THREE.SpriteMaterial({
        map: texture,
        color: new THREE.Color(this.data.color),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending
      });
      const sprite = new THREE.Sprite(material);
      sprite.renderOrder = 4;
      this.group.add(sprite);

      this.particles.push({
        sprite: sprite,
        material: material,
        angle: Math.random() * Math.PI * 2,
        radius: this.data.radius * (0.55 + Math.random() * 0.45),
        phase: Math.random(),
        spin: (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.7),
        scale: 0.6 + Math.random() * 0.8
      });
    }
  },

  update() {
    if (!this.particles) return;
    const color = new THREE.Color(this.data.color);
    this.particles.forEach((particle) => particle.material.color.copy(color));
  },

  tick(now, deltaTime) {
    if (!this.particles) return;
    const data = this.data;
    const dt = Math.min(deltaTime, 100) / 1000;
    const target = data.active ? 1 : 0;

    this.level += (target - this.level) * Math.min(1, dt * 5);
    this.group.visible = this.level > 0.02;
    if (!this.group.visible) return;

    this.clock += dt * data.speed;

    this.particles.forEach((particle) => {
      const t = (this.clock + particle.phase) % 1;
      const angle = particle.angle + this.clock * particle.spin;
      const twinkle = 0.3 + 0.7 * Math.pow(Math.sin(t * Math.PI), 1.4);

      particle.sprite.position.set(
        Math.cos(angle) * particle.radius,
        Math.sin(t * Math.PI) * data.height,
        Math.sin(angle) * particle.radius
      );
      particle.material.opacity = data.opacity * this.level * twinkle;
      particle.material.rotation += dt * 1.6;

      const currentSize = data.size * particle.scale * (0.55 + 0.45 * twinkle);
      particle.sprite.scale.set(currentSize, currentSize, 1);
    });
  }
});

// ===========================================================================
// combo-burst: คอนเฟตตียิงครั้งเดียวตอนส่องครบ (เรียก fire() เองได้ด้วย)
// ===========================================================================
AFRAME.registerComponent('combo-burst', {
  schema: {
    active: { type: 'boolean', default: false },
    count: { type: 'int', default: 44 },
    colors: { type: 'string', default: '#ffd04e,#5fe38a,#6fe6ff,#ffffff' },
    speed: { type: 'number', default: 1.15 },
    life: { type: 'number', default: 1.3 },
    size: { type: 'number', default: 0.075 },
    gravity: { type: 'number', default: 1.5 }
  },

  init() {
    this.group = new THREE.Group();
    this.el.object3D.add(this.group);

    const texture = getGlowTexture();
    this.palette = this.data.colors.split(',').map((color) => new THREE.Color(color.trim()));
    this.particles = [];
    this.poolIndex = 0;

    for (let i = 0; i < this.data.count; i++) {
      const material = new THREE.SpriteMaterial({
        map: texture,
        color: this.palette[i % this.palette.length].clone(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending
      });
      const sprite = new THREE.Sprite(material);
      sprite.renderOrder = 6;
      sprite.visible = false;
      this.group.add(sprite);

      this.particles.push({
        sprite: sprite,
        material: material,
        velocity: new THREE.Vector3(),
        life: 0,
        maxLife: 1
      });
    }
  },

  update() {
    if (this.data.active) this.fire(this.data.count);
  },

  // ยิงคอนเฟตตีออกจากจุดที่วาง entity นี้ไว้
  fire(count) {
    if (!this.particles) return;
    const amount = Math.min(count || this.data.count, this.particles.length);

    for (let i = 0; i < amount; i++) {
      const particle = this.particles[this.poolIndex % this.particles.length];
      this.poolIndex += 1;

      const theta = Math.random() * Math.PI * 2;
      const spread = 0.35 + Math.random() * 0.65;
      const speed = this.data.speed * (0.55 + Math.random() * 0.9);

      particle.sprite.visible = true;
      particle.sprite.position.set(0, 0, 0);
      particle.velocity.set(
        Math.cos(theta) * spread * speed,
        (0.55 + Math.random() * 0.75) * speed,
        Math.sin(theta) * spread * speed
      );
      particle.life = 0;
      particle.maxLife = this.data.life * (0.7 + Math.random() * 0.7);
      particle.material.color.copy(this.palette[Math.floor(Math.random() * this.palette.length)]);
      particle.material.opacity = 0.95;
      particle.sprite.scale.setScalar(this.data.size);
    }
  },

  tick(now, deltaTime) {
    if (!this.particles) return;
    const dt = Math.min(deltaTime, 100) / 1000;
    let alive = 0;

    this.particles.forEach((particle) => {
      if (!particle.sprite.visible) return;

      particle.life += dt;
      if (particle.life >= particle.maxLife) {
        particle.sprite.visible = false;
        particle.material.opacity = 0;
        return;
      }

      alive += 1;
      particle.velocity.y -= this.data.gravity * dt;
      particle.sprite.position.addScaledVector(particle.velocity, dt);
      particle.material.rotation += dt * 2.4;

      const remaining = 1 - particle.life / particle.maxLife;
      particle.material.opacity = 0.95 * remaining * remaining;
      particle.sprite.scale.setScalar(this.data.size * (0.55 + 0.9 * remaining));
    });

    this.group.visible = alive > 0;
  }
});

// ===========================================================================
// อ้างอิงองค์ประกอบในฉาก
// ===========================================================================
const scene = document.querySelector('a-scene');
const catTarget = document.querySelector('#cat-target');
const itemTarget = document.querySelector('#item-target');
const binTarget = document.querySelector('#bin-target');
const catMotion = document.querySelector('#cat-motion');
const catModel = document.querySelector('#cat-model-entity');
const catHalo = document.querySelector('#cat-halo');
const catSmoke = document.querySelector('#cat-smoke');
const catSmokeHeavy = document.querySelector('#cat-smoke-heavy');
const comboBurstEl = document.querySelector('#combo-burst');
const powerRing = document.querySelector('#power-ring');
const powerRing2 = document.querySelector('#power-ring-2');
const ringTicks = document.querySelector('#ring-ticks');
const itemGem = document.querySelector('#item-gem');
const catStatus = document.querySelector('#cat-status');
const itemStatus = document.querySelector('#item-status');
const binStatus = document.querySelector('#bin-status');
const chipCat = document.querySelector('#chip-cat');
const chipItem = document.querySelector('#chip-item');
const chipBin = document.querySelector('#chip-bin');
const message = document.querySelector('#message');

const demoMode = new URLSearchParams(location.search).has('demo');
// เก็บสถานะการ์ดแยกกัน ทำให้ส่องใบไหนก่อนก็ได้
const state = { catSeen: false, itemSeen: false, binSeen: false };
let powered = false;
let smoking = false;
let combo = false;

function shouldPowerCat() {
  // แมวได้พลังก็ต่อเมื่อเห็นการ์ดแมวและการ์ดไอเท็มพร้อมกัน ถ้าหายไปหนึ่งใบต้องกลับเป็น false
  if (state.catSeen == true && state.itemSeen == true) {
    return true;
  } else {
    return false;
  }
}

function shouldSmokeCat() {
  // ควันเกิดที่ตัวแมว จึงต้องเห็นการ์ดแมว (ให้มีตัวแมวอยู่บนจอ) และการ์ดถังขยะพร้อมกัน
  return state.catSeen && state.binSeen;
}

// ---------- เอฟเฟกต์แต่ละชุด เปิด/ปิดตามค่าที่คำนวณได้ ----------
function applyPowerEffect(on) {
  powerRing.setAttribute('visible', on);
  powerRing2.setAttribute('visible', on);
  ringTicks.setAttribute('visible', on);

  if (on) {
    catMotion.setAttribute('animation__power', {
      property: 'position', from: '0 0 0', to: '0 0.12 0',
      dur: 420, dir: 'alternate', loop: true, easing: 'easeInOutSine'
    });
    catModel.setAttribute('animation__breathe', {
      property: 'scale', from: '0.5 0.5 0.5', to: '0.55 0.55 0.55',
      dur: 900, dir: 'alternate', loop: true, easing: 'easeInOutSine'
    });
    itemGem.setAttribute('animation__pop', {
      property: 'scale', from: '1 1 1', to: '1.32 1.32 1.32',
      dur: 520, dir: 'alternate', loop: true, easing: 'easeInOutSine'
    });
  } else {
    catMotion.removeAttribute('animation__power');
    catMotion.setAttribute('position', '0 0 0');
    catModel.removeAttribute('animation__breathe');
    catModel.setAttribute('scale', '0.5 0.5 0.5');
    itemGem.removeAttribute('animation__pop');
    itemGem.setAttribute('scale', '1 1 1');
  }
}

function applySmokeEffect(on) {
  catSmoke.setAttribute('green-smoke', 'active', on);
  catSmokeHeavy.setAttribute('green-smoke', 'active', on);
}

function render() {
  // หน้าเดโม (?demo) ใช้เงื่อนไขที่เตรียมไว้ URL ปกติเรียกฟังก์ชันเงื่อนไขด้านบน
  const nextPowered = demoMode ? state.catSeen && state.itemSeen : shouldPowerCat();
  const nextSmoking = demoMode ? state.catSeen && state.binSeen : shouldSmokeCat();
  const nextCombo = nextPowered && nextSmoking;

  catStatus.textContent = state.catSeen ? 'พบแล้ว' : 'ยังไม่พบ';
  itemStatus.textContent = state.itemSeen ? 'พบแล้ว' : 'ยังไม่พบ';
  binStatus.textContent = state.binSeen ? 'พบแล้ว' : 'ยังไม่พบ';
  chipCat.classList.toggle('on', state.catSeen);
  chipItem.classList.toggle('on', state.itemSeen);
  chipBin.classList.toggle('on', state.binSeen);

  if (nextPowered !== powered) {
    powered = nextPowered;
    applyPowerEffect(powered);
  }

  // ควันมีอนิเมชันของตัวเอง (ค่อย ๆ จางเข้าออก) จึงสั่งแค่ตอนสถานะเปลี่ยน
  if (nextSmoking !== smoking) {
    smoking = nextSmoking;
    applySmokeEffect(smoking);
  }

  // วงแสงใต้ตัวแมว: เขียวเมื่อมีควัน ทองเมื่อได้พลัง
  catHalo.setAttribute('halo-glow', {
    active: powered || smoking,
    color: smoking ? '#5fe38a' : '#ffd04e'
  });

  // คอนเฟตตียิงครั้งเดียวตอนเพิ่งครบสามใบ
  if (nextCombo !== combo) {
    combo = nextCombo;
    comboBurstEl.setAttribute('combo-burst', 'active', combo);
  }

  message.classList.toggle('powered', powered && !combo);
  message.classList.toggle('smoking', smoking && !combo);
  message.classList.toggle('combo', combo);

  if (combo) {
    message.textContent = 'คอมโบครบชุด! พลังทอง + ควันเขียว ✦';
  } else if (powered) {
    message.textContent = 'แมวได้พลังแล้ว! ✦';
  } else if (smoking) {
    message.textContent = 'ควันเขียวพวยพุ่งจากตัวแมว';
  } else if (state.catSeen) {
    message.textContent = 'แมวรอไอเท็มหรือถังขยะ · ขยับการ์ดใบที่สองเข้ากล้อง';
  } else if (state.itemSeen && state.binSeen) {
    message.textContent = 'ได้ไอเท็มกับถังขยะแล้ว · ส่องการ์ดแมวเพื่อดูเอฟเฟกต์';
  } else if (state.itemSeen) {
    message.textContent = 'พบไอเท็ม · ขยับการ์ดแมวเข้ากล้อง';
  } else if (state.binSeen) {
    message.textContent = 'พบถังขยะ · ขยับการ์ดแมวเข้ากล้องเพื่อเรียกควัน';
  } else {
    message.textContent = 'ส่องการ์ดแมว การ์ดไอเท็ม หรือการ์ดถังขยะ';
  }
}

// key ระบุว่าจะอัปเดต catSeen / itemSeen / binSeen ตามการ์ดที่ส่งเข้ามา
function watchTarget(target, key) {
  // พบการ์ดใบนี้ ให้ตั้งสถานะเป็น true แล้วตรวจเงื่อนไขทั้งหมดอีกครั้ง
  target.addEventListener('targetFound', () => {
    state[key] = true;
    render();
  });
  // ติดตามการ์ดใบนี้ไม่ได้แล้ว ให้ตั้งสถานะเป็น false แล้วอัปเดตหน้าจอและเอฟเฟกต์
  target.addEventListener('targetLost', () => {
    state[key] = false;
    render();
  });
}

// ---------- แตะจอให้แมวหมุนตัว พร้อมประกายทองเล็กๆ ----------
let lastTap = 0;

function playWithCat() {
  const now = performance.now();
  if (now - lastTap < 600) return;   // กันการยิงรัวจากการแตะหลายจุดพร้อมกัน
  lastTap = now;

  catModel.removeAttribute('animation__spin');
  catModel.setAttribute('animation__spin', {
    property: 'rotation', from: '0 0 0', to: '0 360 0',
    dur: 900, easing: 'easeInOutQuad'
  });
  catModel.removeAttribute('animation__hop');
  catModel.setAttribute('animation__hop', {
    property: 'position', from: '0 -0.3 0', to: '0 -0.16 0',
    dur: 200, dir: 'alternate', loop: 2, easing: 'easeOutQuad'
  });

  const burst = comboBurstEl.components['combo-burst'];
  if (burst) burst.fire(14);
}

// หมุนครบรอบแล้วรีเซ็ตมุมกลับ เพื่อให้แตะครั้งต่อไปหมุนได้อีก
catModel.addEventListener('animationcomplete__spin', () => {
  catModel.setAttribute('rotation', '0 0 0');
});

window.addEventListener('pointerdown', (event) => {
  const target = event.target;
  if (target && target.closest && target.closest('.hud, .hint')) return;
  playWithCat();
});

watchTarget(catTarget, 'catSeen');
watchTarget(itemTarget, 'itemSeen');
watchTarget(binTarget, 'binSeen');
scene.addEventListener('arReady', render);
scene.addEventListener('arError', () => {
  message.textContent = 'เปิด AR ไม่ได้ · ตรวจสิทธิ์กล้องและพาธไฟล์ .mind';
});
if (!window.isSecureContext) {
  message.textContent = 'เปิดผ่านลิงก์ HTTPS ของ GitHub Pages เพื่อใช้กล้อง';
}
