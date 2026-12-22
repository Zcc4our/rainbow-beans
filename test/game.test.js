import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyAction, canRattle, command, lobby, requiredBeans } from '../src/game.js'

const step = (state, seat, type, fields) => applyAction(state, seat, command(state, type, fields), () => 0)
const prepared = count => {
  let state = step(lobby(), 0, 'start')
  if (count) state = step(state, 0, 'drop', { ids: state.boards[0].slice(0, count).map(bean => bean.id) })
  return step(step(state, 0, 'ready'), 1, 'ready')
}

test('both players start with 24 beans and confirmed drop count picks the first chooser', () => {
  const waiting = lobby()
  assert.strictEqual(step(waiting, 1, 'start'), waiting)
  assert.deepEqual(step(waiting, 0, 'start').boards.map(board => board.length), [24, 24])
  assert.equal(prepared(0).chooser, 1)
  assert.equal(prepared(1).chooser, 0)
  assert.equal(prepared(2).chooser, 1)
})

test('preparation restores both original columns and empties both trays after confirmation', () => {
  const waiting = lobby()
  let colorIndex = 0
  const initial = applyAction(waiting, 0, command(waiting, 'start'), () => (colorIndex++ % 6) / 6)
  let state = step(initial, 0, 'drop', { ids: [19] })
  state = step(state, 0, 'drop', { ids: [2, 11] })
  state = step(state, 1, 'drop', { ids: initial.boards[1].map(bean => bean.id) })
  state = step(state, 1, 'ready')
  assert.equal(state.phase, 'prepare')
  assert.deepEqual(state.boards.map(board => board.length), [21, 0])
  assert.deepEqual(state.trays.map(tray => tray.length), [3, 24])

  state = step(state, 0, 'ready')
  assert.equal(state.phase, 'choose')
  assert.equal(state.chooser, 0)
  assert.deepEqual(state.boards, initial.boards)
  assert.deepEqual(state.trays, [[], []])
})

test('the attack notice blocks discard actions until the defender starts their response', () => {
  const state = step(prepared(0), 1, 'color', { color: 'orange' })
  assert.equal(state.phase, 'attack')
  assert.equal(canRattle(state, 0), false)
  assert.strictEqual(step(state, 0, 'drop', { ids: [23] }), state)
  assert.strictEqual(step(state, 0, 'finish'), state)
  assert.strictEqual(step(state, 1, 'begin-discard'), state)
  const discard = step(state, 0, 'begin-discard')
  assert.equal(discard.phase, 'discard')
  assert.equal(canRattle(discard, 0), true)
  assert.strictEqual(applyAction(discard, 0, command(state, 'finish')), discard)
})

test('the lowest matching bean defines a fixed suffix even when it is moved first', () => {
  let state = prepared(0)
  state.boards[0].at(-1).color = 'blue'
  const choosing = state
  assert.strictEqual(step(state, 0, 'color', { color: 'orange' }), choosing)
  state = step(state, 1, 'color', { color: 'orange' })
  state = step(state, 0, 'begin-discard')
  assert.deepEqual(requiredBeans(state).map(bean => bean.id), [22, 23])
  assert.strictEqual(step(state, 0, 'drop', { ids: [21] }), state)
  assert.strictEqual(step(state, 0, 'drop', { ids: [22, 22] }), state)
  state = step(state, 0, 'drop', { ids: [22] })
  assert.deepEqual(requiredBeans(state).map(bean => bean.id), [23])
  state = step(state, 0, 'finish')
  assert.equal(state.phase, 'settling')
  assert.strictEqual(step(state, 1, 'landed'), state)
  state = step(state, 0, 'landed')
  assert.equal(state.chooser, 0)
  assert.equal(state.turn, 2)
  assert.equal(state.boards[0].length, 22)
  assert.deepEqual(state.trays[0].map(bean => bean.id), [22, 23])
})

test('a miss lets the defender rattle without dropping any additional beans', () => {
  let state = step(prepared(0), 1, 'color', { color: 'green' })
  state = step(state, 0, 'begin-discard')
  assert.deepEqual(requiredBeans(state), [])
  assert.equal(canRattle(state, 0), true)
  assert.strictEqual(step(state, 0, 'drop', { ids: [0] }), state)
  const stale = command(state, 'finish')
  state = step(state, 0, 'finish')
  assert.equal(state.phase, 'choose')
  assert.equal(state.chooser, 0)
  assert.strictEqual(applyAction(state, 0, stale), state)
})

test('clearing the defender awards victory after landing and rematches require the guest', () => {
  let state = prepared(0)
  state.boards[0][0].color = 'green'
  state = step(state, 1, 'color', { color: 'green' })
  state = step(state, 0, 'begin-discard')
  state = step(state, 0, 'finish')
  state = step(state, 0, 'landed')
  assert.equal(state.phase, 'result')
  assert.equal(state.winner, 1)
  assert.strictEqual(step(state, 1, 'accept'), state)
  assert.strictEqual(step(state, 1, 'switch'), state)
  state = step(state, 0, 'rematch')
  state = step(state, 1, 'wait')
  assert.equal(state.replay, 'waiting')
  assert.equal(step(state, 0, 'switch').phase, 'lobby')
  const again = step(state, 1, 'accept')
  assert.equal(again.phase, 'prepare')
  assert.equal(again.match, 2)
  assert.deepEqual(again.boards.map(board => board.length), [24, 24])
})
