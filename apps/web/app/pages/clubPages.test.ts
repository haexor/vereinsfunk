import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const PAGES_DIR = join(import.meta.dirname, '.')

function read(page: string): string {
  return readFileSync(join(PAGES_DIR, page), 'utf8')
}

function functionBody(source: string, name: string): string {
  return source.match(new RegExp(`async function ${name}\\([^)]*\\)[\\s\\S]*?\\n}`))?.[0] ?? ''
}

function before(source: string, first: string, second: string): boolean {
  const firstIndex = source.indexOf(first)
  return firstIndex > -1 && firstIndex < source.indexOf(second)
}

// Lade-, Reihenfolge- und Formularfragen der Vereinsseiten, die sich nur im Quelltext festhalten
// lassen -- dieselbe Bauart wie targetPlatformDefaults.test.ts.
describe('Vereinsseiten', () => {
  it('verwirft nach einem Vereinswechsel spaete Antworten auf /struktur', () => {
    const structure = read('../composables/useClubStructure.ts')
    expect(before(structure, 'if (!isLatest()) return', 'groups.value = buildClubGroups(')).toBe(true)
  })

  it('sperrt auf /marke die Schriftwahl wie Logo und Farben', () => {
    const page = read('marke.vue')
    const fontSection = readFileSync(join(PAGES_DIR, '../components/BrandFontSection.vue'), 'utf8')

    // saveDepartment() laesst gesperrte Felder aus -- die Auswahl war nach dem Speichern still weg.
    expect(page).toContain(':locked="lockedForActiveLevel"')
    expect(fontSection).toContain(":disabled=\"locked.has('displayFontAssetId')\"")
    expect(fontSection).toContain(":disabled=\"locked.has('bodyFontAssetId')\"")
  })

  it('fragt auf /marke, bevor ungespeicherte Aenderungen beim Verlassen verloren gehen', () => {
    expect(read('marke.vue')).toContain('onBeforeRouteLeave(async () => !hasUnsaved() || await confirmAction(')
  })

  it('uebernimmt Fundstuecke der Homepage erst auf Klick', () => {
    const page = read('marke.vue')

    expect(page).toContain('@take="takeFound"')
    expect(page).not.toContain('void applyWebsiteAnalysisResult')
  })

  it('zeigt auf /marke ein eigenes Logo nicht ein zweites Mal unter den geerbten', () => {
    const section = readFileSync(join(PAGES_DIR, '../components/BrandLogoSection.vue'), 'utf8')

    expect(section).toContain('props.selectableLogoAssets.filter((asset) => !props.ownLogoAssets.some((own) => own.id === asset.id))')
  })

  it('ersetzt beim Uebernehmen aus der Homepage keine eigene Schriftdatei', () => {
    expect(read('marke.vue')).not.toContain('org.displayFontAssetId = null')
  })

  it('startet auf /marke keine Erkennung fuer eine inzwischen gewechselte Gruppe und nimmt keine Meldung mit', () => {
    const page = read('marke.vue')

    expect(page).toContain('if (groupKey.value !== searchedFor) return')
    expect(page).toContain("watch(analysisScopeKey, () => { suggestionDone.value = false; suggestionError.value = '' })")
  })

  it('nennt bei der Schrift einer Mannschaft die Ebene darueber', () => {
    expect(readFileSync(join(PAGES_DIR, '../components/BrandFontSection.vue'), 'utf8')).toContain('Es gilt die Schrift von {{ parentName }}')
  })

  it('frischt nach dem Speichern des Anzeigenamens die Sitzung auf', () => {
    const save = functionBody(read('profil.vue'), 'save')

    // Seitenleiste und Kopfzeile lesen den Namen aus useSession().
    expect(save).toContain('if (saveSuccess.value) await refreshSession()')
  })
})
