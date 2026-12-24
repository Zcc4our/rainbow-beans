import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createReactionMatch, expireReaction, pauseReaction, reactionAverage,
  readyReaction, respondReaction, signalReaction
} from '../src/reaction-rules.js'

function cue(state) {
  let next = readyReaction(state, 0)
  if (state.mode === 'duo') next = readyReaction(next, 1)
  return signalReaction(next)
}

test('solo collects exactly five valid rounds and averages their measured times', () => {
  let state = createReactionMatch('solo')
  for (const time of [210, 180, 220, 190, 200]) {
    state = respondReaction(cue(state), 0, time)
  }
  assert.equal(state.phase, 'complete')
  assert.equal(state.rounds.length, 5)
  assert.equal(reactionAverage(state.rounds), 200)
  assert.strictEqual(respondReaction(state, 0, 100), state)
})

test('early solo input retries the current round and never adds a score', () => {
  let state = readyReaction(createReactionMatch('solo'), 0)
  state = respondReaction(state, 0, 120)
  assert.equal(state.phase, 'early')
  assert.equal(state.rounds.length, 0)
  assert.equal(reactionAverage(state.rounds), null)
  state = respondReaction(cue(state), 0, -0.3)
  assert.equal(state.phase, 'early')
  assert.equal(state.rounds.length, 0)
})

test('duel needs both ready, accepts independent touches, and finishes on the third win', () => {
  let state = readyReaction(createReactionMatch('duo'), 0)
  assert.equal(state.phase, 'ready')
  state = signalReaction(readyReaction(state, 1))
  state = respondReaction(state, 1, 260)
  assert.equal(state.phase, 'signal')
  assert.strictEqual(respondReaction(state, 1, 180), state)
  state = respondReaction(state, 0, 210)
  assert.deepEqual(state.scores, [1, 0])
  for (const winner of [1, 0, 1, 0]) {
    state = cue(state)
    state = respondReaction(state, winner, 200)
    state = respondReaction(state, 1 - winner, 250)
  }
  assert.equal(state.phase, 'complete')
  assert.deepEqual(state.scores, [3, 2])
  assert.equal(state.rounds.length, 5)
  let sweep = createReactionMatch('duo')
  for (let index = 0; index < 3; index++) {
    sweep = respondReaction(respondReaction(cue(sweep), 0, 180), 1, 240)
  }
  assert.equal(sweep.phase, 'complete')
  assert.equal(sweep.rounds.length, 3)
  assert.deepEqual(sweep.scores, [3, 0])
})

test('duel penalizes the first early touch and replays a same-millisecond tie', () => {
  let state = readyReaction(readyReaction(createReactionMatch('duo'), 0), 1)
  state = respondReaction(state, 1, 0)
  assert.deepEqual(state.scores, [1, 0])
  assert.equal(state.lastRound.offender, 1)
  state = cue(state)
  state = respondReaction(state, 0, 200.2)
  state = respondReaction(state, 1, 200.4)
  assert.equal(state.lastRound.reason, 'tie')
  assert.deepEqual(state.scores, [1, 0])
  assert.equal(state.rounds.length, 1)
})

test('duel resolves missing responses and a background pause discards the current measurement', () => {
  let state = respondReaction(cue(createReactionMatch('duo')), 1, 220)
  state = expireReaction(state)
  assert.deepEqual(state.scores, [0, 1])
  assert.equal(state.lastRound.reason, 'timeout')
  const paused = pauseReaction(cue(state))
  assert.equal(paused.phase, 'paused')
  assert.deepEqual(paused.responses, [null, null])
  assert.equal(paused.rounds.length, 1)
  assert.strictEqual(respondReaction(paused, 0, 100), paused)
  const invalid = createReactionMatch('solo')
  assert.strictEqual(readyReaction(invalid, 1), invalid)
  assert.strictEqual(respondReaction(cue(invalid), 0, NaN).phase, 'signal')
})
