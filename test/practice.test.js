import test from 'node:test'
import assert from 'node:assert/strict'
import { flowerFold, practiceBeat, practiceCues, practiceMoment, practiceNote, practiceTap } from '../src/practice-timing.js'
import { lyricAt } from '../src/practice-lyrics.js'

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

test('petals curl through a short tap, reopen between beats and stay folded through a hold', () => {
  const cues = [{ at: 1, end: 1.13 }, { at: 1.23, end: 2.5 }]
  const fold = time => flowerFold(cues, practiceMoment(cues, time, 4))
  assert.equal(fold(-3), 0)
  assert.equal(fold(1), 0)
  assert.ok(fold(1.04) > 0 && fold(1.04) < 1)
  assert.equal(fold(1.12), 1)
  assert.ok(fold(1.18) > 0 && fold(1.18) < 1)
  assert.equal(fold(1.23), 0)
  assert.equal(fold(1.5), 1)
  assert.equal(fold(2.5), 1)
  assert.ok(fold(2.6) > 0 && fold(2.6) < 1)
  assert.equal(fold(3), 0)
})

test('recorded cue lead-ins and full-length tracks use their own timing', () => {
  const cues = [{ at: 3.35, end: 4.2, beats: 1 }, { at: 62.4, end: 64, beats: 2 }]
  assert.equal(practiceMoment(cues, 3.1, 129.48).phase, 'prepare')
  assert.equal(practiceMoment(cues, 3.35, 129.48).phase, 'tight')
  assert.equal(practiceMoment(cues, 63, 129.48).phase, 'tight')
  assert.equal(practiceMoment(cues, 129, 129.48).phase, 'relax')
  assert.equal(practiceMoment(cues, 129.48, 129.48).phase, 'complete')
})

test('lyrics follow audio timestamps, clear in gaps and handle a new playback position', () => {
  const lines = [{ at: 1, end: 3, text: '测试第一句' }, { at: 4, end: 6, text: '测试第二句' }]
  assert.deepEqual(lyricAt(lines, 0), { current: '', next: '测试第一句' })
  assert.equal(lyricAt(lines, 1).current, '测试第一句')
  assert.deepEqual(lyricAt(lines, 3), { current: '', next: '测试第二句' })
  assert.equal(lyricAt(lines, 5).current, '测试第二句')
  assert.equal(lyricAt(lines, 1).current, '测试第一句')
  assert.deepEqual(lyricAt([], 5), { current: '', next: '' })
})

test('fall speed follows the recorded beat clock as tempo changes', () => {
  const beats = [0, 0.5, 1, 1.25, 1.5, 1.75]
  assert.equal(practiceBeat(beats, 0.25), 0.5)
  assert.equal(practiceBeat(beats, 1.125), 2.5)
  const slowDistance = practiceBeat(beats, 0.2) - practiceBeat(beats, 0.1)
  const fastDistance = practiceBeat(beats, 1.2) - practiceBeat(beats, 1.1)
  assert.ok(Math.abs(fastDistance - slowDistance * 2) < 1e-9)
  assert.equal(practiceBeat([], 3, 80), 4)
})

test('long note head disappears on the beat and its tail ends at the ring', () => {
  for (const height of [90, 270, 600]) {
    const before = practiceNote(4, 6, 3.9, height)
    const begin = practiceNote(4, 6, 4, height)
    const middle = practiceNote(4, 6, 5, height)
    const end = practiceNote(4, 6, 6, height)
    assert.equal(before.headVisible, true)
    assert.equal(begin.headVisible, false)
    assert.equal(begin.done, false)
    assert.equal(begin.bottom + 14, 0)
    assert.equal(middle.tailHeight, begin.tailHeight / 2)
    assert.equal(middle.bottom + middle.height - 14 - middle.tailHeight, 0)
    assert.equal(end.tailHeight, 0)
    assert.equal(end.done, true)
  }
})

test('brief cues have no tail and disappear immediately on their hit beat', () => {
  assert.equal(practiceTap({ at: 1, end: 1.15, beats: 0.7 }), true)
  assert.equal(practiceTap({ at: 1, end: 1.4, beats: 0.5 }), true)
  assert.equal(practiceTap({ at: 1, end: 1.5, beats: 1 }), false)
  assert.equal(practiceTap({ at: 1, end: 1.15, beats: 0.3, kind: 'hold' }), false)
  assert.equal(practiceTap({ at: 1, end: 1.5, beats: 1, kind: 'tap' }), true)
  const before = practiceNote(4, 4.5, 3.9, 300, true)
  const hit = practiceNote(4, 4.5, 4, 300, true)
  assert.equal(before.height, 28)
  assert.equal(before.tailHeight, 0)
  assert.equal(before.done, false)
  assert.equal(hit.done, true)
})
