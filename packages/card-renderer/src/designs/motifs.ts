// Eigene Motive, je Kartentyp eines. Alle zeichnen auf 1000 x 1400 und werden von der Kartenform beschnitten.

const range = (count: number) => Array.from({ length: count }, (_, index) => index)

const group = (color: string, opacity: number, content: string) =>
  `<g fill="none" stroke="${color}" stroke-width="6" opacity="${opacity}">${content}</g>`

export const motifs = {
  // Stufen: ruhige Flaechen, unterschieden durch die Zahl der Streifen.
  bronze: (color: string) => group(color, 0.25, `<path d="M-100 620 L1100 200" stroke-width="70"/>`),
  silver: (color: string) => group(color, 0.3, range(2).map((i) => `<path d="M-100 ${560 + i * 150} L1100 ${140 + i * 150}" stroke-width="60"/>`).join('')),
  gold: (color: string) => group(color, 0.35, range(3).map((i) => `<path d="M-100 ${500 + i * 130} L1100 ${80 + i * 130}" stroke-width="52"/>`).join('')),
  // Neuzugang: Pfeile, die ins Bild fuehren.
  arrows: (color: string) => group(color, 0.35, range(5).map((i) => `<path d="M${-260 + i * 200} 80 L${i * 200} 460 L${-260 + i * 200} 840" stroke-width="44"/>`).join('')),
  // Spieler des Spiels: Scheinwerfer von oben.
  spotlight: (color: string) => `<g fill="${color}" opacity="0.18">${range(7).map((i) => `<path d="M500 -120 L${-420 + i * 290} 1000 L${-270 + i * 290} 1000 Z"/>`).join('')}</g>`,
  // Torschuetzenkoenig: Tornetz.
  net: (color: string) => group(color, 0.25, range(13).map((i) => `<path d="M${i * 160 - 600} 0 L${i * 160 + 300} 960 M${i * 160 + 300} 0 L${i * 160 - 600} 960" stroke-width="4"/>`).join('')),
  // Jubilaeum: Ringe wie Jahresringe.
  rings: (color: string) => group(color, 0.35, range(6).map((i) => `<circle cx="500" cy="440" r="${150 + i * 95}" stroke-width="${18 - i * 2}"/>`).join('')),
  // Saisonabschluss: Konfetti, fest verteilt statt zufaellig.
  confetti: (color: string) => `<g fill="${color}" opacity="0.6">${range(70)
    .map((i) => `<rect x="${(i * 373) % 980}" y="${(i * 211) % 900}" width="34" height="14" rx="3" transform="rotate(${(i * 47) % 180} ${(i * 373) % 980} ${(i * 211) % 900})"/>`)
    .join('')}</g>`,
  // Trainer: Taktiktafel.
  tactics: (color: string) => group(color, 0.3, `<circle cx="500" cy="440" r="170"/><path d="M0 440 H1000 M220 0 V170 H780 V0"/><path d="M150 800 C260 620 420 700 560 560" stroke-dasharray="24 18"/><path d="M790 250 l70 70 m0 -70 l-70 70 M120 210 l70 70 m0 -70 l-70 70"/><circle cx="760" cy="700" r="42"/>`),
  // Betreuer: Punktraster.
  dots: (color: string) => `<g fill="${color}" opacity="0.3">${range(120).map((i) => `<circle cx="${50 + (i % 10) * 100}" cy="${50 + Math.floor(i / 10) * 80}" r="9"/>`).join('')}</g>`,
}
