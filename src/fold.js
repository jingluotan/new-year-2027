// Everlight's joint straightness and palm-normalised reach, for the index only.
function cosine(a, b, c) {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z
  const u = c.x - b.x, v = c.y - b.y, w = c.z - b.z
  return (x*u + y*v + z*w) / (Math.hypot(x,y,z) * Math.hypot(u,v,w))
}

export class Fold {
  reset() {
    this.armed = false
    this.up = this.down = 0
    this.tip = this.wrist = null
  }

  sample(hand, time, aspect = 1) {
    if (!hand || hand.length !== 21) return this.reset()
    const point = i => ({ x: hand[i].x, y: hand[i].y / aspect, z: hand[i].z ?? 0 })
    const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y)
    const [wrist,base,pip,dip,tip,middle] = [0,5,6,7,8,9].map(point)
    const palm = distance(wrist,middle)
    const bend = cosine(base,pip,tip), end = cosine(pip,dip,tip)
    const reach = (distance(wrist,tip) - distance(wrist,pip)) / palm
    if (palm < .035 || !Number.isFinite(bend+end+reach)) return this.reset()
    if (!this.wrist || time-this.time > 230 || distance(wrist,this.wrist) > palm * .85) this.reset()
    this.wrist = wrist
    this.time = time
    if (bend > .78 && end > .6 && reach > .22) {
      this.down = 0
      if (++this.up >= 3) this.armed = true
      const x = 1-hand[8].x, y = hand[8].y
      this.tip = this.tip ? { x: .52*x + .48*this.tip.x, y: .52*y + .48*this.tip.y } : { x, y }
      this.lastUp = time
      return { ...this.tip, click: false }
    }
    this.up = 0
    // Freeze the aim through flexion. A lost track can never complete a click.
    if (time - this.lastUp > 650) return this.reset()
    if (bend < .3 && reach < .08 && this.armed) {
      if (++this.down === 2) {
        this.armed = false
        return { ...this.tip, click: true }
      }
    } else this.down = 0
  }
}
