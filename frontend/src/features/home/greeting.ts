/** By the browser's own clock: morning until noon, afternoon until 6 pm, then evening. */
export function greeting(now = new Date()) {
  const h = now.getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}
