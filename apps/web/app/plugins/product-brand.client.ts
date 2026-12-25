// Der Server rendert die Vereinsseite samt Marke, auch wenn die Middleware im Browser danach auf
// Anmeldung oder Plattformverwaltung umleitet. Dort laeuft useBrands() nie und raeumt die Farben
// nicht ab -- diese Seiten behalten aber die Produktmarke (DESIGN.md).
export default defineNuxtPlugin((nuxtApp) => {
  const router = useRouter()
  nuxtApp.hook('app:mounted', () => {
    if ((router.currentRoute.value.meta.layout ?? 'default') !== 'default') clearBrandVariables()
  })
})
