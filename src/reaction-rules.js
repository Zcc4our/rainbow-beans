export function createReactionMatch(mode) {
  return {
    mode,
    phase: 'ready',
    ready: [false, false],
    responses: [null, null],
    scores: [0, 0],
    rounds: [],
    lastRound: null
  }
}

export function readyReaction(state, player) {
  if (player !== 0 && (player !== 1 || state.mode !== 'duo')) return state
  if (!['ready', 'round-result', 'early', 'paused'].includes(state.phase)) return state
  const ready = state.phase === 'ready' ? [...state.ready] : [false, false]
  if (ready[player]) return state
  ready[player] = true
  const started = state.mode === 'solo' ? ready[0] : ready.every(Boolean)
  return { ...state, ready, responses: [null, null], phase: started ? 'waiting' : 'ready' }
}

export function signalReaction(state) {
  return state.phase === 'waiting' ? { ...state, phase: 'signal' } : state
}

function finishRound(state, times, winner, reason, offender = null) {
  const lastRound = { number: state.rounds.length + 1, times, winner, reason, offender }
  const scores = [...state.scores]
  if (winner !== null) scores[winner]++
  const rounds = state.mode === 'solo' || winner !== null ? [...state.rounds, lastRound] : state.rounds
  const complete = state.mode === 'solo' ? rounds.length === 5 : scores.some(score => score === 3)
  return { ...state, scores, rounds, lastRound, phase: complete ? 'complete' : 'round-result' }
}

export function respondReaction(state, player, elapsed) {
  if (player !== 0 && (player !== 1 || state.mode !== 'duo')) return state
  if (!['waiting', 'signal'].includes(state.phase) || !Number.isFinite(elapsed)) return state
  if (state.responses[player] !== null) return state
  if (state.phase === 'waiting' || elapsed < 0) {
    if (state.mode === 'solo') return { ...state, phase: 'early' }
    return finishRound(state, [null, null], 1 - player, 'early', player)
  }
  const responses = [...state.responses]
  responses[player] = Math.round(elapsed)
  if (state.mode === 'solo') return finishRound(state, responses, null, 'normal')
  if (responses.some(time => time === null)) return { ...state, responses }
  const winner = responses[0] === responses[1] ? null : Number(responses[1] < responses[0])
  return finishRound(state, responses, winner, winner === null ? 'tie' : 'normal')
}

export function expireReaction(state) {
  if (state.mode !== 'duo' || state.phase !== 'signal') return state
  const winner = state.responses.every(time => time === null) ? null : Number(state.responses[0] === null)
  return finishRound(state, state.responses, winner, 'timeout')
}

export function pauseReaction(state) {
  return ['ready', 'waiting', 'signal'].includes(state.phase)
    ? { ...state, phase: 'paused', ready: [false, false], responses: [null, null] } : state
}

export function reactionAverage(rounds) {
  if (!rounds.length) return null
  return Math.round(rounds.reduce((sum, round) => sum + round.times[0], 0) / rounds.length)
}
