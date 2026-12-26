export const DURATION = 850, FRAME = .28;      // milliseconds; the share of it in which the marks open, then the photo is drawn in 0.6 s
const mix = (a, b, t) => a * (1 - t) + b * t;
const interpolateOrb = (a, b, t) => ({
  x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), scale: mix(a.scale, b.scale, t),
  tilt: mix(a.tilt, b.tilt, t), opacity: mix(a.opacity, b.opacity, t),
});

export class PhotoFlight {
  constructor(reduced = false) {
    this.reduced = reduced;
    this.phase = 'closed';
    this.amount = 0;
  }

  open(orb, now) {
    this.origin = { ...orb };
    this.start = now;
    this.amount = 0;
    this.phase = 'opening';
  }

  close(now) {
    if (this.phase !== 'open' && this.phase !== 'opening') return;
    this.start = now;
    this.departure = this.amount;
    this.phase = 'closing';
  }

  sample(now, live) {
    let orb = this.origin;
    if (this.phase === 'opening') {
      const t = this.progress(now, DURATION);
      this.amount = t;
      if (t === 1) this.phase = 'open';
    } else if (this.phase === 'closing') {
      const t = this.progress(now, DURATION * .72 * this.departure);
      const ease = t * t * (3 - 2 * t);
      // If interrupted, start exactly on the displayed frame before taking up the live track.
      orb = this.departure === 1 ? live : interpolateOrb(this.origin, live, ease);
      this.amount = this.departure * (1 - t);
      if (t === 1) this.phase = 'closed';
    }
    return { orb, amount: this.amount };
  }

  progress(now, duration) {
    return this.reduced || !duration ? 1 : Math.min(1, Math.max(0, (now - this.start) / duration));
  }
}

// On wide screens the photo sits right of centre, so the horse stays visible on the left.
export function photoSize(w, h, ratio) {
  const wide = w / h > 1.3;
  const height = Math.min(h * .68, Math.max(1, h - 190), (wide ? w * .56 : w - 44) / ratio);
  return { width: height * ratio, height, x: w * (wide ? .645 : .5), y: Math.min(h * .47, h - 124 - height / 2) };
}

// First the marks open from the light to the full size, then the scan runs down. `frame` and `scan` go from 0 to 1.
export function photoFrame({ orb, amount }, target) {
  const t = Math.min(1, amount / FRAME), frame = 1 - (1 - t) ** 3, s = Math.max(0, (amount - FRAME) / (1 - FRAME)), scan = s + Math.sin(s * Math.PI * 2) * -.06;
  return {
    frame, scan, x: mix(orb.x, target.x, frame), y: mix(orb.y, target.y, frame),
    width: mix(40 * orb.scale, target.width, frame), height: mix(40 * orb.scale, target.height, frame),
  };
}
