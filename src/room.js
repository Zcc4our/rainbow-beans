import Peer from 'peerjs'

const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const prefix = 'duo-rainbow-v1-'
const local = import.meta.env?.VITE_PEER_LOCAL === '1'
const noAnswer = '房主暂未响应，请核对房间号，并让房主回到游戏页面后重试。'
const noRoute = '房主已响应，但两端无法直连。请换一个网络或连接同一 Wi-Fi 后重试。'

export function roomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => alphabet[byte % alphabet.length]).join('')
}

export function normalizeCode(value) {
  return value.toUpperCase().replace(/[\s-]/g, '')
}

export function validCode(code) {
  return code.length === 8 && [...code].every(character => alphabet.includes(character))
}

export function connectRoom({ host, code, onReady, onPresence, onMessage, onError }, PeerClient = Peer) {
  const options = local ? {
    host: '127.0.0.1', port: 9000, path: '/duo', secure: false, config: { iceServers: [] }
  } : {
    // PeerJS still lists its discontinued TURN servers in the default config.
    config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] }
  }
  const id = prefix + code
  const peer = new PeerClient(host ? id : prefix + 'guest-' + roomCode(), options)
  let channel
  let closed = false
  let ready = false
  let paired = false
  let attempts = 0
  let signalDelay = 1000
  let signalRetry
  let joinTimer
  let iceTimer
  let serverTimer
  waitForServer()

  function close() {
    if (closed) return
    closed = true
    clearTimeout(serverTimer)
    clearTimeout(signalRetry)
    clearTimeout(joinTimer)
    clearTimeout(iceTimer)
    peer.destroy()
  }

  function fail(message) {
    if (closed) return
    close()
    onError(message)
  }

  function connected() {
    clearTimeout(joinTimer)
    attempts = 0
    if (ready) return
    ready = true
    onReady()
  }

  function resume() {
    if (closed || peer.destroyed || !peer.disconnected) return
    clearTimeout(signalRetry)
    peer.reconnect()
  }

  function join() {
    if (closed || !peer.open || channel) return
    attempts++
    channel = peer.connect(id, { reliable: true, serialization: 'json' })
    attach(channel)
    joinTimer = setTimeout(retryJoin, attempts === 1 ? 10000 : 15000)
  }

  function retryJoin() {
    if (closed || !channel) return
    const previous = channel
    const answered = Boolean(previous.peerConnection?.remoteDescription)
    channel = undefined
    paired = false
    clearTimeout(iceTimer)
    clearTimeout(joinTimer)
    previous.close()
    if (attempts >= 2) return fail(answered ? noRoute : noAnswer)
    onPresence(false, ready ? '正在重新连接房主…' : '正在重试，请让房主保持游戏页面打开…')
    if (!peer.open) waitForServer()
    else joinTimer = setTimeout(join, 1000)
  }

  function waitForServer() {
    serverTimer ??= setTimeout(() => fail('连接房间服务超时，请检查网络后重试。'), 18000)
  }

  function attach(connection) {
    connection.on('open', () => {
      if (closed || !host) return
      if (channel?.open && channel.peer !== connection.peer) {
        connection.send({ kind: 'full' })
        setTimeout(() => connection.close(), 400)
        return
      }
      const previous = channel
      channel = connection
      clearTimeout(iceTimer)
      previous?.close()
      paired = true
      connection.send({ kind: 'welcome' })
      onPresence(true)
    })
    connection.on('data', message => {
      if (closed || channel !== connection || !message || typeof message !== 'object') return
      if (!host && !paired) {
        if (message.kind === 'full') fail('这个房间已有两人。')
        if (message.kind === 'welcome') {
          connected()
          paired = true
          onPresence(true)
        }
        return
      }
      onMessage(message)
    })
    const lost = () => {
      if (closed || channel !== connection) return
      if (!host) return retryJoin()
      clearTimeout(iceTimer)
      channel = undefined
      paired = false
      onPresence(false, peer.open ? '' : '正在恢复房间连接…')
    }
    connection.on('iceStateChanged', state => {
      if (closed || channel !== connection || !paired) return
      clearTimeout(iceTimer)
      if (state === 'disconnected') iceTimer = setTimeout(() => connection.close(), 5000)
    })
    connection.on('close', lost)
    connection.on('error', () => {
      lost()
      connection.close()
    })
  }

  peer.on('open', () => {
    if (closed) return
    signalDelay = 1000
    clearTimeout(serverTimer)
    serverTimer = undefined
    if (host) {
      if (ready && !paired) onPresence(false)
      connected()
    } else join()
  })
  peer.on('connection', connection => {
    if (host) attach(connection)
    else connection.close()
  })
  peer.on('disconnected', () => {
    if (closed) return
    if (host && ready && !paired) onPresence(false, '正在恢复房间连接…')
    if (!host && !paired && !channel) waitForServer()
    signalRetry = setTimeout(resume, signalDelay)
    signalDelay = Math.min(signalDelay * 2, 8000)
  })
  peer.on('error', error => {
    if (closed || paired) return
    // PeerJS emits the network error before 'disconnected'. Keep the ID for reconnect().
    if (['network', 'socket-error', 'socket-closed'].includes(error.type)) return
    // A single rejected ICE candidate need not prevent the other routes from working.
    if (error.type === 'webrtc' && (host || channel)) return
    if (error.type === 'peer-unavailable') {
      if (!host && !channel?.peerConnection?.remoteDescription) retryJoin()
    } else if (error.type === 'unavailable-id') fail('房间号冲突，请重新创建。')
    else if (error.type === 'browser-incompatible') fail('当前浏览器不支持联机，请用 Safari 或 Chrome 打开。')
    else fail('暂时无法建立联机，请检查网络后重试。')
  })

  return {
    close,
    resume,
    send(message) {
      if (paired && channel?.open) channel.send(message)
    }
  }
}
