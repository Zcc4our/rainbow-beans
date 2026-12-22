export const colors = [
  { id: 'orange', label: '橙色' },
  { id: 'brown', label: '棕色' },
  { id: 'green', label: '绿色' },
  { id: 'yellow', label: '黄色' },
  { id: 'blue', label: '蓝色' },
  { id: 'red', label: '红色' }
]

export const lobby = (match = 0) => ({ phase: 'lobby', match, turn: 0 })

function newMatch(match, random) {
  return {
    phase: 'prepare',
    match,
    turn: 0,
    boards: [0, 1].map(seat => Array.from({ length: 24 }, (_, index) => ({
      id: seat * 24 + index,
      color: colors[Math.floor(random() * colors.length)].id
    }))),
    trays: [[], []],
    ready: [false, false],
    chooser: null,
    color: null,
    targets: [],
    winner: null,
    replay: null
  }
}

export function requiredBeans(state) {
  if (state.phase !== 'discard' && state.phase !== 'settling') return []
  return state.boards[1 - state.chooser].filter(bean => state.targets.includes(bean.id))
}

export function canRattle(state, seat) {
  return (state.phase === 'prepare' && !state.ready[seat])
    || (state.phase === 'discard' && seat !== state.chooser)
}

function result(state) {
  const [host, guest] = state.boards.map(board => board.length)
  if (host && guest) return null
  return { ...state, phase: 'result', winner: host === guest ? null : Number(!host) }
}

function moveBeans(state, seat, beans) {
  const ids = new Set(beans.map(bean => bean.id))
  const boards = [...state.boards]
  const trays = [...state.trays]
  boards[seat] = boards[seat].filter(bean => !ids.has(bean.id))
  trays[seat] = [...trays[seat], ...beans]
  return { ...state, boards, trays }
}

function advance(state) {
  return result(state) ?? {
    ...state, phase: 'choose', chooser: 1 - state.chooser, color: null, targets: [], turn: state.turn + 1
  }
}

export function applyAction(state, seat, action, random = Math.random) {
  if (!action || action.match !== state.match || action.turn !== state.turn || action.phase !== state.phase) return state
  switch (action.type) {
    case 'start':
      return seat === 0 && state.phase === 'lobby' ? newMatch(state.match + 1, random) : state
    case 'drop': {
      if (!canRattle(state, seat) || !Array.isArray(action.ids) || !action.ids.length || action.ids.length > 24) return state
      const eligible = state.phase === 'prepare' ? state.boards[seat] : requiredBeans(state)
      const beans = eligible.filter(bean => action.ids.includes(bean.id))
      return beans.length === action.ids.length ? moveBeans(state, seat, beans) : state
    }
    case 'ready': {
      if (state.phase !== 'prepare' || state.ready[seat]) return state
      const ready = [...state.ready]
      ready[seat] = true
      const prepared = { ...state, ready }
      if (!ready.every(Boolean)) return prepared
      const dropped = state.trays[0].length + state.trays[1].length
      const boards = state.boards.map((board, player) =>
        [...board, ...state.trays[player]].sort((first, second) => first.id - second.id)
      )
      return { ...prepared, boards, trays: [[], []], phase: 'choose', chooser: dropped % 2 ? 0 : 1, turn: 1 }
    }
    case 'color': {
      if (state.phase !== 'choose' || seat !== state.chooser || !colors.some(color => color.id === action.color)) return state
      const board = state.boards[1 - seat]
      const last = board.findLastIndex(bean => bean.color === action.color)
      const targets = last < 0 ? [] : board.slice(last).map(bean => bean.id)
      return { ...state, phase: 'attack', color: action.color, targets }
    }
    case 'begin-discard':
      return state.phase === 'attack' && seat !== state.chooser
        ? { ...state, phase: 'discard' } : state
    case 'finish':
      if (state.phase !== 'discard' || seat === state.chooser) return state
      return requiredBeans(state).length ? { ...state, phase: 'settling' } : advance(state)
    case 'landed':
      return state.phase === 'settling' && seat !== state.chooser
        ? advance(moveBeans(state, seat, requiredBeans(state))) : state
    case 'rematch':
      return state.phase === 'result' && seat === 0 && state.replay === null
        ? { ...state, replay: 'pending' } : state
    case 'wait':
      return state.phase === 'result' && seat === 1 && state.replay === 'pending'
        ? { ...state, replay: 'waiting' } : state
    case 'accept':
      return state.phase === 'result' && seat === 1 && state.replay
        ? newMatch(state.match + 1, random) : state
    case 'switch':
      return state.phase === 'result' && seat === 0 ? lobby(state.match) : state
    default:
      return state
  }
}

export function command(state, type, fields = {}) {
  return { type, match: state.match, turn: state.turn, phase: state.phase, ...fields }
}
