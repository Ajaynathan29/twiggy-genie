import { CommerceError } from "./errors";

type Point = { latitude: number; longitude: number };
function validate(point: Point) {
  if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) ||
    Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180)
    throw new CommerceError("DELIVERY_LOCATION_REQUIRED");
}

export function delivery(from: Point, to: Point, preparation: number[],
  speed = Number(process.env.DELIVERY_SPEED_KMH ?? 20)) {
  validate(from);
  validate(to);
  if (!Number.isFinite(speed) || speed < 1 || speed > 200 || !preparation.length ||
    preparation.some(n => !Number.isSafeInteger(n) || n <= 0)) throw new RangeError("Invalid delivery inputs");
  const rad = Math.PI / 180;
  const a = Math.sin((to.latitude - from.latitude) * rad / 2) ** 2 +
    Math.cos(from.latitude * rad) * Math.cos(to.latitude * rad) *
    Math.sin((to.longitude - from.longitude) * rad / 2) ** 2;
  const km = 12742 * Math.asin(Math.sqrt(Math.min(1, a)));
  const travelMinutes = Math.ceil(km * 60 / speed);
  const prepMinutes = Math.max(...preparation);
  return { distanceKm: Number(km.toFixed(3)), travelMinutes, prepMinutes,
    estimatedDeliveryMinutes: travelMinutes + prepMinutes };
}
