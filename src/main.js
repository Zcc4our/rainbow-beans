import './style.css'
import { applyAction, canRattle, colors, command, lobby, requiredBeans } from './game.js'
import { connectRoom, normalizeCode, roomCode, validCode } from './room.js'
import { getAudioStatus, muteSound, onAudioStatusChange, playDrag, unlockAudio } from './audio.js'
import { mountTable } from './table.js'
import { mountLocalGames } from './reaction.js'
import { mountPractice } from './practice.js'

const $ = id => document.getElementById(id)
const sections = ['home', 'room', 'game', 'result', 'local-games', 'reaction', 'practice']
const colorNames = Object.fromEntries(colors.map(({ id, label }) => [id, label]))
let state = lobby()
let session
let seat = 0
let code = ''
let inRoom = false
let paired = false
let connectionNotice = ''
let selectedGame = false
let joining = false
let busy = false
let attackTimer
let settleTimer
let lastRemoteSound = { slide: -Infinity, impact: -Infinity }
let localView = null

const gameTable = mountTable({ act, rattle })
const localGames = mountLocalGames({
  navigate(view) {
    localView = view
    render()
  }
})
const practice = mountPractice({
  navigate(view) {
    localView = view
    render()
  }
})
const card = document.createElement('button')
card.className = 'game-card feature'
card.type = 'button'
const miniature = document.createElement('span')
miniature.className = 'mini-beans'
miniature.setAttribute('aria-hidden', 'true')
for (const { id } of colors) {
  const bean = document.createElement('i')
  bean.className = 'candy'
  bean.dataset.color = id
  miniature.append(bean)
}
const gameName = document.createElement('strong')
gameName.textContent = '彩虹豆'
const gameRule = document.createElement('span')
gameRule.textContent = '轮流选色，留住你的豆子。'
card.append(miniature, gameName, gameRule)
$('games').append(card)
for (let index = 0; index < 5; index++) {
  const placeholder = document.createElement('div')
  placeholder.className = 'game-card'
  placeholder.textContent = '暂未开放'
  $('games').append(placeholder)
}
card.addEventListener('click', () => {
  selectedGame = true
  render()
})

function showNotice(message = '') {
  $('home-notice').hidden = !message
  $('home-notice').textContent = message
}

function show(section) {
  const current = $(section)
  const changed = current.hidden
  for (const name of sections) $(name).hidden = name !== section
  if (changed) {
    renderAudioStatus(getAudioStatus())
    const title = current.querySelector('h1')
    title.tabIndex = -1
    queueMicrotask(() => {
      if (!current.hidden) title.focus({ preventScroll: true })
    })
  }
}

function renderRoom() {
  $('room-code').textContent = code
  const status = $('room-status')
  status.classList.toggle('paired', paired)
  status.textContent = paired
    ? (seat === 0 ? '两人已到齐，你可以选择游戏。' : '两人已到齐，等房主开始游戏。')
    : connectionNotice || '等待搭档加入，发送房间号后请回到此页面。'
  card.disabled = seat !== 0
  card.classList.toggle('picked', selectedGame || seat === 1)
  card.setAttribute('aria-pressed', String(selectedGame || seat === 1))
  $('start').hidden = seat !== 0
  $('start').disabled = !paired || !selectedGame
}

function renderGame() {
  const me = state.boards[seat]
  const action = $('turn-action')
  const incomingAttack = state.phase === 'attack' && state.chooser !== seat
  let title
  let hint
  let next
  let actionText
  $('match').textContent = state.phase === 'prepare' ? `第 ${state.match} 局 · 准备` : `第 ${state.match} 局 · 第 ${state.turn} 回合`
  $('my-count').textContent = me.length
  $('tray-count').textContent = state.trays[seat].length

  if (state.phase === 'prepare') {
    title = state.ready[seat] ? '你已准备好' : '开局准备'
    hint = state.ready[seat] ? '等待搭档确认准备。' : '可以拖入任意数量的豆子。合计奇数颗房主先手，偶数颗来宾先手。双方确认后，豆子会回到原位。'
    if (!state.ready[seat]) {
      actionText = '准备完成'
      next = 'ready'
    }
  } else if (state.phase === 'choose') {
    const myTurn = state.chooser === seat
    title = myTurn ? '轮到你选颜色' : '搭档正在选颜色'
    hint = myTurn ? '点击左侧的一种颜色，由搭档弃豆。' : '等搭档选好后，你将处理本轮的弃豆。'
  } else if (state.phase === 'settling') {
    title = '正在把剩余豆子移入弃豆盘'
    hint = '豆子到达后交接回合。'
  } else if (incomingAttack) {
    title = `对方攻击了你的${colorNames[state.color]}彩虹豆`
    hint = '1 秒后开始弃豆。'
  } else if (state.chooser === seat) {
    title = `你选了${colorNames[state.color]}`
    hint = state.phase === 'attack' ? '搭档即将开始弃豆。' : '等搭档结束操作。拖豆声会同步到这里。'
  } else {
    const remaining = requiredBeans(state).length
    title = `搭档选了${colorNames[state.color]}`
    hint = remaining ? `还需丢 ${remaining} 颗。把标出的豆子拖进右侧盘子。`
      : (state.targets.length ? '本轮的豆子已全部丢弃，可以结束操作。' : '你的豆列没有这个颜色，可以拖动盘里的豆子制造干扰。')
    actionText = '结束本轮操作'
    next = 'finish'
  }
  if (!paired) {
    title = connectionNotice ? '正在重连' : '搭档暂时离开'
    hint = connectionNotice || `等待搭档用房间号 ${code} 重新加入。`
    next = undefined
  }
  if ($('turn-title').textContent !== title) $('turn-title').textContent = title
  $('turn-hint').textContent = hint
  $('turn-banner').classList.toggle('incoming-attack', incomingAttack && paired)
  action.textContent = actionText || ''
  action.dataset.action = next || ''
  action.hidden = !next
  gameTable.render(state, seat, paired)
}

function resultButton(label, type, primary = false) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = primary ? 'primary' : 'secondary'
  button.textContent = label
  button.disabled = !paired
  button.addEventListener('click', () => act(type))
  return button
}

function renderResult() {
  $('result-title').textContent = state.winner === null ? '本局平局' : (state.winner === seat ? '游戏胜利' : '游戏失败')
  let hint
  const buttons = []
  if (seat === 0) {
    hint = state.replay === 'waiting' ? '搭档选择稍等一下，可以随时确认开始。'
      : (state.replay === 'pending' ? '等待搭档确认再来一局。' : '可以再开一局彩虹豆，或返回选游戏。')
    if (!state.replay) buttons.push(resultButton('再来一局', 'rematch', true))
    buttons.push(resultButton('更换游戏', 'switch'))
  } else {
    hint = state.replay === 'waiting' ? '准备好后，点击确认开始。'
      : (state.replay ? '房主邀请你再来一局。' : '等待房主决定下一局。')
    if (state.replay) buttons.push(resultButton('确认开始', 'accept', true))
    if (state.replay === 'pending') buttons.push(resultButton('稍等一下', 'wait'))
  }
  $('result-hint').textContent = paired ? hint : connectionNotice || `等待搭档用房间号 ${code} 重新加入。`
  $('result-actions').replaceChildren(...buttons)
}

function render() {
  $('leave').hidden = !inRoom && !busy
  $('leave').textContent = inRoom ? '离开房间' : '取消连接'
  $('local-back').hidden = !localView
  if (localView) {
    show(localView)
  } else if (!inRoom) {
    gameTable.reset()
    show('home')
    $('entry-actions').hidden = joining
    $('join-form').hidden = !joining
    for (const id of ['create', 'show-join', 'join', 'back', 'local', 'room-input']) $(id).disabled = busy
  } else if (state.phase === 'lobby') {
    gameTable.reset()
    show('room')
    renderRoom()
  } else if (state.phase === 'result') {
    gameTable.reset()
    show('result')
    renderResult()
  } else {
    show('game')
    renderGame()
  }
  // Start the delay on the defending browser after its notice is rendered.
  if (inRoom && paired && state.phase === 'attack' && state.chooser !== seat) {
    attackTimer ??= setTimeout(() => act('begin-discard'), 1000)
  } else {
    clearTimeout(attackTimer)
    attackTimer = undefined
  }
}

function sendState() {
  session?.send({ kind: 'state', state })
}

function reduce(actor, action) {
  const next = applyAction(state, actor, action)
  if (next === state) return
  const enteringSettlement = next.phase === 'settling' && state.phase !== 'settling'
  if (state.phase === 'settling' && next.phase !== 'settling') clearTimeout(settleTimer)
  if (next.phase === 'lobby') selectedGame = false
  state = next
  if (enteringSettlement) {
    const landing = command(state, 'landed')
    const defender = 1 - state.chooser
    settleTimer = setTimeout(() => {
      reduce(defender, landing)
      sendState()
    }, 6000)
  }
  render()
}

function act(type, fields) {
  if (!paired) return
  unlockAudio()
  const action = command(state, type, fields)
  if (seat === 0) {
    reduce(0, action)
    sendState()
  } else {
    session.send({ kind: 'action', action })
  }
}

function rattle(quantity, speed, pan, impact = false) {
  const weight = quantity / 24
  playDrag(weight, speed, pan, impact)
  session?.send({ kind: 'rattle', weight, speed, impact })
}

function enterRoom(host, room) {
  unlockAudio()
  code = room
  seat = host ? 0 : 1
  state = lobby()
  busy = true
  selectedGame = false
  lastRemoteSound = { slide: -Infinity, impact: -Infinity }
  showNotice(host ? '正在创建房间…' : '正在连接房主…')
  render()
  try {
    session = connectRoom({
      host, code,
      onReady() {
        busy = false
        inRoom = true
        showNotice()
        render()
      },
      onPresence(online, notice = '') {
        paired = online
        connectionNotice = notice
        if (!inRoom) showNotice(notice)
        render()
        if (host && online) sendState()
      },
      onMessage(message) {
        if (host && message.kind === 'action') {
          reduce(1, message.action)
          sendState()
        }
        if (!host && message.kind === 'state') {
          state = message.state
          render()
        }
        const hearingSettlement = state.phase === 'settling' && state.chooser === seat
        if (message.kind === 'rattle' && paired && (canRattle(state, 1 - seat) || hearingSettlement)) {
          const { weight, speed } = message
          const impact = message.impact === true
          const sound = impact ? 'impact' : 'slide'
          const now = performance.now()
          if (now - lastRemoteSound[sound] >= 25 && weight > 0 && weight <= 1 && speed >= 0 && speed <= 1) {
            lastRemoteSound[sound] = now
            playDrag(Number(weight), Number(speed), 0.42, impact)
          }
        }
      },
      onError(message) {
        leaveRoom()
        showNotice(message)
      }
    })
  } catch {
    leaveRoom()
    showNotice('当前浏览器无法开启联机，请用新版 Chrome、Edge、Firefox 或 Safari 重试。')
  }
}

function leaveRoom() {
  clearTimeout(settleTimer)
  session?.close()
  session = undefined
  inRoom = false
  paired = false
  connectionNotice = ''
  busy = false
  showNotice()
  render()
}

$('create').addEventListener('click', () => enterRoom(true, roomCode()))
$('show-join').addEventListener('click', () => {
  joining = true
  showNotice()
  render()
  $('room-input').focus()
})
$('local').addEventListener('click', () => {
  localView = 'local-games'
  render()
})
$('local-back').addEventListener('click', () => {
  localGames.close()
  practice.close()
  localView = localView === 'local-games' ? null : 'local-games'
  render()
})
$('back').addEventListener('click', () => {
  joining = false
  showNotice()
  render()
  $('show-join').focus()
})
$('join-form').addEventListener('submit', event => {
  event.preventDefault()
  const entered = normalizeCode($('room-input').value)
  if (!validCode(entered)) {
    showNotice('请输入有效的 8 位房间号。')
    return
  }
  enterRoom(false, entered)
})
$('leave').addEventListener('click', leaveRoom)
$('start').addEventListener('click', () => act('start'))
$('turn-action').addEventListener('click', () => act($('turn-action').dataset.action))
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(code)
    $('copy').textContent = '已复制'
  } catch {
    getSelection()?.selectAllChildren($('room-code'))
    $('copy').textContent = '复制所选内容'
  }
  setTimeout(() => { $('copy').textContent = '复制' }, 2000)
})
$('sound').addEventListener('click', () => {
  const { enabled, state } = getAudioStatus()
  if (enabled && state === 'running') muteSound(true)
  else {
    muteSound(false)
    unlockAudio()
  }
})

function renderAudioStatus({ enabled, state }) {
  const ready = enabled && state === 'running'
  const unavailable = state === 'unavailable'
  let label = '开启音效'
  if (enabled && state !== 'idle') label = ready ? '关闭音效' : '恢复音效'
  if (unavailable) label = '音效不可用'
  if ($('sound').textContent !== label) $('sound').textContent = label
  $('sound').disabled = unavailable
  $('sound').setAttribute('aria-pressed', String(ready))
  let notice = ''
  if (unavailable) notice = '当前浏览器无法播放音效，请用 Safari 或 Chrome 打开。'
  else if (enabled && state !== 'idle' && !ready) notice = '音效已暂停，点「恢复音效」继续。微信中仍无声时，请检查静音模式和媒体音量，或用 Safari 打开。'
  const status = $('audio-notice')
  if (status.textContent !== notice) status.textContent = notice
  status.hidden = !notice
}
onAudioStatusChange(renderAudioStatus)

function unlockFromGesture(event) {
  if (localView || event.target?.closest?.('#local')) return
  if (event.target?.closest?.('#sound')) return
  unlockAudio()
}

document.addEventListener('pointerup', unlockFromGesture, { passive: true })
if (!window.PointerEvent) document.addEventListener('touchend', unlockFromGesture, { passive: true })
document.addEventListener('keydown', unlockFromGesture)
function recoverAudio() {
  if (localView) return
  if (getAudioStatus().state !== 'idle') unlockAudio()
}

document.addEventListener('WeixinJSBridgeReady', recoverAudio)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    session?.resume()
    recoverAudio()
  }
})
window.addEventListener('pageshow', recoverAudio)
window.addEventListener('pageshow', () => session?.resume())
window.addEventListener('online', () => session?.resume())

const invitation = normalizeCode(new URLSearchParams(location.search).get('room') ?? '')
if (validCode(invitation)) {
  joining = true
  $('room-input').value = invitation
}
render()
