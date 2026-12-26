import { flowerFold } from './practice-timing.js'

export function mountFlowers(container) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const flowers = Array.from({ length: 6 }, (_, i) => {
    const canvas = document.createElement('canvas')
    canvas.className = 'practice-flower'
    canvas.width = canvas.height = i < 4 ? 440 : 170
    container.append(canvas)
    return canvas.getContext('2d')
  })
  const [ctx, ...copies] = flowers
  ctx.setTransform(2, 0, 0, 2, 220, 220)
  let lastFold

  return (cues, moment) => {
    const fold = reduced.matches ? 0 : flowerFold(cues, moment)
    if (fold === lastFold) return
    lastFold = fold
    ctx.clearRect(-110, -110, 220, 220)
    // Each whorl bends about a fixed root. Its rounded shoulder stays out
    // while the tip turns back towards the centre, revealing the underside.
    for (let layer = 0; layer < 3; layer++) {
      const t = Math.min(1, Math.max(0, (fold - (2 - layer) * .09) / .82))
      const bend = t * t * (3 - 2 * t)
      const length = 108 - layer * 3
      const shoulder = length - (30 + 10 * layer) * bend
      const tipX = 4 + 24 * bend
      const tipY = -shoulder + (38 - 4 * layer) * bend * bend
      ctx.save()
      ctx.rotate(layer * Math.PI / 12)
      const gold = ctx.createLinearGradient(0, 0, 0, -shoulder)
      gold.addColorStop(0, '#eebc57')
      gold.addColorStop(.27, '#d9ae66b0')
      gold.addColorStop(1, '#e4e3c43d')
      for (let i = 0; i < 8; i++) {
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.bezierCurveTo(-13, -12, -21, -shoulder - 6, tipX, tipY)
        ctx.bezierCurveTo(15 + 16 * bend, tipY - 3, 13, -13, 0, 0)
        ctx.fillStyle = gold
        ctx.fill()
        ctx.strokeStyle = '#ffebb522'
        ctx.stroke()
        if (bend > 0) {
          ctx.beginPath()
          ctx.moveTo(tipX, tipY)
          ctx.quadraticCurveTo(7, -shoulder + 8, 0, -7)
          ctx.quadraticCurveTo(4 + 17 * bend, -shoulder * .55, tipX, tipY)
          ctx.fillStyle = `rgba(255,211,130,${.45 * bend})`
          ctx.fill()
        }
        ctx.rotate(Math.PI / 4)
      }
      ctx.restore()
    }
    // Paint the curves once per frame, even with six blossoms on screen.
    for (const copy of copies) {
      const size = copy.canvas.width
      copy.clearRect(0, 0, size, size)
      copy.drawImage(ctx.canvas, 0, 0, size, size)
    }
  }
}
