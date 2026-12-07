// Foil flakes that fall off while scratching. Short-lived; the loop stops when none are left.
interface Flake { x: number; y: number; vx: number; vy: number; life: number; size: number; rot: number; vr: number; color: string }

export class Flakes {
  private ctx: CanvasRenderingContext2D | null;
  private flakes: Flake[] = [];
  private raf = 0;
  private last = 0;
  private reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
  }

  resize(w: number, h: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  emit(x: number, y: number, colors: string[], count = 5) {
    if (this.reduced || !this.ctx) return;
    for (let i = 0; i < count && this.flakes.length < 220; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 120;
      this.flakes.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 60,
        life: 0.5 + Math.random() * 0.4,
        size: 1.5 + Math.random() * 2.5,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 12,
        color: colors[(Math.random() * colors.length) | 0],
      });
    }
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    const ctx = this.ctx!;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.flakes = this.flakes.filter((f) => (f.life -= dt) > 0);
    for (const f of this.flakes) {
      f.vy += 420 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life * 2.5);
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.fillStyle = f.color;
      ctx.fillRect(-f.size / 2, -f.size / 4, f.size, f.size / 2);
      ctx.restore();
    }
    this.raf = this.flakes.length ? requestAnimationFrame(this.tick) : 0;
    if (!this.raf) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  };

  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}
