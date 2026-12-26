import test from 'node:test'
import assert from 'node:assert/strict'
import { practiceCues, practiceMoment } from '../src/practice-timing.js'

test('practice cues leave a lead-in and relaxation gaps at all supported tempos', () => {
  for (const bpm of [50, 80, 120]) {
    const cues = practiceCues(bpm)
    assert.equal(cues[0].at, 3)
    assert.ok(cues.length > 0)
    for (let index = 0; index < cues.length; index++) {
      const cue = cues[index]
      assert.ok(cue.end > cue.at && cue.end <= 30)
      if (index) assert.ok(cue.at > cues[index - 1].end)
    }
  }
})

test('practice changes prompts at exact cue boundaries and counts elapsed prompts only', () => {
  const cues = practiceCues(60)
  assert.equal(practiceMoment(cues, -1, 30).phase, 'prepare')
  assert.equal(practiceMoment(cues, 3, 30).phase, 'tight')
  assert.equal(practiceMoment(cues, 3.5, 30).hold, 0.5)
  assert.equal(practiceMoment(cues, 3.5, 30).count, 0)
  assert.equal(practiceMoment(cues, 4, 30).phase, 'relax')
  assert.equal(practiceMoment(cues, 4, 30).count, 1)
  assert.equal(practiceMoment(cues, 60, 30).phase, 'complete')
  assert.equal(practiceMoment(cues, 60, 30).progress, 1)
})
