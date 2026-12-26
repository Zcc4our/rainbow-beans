import morningBeauty from './assets/practice/morning-beauty.mp3'
import timing from './practice-cues.json'
import lyrics from './practice-lyrics.json'

export const practiceTracks = [
  { id: 'morning-beauty', name: '早安，晨之美！', src: morningBeauty, byteLength: 879222, ...timing['morning-beauty'], lyrics: lyrics['morning-beauty'] }
]
