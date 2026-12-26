import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import { connectRoom } from '../src/room.js'

function setup(t, host = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let peer
  const connections = []
  const errors = []
  const presence = []
  class TestPeer extends EventEmitter {
    constructor(id) {
      super()
      this.id = id
      peer = this
    }
    reconnect() {
      this.disconnected = false
      this.open = true
      this.emit('open')
    }
    disconnect() {
      this.emit('error', { type: 'network' })
      this.open = false
      this.disconnected = true
      this.emit('disconnected')
    }
    connect() {
      const connection = Object.assign(new EventEmitter(), {
        peerConnection: {},
        close() { this.emit('close') }
      })
      connections.push(connection)
      return connection
    }
    destroy() { this.destroyed = true }
  }
  const session = connectRoom({
    host, code: 'ABCD2345', onReady() {},
    onPresence: online => presence.push(online),
    onError: message => errors.push(message)
  }, TestPeer)
  t.after(() => session.close())
  return { peer, session, connections, errors, presence, tick: ms => t.mock.timers.tick(ms) }
}

test('a waiting host keeps its ID after a network error and stops retrying on leave', t => {
  const { peer, session, tick, errors } = setup(t, true)
  peer.reconnect()
  peer.disconnect()
  tick(1000)
  assert.equal(peer.open, true)
  assert.equal(peer.id, 'duo-rainbow-v1-ABCD2345')
  assert.deepEqual(errors, [])
  peer.disconnect()
  session.close()
  tick(20000)
  assert.equal(peer.open, false)
})

test('a guest retries a stalled join, ignores late responses and rejoins a dropped game', t => {
  const { peer, connections, presence, tick, errors } = setup(t)
  peer.reconnect()
  tick(10000)
  tick(1000)
  const welcome = { kind: 'welcome' }
  connections[0].emit('data', welcome)
  assert.deepEqual(presence, [false])
  connections[1].emit('data', welcome)
  connections[1].close()
  tick(1000)
  connections[2].emit('data', welcome)
  tick(30000)
  assert.deepEqual(presence, [false, true, false, true])
  assert.deepEqual(errors, [])
})

test('a full room refuses the guest without another attempt', t => {
  const { peer, connections, tick, errors } = setup(t)
  peer.reconnect()
  connections[0].emit('data', { kind: 'full' })
  tick(30000)
  assert.equal(connections.length, 1)
  assert.match(errors[0], /已有两人/)
})

test('repeated signaling outages cannot extend the initial connection timeout', t => {
  const { peer, tick, errors } = setup(t)
  peer.reconnect = () => peer.disconnect()
  peer.disconnect()
  for (let i = 0; i < 20; i++) tick(1000)
  assert.match(errors[0], /房间服务超时/)
})

for (const answered of [true, false]) {
  test(`join timeout distinguishes a host response from a missing room (answered=${answered})`, t => {
    const { peer, connections, tick, errors } = setup(t)
    peer.reconnect()
    tick(10000)
    tick(1000)
    if (answered) connections[1].peerConnection.remoteDescription = { type: 'answer' }
    tick(15000)
    assert.match(errors[0], answered ? /无法直连/ : /暂未响应/)
    assert.equal(connections.length, 2)
  })
}
