/** Ref fuer eine wischbare Linkzeile; rollt den aktiven Eintrag beim Seitenwechsel ins Bild. */
export function useActiveLinkInView() {
  const list = ref<HTMLElement | null>(null)
  const route = useRoute()
  watch([list, () => route.path], () => {
    const active = list.value?.querySelector<HTMLElement>('[aria-current]')
    // Nur die Zeile selbst rollen: scrollIntoView() verschoebe auch die Seite.
    if (list.value && active) list.value.scrollLeft = active.offsetLeft - list.value.offsetLeft - (list.value.clientWidth - active.offsetWidth) / 2
  }, { flush: 'post' })
  return list
}
