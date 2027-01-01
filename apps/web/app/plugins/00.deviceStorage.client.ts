// Vor allen anderen Plugins: Gruppe und Farben werden gleich danach gelesen.
export default defineNuxtPlugin(async () => {
  if (isNativeApp()) await openDeviceStorage()
})
