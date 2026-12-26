export function lyricAt(lines, time) {
  let index = -1
  for (let i = 0; i < lines.length && lines[i].at <= time; i++) index = i
  return {
    current: index >= 0 && time < lines[index].end ? lines[index].text : '',
    next: lines[index + 1]?.text ?? ''
  }
}
