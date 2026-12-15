import notes from '../../../assets/samples/cues.json'
import keys from '../../../assets/samples/keys.json'
import touch from '../../../assets/samples/touch.json'
import dust from '../../../assets/samples/dust.json'

export const cues = { ...notes, ...keys, ...touch, ...dust }
export const extraTakes = Object.keys(touch)
export const dustTakes = Object.keys(dust)
