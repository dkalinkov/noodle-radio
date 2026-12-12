import { $ } from '../../shared/dom.js'
const burst = Array.from({ length: 32 }, (_, i) => {
  const a = (i / 32) * Math.PI * 2,
    r = i % 2 ? 54 : 68
  return (i ? 'L' : 'M') + (70 + r * Math.cos(a)) + ' ' + (70 + r * Math.sin(a))
})
$('#burst').setAttribute('d', burst.join('') + 'Z')
