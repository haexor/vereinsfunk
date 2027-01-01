import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie clubPages.test.ts.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('Card Creator', () => {
  const editor = read('card-creator/[personId]/[cardId].vue')
  const collection = read('card-creator/[personId]/index.vue')
  const viewer = read('card-creator/karte/[cardId].vue')
  const overview = read('card-creator/index.vue')
  const versionList = read('../components/CardVersionList.vue')
  const photos = read('../components/CardPhotoEditor.vue')

  it('zeichnet auf der Startseite keine Karten, sondern eine durchsuchbare Liste mit Anzahl', () => {
    expect(overview).not.toContain('PlayerCard')
    expect(overview).toContain('matchingPeople(cards.value.people, query.value)')
    expect(overview).toContain(':to="`/card-creator/${person.personId}`"')
  })

  it('legt von einer Karte beliebig viele an, jede mit eigener Kennung', () => {
    expect(collection).toContain('crypto.randomUUID()')
    expect(collection).toContain('CardTypeSchema.options')
    // Der Typ steht beim Anlegen fest; im Editor laesst er sich nicht mehr umschalten.
    expect(editor).not.toContain('Kartentyp</span>')
  })

  it('zeigt den Verlauf auch denen, die Karten nur ansehen', () => {
    expect(viewer).toContain('<CardVersionList')
    expect(viewer).not.toContain('deletable')
    expect(editor).toContain('<CardVersionList')
    expect(versionList).toContain('v-if="deletable"')
  })

  it('loescht eine ganze Karte erst nach Rueckfrage', () => {
    expect(editor).toContain("title: 'Diese Karte löschen?'")
    expect(editor).toContain('await cards.deleteCard(cardId.value)')
  })

  it('legt eine von anderen geloeschte Karte nicht ohne Verlauf wieder an', () => {
    expect(editor).toContain('if (!fresh && saved) return showDeleted()')
    // Die Seite merkt es sich selbst: Auch ein spaeteres Neuladen, etwa nach einem Mannschaftswechsel, legt nichts an.
    expect(editor).toContain('if (!card && isStored.value) return showDeleted()')
    // Ohne ?typ= legt auch ein Neuladen im Browser keine gespeicherte Karte neu an.
    expect(editor).toContain("url.searchParams.delete('typ')")
    // Der Router stellt beim naechsten Wechsel die Adresse aus history.state.current wieder her.
    expect(editor).toContain('window.history.replaceState({ ...window.history.state, current }')
    // Wer die Seite inzwischen verlassen hat, dessen neue Adresse bleibt unangetastet.
    expect(editor).toContain('!url.pathname.endsWith(`/${id}`)')
    expect(editor).toContain("error.code === 'not_found' && isStored.value) return showDeleted()")
    // Der abgebaute Foto-Baustein meldet sich nicht mehr, sonst fragte das Verlassen weiter nach dem Foto.
    expect(editor).toContain('content.value = null\n  photoBusy.value = false')
  })

  it('nennt eine Karte einer anderen Mannschaft nicht geloescht', () => {
    // Nur wenn die Mannschaft wirklich eine andere ist.
    expect(editor).toContain('elsewhere.teamId !== ofTeam')
    // Ein Netzwerk- oder Serverfehler heisst nicht, dass es die Karte nicht gibt.
    expect(editor).toContain("if (error instanceof ApiRequestError && error.code === 'not_found') return null\n      throw error")
  })

  it('zeigt beim Loeschen einer schon geloeschten Karte, dass sie weg ist', () => {
    expect(editor.match(/error\.code === 'not_found'[^\n]*return showDeleted\(\)/g)).toHaveLength(2)
  })

  it('zeichnet eine Karte nie mit den Farben einer anderen Mannschaft', () => {
    expect(viewer).toContain('card.value.teamId !== teamId.value')
    expect(viewer).toContain('v-else-if="isForeign"')
  })

  it('loescht keine Karte, waehrend noch ein Foto hochlaedt', () => {
    expect(editor).toContain(':disabled="busy || photoBusy" @click="deleteCard"')
  })

  it('speichert den Entwurf, bevor man die Seite verlaesst', () => {
    expect(editor).toContain('onBeforeRouteLeave(leaveCard)')
    expect(editor).toContain('onBeforeRouteUpdate(leaveCard)')
    expect(editor).toContain("window.addEventListener('beforeunload'")
  })

  it('bietet Bearbeiten nur an, wenn die API es erlaubt', () => {
    expect(collection).toContain('v-if="collection?.canManage"')
    expect(collection).toContain('collection.value!.canManage ? `/card-creator/${personId.value}/${card.id}` : `/card-creator/karte/${card.id}`')
    expect(editor).toContain('if (!loaded.canManage) return void navigateTo(`/card-creator/karte/${wanted}`, { replace: true })')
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

  it('oeffnet auch mit dem Recht zum Bearbeiten allein', () => {
    expect(overview).toContain("useModuleTeam(['card.view', 'card.manage'])")
    expect(read('../modules/registry.ts')).toContain("to: '/card-creator', permissions: ['card.view', 'card.manage']")
  })

  it('haelt auch die Fotos der Versionen bereit, ihre Adressen laufen ab', () => {
    expect(editor).toContain('keepPhoto(version.photoUrl)')
  })

  it('fragt vor dem Loeschen einer Version und vor dem Verwerfen eigener Eingaben', () => {
    expect(editor.match(/if \(!\(await confirmAction\(/g)).toHaveLength(3)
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
    expect(editor.match(/if \(saver !== current\) return/g)).toHaveLength(4)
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
