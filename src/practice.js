import './practice.css'
import { practiceBeat, practiceCues, practiceMoment, practiceNote, practiceTap } from './practice-timing.js'
import { practiceTracks } from './practice-tracks.js'
import { lyricAt } from './practice-lyrics.js'
import { mountFlowers } from './practice-flowers.js'

const $ = id => document.getElementById(id)

export function mountPractice({ navigate }) {
  let drawFlowers
  const songs = $('practice-song')
  const startButton = $('practice-start')
  const retryButton = $('practice-retry')
  const status = $('practice-file-status')
  let localFile
  let context
  let buffer
  let source
  let loadRequest
  let songName = '无音乐 · 视觉跟练'
  let duration = 30
  let cues = []
  let selectedTrack = null
  let elapsed = 0
  let startedAt = 0
  let frame
  let phase = 'setup'

  for (const track of practiceTracks) songs.add(new Option(track.name, track.id), songs.options[0])
  songs.value = 'morning-beauty'
  const clock = () => buffer ? context.currentTime : performance.now() / 1000

  function stop() {
    cancelAnimationFrame(frame)
    source?.stop()
    source?.disconnect()
    source = null
  }

  function close() {
    stop()
    loadRequest?.abort()
    buffer = null
    context?.close()
    context = null
    phase = 'setup'
    document.body.classList.remove('practice-active', 'practice-open')
  }

  function open() {
    stop()
    drawFlowers ??= mountFlowers(document.querySelector('.practice-flowers'))
    phase = 'setup'
    document.body.classList.remove('practice-active')
    document.body.classList.add('practice-open')
    $('practice-setup').hidden = false
    $('practice-stage').hidden = true
    navigate('practice')
    if (!buffer) selectSong()
  }

  function formatTime(seconds) {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, '0')}`
  }

  function draw() {
    const moment = practiceMoment(cues, elapsed, duration)
    const shownPhase = phase === 'running' ? (elapsed < 0 ? 'countdown' : moment.phase) : phase
    $('practice-stage').dataset.phase = shownPhase
    drawFlowers(cues, moment)
    $('practice-countdown').hidden = shownPhase !== 'countdown'
    if (shownPhase === 'countdown') {
      const digit = String(Math.min(3, Math.ceil(-elapsed)))
      if ($('practice-number').textContent !== digit) $('practice-number').textContent = digit
      $('practice-countdown').style.setProperty('--progress', `${(1 + elapsed / 3) * 100}%`)
    }
    $('practice-time').textContent = `${formatTime(moment.time)} / ${formatTime(duration)}`
    $('practice-count').textContent = `已播放 ${moment.count} 次提示`
    $('practice-progress').style.width = `${moment.progress * 100}%`
    $('practice-hold').style.strokeDasharray = `${moment.cue?.tap ? 0 : moment.hold} 1`
    const labels = {
      countdown: ['', ''],
      prepare: ['准备', '提示落到圆环时夹紧'],
      tight: ['夹紧', moment.cue?.tap ? '瞬间夹紧，随后放松' : '保持至长条结束'],
      relax: ['放松', '等下一个金色提示'],
      paused: ['已暂停', '点击继续，从这里接着练'],
      loading: ['准备音乐', '正在启动播放'],
      complete: ['跟练结束', '提示次数按播放进度记录，不代表动作完成情况']
    }
    const [title, detail] = labels[shownPhase]
    if ($('practice-cue').textContent !== title) $('practice-cue').textContent = title
    if ($('practice-cue-detail').textContent !== detail) $('practice-cue-detail').textContent = detail
    $('practice-pause').textContent = phase === 'paused' ? '继续' : '暂停'
    $('practice-pause').hidden = phase === 'complete' || shownPhase === 'countdown'
    $('practice-again').hidden = phase !== 'complete'
    if (shownPhase === 'countdown') return
    const lyrics = selectedTrack?.lyrics ?? []
    $('practice-lyrics').hidden = !lyrics.length
    if (lyrics.length) {
      const line = lyricAt(lyrics, moment.time)
      if ($('practice-lyric-current').textContent !== (line.current || '…')) $('practice-lyric-current').textContent = line.current || '…'
      if ($('practice-lyric-next').textContent !== line.next) $('practice-lyric-next').textContent = line.next
    }
    const height = $('practice-field').clientHeight
    const currentBeat = practiceBeat(selectedTrack?.beatTimes ?? [], moment.time, selectedTrack?.bpm ?? 80)
    for (let index = 0; index < cues.length; index++) {
      const cue = cues[index]
      const note = $('practice-notes').children[index]
      const layout = practiceNote(cue.fromBeat, cue.toBeat, currentBeat, height, cue.tap)
      const hidden = layout.done || layout.bottom > height
      if (note.hidden !== hidden) note.hidden = hidden
      if (hidden) continue
      note.style.bottom = `${layout.bottom}px`
      note.style.height = `${layout.height}px`
      note.querySelector('.practice-note-head').hidden = !layout.headVisible
      const tail = note.querySelector('.practice-note-tail')
      if (tail) tail.style.height = `${layout.tailHeight}px`
    }
  }

  function finish() {
    stop()
    elapsed = duration
    phase = 'complete'
    draw()
  }

  function tick() {
    if (phase !== 'running') return
    elapsed = clock() - startedAt
    if (elapsed >= duration) { finish(); return }
    draw()
    frame = requestAnimationFrame(tick)
  }

  function pause(message) {
    if (!['running', 'loading'].includes(phase)) return
    if (phase === 'running') elapsed = clock() - startedAt
    stop()
    phase = 'paused'
    draw()
    if (message) $('practice-cue-detail').textContent = message
  }

  async function run() {
    phase = 'loading'
    if (buffer && context.state !== 'running') {
      draw()
      const activeContext = context
      try {
        await activeContext.resume()
      } catch {
        if (context === activeContext && phase === 'loading') pause('音乐未能播放，请点击继续重试。')
        return
      }
      if (context !== activeContext) return
    }
    if (phase !== 'loading' || document.hidden) return
    const now = clock()
    startedAt = now - elapsed
    if (buffer) {
      // Schedule against the same clock that drives the countdown and notes.
      source = context.createBufferSource()
      source.buffer = buffer
      source.connect(context.destination)
      source.start(Math.max(now, startedAt), Math.max(0, elapsed))
    }
    phase = 'running'
    tick()
  }

  function start() {
    if (songs.value !== 'none' && !buffer) return
    stop()
    elapsed = -3
    cues = (selectedTrack?.cues ?? practiceCues(80, duration)).map(cue => ({
      ...cue,
      tap: practiceTap(cue),
      fromBeat: practiceBeat(selectedTrack?.beatTimes ?? [], cue.at, selectedTrack?.bpm ?? 80),
      toBeat: practiceBeat(selectedTrack?.beatTimes ?? [], cue.end, selectedTrack?.bpm ?? 80)
    }))
    $('practice-notes').replaceChildren(...cues.map(cue => {
      const note = document.createElement('div')
      note.className = 'practice-falling-note'
      note.dataset.kind = cue.tap ? 'tap' : 'hold'
      if (!cue.tap) {
        const tail = document.createElement('i')
        tail.className = 'practice-note-tail'
        note.append(tail)
      }
      const head = document.createElement('b')
      head.className = 'practice-note-head'
      head.textContent = '夹'
      note.append(head)
      return note
    }))
    $('practice-track-name').textContent = songName
    $('practice-setup').hidden = true
    $('practice-stage').hidden = false
    document.body.classList.add('practice-active')
    run()
  }

  async function selectSong() {
    loadRequest?.abort()
    const request = new AbortController()
    loadRequest = request
    buffer = null
    duration = 30
    selectedTrack = practiceTracks.find(item => item.id === songs.value)
    $('practice-lyrics-note').hidden = !selectedTrack
    retryButton.hidden = true
    startButton.hidden = false
    if (songs.value === 'none') {
      songName = '无音乐 · 视觉跟练'
      startButton.disabled = false
      startButton.textContent = '开始 30 秒跟练'
      status.textContent = '本地文件只在此设备播放，不会上传。'
      return
    }

    const track = selectedTrack
    songName = track?.name ?? localFile.name
    startButton.disabled = true
    startButton.textContent = '正在准备歌曲…'
    status.textContent = track ? '正在加载完整歌曲…' : '正在读取本地音频…'
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) {
      status.textContent = '当前浏览器不支持音频预解码，请换用其他浏览器或选择无音乐跟练。'
      startButton.textContent = '无法播放音乐'
      return
    }
    try {
      if (!context) {
        try {
          if (navigator.audioSession) navigator.audioSession.type = 'playback'
        } catch { /* Embedded browsers may manage their own audio session. */ }
        context = new Audio()
        context.onstatechange = () => {
          if (buffer && (context.state === 'interrupted' || context.state === 'suspended')) pause()
        }
      }
      let bytes
      if (track) {
        const response = await fetch(track.src, { signal: request.signal })
        if (response.status !== 200) throw new Error('Incomplete audio')
        bytes = await response.arrayBuffer()
        if (bytes.byteLength !== track.byteLength) throw new Error('Incomplete audio')
      } else {
        bytes = await localFile.arrayBuffer()
      }
      if (request.signal.aborted) return
      status.textContent = '正在准备播放…'
      const decoded = await context.decodeAudioData(bytes)
      if (request.signal.aborted) return
      if (decoded.duration < 6) {
        status.textContent = '请选择至少 6 秒的普通音频文件。'
        startButton.textContent = '音频过短'
        return
      }
      buffer = decoded
      duration = buffer.duration
      status.textContent = `已就绪 · ${songName} · ${formatTime(duration)}`
      startButton.textContent = `开始完整跟练 · ${formatTime(duration)}`
      startButton.disabled = false
    } catch {
      if (request.signal.aborted) return
      status.textContent = track ? '歌曲加载失败，请重试或选择无音乐跟练。' : '音频读取失败，请重试或更换文件。'
      startButton.hidden = true
      retryButton.hidden = false
    }
  }

  retryButton.addEventListener('click', selectSong)
  songs.addEventListener('change', selectSong)
  $('practice-file').addEventListener('change', event => {
    const file = event.target.files[0]
    if (!file) return
    localFile = file
    let option = songs.querySelector('[value="local"]')
    if (!option) { option = new Option('', 'local'); songs.add(option) }
    option.textContent = file.name
    songs.value = 'local'
    selectSong()
    event.target.value = ''
  })

  $('local-practice').addEventListener('click', open)
  startButton.addEventListener('click', start)
  $('practice-pause').addEventListener('click', () => { if (phase === 'paused') run(); else pause() })
  $('practice-again').addEventListener('click', start)
  $('practice-exit').addEventListener('click', open)
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
  window.addEventListener('blur', () => pause())
  window.addEventListener('resize', () => { if (phase !== 'setup') draw() })

  return { close }
}
