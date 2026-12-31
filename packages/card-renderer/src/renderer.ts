import type { CardContent, CardType } from '@vereinsfunk/contracts'
import { cardDesign, rgb, type CardDesign, type ClubColors } from './design.js'
import { EFFECTS, type EffectKey } from './effects/index.js'
import { FONT_FAMILY, personLayer, textLayer, type CardImage, type CardPhoto } from './layers.js'
import { cardTier } from './rating.js'
import { fragmentShader, VERTEX_SHADER } from './shader.js'

export interface CardInput {
  type: CardType
  content: CardContent
  club: ClubColors
  crest: CardImage | null
  photo: CardPhoto | null
}

export interface CardFrame {
  // Sekunden; `stillAt` der Karte ergibt das Standbild.
  time: number
  // Kippen nach rechts und unten, je -1 bis 1.
  tilt: readonly [number, number]
  width: number
  height: number
}

export interface PreparedCard {
  readonly design: CardDesign
  readonly stillAt: number
  dispose(): void
}

export interface CardRenderer {
  /** Zeichnet Schrift und Foto einmal vor. `scale` unter 1 spart Speicher bei kleinen Karten. */
  prepare(input: CardInput, scale?: number): Promise<PreparedCard>
  /**
   * Zeichnet ein Bild und gibt die gemeinsame Zeichenflaeche zurueck; sofort weiterverwenden, das naechste Bild
   * ueberschreibt sie. `null` nach `dispose` und solange der Browser die Grafikkarte entzogen hat.
   */
  frame(card: PreparedCard, frame: CardFrame): HTMLCanvasElement | null
  dispose(): void
}

interface Layers extends PreparedCard {
  disposed: boolean
  person: HTMLCanvasElement
  text: HTMLCanvasElement
}

type Gl = WebGL2RenderingContext
type UniformName = 'uTime' | 'uTilt' | 'uA' | 'uB' | 'uGlow' | 'uPerson' | 'uText'
interface Program {
  program: WebGLProgram
  at: Record<UniformName, WebGLUniformLocation | null>
}

interface PendingProgram {
  program: WebGLProgram
  shaders: WebGLShader[]
}

/** Stoesst das Uebersetzen nur an; erst `finishProgram` wartet darauf. */
function startProgram(gl: Gl, effect: EffectKey): PendingProgram {
  const program = gl.createProgram()
  const sources = [[gl.VERTEX_SHADER, VERTEX_SHADER], [gl.FRAGMENT_SHADER, fragmentShader(EFFECTS[effect])]] as const
  const shaders = sources.map(([type, source]) => {
    const shader = gl.createShader(type)
    if (!shader) throw new Error('webgl_context_lost')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    return shader
  })
  gl.linkProgram(program)
  return { program, shaders }
}

function finishProgram(gl: Gl, effect: EffectKey, { program, shaders }: PendingProgram): Program {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
    throw new Error(`card_shader_failed (${effect}): ${[...shaders.map((shader) => gl.getShaderInfoLog(shader)), gl.getProgramInfoLog(program)].filter(Boolean).join(' ')}`)
  for (const shader of shaders) gl.deleteShader(shader)
  const location = (name: UniformName) => gl.getUniformLocation(program, name)
  return {
    program,
    at: { uTime: location('uTime'), uTilt: location('uTilt'), uA: location('uA'), uB: location('uB'), uGlow: location('uGlow'), uPerson: location('uPerson'), uText: location('uText') },
  }
}

function upload(gl: Gl, source: HTMLCanvasElement): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return texture
}

/** Eine Zeichenflaeche fuer alle Karten einer Seite; Browser erlauben nur wenige WebGL-Flaechen gleichzeitig. */
export function createCardRenderer(): CardRenderer {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { premultipliedAlpha: true })
  if (!context) throw new Error('webgl2_unavailable')
  const gl = context
  const pending = new Map<EffectKey, PendingProgram>()
  const programs = new Map<EffectKey, Program>()
  const textures = new Map<PreparedCard, [WebGLTexture, WebGLTexture]>()

  // Nach einem Verlust sind Programme und Texturen weg; sie entstehen beim naechsten Bild neu.
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    pending.clear()
    programs.clear()
    textures.clear()
  })

  function programFor(effect: EffectKey): Program {
    const program = programs.get(effect) ?? finishProgram(gl, effect, pending.get(effect) ?? startProgram(gl, effect))
    pending.delete(effect)
    programs.set(effect, program)
    return program
  }

  /** Das erste Uebersetzen dauert bis zu einer Sekunde; im Hintergrund friert die Seite dabei nicht ein. */
  async function warmUp(effect: EffectKey): Promise<void> {
    if (programs.has(effect) || gl.isContextLost()) return
    // Jedes Mal neu holen: Nach einem Verlust der Grafikkarte gilt die alte Erweiterung nicht mehr.
    const parallel = gl.getExtension('KHR_parallel_shader_compile')
    if (!pending.has(effect)) pending.set(effect, startProgram(gl, effect))
    while (parallel) {
      const waiting = pending.get(effect)
      if (!waiting || gl.isContextLost() || gl.getProgramParameter(waiting.program, parallel.COMPLETION_STATUS_KHR)) return
      await new Promise((resolve) => setTimeout(resolve, 16))
    }
  }

  function texturesFor(card: Layers): [WebGLTexture, WebGLTexture] {
    const pair = textures.get(card) ?? [upload(gl, card.person), upload(gl, card.text)]
    textures.set(card, pair)
    return pair
  }

  return {
    async prepare({ type, content, club, crest, photo }, scale = 1) {
      // Der Text entscheidet, welche Teile der Schrift geladen werden; das A stellt sicher, dass es einer ist.
      const faces = await document.fonts.load(`700 40px "${FONT_FAMILY}"`, `A${Object.values(content).join('')}`)
      if (faces.length === 0) throw new Error('card_font_unavailable')
      const design = cardDesign(type, cardTier(content.rating?.value ?? 0), club)
      await warmUp(design.effect)
      const card: Layers = {
        design,
        disposed: false,
        stillAt: EFFECTS[design.effect].stillAt,
        person: personLayer(photo, club, scale),
        text: textLayer(content, design, crest, scale),
        dispose() {
          card.disposed = true
          for (const texture of textures.get(card) ?? []) gl.deleteTexture(texture)
          textures.delete(card)
        },
      }
      return card
    },

    frame(prepared, { time, tilt, width, height }) {
      const card = prepared as Layers
      if (card.disposed || gl.isContextLost()) return null
      const { program, at } = programFor(card.design.effect)
      const [person, text] = texturesFor(card)
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      gl.viewport(0, 0, width, height)
      gl.useProgram(program)
      // Grosse Zeiten werden auf der Grafikkarte ungenau und ruckeln.
      gl.uniform1f(at.uTime, time % 3600)
      gl.uniform2f(at.uTilt, tilt[0] * 0.5, tilt[1] * 0.5)
      gl.uniform3fv(at.uA, rgb(card.design.primary))
      gl.uniform3fv(at.uB, rgb(card.design.accent))
      gl.uniform3fv(at.uGlow, rgb(card.design.glow))
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, person)
      gl.uniform1i(at.uPerson, 0)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, text)
      gl.uniform1i(at.uText, 1)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      return canvas
    },

    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
