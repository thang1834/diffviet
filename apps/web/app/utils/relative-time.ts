// Relative timestamps for the history timeline ("9 phút trước").

export function formatRelativeTime(timestamp: number, now: number, locale: string): string {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000))
  const vi = locale === 'vi'
  if (seconds < 45) return vi ? 'vừa xong' : 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return vi ? `${minutes} phút trước` : `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return vi ? `${hours} giờ trước` : `${hours} h ago`
  const days = Math.floor(hours / 24)
  if (days === 1) return vi ? 'hôm qua' : 'yesterday'
  if (days < 30) return vi ? `${days} ngày trước` : `${days} days ago`
  const months = Math.floor(days / 30)
  if (months < 12) return vi ? `${months} tháng trước` : `${months} months ago`
  const years = Math.floor(months / 12)
  return vi ? `${years} năm trước` : `${years} years ago`
}

/** "18/12, 16:40" (vi) / "Dec 18, 4:40 PM" (en). */
export function formatHistoryTime(timestamp: number, locale: string): string {
  const date = new Date(timestamp)
  if (locale === 'vi') {
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}, ${pad(date.getHours())}:${pad(date.getMinutes())}`
  }
  return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
