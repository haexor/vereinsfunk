import {
  CardPhotoSchema, CardSchema, CardVersionSchema, PersonCardsSchema, SavedCardDraftSchema, TeamCardsSchema,
  type CardContent, type CardPhoto, type CardPhotoPlacement, type CardType,
} from '@vereinsfunk/contracts'
import type { PreparedPhoto } from '../utils/cardPhoto'
import type { CardLook } from '../utils/cardStage'
import type { ActiveScope } from './useScope'

// specs/012: Karten der Personen einer Mannschaft (contracts/api.md).
export function useCards() {
  const api = useApiClient()
  return {
    ofTeam: (teamId: string) => api.request(`/v1/teams/${teamId}/cards`, {}, TeamCardsSchema),
    ofPerson: (teamId: string, personId: string) => api.request(`/v1/teams/${teamId}/cards/${personId}`, {}, PersonCardsSchema),
    card: (cardId: string) => api.request(`/v1/cards/${cardId}`, {}, CardSchema),
    // Die Kennung einer neuen Karte kommt von hier; erst das erste Speichern legt sie an.
    saveDraft: (teamId: string, personId: string, cardId: string, type: CardType, content: CardContent, expectedRevision: number | null) =>
      api.request(`/v1/teams/${teamId}/cards/${personId}/${cardId}`, { method: 'PUT', body: { type, content, expectedRevision } }, SavedCardDraftSchema),
    deleteCard: (cardId: string) => api.request(`/v1/cards/${cardId}`, { method: 'DELETE' }),
    saveVersion: (cardId: string, expectedRevision: number) => api.request(`/v1/cards/${cardId}/versions`, { method: 'POST', body: { expectedRevision } }, CardVersionSchema),
    deleteVersion: (versionId: string) => api.request(`/v1/card-versions/${versionId}`, { method: 'DELETE' }),
    uploadPhoto(teamId: string, personId: string, { original, cutout }: PreparedPhoto) {
      const body = new FormData()
      body.append('original', original, 'original')
      if (cutout) body.append('cutout', cutout, 'cutout')
      return api.request(`/v1/teams/${teamId}/card-photos/${personId}`, { method: 'POST', body }, CardPhotoSchema)
    },
  }
}

export function photoUrlOf(photos: readonly CardPhoto[], placement: CardPhotoPlacement | null): string | null {
  const photo = photos.find((entry) => entry.id === placement?.photoId)
  return photo ? ((placement?.useCutout && photo.cutoutUrl) || photo.url) : null
}

/** Ergaenzt eine Karte um Farben und Wappen der Gruppe. */
export function useCardLook(scope: Ref<ActiveScope | null>) {
  const colorsOf = useGroupColors()
  const logoOf = useGroupLogo()
  const brand = computed(() => {
    if (!scope.value) return null
    const { primaryColor, accentColor } = colorsOf(scope.value)
    return { club: { primary: primaryColor, accent: accentColor }, crestUrl: logoOf(scope.value) || null }
  })
  return (type: CardType, content: CardContent, photoUrl: string | null): CardLook =>
    ({ type, content, photoUrl, club: brand.value?.club ?? { primary: '', accent: '' }, crestUrl: brand.value?.crestUrl ?? null })
}
