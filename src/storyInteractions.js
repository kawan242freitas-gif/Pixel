const storageKey = (accountId) => `polcord.home.story-interactions.${accountId || 'guest'}`

export function storyId(person) {
  return person?.id || person?.username || ''
}

export function adjacentStory(people, current, direction) {
  const stories = people.filter((person) => storyId(person))
  if (!stories.length) return null
  const currentIndex = stories.findIndex((person) => storyId(person) === storyId(current))
  const index = currentIndex < 0 ? 0 : currentIndex
  return stories[(index + (direction < 0 ? -1 : 1) + stories.length) % stories.length]
}

export function readStoryInteractions(accountId, storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage?.getItem(storageKey(accountId)) || '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch { return {} }
}

export function saveStoryInteractions(accountId, value, storage = globalThis.localStorage) {
  try { storage?.setItem(storageKey(accountId), JSON.stringify(value)) } catch { /* As histórias continuam utilizáveis sem armazenamento local. */ }
}
