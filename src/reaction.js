import './reaction.css'
import {
  createReactionMatch, expireReaction, pauseReaction, reactionAverage,
  readyReaction, respondReaction, signalReaction
} from './reaction-rules.js'

const $ = id => document.getElementById(id)

export function mountLocalGames({ navigate }) {
  let mode = 'solo'
  let match = null
  let cueAt = 0
  let waitTimer
  let deadline
  let frame
  const phone = matchMedia('(pointer: coarse)').matches
    && Math.min(screen.width, screen.height) <= 600

  function clearTimers() {
    clearTimeout(waitTimer)
    clearTimeout(deadline)
    cancelAnimationFrame(frame)
  }

  function close() {
    clearTimers()
    match = null
    document.body.classList.remove('reaction-active')
  }

  function open() {
    close()
    render()
    navigate('reaction')
  }

  function update(next) {
    if (next === match) return
    const previousPhase = match?.phase
    match = next
    if (match.phase !== previousPhase) clearTimers()
    render()
    if (match.phase === 'complete' && mode === 'solo') {
      const title = $('reaction-summary').querySelector('h2')
      title.tabIndex = -1
      title.focus({ preventScroll: true })
    }
    if (match.phase === 'waiting' && previousPhase !== 'waiting') {
      waitTimer = setTimeout(() => {
        frame = requestAnimationFrame(() => {
          cueAt = performance.now()
          update(signalReaction(match))
        })
      }, 1000 + Math.random() * 1000)
    }
    if (match.phase === 'signal' && previousPhase !== 'signal' && mode === 'duo') {
      deadline = setTimeout(() => update(expireReaction(match)), 3000)
    }
  }

  function start() {
    close()
    match = createReactionMatch(mode)
    if (mode === 'solo') update(readyReaction(match, 0))
    else render()
  }

  function timeOf(event) {
    const now = performance.now()
    return Math.abs(event.timeStamp - now) < 60000 ? event.timeStamp : now
  }

  function respond(player, event) {
    if (!match) return
    if (['ready', 'round-result', 'early', 'paused'].includes(match.phase)) {
      update(readyReaction(match, player))
    } else if (match.phase === 'complete') {
      start()
    } else {
      update(respondReaction(match, player, timeOf(event) - cueAt))
    }
  }

  function roundTime(round, player) {
    if (round.reason === 'early') return round.offender === player ? '抢跑' : '获胜'
    return round.times[player] === null ? '未响应' : `${round.times[player]} ms`
  }

  function records(player = 0) {
    const order = mode === 'solo' ? [0] : [player, 1 - player]
    const headings = mode === 'solo' ? '<th scope="col">反应时间</th>'
      : order.map(seat => `<th scope="col">玩家 ${seat + 1}</th>`).join('')
    const rows = match.rounds.map(round => {
      const cells = order.map(seat =>
        `<td class="${round.winner === seat ? 'round-winner' : ''}">${roundTime(round, seat)}</td>`
      ).join('')
      return `<tr><th scope="row">${round.number}</th>${cells}</tr>`
    }).join('')
    return `<table><thead><tr><th scope="col">轮</th>${headings}</tr></thead><tbody>${rows}</tbody></table>`
  }

  function padText(player) {
    const phase = match.phase
    const number = match.rounds.length + 1
    const meta = mode === 'solo' ? `第 ${Math.min(number, 5)} / 5 轮` : `玩家 ${player + 1}`
    let title
    let detail
    if (phase === 'waiting') {
      title = '等变色'
      detail = '手指放好，先别点'
    } else if (phase === 'signal') {
      const responded = match.responses[player] !== null
      title = responded ? `${match.responses[player]} ms` : '现在，点！'
      detail = responded ? '等待对方点击' : '点击你这一半屏幕'
    } else if (phase === 'early') {
      title = '抢跑啦'
      detail = '点击重测本轮，成绩不计入平均值'
    } else if (phase === 'paused') {
      title = '本轮已暂停'
      detail = '点击重新准备这一轮'
    } else if (phase === 'ready') {
      title = match.ready[player] ? '准备好了' : '点这里准备'
      detail = match.ready[player] ? '等待对方准备' : '两人准备后，等背景变绿再点击'
    } else if (mode === 'solo') {
      title = `${match.lastRound.times[0]} ms`
      detail = '点击开始下一轮'
    } else {
      const round = match.lastRound
      const won = phase === 'complete' ? match.scores[player] === 3 : round.winner === player
      title = phase === 'complete' ? (won ? '你赢了' : '对方获胜')
        : round.winner === null ? '本局重来' : won ? '本轮获胜' : '本轮失分'
      if (phase === 'complete') detail = '点击再来一场'
      else if (round.reason === 'early') detail = round.offender === player ? '提前点击了，点此准备下一局' : '对方抢跑，点此准备下一局'
      else if (round.winner === null) detail = round.reason === 'tie' ? '同毫秒，点击准备重赛本局' : '双方未响应，点击重赛本局'
      else detail = `${roundTime(round, player)}，点击准备下一局`
    }
    return { meta, title, detail }
  }

  function render() {
    $('reaction-duo').disabled = !phone
    $('reaction-phone-hint').hidden = phone
    $('reaction-solo').setAttribute('aria-pressed', String(mode === 'solo'))
    $('reaction-duo').setAttribute('aria-pressed', String(mode === 'duo'))
    $('reaction-start').textContent = mode === 'solo' ? '开始 5 轮测试' : '开始双人对决'
    $('reaction-rules').textContent = mode === 'solo'
      ? '等背景从红色变为绿色，尽快点击。连续测 5 次，抢跑会重测当前轮。电脑也可按空格。'
      : '两人各用半个屏幕，分别点击准备。变绿后比谁更快，先赢 3 局获胜。抢跑或 3 秒未点击判本局负，同毫秒重赛。'
    const summary = match?.phase === 'complete' && mode === 'solo'
    const playing = Boolean(match) && !summary
    document.body.classList.toggle('reaction-active', playing)
    $('reaction-setup').hidden = Boolean(match)
    $('reaction-summary').hidden = !summary
    $('reaction-stage').hidden = !playing
    if (summary) {
      $('reaction-average').textContent = reactionAverage(match.rounds)
      $('reaction-solo-records').innerHTML = records()
    }
    if (!playing) return
    const stage = $('reaction-stage')
    stage.dataset.mode = mode
    stage.dataset.phase = match.phase
    stage.dataset.round = Math.min(match.rounds.length + 1, 5)
    $('reaction-center-label').textContent = `五局三胜　${match.scores[0]} : ${match.scores[1]}`
    for (const player of [0, 1]) {
      const pad = stage.querySelector(`[data-player="${player}"]`)
      const text = padText(player)
      pad.querySelector('.reaction-meta').textContent = text.meta
      pad.querySelector('.reaction-pad-title').textContent = text.title
      pad.querySelector('.reaction-pad-detail').textContent = text.detail
      pad.querySelector('.reaction-score').textContent = `${match.scores[player]} : ${match.scores[1 - player]}`
      const history = pad.querySelector('.reaction-duel-records')
      history.hidden = mode !== 'duo' || !match.rounds.length || ['waiting', 'signal', 'paused'].includes(match.phase)
      if (!history.hidden) history.innerHTML = records(player)
    }
  }

  $('local-reaction').addEventListener('click', open)
  $('reaction-solo').addEventListener('click', () => { mode = 'solo'; render() })
  $('reaction-duo').addEventListener('click', () => {
    if (!phone) return
    mode = 'duo'
    render()
  })
  $('reaction-start').addEventListener('click', start)
  $('reaction-retry').addEventListener('click', start)
  $('reaction-modes').addEventListener('click', () => { close(); render() })
  $('reaction-exit').addEventListener('click', () => { close(); render() })
  $('reaction-stage').addEventListener('pointerdown', event => {
    const half = event.target.closest('[data-player]')
    if (!half || (event.pointerType === 'mouse' && event.button !== 0)) return
    event.preventDefault()
    respond(Number(half.dataset.player), event)
  })
  document.addEventListener('keydown', event => {
    if (!document.body.classList.contains('reaction-active')) return
    if (event.repeat || ![' ', 'Enter'].includes(event.key)) return
    if (event.target.closest('#reaction-exit')) return
    const half = event.target.closest('[data-player]')
    if (mode === 'duo' && !half) return
    event.preventDefault()
    respond(mode === 'solo' ? 0 : Number(half.dataset.player), event)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && match) update(pauseReaction(match))
  })
  window.addEventListener('blur', () => {
    if (match) update(pauseReaction(match))
  })
  render()
  return { close }
}
