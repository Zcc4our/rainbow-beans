export function practiceCues(bpm, duration = 30) {
  const beat = 60 / bpm
  const holds = [1, 2, 0.5, 1, 0.5, 2]
  const cues = []
  for (let at = 3; at + beat * 2 <= duration; at += beat * 4) {
    const beats = holds[cues.length % holds.length]
    cues.push({ at, end: at + beat * beats, beats })
  }
  return cues
}

export function practiceMoment(cues, elapsed, duration) {
  const time = Math.max(0, Math.min(elapsed, duration))
  const cue = cues.find(item => time >= item.at && time < item.end)
  const phase = time >= duration ? 'complete' : cue ? 'tight' : time < (cues[0]?.at ?? duration) ? 'prepare' : 'relax'
  return {
    time, phase, cue,
    count: cues.filter(item => item.end <= time).length,
    progress: time / duration,
    hold: cue ? (time - cue.at) / (cue.end - cue.at) : 0
  }
}

export function flowerFold(cues, { cue, count, time }) {
  if (cue) {
    const closeTime = Math.min(.16, (cue.end - cue.at) * .72)
    return Math.min(1, (time - cue.at) / closeTime)
  }
  const previous = cues[count - 1]
  if (!previous) return 0
  const openTime = Math.min(.26, (cues[count]?.at ?? Infinity) - previous.end)
  return openTime > 0 ? Math.max(0, 1 - (time - previous.end) / openTime) : 0
}

export function practiceBeat(times, time, bpm = 80) {
  if (times.length < 2) return time * bpm / 60
  let low = 0
  let high = times.length - 1
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2)
    if (times[mid] <= time) low = mid
    else high = mid
  }
  return low + (time - times[low]) / (times[high] - times[low])
}

export function practiceTap(cue) {
  if (cue.kind === 'tap' || cue.kind === 'hold') return cue.kind === 'tap'
  return cue.beats <= 0.5 || cue.end - cue.at <= 0.22
}

export function practiceNote(fromBeat, toBeat, currentBeat, fieldHeight, tap = false) {
  const pixelsPerBeat = fieldHeight / 4
  const span = (toBeat - fromBeat) * pixelsPerBeat
  return {
    bottom: (fromBeat - currentBeat) * pixelsPerBeat - 14,
    height: tap ? 28 : span + 28,
    tailHeight: tap ? 0 : Math.max(0, span - Math.max(0, currentBeat - fromBeat) * pixelsPerBeat),
    headVisible: currentBeat < fromBeat,
    done: currentBeat >= (tap ? fromBeat : toBeat)
  }
}
