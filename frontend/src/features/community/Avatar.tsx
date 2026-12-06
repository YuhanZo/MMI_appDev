// A letter avatar whose color always comes out the same for a username.
const COLORS = ['#5B8DEF', '#E0703F', '#3BA776', '#B064D6', '#D4A72C', '#E05A7C', '#2FA3B5', '#7C8A99']

function colorOf(name: string): string {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return COLORS[hash % COLORS.length]
}

/** The username's first letter on its color; `title` shows the full name on hover. */
export default function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const letter = name.replace(/^sample-/, '').charAt(0).toUpperCase() || '?'
  return (
    <span
      className="community-avatar"
      title={name}
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.45, background: colorOf(name) }}
    >
      {letter}
    </span>
  )
}
