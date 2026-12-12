// Required elements are defined by the standalone template and its fragments.
export function $<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const element = root.querySelector<T>(selector)
  if (!element) throw Error('Missing player element ' + selector)
  return element
}
