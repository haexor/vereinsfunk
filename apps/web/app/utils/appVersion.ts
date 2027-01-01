/** Vergleicht zwei Versionen der Form 1.2.3. */
export function isOlderVersion(version: string, minimum: string): boolean {
  const [own, needed] = [version, minimum].map((value) => value.split('.').map(Number))
  for (let index = 0; index < 3; index++) {
    const difference = (own![index] ?? 0) - (needed![index] ?? 0)
    if (difference !== 0) return difference < 0
  }
  return false
}
