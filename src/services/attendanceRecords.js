function timestampValue(value) {
  if (value && typeof value.toMillis === 'function') return value.toMillis()
  const date = value && typeof value.toDate === 'function'
    ? value.toDate()
    : value instanceof Date
      ? value
      : new Date(value)
  const timestamp = date?.getTime()
  return Number.isFinite(timestamp) ? timestamp : 0
}

export function sortAttendanceRecords(records) {
  return records
    .map((record) => ({
      ...record,
      requestedAt: record.requestedAt || record.markedAt || record.createdAt || null,
    }))
    .sort((left, right) => timestampValue(right.requestedAt) - timestampValue(left.requestedAt))
}
