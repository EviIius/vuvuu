import * as THREE from 'three';

/**
 * Generates original procedural tactile textures on offscreen canvases.
 * Keeps initial load near zero bytes while giving walnut wood, brass engraving,
 * and snow sprites refined physical depth.
 */

export function createWoodGrainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich warm walnut base
    ctx.fillStyle = '#4E3222';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Organic wood grain bands
    for (let y = 0; y < canvas.height; y += 2) {
      const wave = Math.sin(y * 0.08) * 10 + Math.cos(y * 0.025) * 16;
      const shade = Math.sin((y + wave) * 0.14);
      const r = Math.round(74 + shade * 16);
      const g = Math.round(46 + shade * 11);
      const b = Math.round(31 + shade * 8);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, y, canvas.width, 2);
    }

    // Subtle fine wood pores
    for (let i = 0; i < 420; i += 1) {
      const x = (i * 97) % canvas.width;
      const y = (i * 53) % canvas.height;
      const len = 18 + (i % 45);
      ctx.fillStyle =
        i % 3 === 0 ? 'rgba(32, 18, 11, 0.22)' : 'rgba(126, 86, 58, 0.12)';
      ctx.fillRect(x, y, len, 1.3);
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
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#D7B36D');
    grad.addColorStop(0.5, '#C49A52');
    grad.addColorStop(1, '#A9803D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle horizontal brushed-brass sheen
    for (let y = 0; y < canvas.height; y += 2) {
      ctx.fillStyle =
        y % 4 === 0 ? 'rgba(255,248,225,0.08)' : 'rgba(65,42,15,0.06)';
      ctx.fillRect(0, y, canvas.width, 1);
    }

    // Delicate inner border
    ctx.strokeStyle = 'rgba(72, 46, 18, 0.42)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

    // Engraved year typography
    ctx.fillStyle = '#3D2612';
    ctx.font = '600 64px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(year), canvas.width / 2, canvas.height / 2 + 4);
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
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 253, 248, 1)');
    grad.addColorStop(0.38, 'rgba(255, 252, 244, 0.9)');
    grad.addColorStop(0.75, 'rgba(250, 246, 238, 0.35)');
    grad.addColorStop(1, 'rgba(250, 246, 238, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createGlassHighlightTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(-0.45);
    const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, 96);
    grad.addColorStop(0, 'rgba(255, 255, 252, 0.62)');
    grad.addColorStop(0.45, 'rgba(255, 253, 246, 0.22)');
    grad.addColorStop(1, 'rgba(255, 253, 246, 0)');
    ctx.fillStyle = grad;
    ctx.scale(0.55, 1.0);
    ctx.beginPath();
    ctx.arc(0, 0, 96, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
