import { canRattle, colors, requiredBeans } from './game.js'
import { unlockAudio } from './audio.js'

const table = document.querySelector('#table')
const rack = document.querySelector('#rack')
const tray = document.querySelector('#tray')
const trayHint = document.querySelector('#tray-hint')
const palette = document.querySelector('#palette')
const maxSoundSpeed = 2.1
const settleSpeed = 0.65
const layer = document.createElement('div')
layer.className = 'ghost-layer'
layer.setAttribute('aria-hidden', 'true')
document.body.append(layer)

const labels = Object.fromEntries(colors.map(({ id, label }) => [id, label]))
const swatches = new Map()
for (const { id, label } of colors) {
  const button = document.createElement('button')
  button.className = 'swatch'
  button.type = 'button'
  button.dataset.swatch = id
  const candy = document.createElement('i')
  candy.className = 'candy'
  candy.dataset.color = id
  candy.setAttribute('aria-hidden', 'true')
  button.append(candy, label)
  palette.append(button)
  swatches.set(id, button)
}

function trayPoint(index) {
  // Space the beans in a spiral so a full pile stays inside the curved rim.
  const angle = index * Math.PI * (3 - Math.sqrt(5))
  const radius = 6 * Math.sqrt(index)
  return {
    x: 50 + Math.cos(angle) * radius,
    y: 50 + Math.sin(angle) * radius,
    angle: (index * 31) % 100 - 50
  }
}

function positionTrayBean(button, { x, y, angle }) {
  button.style.setProperty('--left', x + '%')
  button.style.setProperty('--top', y + '%')
  button.style.setProperty('--angle', angle + 'deg')
}

function beanButton(bean, zone, index, position) {
  const button = document.createElement('button')
  button.className = 'candy bean'
  button.type = 'button'
  button.dataset.id = bean.id
  button.dataset.color = bean.color
  button.dataset.zone = zone
  button.setAttribute('aria-label', `${labels[bean.color]}豆，第 ${index + 1} 颗`)
  if (zone === 'tray') positionTrayBean(button, position ?? trayPoint(index))
  return button
}

function ghostOf(bean) {
  const rect = bean.getBoundingClientRect()
  const ghost = document.createElement('div')
  ghost.className = 'candy ghost'
  ghost.dataset.color = bean.dataset.color
  Object.assign(ghost.style, {
    left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px'
  })
  layer.append(ghost)
  return { ghost, rect }
}

export function mountTable({ act, rattle }) {
  const trayPositions = new Map()
  let key
  let canMove = false
  let preparation = false
  let drag
  let animation

  function endDrag() {
    if (!drag) return
    const previous = drag
    drag = undefined
    previous.items.forEach(({ bean, ghost }) => {
      bean.classList.remove('held')
      ghost.remove()
    })
    tray.classList.remove('hovered')
    if (table.hasPointerCapture(previous.pointer)) table.releasePointerCapture(previous.pointer)
  }

  function cancelAnimation() {
    if (!animation) return
    const old = animation
    animation = undefined
    clearInterval(old.soundTimer)
    old.motions.forEach(({ bean, ghost, motion }) => {
      motion.cancel()
      bean.classList.remove('held')
      ghost.remove()
    })
  }

  function reset() {
    endDrag()
    cancelAnimation()
    trayPositions.clear()
    key = undefined
  }

  function animateDrop(ids, existing, stamp) {
    if (animation?.stamp === stamp) return
    const trayRect = tray.getBoundingClientRect()
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const motions = ids.map((id, index) => {
      const bean = rack.querySelector(`[data-id="${id}"]`)
      const { ghost, rect } = ghostOf(bean)
      const point = trayPoint(existing + index)
      const dx = trayRect.left + trayRect.width * point.x / 100 - (rect.left + rect.width / 2)
      const dy = trayRect.top + trayRect.height * point.y / 100 - (rect.top + rect.height / 2)
      bean.classList.add('held')
      const motion = ghost.animate([
        { transform: 'translate(0, 0)' },
        { transform: `translate(${dx}px, ${dy}px) rotate(${point.angle}deg)` }
      ], { duration: reducedMotion ? 0 : Math.hypot(dx, dy) / settleSpeed, easing: 'linear', fill: 'forwards' })
      return { bean, ghost, motion }
    })
    const pending = { stamp, motions, soundTimer: undefined }
    animation = pending
    const speed = settleSpeed / maxSoundSpeed
    if (!reducedMotion) {
      const roll = () => {
        const moving = motions.filter(({ motion }) => motion.playState === 'running').length
        if (moving) rattle(moving, speed, 0.24)
      }
      roll()
      pending.soundTimer = setInterval(roll, 55)
    }
    Promise.allSettled(motions.map(({ motion }) => motion.finished)).then(() => {
      if (animation !== pending) return
      clearInterval(pending.soundTimer)
      rattle(motions.length, speed, 0.3, true)
      act('landed')
    })
  }

  function render(state, seat, online) {
    const mine = state.boards[seat]
    const discarded = state.trays[seat]
    const newKey = [state.match, mine.map(bean => bean.id).join(','), discarded.map(bean => bean.id).join(',')].join(':')
    const refocus = key !== newKey && rack.contains(document.activeElement)
    canMove = online && canRattle(state, seat)
    preparation = state.phase === 'prepare'
    if (!canMove) endDrag()
    if (state.phase !== 'settling' || key !== newKey) cancelAnimation()
    if (key !== newKey) {
      endDrag()
      for (const id of trayPositions.keys()) {
        if (!discarded.some(bean => bean.id === id)) trayPositions.delete(id)
      }
      rack.replaceChildren(...mine.map((bean, index) => beanButton(bean, 'rack', index)))
      tray.replaceChildren(trayHint, ...discarded.map((bean, index) => beanButton(bean, 'tray', index, trayPositions.get(bean.id))))
      key = newKey
    }
    const defending = seat !== state.chooser
    const required = new Set(defending ? requiredBeans(state).map(bean => bean.id) : [])
    for (const bean of rack.children) {
      const marked = required.has(Number(bean.dataset.id))
      bean.classList.toggle('required', marked)
      bean.disabled = !canMove || (!preparation && !marked)
    }
    for (const bean of tray.querySelectorAll('.bean')) bean.disabled = !canMove
    if (refocus) (rack.querySelector('.bean:not(:disabled)') ?? document.querySelector('#turn-action')).focus({ preventScroll: true })
    tray.classList.toggle('active', canMove)
    trayHint.textContent = canMove ? '拖到盘里' : '暂无弃豆'
    trayHint.hidden = discarded.length > 0
    for (const [color, button] of swatches) {
      button.disabled = !online || state.phase !== 'choose' || defending
      button.classList.toggle('selected', state.color === color)
    }
    if (state.phase === 'settling' && defending) {
      animateDrop([...required], discarded.length, `${state.match}:${state.turn}`)
    }
  }

  function startDrag(event) {
    const bean = event.target.closest('.bean')
    if (drag || !canMove || !bean || bean.disabled || event.button !== 0) return
    event.preventDefault()
    unlockAudio()
    const fromRack = bean.dataset.zone === 'rack'
    let beans = [bean]
    if (fromRack && !preparation) {
      const available = [...rack.querySelectorAll('.required')]
      beans = available.slice(available.indexOf(bean))
    }
    const items = beans.map(item => {
      const { ghost, rect } = ghostOf(item)
      item.classList.add('held')
      return { bean: item, ghost, rect }
    })
    drag = {
      pointer: event.pointerId,
      items,
      fromRack,
      originX: event.clientX,
      originY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      lastSound: -Infinity,
      speed: 0
    }
    table.setPointerCapture(event.pointerId)
  }

  function dropPoint(rect, bounds, event) {
    const dx = event.clientX - drag.originX
    const dy = event.clientY - drag.originY
    return {
      x: 100 * (rect.left + rect.width / 2 + dx - bounds.left) / bounds.width,
      y: 100 * (rect.top + rect.height / 2 + dy - bounds.top) / bounds.height
    }
  }

  function droppedIds(event) {
    if (!drag.fromRack) return []
    const bounds = tray.getBoundingClientRect()
    return drag.items.filter(({ rect }) => {
      const { x, y } = dropPoint(rect, bounds, event)
      return Math.hypot(x - 50, y - 50) <= 50
    }).map(({ bean }) => Number(bean.dataset.id))
  }

  function rearrangeTrayBean(event) {
    if (Math.hypot(event.clientX - drag.originX, event.clientY - drag.originY) < 2) return false
    const [{ rect, bean }] = drag.items
    const bounds = tray.getBoundingClientRect()
    const { x, y } = dropPoint(rect, bounds, event)
    const distance = Math.hypot(x - 50, y - 50)
    if (distance > 50) return false
    // Keep the whole bean inside the rim even on a narrow display.
    const scale = Math.max(1, distance / 30)
    const position = {
      x: 50 + (x - 50) / scale,
      y: 50 + (y - 50) / scale,
      angle: Number.parseFloat(bean.style.getPropertyValue('--angle'))
    }
    trayPositions.set(Number(bean.dataset.id), position)
    positionTrayBean(bean, position)
    return true
  }

  table.addEventListener('pointerdown', startDrag)
  table.addEventListener('pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return
    const dx = event.clientX - drag.originX
    const dy = event.clientY - drag.originY
    tray.classList.toggle('hovered', droppedIds(event).length > 0)
    for (const { ghost } of drag.items) ghost.style.transform = `translate(${dx}px, ${dy}px)`
    const distance = Math.hypot(event.clientX - drag.lastX, event.clientY - drag.lastY)
    const time = Math.max(8, event.timeStamp - drag.lastTime)
    const speed = Math.min(1, distance / time / maxSoundSpeed)
    drag.speed = 0.45 * drag.speed + 0.55 * speed
    if (distance > 0.45 && event.timeStamp - drag.lastSound >= 50) {
      rattle(drag.items.length, drag.speed, drag.fromRack ? 0 : 0.28)
      drag.lastSound = event.timeStamp
    }
    drag.lastX = event.clientX
    drag.lastY = event.clientY
    drag.lastTime = event.timeStamp
  })
  table.addEventListener('pointerup', event => {
    if (!drag || drag.pointer !== event.pointerId) return
    const ids = droppedIds(event)
    const moved = !drag.fromRack && rearrangeTrayBean(event)
    const speed = drag.speed
    endDrag()
    if (ids.length || moved) rattle(ids.length || 1, speed, 0.24, true)
    if (ids.length) act('drop', { ids })
  })
  table.addEventListener('pointercancel', endDrag)
  table.addEventListener('lostpointercapture', event => {
    if (drag?.pointer === event.pointerId) endDrag()
  })
  table.addEventListener('click', event => {
    const button = event.target.closest('button')
    if (!button || button.disabled) return
    if (button.dataset.swatch) act('color', { color: button.dataset.swatch })
    if (event.detail !== 0 || !canMove) return
    if (button.dataset.zone === 'rack') {
      rattle(1, 0.35, 0.24, true)
      act('drop', { ids: [Number(button.dataset.id)] })
    }
    if (button.dataset.zone === 'tray') rattle(1, 0.44, 0.28)
  })

  return { render, reset }
}
