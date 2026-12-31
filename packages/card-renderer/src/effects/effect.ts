export interface CardEffect {
  // Eigene Farben; ohne sie gelten die Vereinsfarben.
  colors?: { primary: string; accent: string }
  // Lichtschein hinter der Person.
  haze: number
  // Nimmt hellen Flaechen die Staerke, wenn die Vereinsfarbe sehr hell ist.
  soften: boolean
  // Staerke und Steiggeschwindigkeit der blitzenden Sterne.
  stars: number
  starDrift: number
  // Wie stark der Effekt im dunklen Feld mit den Werten durchscheint.
  panelLight: number
  // Zeitpunkt in Sekunden, der als Standbild gut aussieht.
  stillAt: number
  // GLSL mit `vec3 material(vec2 p)`: Farbe an der Stelle p, x von 0 bis 1, y von oben 0 bis unten 1.4.
  glsl: string
}
