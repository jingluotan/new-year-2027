// The round cursor rests out of sight after a while without movement and comes back with the next one.
// `busy`: while it is true (the camera hand is in use) it stays.
export const REST = 2500
export function restingCursor(cursor, busy = () => false) {
  let timer, x, y
  const wait = () => { clearTimeout(timer); timer = setTimeout(() => busy() ? wait() : cursor.classList.remove('on'), REST) }
  return {
    // Chrome repeats the last place when the page changes under the mouse; that is no movement.
    move(nx, ny) {
      if (nx === x && ny === y) return
      x = nx; y = ny
      cursor.style.transform = `translate3d(${x}px,${y}px,0)`
      cursor.classList.add('on')
      wait()
    },
    hide() { if (!busy()) { clearTimeout(timer); cursor.classList.remove('on') } },
  }
}
