import { aurora } from './aurora.js'
import { bronze } from './bronze.js'
import { confetti } from './confetti.js'
import { crystal } from './crystal.js'
import type { CardEffect } from './effect.js'
import { fire } from './fire.js'
import { fireworks } from './fireworks.js'
import { gold } from './gold.js'
import { hologram } from './hologram.js'
import { silver } from './silver.js'
import { storm } from './storm.js'

export type { CardEffect } from './effect.js'

// Neuer Effekt: eine Datei neben diesen hier und ein Eintrag; wer ihn benutzt, steht in ../design.ts.
export const EFFECTS = { bronze, silver, gold, crystal, fire, storm, fireworks, confetti, hologram, aurora } satisfies Record<string, CardEffect>

export type EffectKey = keyof typeof EFFECTS
