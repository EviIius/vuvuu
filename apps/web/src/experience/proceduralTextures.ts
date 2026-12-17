import * as THREE from 'three';

/**
 * Generates original handcrafted procedural textures on offscreen canvases.
 * Zero external network downloads, crisp tactile walnut grain, micro-brushed
 * engraved brass, painted chalet timber, masonry stone, soft AO grounding,
 * and layered window reflection highlights.
 */

export function createWoodGrainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep satin walnut base (#2D1B16 -> #4A2E20)
    const baseGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    baseGrad.addColorStop(0, '#3C251A');
    baseGrad.addColorStop(0.5, '#331E15');
    baseGrad.addColorStop(1, '#261610');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Rich organic walnut grain bands
    for (let y = 0; y < canvas.height; y += 1) {
      const wave =
        Math.sin(y * 0.065) * 12 +
        Math.cos(y * 0.021) * 18 +
        Math.sin(y * 0.19) * 3;
      const shade = Math.sin((y + wave) * 0.13);
      const r = Math.round(58 + shade * 15);
      const g = Math.round(35 + shade * 10);
      const b = Math.round(25 + shade * 7);
      ctx.fillStyle = `rgba(${r},${g},${b},0.65)`;
      ctx.fillRect(0, y, canvas.width, 1);
    }

    // Subtle cathedral grain figure & wood pores
    for (let i = 0; i < 650; i += 1) {
      const x = (i * 131) % canvas.width;
      const y = (i * 59) % canvas.height;
      const len = 24 + (i % 68);
      ctx.fillStyle =
        i % 3 === 0
          ? 'rgba(20, 10, 7, 0.28)'
          : i % 3 === 1
            ? 'rgba(116, 78, 52, 0.14)'
            : 'rgba(24, 13, 8, 0.18)';
      ctx.fillRect(x, y, len, 1.2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createBrassPlaqueTexture(year: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Satin antique brass gradient centered on #B58B52
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#CFA668');
    grad.addColorStop(0.32, '#BE9455');
    grad.addColorStop(0.68, '#B58B52');
    grad.addColorStop(1, '#926B37');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Fine horizontal micro-brushed satin brass grain
    for (let y = 0; y < canvas.height; y += 1) {
      const a = y % 3 === 0 ? 0.075 : 0.045;
      ctx.fillStyle =
        y % 2 === 0 ? `rgba(255,244,218,${a})` : `rgba(54,34,12,${a * 0.9})`;
      ctx.fillRect(0, y, canvas.width, 1);
    }

    // Beveled outer highlight & inset frame
    ctx.strokeStyle = 'rgba(255, 244, 214, 0.42)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    ctx.strokeStyle = 'rgba(54, 34, 14, 0.56)';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);

    ctx.strokeStyle = 'rgba(246, 224, 178, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

    // Subtle corner rivets
    const rivets: Array<[number, number]> = [
      [34, 34],
      [canvas.width - 34, 34],
      [34, canvas.height - 34],
      [canvas.width - 34, canvas.height - 34],
    ];
    for (const [rx, ry] of rivets) {
      ctx.beginPath();
      ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(58, 36, 14, 0.45)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx - 1, ry - 1, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 240, 206, 0.55)';
      ctx.fill();
    }

    // Crisp engraved serif year with subtle bright lower lip
    ctx.font = '600 76px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 240, 206, 0.38)';
    ctx.fillText(String(year), canvas.width / 2, canvas.height / 2 + 6);
    ctx.fillStyle = '#2B190B';
    ctx.fillText(String(year), canvas.width / 2, canvas.height / 2 + 3);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Fine painted wood grain texture for chalet timber beams, roof & porch wood. */
export function createChaletTimberTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#583724';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle timber planks & hand-painted grain
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = 'rgba(26, 14, 9, 0.38)';
      ctx.fillRect(0, y, 256, 2);
      ctx.fillStyle = 'rgba(130, 88, 58, 0.16)';
      ctx.fillRect(0, y + 2, 256, 1.5);
    }

    for (let i = 0; i < 320; i += 1) {
      const x = (i * 89) % 256;
      const y = (i * 43) % 256;
      const len = 16 + (i % 48);
      ctx.fillStyle =
        i % 2 === 0 ? 'rgba(34, 19, 12, 0.24)' : 'rgba(128, 86, 56, 0.15)';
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

/** Warm hand-troweled alpine stucco plaster texture for chalet exterior walls. */
export function createStuccoPlasterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#EAE0CE';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 900; i += 1) {
      const x = (i * 73) % 256;
      const y = (i * 41) % 256;
      const r = 2 + (i % 7);
      ctx.fillStyle =
        i % 2 === 0 ? 'rgba(255, 250, 240, 0.18)' : 'rgba(145, 124, 98, 0.1)';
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

/** Warm river-stone masonry texture for chalet foundation plinth & chimney. */
export function createStoneMasonryTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#554E47';
    ctx.fillRect(0, 0, 256, 256);

    const tones = ['#797066', '#6D655C', '#847B70', '#635B53', '#746A5E'];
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

export function createSnowflakeSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 254, 250, 1)');
    grad.addColorStop(0.42, 'rgba(248, 246, 240, 0.92)');
    grad.addColorStop(0.76, 'rgba(232, 240, 250, 0.34)');
    grad.addColorStop(1, 'rgba(232, 240, 250, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Soft broad winter-window reflection curve for the upper-left glass dome. */
export function createGlassHighlightTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(-0.34);

    // Broad muted window reflection arc (not a harsh solid white circle)
    const grad = ctx.createRadialGradient(0, -10, 8, 0, 0, 108);
    grad.addColorStop(0, 'rgba(220, 236, 252, 0.44)');
    grad.addColorStop(0.42, 'rgba(186, 214, 242, 0.2)');
    grad.addColorStop(0.78, 'rgba(150, 188, 224, 0.06)');
    grad.addColorStop(1, 'rgba(150, 188, 224, 0)');
    ctx.fillStyle = grad;
    ctx.scale(0.58, 1.04);
    ctx.beginPath();
    ctx.arc(0, 0, 108, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Soft radial AO / grounding shadow disc (used under pedestal and miniature objects on snow). */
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
    const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.52, midColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
