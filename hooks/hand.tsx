import type { ClientModule } from 'claude-code'

/**
 * Holds the pointer while a ball is dragged, so the transcript doesn't select text meanwhile.
 * The snow itself is drawn by snow.ts, which hears the pointer on its own.
 */
const Hand: ClientModule<null, true> = (_props, surface) => {
  const { Box } = surface.elements
  if (surface.state === undefined) {
    surface.onPointer(() => {})
    surface.setState(true)
  }
  return <Box width="100%" height="100%" />
}

export default Hand
