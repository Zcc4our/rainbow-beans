import { Peer } from 'peerjs'

const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const prefix = 'duo-rainbow-v1-'
const local = import.meta.env.VITE_PEER_LOCAL === '1'

export function roomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => alphabet[byte % alphabet.length]).join('')
}

export function normalizeCode(value) {
  return value.toUpperCase().replace(/[\s-]/g, '')
}

export function validCode(code) {
  return code.length === 8 && [...code].every(character => alphabet.includes(character))
}

export function connectRoom({ host, code, onReady, onPresence, onMessage, onError }) {
  const options = local ? {
    host: '127.0.0.1', port: 9000, path: '/duo', secure: false, config: { iceServers: [] }
  } : {}
  const id = prefix + code
  const peer = host ? new Peer(id, options) : new Peer(options)
  let channel
  let closed = false
  let ready = false
  let retry
  const timeout = setTimeout(() => fail('连接超时，请确认房间仍开启后重试。'), 18000)

  function close() {
    closed = true
    clearTimeout(timeout)
    clearTimeout(retry)
    peer.destroy()
  }

  function fail(message) {
    if (closed) return
    close()
    onError(message)
  }

  function connected() {
    clearTimeout(timeout)
    ready = true
    onReady()
  }

  function attach(connection) {
    connection.on('open', () => {
      if (closed) return
      if (!host) return
      if (channel?.open) {
        connection.send({ kind: 'full' })
        setTimeout(() => connection.close(), 400)
        return
      }
      channel = connection
      connection.send({ kind: 'welcome' })
      onPresence(true)
    })
    connection.on('data', message => {
      if (closed || channel !== connection || !message || typeof message !== 'object') return
      if (!host && !ready) {
        if (message.kind === 'full') fail('这个房间已有两人。')
        if (message.kind === 'welcome') {
          connected()
          onPresence(true)
        }
        return
      }
      onMessage(message)
    })
    const lost = () => {
      if (closed || channel !== connection) return
      channel = undefined
      if (host) onPresence(false)
      else fail(ready ? '已与房主断开，你可以用原房间号重新加入。' : '连接中断，请重新加入。')
    }
    connection.on('close', lost)
    connection.on('error', () => {
      connection.close()
      lost()
    })
  }

  peer.on('open', () => {
    if (host) {
      if (!ready) connected()
    } else if (!channel && !ready) {
      channel = peer.connect(id, { reliable: true, serialization: 'json' })
      attach(channel)
    }
  })
  peer.on('connection', connection => {
    if (host) attach(connection)
    else connection.close()
  })
  peer.on('disconnected', () => {
    if (ready && !closed) retry = setTimeout(() => {
      if (!closed && peer.disconnected && !peer.destroyed) peer.reconnect()
    }, 1000)
  })
  peer.on('error', error => {
    if (closed || (ready && channel?.open)) return
    if (error.type === 'peer-unavailable') fail('找不到这个房间，请核对房间号和房主页面。')
    else if (error.type === 'unavailable-id') fail('房间号冲突，请重新创建。')
    else fail('暂时无法建立联机，请检查网络后重试。')
  })

  return {
    close,
    send(message) {
      if (channel?.open) channel.send(message)
    }
  }
}
