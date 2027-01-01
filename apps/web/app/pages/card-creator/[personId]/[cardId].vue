<script setup lang="ts">
import { attributeLabels, cardTier } from '@vereinsfunk/card-renderer'
import { CardTypeSchema, PlayerPositionSchema, type CardContent, type CardPhotoPlacement, type CardType, type CardVersion, type PersonCards } from '@vereinsfunk/contracts'
import { photoUrlOf } from '../../../composables/useCards'
import type { ActiveScope } from '../../../composables/useScope'
import { ApiRequestError } from '../../../utils/apiClient'
import { createCardDraftSaver, type DraftState } from '../../../utils/cardDraftSaver'
import {
  cardErrorMessage, cardProblems, cardTitle, isRoleCard, movePhoto, occasionExamples, positionLabels, sameContent, startContent, withPosition, withRating, withValue,
} from '../../../utils/cardContent'
import type { PreparedPhoto } from '../../../utils/cardPhoto'
import { keepPhoto } from '../../../utils/cardStage'
import { confirmAction } from '../../../utils/confirmAction'

// specs/012: eine Karte bearbeiten. Eine Person hat beliebig viele; bei einer neuen nennt ?typ= den Typ, der dann
// feststeht. Der Entwurf speichert sich selbst, eine Version nur auf Knopfdruck.
const route = useRoute()
const { team, teamId, scope, organizationTimezone } = await useModuleTeam('card.manage')
const cards = useCards()
const lookOf = useCardLook(scope)
const personId = computed(() => String(route.params.personId ?? ''))
const cardId = computed(() => String(route.params.cardId ?? ''))

const person = shallowRef<PersonCards | null>(null)
// Erst eine gespeicherte Karte laesst sich loeschen.
const isStored = ref(false)
const type = ref<CardType>('player')
const content = shallowRef<CardContent | null>(null)
// Der letzte gueltige Stand: Ein halb getippter Wert soll nicht auf der Karte stehen.
const drawnContent = shallowRef<CardContent | null>(null)
const versions = shallowRef<CardVersion[]>([])
const photos = shallowRef<PersonCards['photos']>([])
const loadError = ref('')

const draftState = ref<DraftState | null>(null)
const draftError = ref('')
let saver: ReturnType<typeof createCardDraftSaver<CardContent>> | null = null
let saved: { cardId: string; revision: number } | null = null

/** Nimmt ?typ= aus der Adresse, sobald es die Karte gibt: Ohne Navigation, die Seite bleibt, wie sie ist. */
function forgetNewType(id: string) {
  const url = new URL(window.location.href)
  if (!url.pathname.endsWith(`/${id}`) || !url.searchParams.has('typ')) return
  url.searchParams.delete('typ')
  const current = url.pathname + url.search + url.hash
  // current mitaendern, sonst schreibt der Router beim naechsten Wechsel die alte Adresse zurueck.
  window.history.replaceState({ ...window.history.state, current }, '', current)
}

function startSaver(cardType: CardType, owner: string, id: string, teamOfCard: string) {
  saver?.stop()
  draftState.value = null
  const current = createCardDraftSaver<CardContent>({
    revision: saved?.revision ?? null,
    async save(next, expectedRevision) {
      try {
        const result = await cards.saveDraft(teamOfCard, owner, id, cardType, next, expectedRevision)
        if (saver === current) { saved = result; isStored.value = true; forgetNewType(id) }
        return result
      } catch (error) {
        draftError.value = cardErrorMessage(error, 'Die Änderungen sind noch nicht gespeichert. Wir versuchen es gleich noch einmal.')
        throw error
      }
    },
    onState: (state) => { draftState.value = state },
  })
  saver = current
}

function showDeleted() {
  saver?.stop()
  content.value = null
  photoBusy.value = false
  loadError.value = 'Diese Karte wurde inzwischen gelöscht.'
}
const loadRuns = useLatestRequest()
async function load() {
  const isLatest = loadRuns.begin()
  const [ofTeam, ofScope, owner, wanted] = [teamId.value, scope.value, personId.value, cardId.value]
  content.value = null
  wantedScope = null
  loadError.value = ''
  if (!ofTeam) return
  try {
    const loaded = await cards.ofPerson(ofTeam, owner)
    if (!isLatest()) return
    if (!loaded.canManage) return void navigateTo(`/card-creator/karte/${wanted}`, { replace: true })
    const card = loaded.cards.find((entry) => entry.id === wanted)
    // War sie schon gespeichert, hat jemand sie geloescht, und ?typ= legt keine neue an.
    if (!card && isStored.value) return showDeleted()
    // Nicht in dieser Sammlung heisst nicht neu: Die Person kann in mehreren Mannschaften sein.
    const elsewhere = card ? null : await cards.card(wanted).catch((error: unknown) => {
      if (error instanceof ApiRequestError && error.code === 'not_found') return null
      throw error
    })
    if (!isLatest()) return
    if (elsewhere) {
      loadError.value = elsewhere.teamId !== ofTeam ? 'Diese Karte gehört zu einer anderen Mannschaft. Wähle sie oben aus.' : 'Die Adresse passt nicht zu dieser Karte. Öffne sie über die Sammlung.'
      return
    }
    const newType = CardTypeSchema.safeParse(route.query.typ)
    const cardType = card?.type ?? (newType.success ? newType.data : null)
    if (!cardType) {
      loadError.value = 'Diese Karte gibt es nicht mehr.'
      return
    }
    // Die Sammlung kennt nur die neueste Version.
    const all = card?.versions.length ? (await cards.card(card.id)).versions : []
    if (!isLatest()) return
    cardScope = ofScope
    person.value = loaded
    type.value = cardType
    versions.value = all
    photos.value = loaded.photos
    saved = card?.draft ? { cardId: card.id, revision: card.draft.revision } : null
    isStored.value = saved !== null
    content.value = card?.draft?.content ?? startContent(cardType, loaded, loaded.cards)
    drawnContent.value = content.value
    versionMessage.value = ''
    versionError.value = ''
    resolveError.value = ''
    photoBusy.value = false
    movesPhoto.value = !matchMedia('(any-pointer: coarse)').matches
    startSaver(cardType, owner, wanted, ofTeam)
  } catch (error) {
    if (!isLatest()) return
    content.value = null
    loadError.value = error instanceof ApiRequestError && error.code === 'not_found'
      ? 'Diese Person gehört nicht zur gewählten Mannschaft.'
      : cardErrorMessage(error, 'Die Karte konnte nicht geladen werden. Lade die Seite neu.')
  }
}
// Eine Karte gehoert zu einer Mannschaft: wer oben etwas anderes waehlt, will deren Karten. Die neue Wahl gilt erst,
// wenn die Seite zu ist, denn wegen ungespeicherter Eingaben kann die Person noch hier bleiben.
let cardScope: ActiveScope | null = null
let wantedScope: ActiveScope | null = null
watch(() => teamId.value, async (now) => {
  if (!content.value) return load()
  if (now === cardScope?.teamId) return
  wantedScope = scope.value
  scope.value = cardScope
  await navigateTo('/card-creator')
})
onUnmounted(() => { if (wantedScope) scope.value = wantedScope })
onMounted(load)
watch(versions, (now) => now.forEach((version) => keepPhoto(version.photoUrl)))
watch(photos, (now) => now.forEach((photo) => { keepPhoto(photo.url); keepPhoto(photo.cutoutUrl) }))

const problems = computed(() => (content.value ? cardProblems(type.value, content.value) : {}))
const isValid = computed(() => Object.keys(problems.value).length === 0)
function update(next: CardContent) {
  content.value = next
  versionMessage.value = ''
  if (isValid.value) drawnContent.value = next
  saver?.change(isValid.value ? next : null)
}
const patch = (change: Partial<CardContent>) => { if (content.value) update({ ...content.value, ...change }) }
// Ein leeres Feld ist keine Null, sondern eine fehlende Angabe.
const numberFrom = (value: unknown) => (String(value ?? '').trim() === '' ? Number.NaN : Number(value))
const shownNumber = (value: number | undefined) => (value === undefined || Number.isNaN(value) ? '' : value)

const photo = computed<CardPhotoPlacement | null>({ get: () => content.value?.photo ?? null, set: (value) => patch({ photo: value }) })
const canMovePhoto = computed(() => photo.value !== null && person.value?.photoAllowed === true && !busy.value)
const look = computed(() => (drawnContent.value ? lookOf(type.value, drawnContent.value, photoUrlOf(photos.value, drawnContent.value.photo)) : null))
const versionLooks = computed(() => versions.value.map((version) => ({ ...version, look: lookOf(type.value, version.content, version.photoUrl) })))

const photoBusy = ref(false)
// Mit Touchscreen erst auf Wunsch, sonst verschiebt schon das Scrollen das Foto. Ohne gilt es gleich, auch fuer einen Stift.
const movesPhoto = ref(false)
async function upload(prepared: PreparedPhoto) {
  const [ofTeam, owner, current] = [cardScope!.teamId!, personId.value, saver]
  // Beim fuenften Foto raeumt die API eines weg, das keine gespeicherte Karte verwendet.
  // Gibt es das bisherige Foto nicht mehr, ist ein neues gerade die Loesung.
  if (isValid.value) await saver?.flush().catch((error: unknown) => {
    if (!(error instanceof ApiRequestError && error.code === 'photo_not_found')) throw error
  })
  const added = await cards.uploadPhoto(ofTeam, owner, prepared)
  // Das Foto ist schon gespeichert; ohne neue Liste steht es eben zusaetzlich da.
  const fresh = await cards.ofPerson(ofTeam, owner).then((loaded) => loaded.photos).catch(() => undefined)
  if (saver !== current) return
  photos.value = fresh ?? [...photos.value, added]
  patch({ photo: { photoId: added.id, useCutout: added.cutoutUrl !== null, x: 0, y: 0, scale: 1 } })
}
const consentTo = computed(() => (scope.value && useCan('consent.manage', { organizationId: scope.value.organizationId, departmentId: scope.value.departmentId ?? undefined, teamId: scope.value.teamId ?? undefined }) ? `/personen/${personId.value}` : undefined))

const tier = computed(() => (type.value === 'player' && content.value?.rating && !problems.value['rating.value'] ? { bronze: 'Bronze', silver: 'Silber', gold: 'Gold' }[cardTier(content.value.rating.value)] : null))
const valueLabels = computed(() => (content.value?.position ? attributeLabels(content.value.position) : []))

const stateText = computed(() => {
  if (draftState.value === 'pending' || draftState.value === 'saving') return 'Entwurf wird gespeichert …'
  return draftState.value === 'saved' ? 'Entwurf gespeichert' : ''
})

// --- Konflikt: Zwei Personen bearbeiten dieselbe Karte ---
const resolving = ref(false)
const resolveError = ref('')
async function loadTheirs() {
  if (!(await confirmAction({ title: 'Deine Änderungen verwerfen?', description: 'Du siehst danach den Stand der anderen Person. Was du seit dem letzten Speichern geändert hast, ist weg.', action: 'Verwerfen' }))) return
  saver?.stop()
  content.value = null
  await load()
}
async function keepMine() {
  resolving.value = true
  resolveError.value = ''
  try {
    const fresh = (await cards.ofPerson(cardScope!.teamId!, personId.value)).cards.find((card) => card.id === cardId.value)
    // Von jemand anderem geloescht: Neu angelegt kaeme sie ohne ihren Verlauf zurueck.
    if (!fresh && saved) return showDeleted()
    await saver?.overwrite(fresh?.draft?.revision ?? null)
  } catch (error) {
    resolveError.value = cardErrorMessage(error, 'Das hat nicht geklappt. Versuche es noch einmal.')
  } finally {
    resolving.value = false
  }
}

// --- Versionen ---
const saving = ref(false)
const versionMessage = ref('')
const versionError = ref('')
const isUnchanged = computed(() => Boolean(versions.value[0] && content.value && sameContent(versions.value[0].content, content.value)))

let versionRun: Promise<void> | null = null
async function saveVersion() {
  if (!content.value || !saver) return
  const [current, submitted] = [saver, content.value]
  saving.value = true
  versionError.value = ''
  try {
    // Eine neue Karte ohne Aenderung hat noch keinen Entwurf.
    if (!saved) current.change(submitted)
    await current.flush()
    if (saver !== current) return
    const version = await cards.saveVersion(saved!.cardId, saved!.revision)
    if (saver !== current) return
    versions.value = [version, ...versions.value]
    versionMessage.value = `Version ${version.number} ist gespeichert. Die Mannschaft sieht jetzt diese Karte.`
  } catch (error) {
    if (saver !== current) return
    // Was zu tun ist, steht dann beim Konflikt.
    if (error instanceof ApiRequestError && error.code === 'not_found' && isStored.value) return showDeleted()
    if (error instanceof ApiRequestError && error.code === 'draft_conflict') current.conflict(content.value ?? submitted)
    else versionError.value = cardErrorMessage(error, 'Die Version konnte nicht gespeichert werden. Versuche es noch einmal.')
  } finally {
    saving.value = false
  }
}
usePageSaveFab({
  label: 'Version speichern', save: () => (versionRun = saveVersion().finally(() => { versionRun = null })), saving,
  visible: computed(() => content.value !== null),
  disabled: computed(() => !isValid.value || isUnchanged.value || draftState.value === 'conflict' || deleting.value),
})

async function deleteVersion(version: CardVersion) {
  if (!(await confirmAction({ title: `Version ${version.number} löschen?`, description: 'Sie lässt sich nicht wiederherstellen. Bereits geladene Bilder und Videos bleiben bei den Leuten, die sie haben.', action: 'Löschen' }))) return
  versionError.value = ''
  try {
    await cards.deleteVersion(version.id)
    versions.value = versions.value.filter((entry) => entry.id !== version.id)
    versionMessage.value = ''
  } catch (error) {
    versionError.value = cardErrorMessage(error, 'Die Version konnte nicht gelöscht werden. Versuche es noch einmal.')
  }
}

// --- Karte loeschen ---
const deleting = ref(false)
const busy = computed(() => saving.value || deleting.value)
async function deleteCard() {
  if (!(await confirmAction({ title: 'Diese Karte löschen?', description: 'Mit ihr verschwinden alle Versionen. Das lässt sich nicht rückgängig machen. Bereits geladene Bilder und Videos bleiben bei den Leuten, die sie haben.', action: 'Löschen' }))) return
  deleting.value = true
  versionError.value = ''
  try {
    // Ein laufendes Speichern abwarten; was noch offen ist, geht ohnehin mit der Karte.
    await saver?.flush().catch(() => undefined)
    await cards.deleteCard(cardId.value)
    saver?.stop()
    await navigateTo(`/card-creator/${personId.value}`, { replace: true })
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === 'not_found') return showDeleted()
    versionError.value = cardErrorMessage(error, 'Die Karte konnte nicht gelöscht werden. Versuche es noch einmal.')
  } finally {
    deleting.value = false
  }
}

// --- Verlassen ---
async function mayLeave(): Promise<boolean> {
  if (photoBusy.value && !(await confirmAction({ title: 'Ohne das neue Foto verlassen?', description: 'Das Foto ist noch nicht fertig. Wenn du jetzt gehst, kommt es nicht auf die Karte.', action: 'Verlassen' }))) return false
  // Ob die Version gespeichert ist, soll sie noch auf dieser Karte erfahren.
  if (versionRun) {
    await versionRun
    if (versionError.value && !(await confirmAction({ title: 'Ohne neue Version verlassen?', description: 'Die Version konnte nicht gespeichert werden. Die Mannschaft sieht weiter die bisherige Karte.', action: 'Verlassen' }))) return false
  }
  if (!saver?.hasUnsaved()) return true
  try {
    await saver.flush()
    return true
  } catch {
    const leaves = await confirmAction({ title: 'Ohne Speichern verlassen?', description: 'Deine letzten Änderungen an dieser Karte sind nicht gespeichert und gehen verloren.', action: 'Verlassen' })
    if (leaves) saver?.stop()
    return leaves
  }
}
async function leaveCard(): Promise<boolean> {
  const wanted = wantedScope
  const leaves = await mayLeave()
  // Wer bleibt, bleibt auch in der Mannschaft. Wurde inzwischen noch einmal gewechselt, gilt die neuere Wahl.
  if (!leaves && wantedScope === wanted) wantedScope = null
  return leaves
}
onBeforeRouteLeave(leaveCard)
onBeforeRouteUpdate(leaveCard)
const warnBeforeUnload = (event: BeforeUnloadEvent) => { if (photoBusy.value || saver?.hasUnsaved()) event.preventDefault() }
onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
  saver?.stop()
})
</script>

<template>
  <div>
    <PageHeader :title="person ? `${person.firstName} ${person.lastName}` : 'Karte'" :back-to="`/card-creator/${personId}`" back-label="Alle Karten">
      <template v-if="content">{{ cardTitle(type, content) }}</template>
    </PageHeader>

    <ModuleTeamChoice v-if="!team && !content" module-name="Card Creator" permission="card.manage" />
    <p v-else-if="loadError" role="alert" class="text-sm text-destructive">{{ loadError }}</p>
    <p v-else-if="!content || !person || !look" role="status" class="p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <div v-else class="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div class="lg:sticky lg:top-6">
        <PlayerCard class="mx-auto max-w-[19rem] lg:max-w-none" :look="look" :movable="canMovePhoto" :touch-movable="canMovePhoto && movesPhoto" @move="(x, y) => { if (photo) photo = movePhoto(photo, x, y) }" />
        <ShadcnButton v-if="canMovePhoto" type="button" variant="outline" class="mx-auto mt-3 hidden min-h-11 [@media(any-pointer:coarse)]:flex" :aria-pressed="movesPhoto" @click="movesPhoto = !movesPhoto">{{ movesPhoto ? 'Fertig verschoben' : 'Foto mit dem Finger verschieben' }}</ShadcnButton>
        <CardDownloads class="mt-3" :look="look" :disabled="!isValid" />
        <p role="status" class="mt-3 min-h-5 text-center text-xs text-muted-foreground">{{ stateText }}</p>
        <div v-if="draftState === 'conflict'" role="alert" class="mt-2 text-sm">
          <p class="text-destructive">Jemand anderes hat diese Karte gerade geändert. Deine Änderungen sind noch nicht gespeichert.</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <ShadcnButton type="button" variant="outline" class="min-h-11" :disabled="resolving" @click="loadTheirs">Anderen Stand laden</ShadcnButton>
            <ShadcnButton type="button" variant="outline" class="min-h-11" :disabled="resolving || !isValid" @click="keepMine">Meinen Stand behalten</ShadcnButton>
          </div>
          <p v-if="resolveError" class="mt-2 text-destructive">{{ resolveError }}</p>
        </div>
        <p v-else-if="draftState === 'failed'" role="alert" class="mt-2 text-sm text-destructive">{{ draftError }}</p>
        <p v-if="versionError" role="alert" class="mt-2 text-sm text-destructive">{{ versionError }}</p>
        <p v-if="versionMessage" role="status" class="mt-2 text-center text-sm">{{ versionMessage }}</p>
      </div>

      <div class="grid min-w-0 gap-5">
        <fieldset class="grid min-w-0 gap-5" :disabled="busy">
          <section class="card p-5 sm:p-6" aria-labelledby="content-heading">
            <h2 id="content-heading" class="font-display text-lg font-bold">Angaben</h2>
            <div class="mt-4 grid gap-4 sm:grid-cols-2 [&_[data-slot=input-group]]:h-11">
              <label v-if="content.position" class="block"><span class="mb-1 block text-sm font-semibold">Position</span>
                <Select :model-value="content.position" @update:model-value="(value) => update(withPosition(content!, PlayerPositionSchema.parse(value)))">
                  <SelectTrigger class="min-h-11 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem v-for="value in PlayerPositionSchema.options" :key="value" :value="value">{{ value }} · {{ positionLabels[value] }}</SelectItem></SelectContent>
                </Select>
              </label>
              <UiInput :model-value="content.name" label="Name auf der Karte" maxlength="40" autocomplete="off" :error="problems.name" @update:model-value="patch({ name: String($event ?? '') })" />
              <template v-if="isRoleCard(type)">
                <UiInput :model-value="content.roleTitle" label="Funktion" maxlength="40" autocomplete="off" :error="problems.roleTitle" @update:model-value="patch({ roleTitle: String($event ?? '') })" />
                <UiInput :model-value="shownNumber(content.since)" label="Dabei seit (Jahr, freiwillig)" type="number" inputmode="numeric" min="1900" max="2100" :error="problems.since" @update:model-value="patch({ since: String($event ?? '') === '' ? undefined : Number($event) })" />
              </template>
              <UiInput v-else-if="type !== 'player'" :model-value="content.occasionLine ?? ''" label="Zeile zum Anlass (freiwillig)" :placeholder="`z. B. ${occasionExamples[type]}`" maxlength="40" autocomplete="off" @update:model-value="patch({ occasionLine: String($event ?? '') })" />
            </div>
          </section>

          <section v-if="content.attributes && content.rating" class="card p-5 sm:p-6" aria-labelledby="values-heading">
            <h2 id="values-heading" class="font-display text-lg font-bold">Werte</h2>
            <div class="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 [&_[data-slot=input-group]]:h-11">
              <UiInput
                v-for="(value, index) in content.attributes" :key="index" :model-value="shownNumber(value)" :label="valueLabels[index]?.long" type="number" inputmode="numeric" min="1" max="99"
                :error="problems[`attributes.${index}`]" @update:model-value="update(withValue(content!, index, numberFrom($event)))"
              />
            </div>
            <div class="mt-5 flex flex-wrap items-start gap-4 border-t border-border pt-5 [&_[data-slot=input-group]]:h-11">
              <UiInput class="max-w-40" :model-value="shownNumber(content.rating.value)" label="Gesamtwert" type="number" inputmode="numeric" min="1" max="99" :error="problems['rating.value']" @update:model-value="update(withRating(content!, numberFrom($event)))" />
              <div class="min-w-0 flex-1 text-sm">
                <p>{{ content.rating.manual ? 'Von dir gesetzt.' : 'Berechnet aus Position und Werten.' }}<template v-if="tier"> Das ergibt {{ tier }}.</template></p>
                <button v-if="content.rating.manual" type="button" class="focus-ring mt-1 min-h-6 font-semibold text-forest underline" @click="update(withRating(content!, null))">Wieder berechnen</button>
              </div>
            </div>
          </section>

          <CardPhotoEditor v-model="photo" :photos="photos" :allowed="person.photoAllowed === true" :person-name="person.firstName" :consent-to="consentTo" :upload="upload" @busy="(isBusy) => { photoBusy = isBusy }" />
        </fieldset>

        <section class="card" aria-labelledby="versions-heading">
          <div class="p-5 pb-3 sm:px-6">
            <h2 id="versions-heading" class="font-display text-lg font-bold">Versionen</h2>
            <p class="mt-1 text-sm text-muted-foreground">{{ versions.length ? 'Die Mannschaft sieht immer die neueste.' : 'Noch keine. Erst mit „Version speichern“ sieht die Mannschaft diese Karte.' }}</p>
          </div>
          <CardVersionList v-if="versionLooks.length" :versions="versionLooks" :timezone="organizationTimezone" deletable @delete="deleteVersion" />
        </section>
        <ShadcnButton v-if="isStored" type="button" variant="outline" class="min-h-11 justify-self-start" :disabled="busy || photoBusy" @click="deleteCard">Karte löschen</ShadcnButton>
      </div>
    </div>
  </div>
</template>
