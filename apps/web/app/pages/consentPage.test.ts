import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie targetPlatformDefaults.test.ts.
describe('Person mit Einwilligung und Angaben', () => {
  const page = read('./personen/[id].vue')
  const card = read('../components/PersonConsentCard.vue')
  const details = read('../components/PersonDetailsCard.vue')

  it('zeigt eine unbekannte und eine nicht sichtbare Person gleich', () => {
    expect(page).toContain('const notFound = computed(() => recordMissing.value && profileMissing.value)')
    expect(page).toContain('Diese Person gibt es nicht, oder du darfst sie nicht sehen.')
  })

  it('zeigt nach dem Wechsel zur naechsten Person nichts von der vorigen', () => {
    expect(page).toContain('watch(personId, () => { record.value = null; profile.value = null; expandedTeamId.value = null })')
    expect(page).toContain('<PersonConsentCard v-if="showConsent" :key="`consent-${record.person.id}`"')
    expect(page).toContain('<PersonDetailsCard :key="`details-${record.person.id}`"')
  })

  it('blendet Punkte ohne PlayerBoard aus, wenn die Seite schon Angaben zeigt', () => {
    expect(page).toContain("(!record.value || (isEnabled('playerboard') && profile.value.teams.length > 0))")
  })

  it('verlangt die ausdrueckliche Bestaetigung, dass die Eltern unterschrieben haben', () => {
    expect(card).toMatch(/<label v-if="person\.isMinor && form !== 'request'"[^>]*><input v-model="values\.guardianConfirmed" type="checkbox" required/)
  })

  it('beendet beim Widerruf jede geltende Einwilligung und fragt vorher', () => {
    expect(card).toContain('const confirmed = await confirmWithReason({')
    expect(card).toContain('for (const id of props.consent.liveRecordIds)')
  })

  it('sagt, wenn die E-Mail nicht rausging', () => {
    expect(card).toContain('ConsentRequestSchema.extend({ emailDelivered: z.boolean() })')
    expect(card).toContain('if (!sent.emailDelivered)')
  })

  it('fragt ohne Geburtsjahr, ob die Person minderjaehrig ist', () => {
    expect(details).toContain('...(form.value.birthYear ? {} : { isMinor: form.value.isMinor })')
  })

  it('loescht ein gespeichertes Austrittsdatum nicht unbemerkt', () => {
    expect(details).toContain("const showsLeftAt = computed(() => form.value.status === 'left' || props.person.leftAt !== null)")
    expect(details).toContain('leftAt: showsLeftAt.value ? form.value.leftAt || null : null')
    expect(details).toContain('<label v-if="showsLeftAt">')
  })

  it('sucht die naechste Person ueber alle Seiten der Liste', () => {
    expect(card).toContain('while (page.hasMore && !hasLaterOpenPerson(open, person.id))')
  })

  it('leitet die alten Adressen in die Mitgliederliste um', () => {
    expect(read('./einwilligungen.vue')).toContain("redirect: '/mitglieder?filter=einwilligung'")
    expect(read('./verzeichnis.vue')).toContain("redirect: '/mitglieder'")
    expect(read('./mitglieder/index.vue')).toContain('get: () => filterFromQuery(route.query.filter)')
  })
})

describe('Betroffenenanfragen', () => {
  it('setzt das Eingangsdatum einer Betroffenenanfrage auf den heutigen Tag in der Vereinszeitzone', () => {
    const page = read('./einstellungen/datenschutz/anfragen/neu.vue')

    // toISOString() ist UTC: zwischen 0 und 2 Uhr deutscher Zeit stand dort der Vortag.
    expect(page).not.toContain('new Date().toISOString().slice(0, 10)')
    expect(page).toContain('receivedAt: localDateKey(new Date(), organizationTimezone.value),')
  })
})
