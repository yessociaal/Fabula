import type { BackgroundFit, BackgroundStyle, Project } from './model'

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

export function isDefaultBackgroundStyle(style: BackgroundStyle | undefined): boolean {
  if (!style) return true
  const d = DEFAULT_BACKGROUND_STYLE
  return (
    style.color.toLowerCase() === d.color &&
    style.fit === d.fit &&
    style.xalign === d.xalign &&
    style.yalign === d.yalign &&
    style.blur <= 0
  )
}

/** The blurred copy behind the picture only shows when the picture can leave empty space. */
export function blurApplies(style: BackgroundStyle): boolean {
  return style.blur > 0 && (style.fit === 'original' || style.fit === 'contain')
}
