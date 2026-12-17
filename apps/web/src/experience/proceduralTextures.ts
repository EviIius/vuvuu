import * as THREE from 'three';

/**
 * Generates handcrafted procedural textures on offscreen canvases for the
 * Warm Winter Daylight snow globe collectible. Zero network downloads.
 */

/** Varnished satin walnut grain (#563222 midtone with honey highlights & rich brown pores). */
export function createWoodGrainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const baseGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    baseGrad.addColorStop(0, '#6B422D');
    baseGrad.addColorStop(0.45, '#583422');
    baseGrad.addColorStop(0.82, '#4A2A1B');
    baseGrad.addColorStop(1, '#3B2014');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle organic wood grain following the turned circumference
    for (let y = 0; y < canvas.height; y += 1) {
      const wave =
        Math.sin(y * 0.055) * 10 +
        Math.cos(y * 0.022) * 16 +
        Math.sin(y * 0.17) * 3;
      const shade = Math.sin((y + wave) * 0.12);
      const r = Math.round(92 + shade * 19);
      const g = Math.round(56 + shade * 13);
      const b = Math.round(37 + shade * 9);
      ctx.fillStyle = `rgba(${r},${g},${b},0.55)`;
      ctx.fillRect(0, y, canvas.width, 1);
    }

    // Fine cathedral pores & warm honey streaks
    for (let i = 0; i < 620; i += 1) {
      const x = (i * 131) % canvas.width;
      const y = (i * 59) % canvas.height;
      const len = 26 + (i % 74);
      ctx.fillStyle =
        i % 3 === 0
          ? 'rgba(38, 20, 12, 0.28)'
          : i % 3 === 1
            ? 'rgba(154, 108, 72, 0.16)'
            : 'rgba(46, 25, 15, 0.18)';
      ctx.fillRect(x, y, len, 1.25);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Brushed antique brass year plate with fine rolled perimeter, two small side pins, and dark engraved numerals. */
export function createBrassPlaqueTexture(year: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Luminous satin antique brass gradient legible down to 320×568
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#E6CA90');
    grad.addColorStop(0.3, '#D1AC6B');
    grad.addColorStop(0.7, '#B58E4E');
    grad.addColorStop(1, '#98743A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Fine horizontal micro-brushed satin texture
    for (let y = 0; y < canvas.height; y += 1) {
      const alpha = y % 3 === 0 ? 0.065 : 0.036;
      ctx.fillStyle =
        y % 2 === 0 ? `rgba(255,248,228,${alpha})` : `rgba(48,30,10,${alpha * 0.8})`;
      ctx.fillRect(0, y, canvas.width, 1);
    }

    // Soft upper edge daylight glint
    const topGlint = ctx.createLinearGradient(0, 0, 0, 24);
    topGlint.addColorStop(0, 'rgba(255, 251, 236, 0.54)');
    topGlint.addColorStop(1, 'rgba(255, 251, 236, 0)');
    ctx.fillStyle = topGlint;
    ctx.fillRect(0, 0, canvas.width, 24);

    // Fine rolled perimeter & shallow inset bezel
    ctx.strokeStyle = 'rgba(255, 248, 224, 0.56)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    ctx.strokeStyle = 'rgba(42, 24, 10, 0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    ctx.strokeStyle = 'rgba(250, 232, 190, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);

    // Two subtle centered brass mounting pins on left & right (Section 12.2)
    const pins: Array<[number, number]> = [
      [42, canvas.height / 2],
      [canvas.width - 42, canvas.height / 2],
    ];
    for (const [px, py] of pins) {
      ctx.beginPath();
      ctx.arc(px, py, 6.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(42, 24, 9, 0.56)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px - 1.2, py - 1.2, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 246, 218, 0.72)';
      ctx.fill();
    }

    // Crisp recessed serif numerals with bright lower bevel lip for effortless legibility down to 320px
    ctx.font = '600 94px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 248, 224, 0.62)';
    ctx.fillText(String(year), canvas.width / 2, canvas.height / 2 + 6);
    ctx.fillStyle = '#190D04';
    ctx.fillText(String(year), canvas.width / 2, canvas.height / 2 + 3);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Warm chestnut painted wood grain texture for chalet timber beams, roof & sled. */
export function createChaletTimberTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6A442C';
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = 'rgba(34, 18, 10, 0.34)';
      ctx.fillRect(0, y, 256, 2);
      ctx.fillStyle = 'rgba(154, 108, 74, 0.18)';
      ctx.fillRect(0, y + 2, 256, 1.5);
    }

    for (let i = 0; i < 320; i += 1) {
      const x = (i * 89) % 256;
      const y = (i * 43) % 256;
      const len = 18 + (i % 48);
      ctx.fillStyle =
        i % 2 === 0 ? 'rgba(42, 24, 14, 0.22)' : 'rgba(150, 104, 70, 0.16)';
      ctx.fillRect(x, y, len, 1.4);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Muted warm cream hand-troweled plaster texture for chalet exterior walls. */
export function createStuccoPlasterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#EFE6D5';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 820; i += 1) {
      const x = (i * 73) % 256;
      const y = (i * 41) % 256;
      const r = 2 + (i % 7);
      ctx.fillStyle =
        i % 2 === 0 ? 'rgba(255, 252, 244, 0.22)' : 'rgba(164, 142, 114, 0.1)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Warm alpine fieldstone masonry texture for plinth & chimney. */
export function createStoneMasonryTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6B6258';
    ctx.fillRect(0, 0, 256, 256);

    const tones = ['#92877B', '#847A6F', '#9D9285', '#786F64', '#8B8073'];
    let idx = 0;
    for (let row = 0; row < 8; row += 1) {
      const y = row * 32;
      const offset = (row % 2) * 20;
      for (let x = -20; x < 260; x += 44) {
        const w = 38 + ((idx * 7) % 10);
        const h = 26;
        ctx.fillStyle = tones[idx % tones.length]!;
        ctx.beginPath();
        ctx.roundRect(x + offset, y + 3, w, h, 5);
        ctx.fill();
        idx += 1;
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Warm striped kitchen curtain texture seen behind the ~60° narrow side window. */
export function createStripedCurtainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Warm sunlit kitchen window glow base
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#FFE4AA');
    grad.addColorStop(1, '#F6B862');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    // Subtle draped striped curtain on top and left side
    for (let x = 0; x < 54; x += 8) {
      ctx.fillStyle =
        (x / 8) % 2 === 0
          ? 'rgba(250, 240, 224, 0.72)'
          : 'rgba(130, 47, 55, 0.42)';
      ctx.fillRect(x, 0, 6, 128);
    }
    ctx.fillStyle = 'rgba(250, 240, 224, 0.62)';
    ctx.fillRect(0, 0, 128, 20);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createSnowflakeSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Bright white snowflake core with subtle cool-sage refractive rim so flakes read effortlessly against ivory
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 29);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.46, 'rgba(252, 253, 252, 0.96)');
    grad.addColorStop(0.74, 'rgba(154, 178, 174, 0.48)');
    grad.addColorStop(1, 'rgba(154, 178, 174, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Asymmetric upper-left daylight window reflection broken into two related soft panes
 * (Section 12.4: soft rectangular reflection at 10–11 o'clock, kept clear of the cabin roof).
 */
export function createGlassHighlightTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(-0.42);

    // Primary upper pane
    const grad1 = ctx.createLinearGradient(-34, -84, 38, 20);
    grad1.addColorStop(0, 'rgba(255, 253, 246, 0.56)');
    grad1.addColorStop(0.55, 'rgba(255, 251, 240, 0.28)');
    grad1.addColorStop(1, 'rgba(255, 250, 238, 0.04)');
    ctx.fillStyle = grad1;
    ctx.filter = 'blur(8px)';
    ctx.beginPath();
    ctx.roundRect(-36, -86, 56, 98, 20);
    ctx.fill();

    // Secondary lower companion pane split cleanly by a soft mullion gap
    const grad2 = ctx.createLinearGradient(-28, 26, 26, 86);
    grad2.addColorStop(0, 'rgba(255, 252, 244, 0.34)');
    grad2.addColorStop(1, 'rgba(255, 250, 238, 0.02)');
    ctx.fillStyle = grad2;
    ctx.beginPath();
    ctx.roundRect(-28, 26, 44, 54, 16);
    ctx.fill();

    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Soft radial AO / contact shadow / light pool disc. */
export function createRadialSoftDiscTexture(
  innerColor: string,
  midColor: string,
  outerColor: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.54, midColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
