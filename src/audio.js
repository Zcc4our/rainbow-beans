let context
let slide
let clink
let output
let master
let muted = false
let failed = false
let statusListener
let reportedStatus

export function getAudioStatus() {
  let state = context?.state ?? 'idle'
  if (!window.AudioContext && !window.webkitAudioContext) state = 'unavailable'
  else if (failed && state !== 'running') state = 'blocked'
  return { enabled: !muted, state }
}

function notifyStatus() {
  const status = getAudioStatus()
  const key = `${status.enabled}:${status.state}`
  if (key === reportedStatus) return
  reportedStatus = key
  statusListener?.(status)
}

export function onAudioStatusChange(listener) {
  statusListener = listener
  reportedStatus = undefined
  notifyStatus()
}

export function unlockAudio() {
  if (muted) return Promise.resolve(false)
  try {
    // Supported iOS browsers can route game audio through the media session.
    try {
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback'
      }
    } catch {
      // Other browsers continue using their default audio session.
    }
    if (!context || context.state === 'closed') {
      const Audio = window.AudioContext || window.webkitAudioContext
      if (!Audio) {
        notifyStatus()
        return Promise.resolve(false)
      }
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
      master = context.createGain()
      master.gain.value = 0.7
      output.connect(master).connect(context.destination)
      const audio = context
      audio.addEventListener('statechange', () => {
        if (audio !== context) return
        if (audio.state === 'running') failed = false
        notifyStatus()
      })
      primeAudio()
    }
    const audio = context
    if (audio.state === 'running') {
      failed = false
      notifyStatus()
      return Promise.resolve(true)
    }
    // resume() is called directly during the tap, before awaiting its result.
    const resuming = audio.resume()
    primeAudio()
    notifyStatus()
    return resuming.then(() => {
      if (audio !== context) return false
      failed = audio.state !== 'running'
      notifyStatus()
      return audio.state === 'running'
    }).catch(() => {
      if (audio !== context) return false
      failed = true
      notifyStatus()
      return false
    })
  } catch {
    failed = true
    notifyStatus()
    return Promise.resolve(false)
  }
}

function primeAudio() {
  const source = context.createBufferSource()
  source.buffer = context.createBuffer(1, 1, context.sampleRate)
  source.connect(output)
  source.start()
}

export function muteSound(value) {
  muted = value
  if (master && context.state !== 'closed') {
    master.gain.setTargetAtTime(value ? 0 : 0.7, context.currentTime, 0.01)
  }
  notifyStatus()
}

export function playDrag(weight, speed, pan = 0, impact = false) {
  if (muted) return
  if (context?.state !== 'running') {
    notifyStatus()
    return
  }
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
