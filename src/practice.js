import './practice.css'
import { practiceBeat, practiceCues, practiceMoment, practiceNote, practiceTap } from './practice-timing.js'
import { practiceTracks } from './practice-tracks.js'
import { lyricAt } from './practice-lyrics.js'

const $ = id => document.getElementById(id)

export function mountPractice({ navigate }) {
  const audio = $('practice-audio')
  const songs = $('practice-song')
  let localUrl
  let localName
  let songName = '无音乐 · 视觉跟练'
  let duration = 30
  let cues = []
  let selectedTrack = null
  let elapsed = 0
  let startedAt = 0
  let frame
  let phase = 'setup'
  let playRequest = 0
  let loadTimer

  for (const track of practiceTracks) songs.add(new Option(track.name, track.id), songs.options[0])
  songs.value = 'morning-beauty'
  const hasMusic = () => songs.value !== 'none'

  function close() {
    playRequest++
    cancelAnimationFrame(frame)
    clearTimeout(loadTimer)
    audio.pause()
    phase = 'setup'
    document.body.classList.remove('practice-active', 'practice-open')
  }

  function open() {
    close()
    document.body.classList.add('practice-open')
    $('practice-setup').hidden = false
    $('practice-stage').hidden = true
    navigate('practice')
    selectSong()
  }

  function formatTime(seconds) {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, '0')}`
  }

  function showMusicInfo() {
    $('practice-file-status').textContent = `已选：${songName}。完整播放 ${formatTime(duration)}。`
  }

  function draw() {
    const moment = practiceMoment(cues, elapsed, duration)
    const shownPhase = phase === 'paused' ? 'paused' : phase === 'loading' ? 'loading' : moment.phase
    $('practice-stage').dataset.phase = shownPhase
    $('practice-stage').dataset.flower = moment.cue ? 'tight' : 'open'
    $('practice-time').textContent = `${formatTime(moment.time)} / ${formatTime(duration)}`
    $('practice-count').textContent = `已播放 ${moment.count} 次提示`
    $('practice-progress').style.width = `${moment.progress * 100}%`
    $('practice-hold').style.strokeDasharray = `${moment.cue?.tap ? 0 : moment.hold} 1`
    const labels = {
      prepare: ['准备', '提示落到圆环时夹紧'],
      tight: ['夹紧', moment.cue?.tap ? '瞬间夹紧，随后放松' : '保持至长条结束'],
      relax: ['放松', '等下一个金色提示'],
      paused: ['已暂停', '点击继续，从这里接着练'],
      loading: ['准备音乐', '正在等待音频播放'],
      complete: ['跟练结束', '提示次数按播放进度记录，不代表动作完成情况']
    }
    const [title, detail] = labels[shownPhase]
    if ($('practice-cue').textContent !== title) $('practice-cue').textContent = title
    if ($('practice-cue-detail').textContent !== detail) $('practice-cue-detail').textContent = detail
    $('practice-pause').textContent = phase === 'paused' ? '继续' : '暂停'
    $('practice-pause').hidden = phase === 'complete'
    $('practice-again').hidden = phase !== 'complete'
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
    cancelAnimationFrame(frame)
    audio.pause()
    elapsed = duration
    phase = 'complete'
    draw()
  }

  function tick() {
    if (phase !== 'running') return
    elapsed = hasMusic() ? audio.currentTime : (performance.now() - startedAt) / 1000
    if (elapsed >= duration) { finish(); return }
    draw()
    frame = requestAnimationFrame(tick)
  }

  function pause(message) {
    if (!['running', 'loading'].includes(phase)) return
    if (phase === 'running') elapsed = hasMusic() ? audio.currentTime : (performance.now() - startedAt) / 1000
    playRequest++
    cancelAnimationFrame(frame)
    audio.pause()
    phase = 'paused'
    draw()
    if (message) $('practice-cue-detail').textContent = message
  }

  async function run() {
    const request = ++playRequest
    phase = 'loading'
    draw()
    if (hasMusic()) {
      try { await audio.play() }
      catch {
        if (request === playRequest) {
          pause('音乐未能播放。可点击继续重试，或退出重新选择音频。')
        }
        return
      }
    }
    if (request !== playRequest || document.hidden || phase !== 'loading') {
      if (phase !== 'running') audio.pause()
      return
    }
    startedAt = performance.now() - elapsed * 1000
    phase = 'running'
    tick()
  }

  function start() {
    cancelAnimationFrame(frame)
    audio.pause()
    elapsed = 0
    if (hasMusic()) audio.currentTime = 0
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

  function selectMusic(url, name, track = null) {
    clearTimeout(loadTimer)
    playRequest++
    audio.pause()
    audio.removeAttribute('src')
    duration = 30
    songName = name
    selectedTrack = track
    $('practice-lyrics-note').hidden = !track
    $('practice-start').disabled = Boolean(url)
    $('practice-start').textContent = url ? '正在读取音频…' : '开始 30 秒跟练'
    $('practice-file-status').textContent = url ? '正在读取音频…' : '本地文件只在此设备播放，不会上传。'
    if (url) {
      audio.src = url
      loadTimer = setTimeout(() => {
        if (!audio.readyState) $('practice-file-status').textContent = '音频读取时间较长，请更换文件，或选择无音乐跟练。'
      }, 8000)
    }
    audio.load()
  }

  function selectSong() {
    if (songs.value === 'local') { selectMusic(localUrl, localName); return }
    const track = practiceTracks.find(item => item.id === songs.value)
    selectMusic(track?.src, track?.name ?? '无音乐 · 视觉跟练', track)
  }
  songs.addEventListener('change', selectSong)
  $('practice-file').addEventListener('change', event => {
    const file = event.target.files[0]
    if (!file) return
    if (localUrl) URL.revokeObjectURL(localUrl)
    localUrl = URL.createObjectURL(file)
    localName = file.name
    let option = songs.querySelector('[value="local"]')
    if (!option) { option = new Option('', 'local'); songs.add(option) }
    option.textContent = file.name
    songs.value = 'local'
    selectMusic(localUrl, file.name)
    event.target.value = ''
  })
  audio.addEventListener('loadedmetadata', () => {
    clearTimeout(loadTimer)
    if (!hasMusic()) return
    if (!Number.isFinite(audio.duration) || audio.duration < 6) {
      $('practice-file-status').textContent = '请选择至少 6 秒的普通音频文件。'
      return
    }
    duration = audio.duration
    $('practice-start').disabled = false
    $('practice-start').textContent = `开始完整跟练 · ${formatTime(duration)}`
    showMusicInfo()
  })
  audio.addEventListener('error', () => {
    clearTimeout(loadTimer)
    if (!hasMusic()) return
    $('practice-file-status').textContent = '无法读取这个音频，请更换 MP3、M4A 或 WAV 文件。'
    $('practice-start').disabled = true
    pause('音乐读取失败，请退出重新选择音频。')
  })
  audio.addEventListener('ended', () => { if (phase === 'running') finish() })
  audio.addEventListener('seeked', () => {
    if (phase === 'paused') { elapsed = audio.currentTime; draw() }
  })
  audio.addEventListener('pause', () => {
    if (phase !== 'running') return
    if (audio.ended) finish()
    else pause('音乐已暂停，点击继续。')
  })
  $('local-practice').addEventListener('click', open)
  $('practice-start').addEventListener('click', start)
  $('practice-pause').addEventListener('click', () => { if (phase === 'paused') run(); else pause() })
  $('practice-again').addEventListener('click', start)
  $('practice-exit').addEventListener('click', open)
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
  window.addEventListener('blur', () => pause())
  window.addEventListener('resize', () => { if (phase !== 'setup') draw() })

  for (let flower = 0; flower < 6; flower++) {
    const blossom = document.createElement('span')
    blossom.className = 'practice-flower'
    for (let petal = 0; petal < 24; petal++) {
      const leaf = document.createElement('i')
      leaf.style.setProperty('--petal-angle', `${petal * 15}deg`)
      blossom.append(leaf)
    }
    document.querySelector('.practice-flowers').append(blossom)
  }
  return { close }
}
