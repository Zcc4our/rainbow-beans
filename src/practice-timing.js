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
