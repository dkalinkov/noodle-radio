import notes from './cues.json'
import keys from './keys.json'
import touch from './touch.json'

export const cues = { ...notes, ...keys, ...touch }
export const extraTakes = Object.keys(touch)
