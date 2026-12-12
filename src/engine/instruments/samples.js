import notes from '../../../assets/samples/cues.json'
import keys from '../../../assets/samples/keys.json'
import touch from '../../../assets/samples/touch.json'

export const cues = { ...notes, ...keys, ...touch }
export const extraTakes = Object.keys(touch)
