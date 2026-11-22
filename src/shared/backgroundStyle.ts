import type { Asset, BackgroundFit, BackgroundStyle, Project } from './model'

/**
 * How every background picture is laid out on the screen. A story without a saved style keeps Ren'Py's own
 * behaviour: the picture at its real size, centred at the bottom, black behind it.
 */
export const DEFAULT_BACKGROUND_STYLE: BackgroundStyle = { color: '#000000', fit: 'original', xalign: 0.5, yalign: 1, blur: 0 }

export const BACKGROUND_FIT_OPTIONS: { value: BackgroundFit; label: string; hint: string }[] = [
  { value: 'original', label: 'Real size', hint: 'The picture at its own size; empty space shows the colour' },
  { value: 'contain', label: 'Fit', hint: 'As large as possible with the whole picture visible' },
  { value: 'cover', label: 'Fill', hint: 'Covers the whole screen; edges may be cut off' },
  { value: 'fill', label: 'Stretch', hint: 'Stretched to exactly the screen size' }
]

export const MAX_BACKGROUND_BLUR = 64

export function backgroundStyleOf(project: Pick<Project, 'backgroundStyle'>): BackgroundStyle {
  return project.backgroundStyle ?? DEFAULT_BACKGROUND_STYLE
}

/** How one background picture is laid out: its own setting when it has one, otherwise the story-wide one. */
export function backgroundStyleFor(project: Pick<Project, 'backgroundStyle'>, asset: Pick<Asset, 'display'> | null | undefined): BackgroundStyle {
  return asset?.display ?? backgroundStyleOf(project)
}

export function zoomOf(style: BackgroundStyle): number {
  const z = style.zoom
  return z === undefined || !Number.isFinite(z) || z <= 0 ? 1 : z
}

export function isDefaultBackgroundStyle(style: BackgroundStyle | undefined): boolean {
  if (!style) return true
  const d = DEFAULT_BACKGROUND_STYLE
  return (
    style.color.toLowerCase() === d.color &&
    style.fit === d.fit &&
    style.xalign === d.xalign &&
    style.yalign === d.yalign &&
    style.blur <= 0 &&
    zoomOf(style) === 1
  )
}

/**
 * Where the picture lands on a screen of `width` × `height`, in screen pixels, the way the game places it:
 * scaled by the scaling mode, then by the zoom, then aligned (0 = left/top, 1 = right/bottom).
 * A picture without a known size is treated as screen-sized.
 */
export function backgroundBox(
  style: BackgroundStyle,
  picture: { width: number | null; height: number | null },
  width: number,
  height: number
): { left: number; top: number; width: number; height: number } {
  const aw = picture.width && picture.width > 0 ? picture.width : width
  const ah = picture.height && picture.height > 0 ? picture.height : height
  let w = aw
  let h = ah
  if (style.fit === 'contain' || style.fit === 'cover') {
    const s = style.fit === 'contain' ? Math.min(width / aw, height / ah) : Math.max(width / aw, height / ah)
    w = aw * s
    h = ah * s
  } else if (style.fit === 'fill') {
    w = width
    h = height
  }
  const z = zoomOf(style)
  w *= z
  h *= z
  const x = Math.min(1, Math.max(0, style.xalign))
  const y = Math.min(1, Math.max(0, style.yalign))
  return { left: (width - w) * x, top: (height - h) * y, width: w, height: h }
}

/** The blurred copy behind the picture only shows when the picture can leave empty space. */
export function blurApplies(style: BackgroundStyle): boolean {
  return style.blur > 0 && (style.fit === 'original' || style.fit === 'contain' || zoomOf(style) < 1)
}
