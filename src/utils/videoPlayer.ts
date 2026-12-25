export function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const whole = Math.floor(seconds)
  const mins = Math.floor(whole / 60)
  const secs = whole % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function clampSeekTime(currentTime: number, deltaSec: number, duration: number): number {
  const target = (Number.isFinite(currentTime) ? currentTime : 0) + deltaSec
  if (Number.isFinite(duration) && duration > 0) {
    return Math.max(0, Math.min(duration, target))
  }
  return Math.max(0, target)
}
