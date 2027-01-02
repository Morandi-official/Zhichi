// Keep spaces in the request (e.g. "Lord of Mysteries"), but ignore
// differences in typography when comparing the returned titles.
export function titleQuery(text: string) {
  return text.normalize('NFKC').replace(/[\u200B\u2060\uFEFF]/g, '')
    .trim().replace(/^《(.+)》$/u, '$1').replace(/^〈(.+)〉$/u, '$1')
    .trim().replace(/\s+/gu, ' ')
}

function titleKey(text: string) {
  return titleQuery(text).replace(/ /g, '').toLowerCase()
}

// A new partition per search. Each provider's result is kept, even when
// its title and author match a book already returned by another provider.
export function titleRank<T extends { name: string }>(query: string) {
  const key = titleKey(query)
  const exact: T[] = []
  const related: T[] = []
  return {
    append(items: T[]) {
      for (const item of items) {
        const group = key && titleKey(item.name) === key ? exact : related
        group.push(item)
      }
    },
    snapshot() { return exact.concat(related) },
  }
}
