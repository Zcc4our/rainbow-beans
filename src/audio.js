let context
let slide
let clink
let output
let muted = false

export function unlockAudio() {
  if (!context) {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) return
    context = new Audio()
    const rate = context.sampleRate
    slide = context.createBuffer(1, Math.ceil(rate * 0.28), rate)
    clink = context.createBuffer(1, Math.ceil(rate * 0.1), rate)
    const grains = slide.getChannelData(0)
    const taps = clink.getChannelData(0)
    let grit = 0
    let contactStart = 0
    let nextContact = 0
    let pitch = 0
    let pressure = 0
    for (let index = 0; index < grains.length; index++) {
      if (index >= nextContact) {
        contactStart = index
        nextContact = index + Math.round(rate * (0.012 + Math.random() * 0.019))
        pitch = 780 + Math.random() * 410
        pressure = 0.44 + Math.random() * 0.34
      }
      const noise = Math.random() * 2 - 1
      grit = grit * 0.79 + noise * 0.21
      const time = (index - contactStart) / rate
      // Brief, damped contacts in the grain sit above a soft, continuous scrape.
      const contact = (1 - Math.exp(-time / 0.0005)) * Math.exp(-time / 0.0038)
      const shell = Math.sin(2 * Math.PI * pitch * time) * 0.42
        + Math.sin(2 * Math.PI * pitch * 1.72 * time) * 0.16
      grains[index] = grit * 0.18 + (shell + grit * 0.24) * contact * pressure
    }
    for (let index = 0; index < taps.length; index++) {
      const time = index / rate
      const noise = (Math.random() * 2 - 1) * 0.46 * Math.exp(-time / 0.003)
      const ring = Math.sin(2 * Math.PI * 1160 * time) * 0.24 + Math.sin(2 * Math.PI * 1930 * time) * 0.13
      taps[index] = noise + ring * Math.exp(-time / 0.015)
    }
    output = context.createDynamicsCompressor()
    output.threshold.value = -16
    output.knee.value = 12
    output.ratio.value = 5
    output.attack.value = 0.004
    output.release.value = 0.09
    const headroom = context.createGain()
    headroom.gain.value = 0.7
    output.connect(headroom).connect(context.destination)
  }
  if (context.state === 'suspended') context.resume().catch(() => {})
}

export function muteSound(value) {
  muted = value
}

export function playDrag(weight, speed, pan = 0, impact = false) {
  if (muted || context?.state !== 'running') return
  const now = context.currentTime
  const mass = 0.1 + 0.75 * weight ** 0.72
  const energy = impact ? 0.38 + speed * 0.57 : 0.11 + 0.89 * speed ** 1.15
  const level = mass * energy * (impact ? 6 : 10)
  const duration = impact ? 0.058 : 0.06 + weight * 0.014
  const sample = context.createBufferSource()
  sample.buffer = impact ? clink : slide
  sample.playbackRate.value = 0.91 + speed * 0.26 - weight * 0.07 + Math.random() * 0.08
  const filter = context.createBiquadFilter()
  filter.type = impact ? 'highpass' : 'bandpass'
  filter.frequency.value = impact ? 430 : 1000 + 510 * speed - 140 * weight
  filter.Q.value = 0.68
  const volume = context.createGain()
  volume.gain.setValueAtTime(0.001, now)
  volume.gain.linearRampToValueAtTime(level, now + (impact ? 0.003 : 0.008))
  volume.gain.linearRampToValueAtTime(level * 0.73, now + (impact ? 0.009 : 0.026))
  volume.gain.exponentialRampToValueAtTime(0.001, now + duration)
  sample.connect(filter).connect(volume)
  if (context.createStereoPanner) {
    const stereo = context.createStereoPanner()
    stereo.pan.value = pan
    volume.connect(stereo).connect(output)
  } else {
    volume.connect(output)
  }
  sample.start(now, impact ? 0 : Math.random() * (slide.duration - duration * sample.playbackRate.value))
  sample.stop(now + duration)
}
