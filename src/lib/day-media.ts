import type { SourceItem } from './types'

const categoryOrder = ['🎙️', '🤳', '🐶', '🏃‍♂️', '🎣', '🚗']
export function orderedVideos(items: SourceItem[]) {
  const rank = (category: string) => {
    const index = categoryOrder.indexOf(category)
    return index < 0 ? categoryOrder.length : index
  }
  const videos = items.filter((item) => item.source === 'youtube')
  const titleKey = (video: SourceItem) => `${video.day}:${video.title}`
  const regularTitles = new Set(videos.filter((video) => !video.isShort).map(titleKey))
  return videos
    .filter((video) => !video.isShort || !regularTitles.has(titleKey(video)))
    .sort((a, b) => {
      const ac = a.tags[0] ?? '',
        bc = b.tags[0] ?? ''
      return (
        rank(ac) - rank(bc) ||
        ac.localeCompare(bc) ||
        a.title.localeCompare(b.title) ||
        a.id.localeCompare(b.id)
      )
    })
}
