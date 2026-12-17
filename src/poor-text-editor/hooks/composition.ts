// The browser must own the live DOM during IME. Record its temporary edits
// so React gets its original text and node identities back before committing.
export function observeComposition(root: HTMLElement) {
  const mutations: MutationRecord[] = []
  const observer = new MutationObserver(records => mutations.push(...records))
  observer.observe(root, { characterData: true, characterDataOldValue: true, childList: true, subtree: true })
  // Chromium can move an IME replacement into the first non-editable widget
  // and lose compositionend. Give the IME a real text caret at the selection.
  const selection = root.ownerDocument.getSelection()
  if (selection?.rangeCount && !selection.isCollapsed && root.contains(selection.anchorNode)
    && root.contains(selection.focusNode)) {
    const range = selection.getRangeAt(0)
    range.deleteContents()
    const caret = root.ownerDocument.createTextNode('\u200b')
    range.insertNode(caret)
    selection.collapse(caret, 1)
  }
  return () => {
    mutations.push(...observer.takeRecords())
    observer.disconnect()
    for (const change of mutations.reverse()) {
      const { target, oldValue, nextSibling, addedNodes, removedNodes } = change
      const element = target instanceof Element ? target : target.parentElement
      if (element?.closest('[data-word]')) continue
      if (change.type === 'characterData') {
        target.nodeValue = oldValue
      } else {
        for (const node of addedNodes) {
          if (node.parentNode === target) target.removeChild(node)
        }
        for (const node of removedNodes) {
          target.insertBefore(node, nextSibling?.parentNode === target ? nextSibling : null)
        }
      }
    }
  }
}
