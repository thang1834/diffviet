// Merge nearby change clusters into review regions for the image
// change list: boxes whose gap is within `gap` px become one region.
export interface ChangeRegion { x: number, y: number, width: number, height: number, pixels: number }

export function mergeChangeRegions(clusters: ChangeRegion[], gap = 24): ChangeRegion[] {
  const regions: ChangeRegion[] = []
  for (const cluster of clusters) {
    let current = { ...cluster }
    let merged = true
    while (merged) {
      merged = false
      for (let i = regions.length - 1; i >= 0; i--) {
        const other = regions[i]!
        const near = current.x - gap <= other.x + other.width && other.x - gap <= current.x + current.width
          && current.y - gap <= other.y + other.height && other.y - gap <= current.y + current.height
        if (!near) continue
        const x = Math.min(current.x, other.x)
        const y = Math.min(current.y, other.y)
        current = {
          x, y,
          width: Math.max(current.x + current.width, other.x + other.width) - x,
          height: Math.max(current.y + current.height, other.y + other.height) - y,
          pixels: current.pixels + other.pixels,
        }
        regions.splice(i, 1)
        merged = true
      }
    }
    regions.push(current)
  }
  return regions.sort((a, b) => a.y - b.y || a.x - b.x)
}
