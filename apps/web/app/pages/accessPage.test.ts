import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Ohne Seiten-Mount nur im Quelltext festzuhalten, dieselbe Bauart wie consentPage.test.ts.
describe('Zugang einer Person', () => {
  const card = read('../components/PersonAccessCard.vue')
  const row = read('../components/AccessRoleRow.vue')
  const form = read('../components/AccessGrantForm.vue')
  const invitation = read('../components/OpenInvitation.vue')

  it('steht auf der Seite der Person und wechselt mit ihr', () => {
    const page = read('./personen/[id].vue')
    expect(page).toContain('<PersonAccessCard v-if="record.access" :key="`access-${record.person.id}`"')
  })

  it('bietet nur an, was die API erlaubt, und leitet kein Recht selbst her', () => {
    for (const source of [card, row, form]) expect(source).not.toMatch(/useCan|canAssignRole|rolesForScopeLevel/)
    expect(form).toContain('props.grantable')
    expect(row).toContain('entry.canRemove')
  })

  it('bietet bei Ausgetretenen nur noch das Zurueckziehen an', () => {
    expect(card).toContain(':resend-blocked="hasLeft"')
    expect(read('./mitglieder/index.vue')).toContain(':resend-blocked="invitation.personLeft"')
    expect(invitation).toContain('<ShadcnButton v-if="!resendBlocked"')
  })

  it('fragt, bevor eine Aufgabe, eine Einladung oder eine Verbindung endet', () => {
    expect(row).toContain('if (!(await confirmAction(')
    expect(invitation).toContain('if (!(await confirmAction(')
    expect(card).toContain('if (!(await confirmAction(')
  })

  it('laedt eine Person ueber ihre Verzeichnisseite ein, damit Konto und Person verbunden werden', () => {
    expect(form).toContain('directoryPersonId: props.personId')
  })

  it('sagt, wenn die Einladung gespeichert ist, die E-Mail aber nicht rausging', () => {
    for (const source of [form, invitation]) {
      expect(source).toContain('PlayerboardInviteResponseSchema)')
      expect(source).toContain('emailDelivered')
    }
  })

  // Eine Regel fuer Beitraege braucht eine gueltige Aufgabe: Wer eine abgelaufene verlaengert, muss das zuerst tun.
  it('verlaengert zuerst und laedt neu, wenn nur ein Teil gespeichert ist', () => {
    expect(row.indexOf('/expiry`')).toBeLessThan(row.indexOf("'/v1/member-review-trust'"))
    expect(row.indexOf("'/v1/member-review-trust'")).toBeLessThan(row.indexOf('body: { role: roleDraft.value }'))
    expect(row).toContain('if (isPartlySaved) emit(\'changed\')')
  })

  it('verbindet das Konto einer bekannten Adresse erst nach Rueckfrage, etwa bei Geschwistern', () => {
    expect(form).toContain("code === 'already_a_member' && props.personId")
    expect(form).toMatch(/if \(!\(await confirmAction\([\s\S]*\/v1\/people\/\$\{props\.personId\}\/account/)
  })

  it('nennt die Aufgabe beim Aendern nicht doppelt', () => {
    expect(row).toContain('<template v-if="!editing">')
    expect(row).toContain('editing && entry.changeableTo.length ? place : roleLabels[entry.role]')
  })

  it('schreibt beim Speichern nur, was sich geaendert hat', () => {
    expect(row).toContain('if (roleDraft.value !== props.entry.role)')
    expect(row).toContain('if (trust && trustChanged(')
  })
})

describe('Konto ohne Person', () => {
  const page = read('./mitglieder/konto/[id].vue')

  it('verbindet nie von selbst, sondern erst nach einer Bestaetigung', () => {
    expect(page).toContain('if (!(await confirmAction(')
    expect(page).toContain("method: 'PATCH', body: { profileId: accountId.value }")
  })

  it('unterscheidet Personen mit gleichem Namen', () => {
    expect(page).toContain('description: detailOf(person)')
    expect(page).toContain('(${detailOf(person)})')
  })

  it('ist aus der Liste erreichbar', () => {
    expect(read('./mitglieder/index.vue')).toContain('`/mitglieder/konto/${person.accountId}`')
  })
})

describe('Alte Seite Zugang', () => {
  it('fuehrt zur Liste und ist kein eigener Reiter mehr', () => {
    expect(read('./mitglieder/zugang.vue')).toContain("definePageMeta({ redirect: '/mitglieder?filter=zugang' })")
    expect(read('../modules/areas.ts') + read('../modules/frameworkNavigation.ts')).not.toContain('/mitglieder/zugang')
    expect(existsSync(new URL('../components/MemberList.vue', import.meta.url))).toBe(false)
  })

  it('laesst offene Einladungen ohne Person in der Liste erreichbar', () => {
    expect(read('./mitglieder/index.vue')).toContain('<OpenInvitation v-for="invitation in looseInvitations"')
  })
})
