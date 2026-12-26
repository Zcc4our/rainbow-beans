import sweetSpot from './assets/practice/sweet-spot.mp3'
import bb88 from './assets/practice/bb88.mp3'
import morningBeauty from './assets/practice/morning-beauty.mp3'
import offSeasonZoo from './assets/practice/off-season-zoo.mp3'
import timing from './practice-cues.json'
import lyrics from './practice-lyrics.json'

export const practiceTracks = [
  { id: 'sweet-spot', name: 'Sweet Spot', src: sweetSpot, ...timing['sweet-spot'], lyrics: lyrics['sweet-spot'] },
  { id: 'bb88', name: 'BB88', src: bb88, ...timing.bb88, lyrics: lyrics.bb88 },
  { id: 'morning-beauty', name: '早安，晨之美！', src: morningBeauty, ...timing['morning-beauty'], lyrics: lyrics['morning-beauty'] },
  { id: 'off-season-zoo', name: '淡季动物园', src: offSeasonZoo, ...timing['off-season-zoo'], lyrics: lyrics['off-season-zoo'] }
]
