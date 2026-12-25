import { contrastRatio } from '@vereinsfunk/domain'
import { z } from 'zod'

const WHITE = '#ffffff'
const INK = '#14221d'
const BLACK = '#000000'
// Kartenflaeche (card in main.css). Was hier als Schrift reicht, traegt auch weisse Schrift.
const CARD_BACKGROUND = '#fcfcf8'
const MIN_TEXT_CONTRAST = 4.5
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

export interface SidebarPalette {
  surface: string
  onSurface: string
  actionSurface: string
  onAction: string
}

function readableForeground(background: string) {
  const preferred = contrastRatio(WHITE, background) >= contrastRatio(INK, background) ? WHITE : INK
  if (contrastRatio(preferred, background) >= MIN_TEXT_CONTRAST) return preferred
  // Mittlere Helligkeit: weder Weiss noch ink reicht. Von Weiss und Schwarz reicht immer eines.
  return contrastRatio(WHITE, background) >= MIN_TEXT_CONTRAST ? WHITE : BLACK
}

export function deriveSidebarPalette(primaryColor: string, accentColor: string): SidebarPalette {
  const primary = HEX_COLOR.test(primaryColor) ? primaryColor : INK
  const accent = HEX_COLOR.test(accentColor) ? accentColor : WHITE

  // Die Marke bestimmt die Flaechen. Die Textfarbe richtet sich jeweils nach der konkreten
  // Flaeche: auf einem hellen Blau ist dunkle Schrift lesbarer, auf einem dunklen Vereinsrot
  // weisse. Dasselbe gilt unabhaengig fuer die Akzentflaeche des CTA.
  return {
    surface: primary,
    onSurface: readableForeground(primary),
    actionSurface: accent,
    onAction: readableForeground(accent),
  }
}

const BrandColorsSchema = z.strictObject({
  primaryColor: z.string().regex(HEX_COLOR),
  accentColor: z.string().regex(HEX_COLOR),
})

export type BrandColors = z.infer<typeof BrandColorsSchema>

// Fuer das Cookie vf-brand: der Wert kommt aus dem Browser und landet in einem style-Attribut.
export function parseBrandColors(candidate: unknown): BrandColors | null {
  const parsed = BrandColorsSchema.safeParse(candidate)
  return parsed.success ? parsed.data : null
}

/** CSS-Variablen fuer <html>; die Standardwerte stehen in main.css. */
export function brandVariables(colors: BrandColors): Record<string, string> {
  const palette = deriveSidebarPalette(colors.primaryColor, colors.accentColor)
  return {
    '--brand': palette.surface,
    '--on-brand': palette.onSurface,
    '--brand-accent': palette.actionSurface,
    '--on-brand-accent': palette.onAction,
    // Knoepfe und Auswahl (Rolle primary): zu helle Vereinsfarben weichen auf ink aus.
    '--brand-strong': contrastRatio(palette.surface, CARD_BACKGROUND) >= MIN_TEXT_CONTRAST ? palette.surface : INK,
  }
}

// Klassen der Leiste in der Vereinsfarbe. Alles leitet sich von der Textfarbe der Flaeche ab
// (current) und passt damit zu heller wie dunkler Marke.
export const brandSidebarClasses = {
  muted: '',
  quiet: '',
  panel: 'border-current/30 bg-current/[.06]',
  divider: 'bg-current/30',
  select: 'text-on-brand [&_svg]:text-on-brand',
  nav: 'hover:bg-current/[.07]',
  activeNav: '!bg-current/[.11]',
  footer: 'border-current/30',
}

export type SidebarClasses = typeof brandSidebarClasses
