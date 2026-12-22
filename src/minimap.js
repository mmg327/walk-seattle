import { paintGround } from './world.js';
import { PLACES, placeXZ } from './landmarks.js';

export class MiniMap {
  constructor(data, hf, canvas, bigCanvas) {
    this.data = data; this.canvas = canvas; this.ctx = canvas.getContext('2d');
    const b = data.bounds;
    this.b = b;
    const W = b.maxX - b.minX, H = b.maxZ - b.minZ;
    const S = 2400;
    this.scale = S / Math.max(W, H); // px per meter
    const src = document.createElement('canvas');
    src.width = Math.round(W * this.scale); src.height = Math.round(H * this.scale);
    const g = src.getContext('2d');
    g.setTransform(this.scale, 0, 0, this.scale, -b.minX * this.scale, -b.minZ * this.scale);
    paintGround(g, data, hf, [b.minX, b.minZ, b.maxX, b.maxZ], { detail: false, buildings: true, pxPerM: this.scale });
    this.src = src;
    this.places = PLACES.map((p) => ({ p, xz: placeXZ(data, p) }));
    this.big = bigCanvas;
  }

  draw(px, pz, heading, zoom = 0.55) {
    const c = this.ctx, w = this.canvas.width, h = this.canvas.height;
    c.save();
    c.clearRect(0, 0, w, h);
    c.beginPath(); c.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#24465c'; c.fillRect(0, 0, w, h);
    c.translate(w / 2, h / 2);
    c.rotate(heading); // map rotates so you always face up
    c.scale(zoom, zoom);
    c.drawImage(this.src, this.b.minX - px, this.b.minZ - pz, this.src.width / this.scale, this.src.height / this.scale);
    // landmarks
    for (const { p, xz } of this.places) {
      const dx = xz[0] - px, dz = xz[1] - pz;
      c.fillStyle = '#ffcc33'; c.strokeStyle = '#000'; c.lineWidth = 2 / zoom;
      c.beginPath(); c.arc(dx, dz, 5 / zoom, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    c.restore();
    // player arrow
    c.save();
    c.translate(w / 2, h / 2);
    c.fillStyle = '#ff4757'; c.strokeStyle = '#fff'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -10); c.lineTo(7, 8); c.lineTo(0, 4); c.lineTo(-7, 8); c.closePath(); c.fill(); c.stroke();
    c.restore();
    // north marker
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(heading);
    c.fillStyle = '#fff'; c.font = 'bold 14px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.strokeStyle = '#000'; c.lineWidth = 3;
    c.strokeText('N', 0, -h / 2 + 14); c.fillText('N', 0, -h / 2 + 14);
    c.restore();
  }

  drawBig(px, pz) {
    const c = this.big, g = c.getContext('2d');
    c.width = this.src.width / 2; c.height = this.src.height / 2;
    const s = 0.5;
    g.drawImage(this.src, 0, 0, c.width, c.height);
    g.font = 'bold 13px system-ui'; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const { p, xz } of this.places) {
      const x = (xz[0] - this.b.minX) * this.scale * s, y = (xz[1] - this.b.minZ) * this.scale * s;
      g.fillStyle = '#ffcc33'; g.strokeStyle = '#000'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); g.stroke();
      g.lineWidth = 3; g.strokeText(p.name, x + 9, y); g.fillStyle = '#fff'; g.fillText(p.name, x + 9, y);
    }
    const x = (px - this.b.minX) * this.scale * s, y = (pz - this.b.minZ) * this.scale * s;
    g.fillStyle = '#ff4757'; g.strokeStyle = '#fff'; g.lineWidth = 3;
    g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill(); g.stroke();
  }

  bigToWorld(e) {
    const r = this.big.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
    return [this.b.minX + u * (this.b.maxX - this.b.minX), this.b.minZ + v * (this.b.maxZ - this.b.minZ)];
  }
}
