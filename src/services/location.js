export function calculateDistanceMeters(latitude1, longitude1, latitude2, longitude2) {
  const coordinates = [latitude1, longitude1, latitude2, longitude2]
  if (!coordinates.every(Number.isFinite)
    || latitude1 < -90 || latitude1 > 90
    || latitude2 < -90 || latitude2 > 90
    || longitude1 < -180 || longitude1 > 180
    || longitude2 < -180 || longitude2 > 180) {
    throw new Error('The attendance session has an invalid GPS location.')
  }

  const toRadians = (degrees) => (degrees * Math.PI) / 180
  const latitudeDelta = toRadians(latitude2 - latitude1)
  const longitudeDelta = toRadians(longitude2 - longitude1)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(latitude1)) *
      Math.cos(toRadians(latitude2)) *
      Math.sin(longitudeDelta / 2) ** 2
  const arc = 2 * Math.atan2(
    Math.sqrt(Math.min(1, haversine)),
    Math.sqrt(Math.max(0, 1 - haversine)),
  )
  return 6_371_000 * arc
}
