import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie clubPages.test.ts.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('Card Creator', () => {
  const editor = read('card-creator/[personId].vue')
  const overview = read('card-creator/index.vue')
  const photos = read('../components/CardPhotoEditor.vue')

  it('speichert den Entwurf, bevor man die Seite oder den Kartentyp verlaesst', () => {
    expect(editor).toContain('onBeforeRouteLeave(leaveCard)')
    expect(editor).toContain('onBeforeRouteUpdate(leaveCard)')
    expect(editor).toContain("window.addEventListener('beforeunload'")
  })

  it('bietet Bearbeiten nur an, wenn die API es erlaubt', () => {
    expect(overview).toContain('v-if="cards.canManage"')
    // resolveComponent('NuxtLink') findet die automatisch eingebundene Komponente nicht; die Karte war dann kein Link.
    expect(overview).toContain(":is=\"cards.canManage ? NuxtLink : 'div'\"")
    expect(editor).toContain("if (!loaded.canManage) return void navigateTo('/card-creator')")
  })

  it('behaelt die Karte, bis das Verlassen nach einem Mannschaftswechsel feststeht', () => {
    // Ein Neuladen bei jedem Wechsel verwarf die Eingaben, waehrend die Rueckfrage noch offen war.
    expect(editor).not.toContain('watch([() => team.value?.id, personId')
    // Bis dahin gilt oben die Mannschaft der Karte; die neue Wahl greift erst, wenn die Seite zu ist.
    expect(editor).toContain('scope.value = cardScope')
    expect(editor).toContain('onUnmounted(() => { if (wantedScope) scope.value = wantedScope })')
  })

  it('laedt die Karte an Ort und Stelle, solange noch keine zu sehen ist', () => {
    expect(editor).toContain('if (!content.value) return load()')
  })

  it('laesst die Seite beim Wechsel des Kartentyps stehen und tauscht nur den Inhalt', () => {
    expect(editor).toContain('const isSwitch = content.value !== null && person.value?.personId === owner && cardScope?.teamId === ofTeam')
    expect(editor).toContain('if (isSwitch) switching.value = true')
    // Bis die andere Karte da ist, laesst sich an der alten nichts mehr aendern.
    expect(editor).toContain(':inert="switching"')
    expect(editor).toContain(":class=\"switching && 'opacity-60'\"")
    // Der verworfene Baustein meldet sich nicht mehr: sonst fragte das Verlassen weiter nach dem alten Foto.
    expect(editor).toContain('watch(cardKey, () => { photoBusy.value = false })')
    // Foto und Download gehoeren zur alten Karte: Schon der Wechsel selbst verwirft ihre Bausteine.
    expect(editor.match(/:key="cardKey"/g)).toHaveLength(2)
    expect(editor).toContain('if (saver !== current || cardKey.value !== startedFor) return')
    // "Anderen Stand laden" baut die Seite neu auf, sonst liefe ein Foto unbemerkt weiter.
    expect(editor).toContain('saver?.stop()\n  content.value = null\n  await load()')
  })

  it('oeffnet auch mit dem Recht zum Bearbeiten allein', () => {
    expect(overview).toContain("useModuleTeam(['card.view', 'card.manage'])")
    expect(read('../modules/registry.ts')).toContain("to: '/card-creator', permissions: ['card.view', 'card.manage']")
  })

  it('haelt auch die Fotos der Versionen bereit, ihre Adressen laufen ab', () => {
    expect(editor).toContain('keepPhoto(version.photoUrl)')
  })

  it('fragt vor dem Loeschen einer Version und vor dem Verwerfen eigener Eingaben', () => {
    expect(editor.match(/if \(!\(await confirmAction\(/g)).toHaveLength(2)
  })

  it('fragt nach, solange ein neues Foto noch nicht auf der Karte ist', () => {
    expect(editor).toContain('if (photoBusy.value && !(await confirmAction({')
    expect(editor).toContain('@busy="(isBusy) => { photoBusy = isBusy }"')
    expect(editor).toContain('if (photoBusy.value || saver?.hasUnsaved()) event.preventDefault()')
    expect(photos).toContain("watch(step, (now) => emit('busy', now !== null)")
  })

  it('setzt ein hochgeladenes Foto auch ohne neue Liste auf die Karte', () => {
    expect(editor).toContain('.catch(() => undefined)')
  })

  it('laesst einen Konflikt beim Speichern der Version loesen', () => {
    expect(editor).toContain("if (error instanceof ApiRequestError && error.code === 'draft_conflict') current.conflict(content.value ?? submitted)")
    // Wer waehrenddessen zu einer anderen Karte gewechselt ist, bekommt den Konflikt der alten nicht ab.
    expect(editor.match(/if \(saver !== current\) return/g)).toHaveLength(3)
  })

  it('wartet beim Verlassen auf die Version und fragt, wenn sie scheitert', () => {
    expect(editor).toContain('if (versionRun) {\n    await versionRun\n    if (versionError.value && !(await confirmAction({')
  })

  it('springt nicht von selbst zu einer anderen Mannschaft als der oben gewaehlten', () => {
    expect(read('../components/ModuleTeamChoice.vue')).toContain('if (!teamId.value && teams.value.length === 1)')
  })

  it('nimmt ein neues Foto an, auch wenn das bisherige geloescht wurde', () => {
    expect(editor).toContain("if (!(error instanceof ApiRequestError && error.code === 'photo_not_found')) throw error")
  })

  it('haelt die Karte nicht auf, wenn das Wappen keine Groesse hat', () => {
    expect(read('../utils/cardStage.ts')).toContain("if (crest.naturalWidth === 0) throw new Error('crest_without_size')")
  })

  it('zeigt, wenn sich ein Konflikt nicht loesen liess', () => {
    expect(editor).toContain('v-if="resolveError"')
  })

  it('laesst die Seite auf dem Handy ueber die Karte scrollen, bis jemand das Foto verschieben will', () => {
    const card = read('../components/PlayerCard.vue')
    expect(card).toContain("if (event.pointerType !== 'mouse' && !props.touchMovable) return")
    expect(card).toContain("touchMovable ? 'touch-none' : 'touch-pan-y'")
    // Ohne Touchscreen fehlt der Knopf; ein Stift am Zeichentablett zieht das Foto dann sofort.
    expect(editor).toContain("movesPhoto.value = !matchMedia('(any-pointer: coarse)').matches")
  })

  it('schickt kein Foto an einen fremden Dienst', () => {
    const sources = [photos, read('../utils/cardPhoto.ts'), read('../workers/cutout.ts'), read('../utils/cardStage.ts')].join('\n')
    expect(sources).not.toMatch(/https?:\/\//)
  })

  it('laedt nur ein Modell mit fester Revision und geprueftem Hash', () => {
    const dockerfile = read('../../Dockerfile')
    expect(dockerfile).toMatch(/ADD --checksum=sha256:07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9/)
    expect(dockerfile).toContain('/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model.onnx')
  })
})
