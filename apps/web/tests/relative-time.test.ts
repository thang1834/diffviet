import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatRelativeTime } from '../app/utils/relative-time.ts'

const NOW = new Date('2026-12-18T16:40:00').getTime()

test('relative time in Vietnamese', () => {
  assert.equal(formatRelativeTime(NOW - 5_000, NOW, 'vi'), 'vừa xong')
  assert.equal(formatRelativeTime(NOW - 9 * 60_000, NOW, 'vi'), '9 phút trước')
  assert.equal(formatRelativeTime(NOW - 2 * 3_600_000, NOW, 'vi'), '2 giờ trước')
  assert.equal(formatRelativeTime(NOW - 26 * 3_600_000, NOW, 'vi'), 'hôm qua')
  assert.equal(formatRelativeTime(NOW - 5 * 86_400_000, NOW, 'vi'), '5 ngày trước')
})

test('relative time in English', () => {
  assert.equal(formatRelativeTime(NOW - 9 * 60_000, NOW, 'en'), '9 min ago')
  assert.equal(formatRelativeTime(NOW, NOW, 'en'), 'just now')
})
