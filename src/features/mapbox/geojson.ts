import type {
  LatLng,
  MapboxDriver,
  MapboxEvent,
  MapboxRoute,
} from "./types";

type PointFeatureProperties = {
  id: string;
  type: "driver" | "event";
  title: string;
  selected?: boolean;
};

type LineFeatureProperties = {
  id: string;
};

export type PointFeatureCollection = GeoJSON.FeatureCollection<
  GeoJSON.Point,
  PointFeatureProperties
>;

export type RouteFeature = GeoJSON.Feature<
  GeoJSON.LineString,
  LineFeatureProperties
>;

export function toPosition(point: LatLng): [number, number] {
  return [point.longitude, point.latitude];
}

function isValidLatLng(point: LatLng) {
  return (
    Number.isFinite(point.latitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    Number.isFinite(point.longitude) &&
    point.longitude >= -180 &&
    point.longitude <= 180
  );
}

// Weak keys let removed markers be collected. Never mutate a feature
// already handed to a native source, even on a selection-only change.
type DriverPoint = PointFeatureCollection["features"][number];
const driverPoints = new WeakMap<MapboxDriver, DriverPoint>();

export function createDriverFeatureCollection(
  drivers: MapboxDriver[],
  selectedDriverId: string | null = null,
): PointFeatureCollection {
  return {
    type: "FeatureCollection",
    features: drivers.map((driver) => {
      const previous = driverPoints.get(driver);
      if (previous && previous.id === driver.user_id
        && previous.properties.title === driver.label
        && previous.properties.selected === (driver.user_id === selectedDriverId)
        && previous.geometry.coordinates[0] === driver.longitude
        && previous.geometry.coordinates[1] === driver.latitude) return previous;

      const feature: DriverPoint = {
        type: "Feature",
        id: driver.user_id,
        properties: {
          id: driver.user_id,
          type: "driver",
          title: driver.label,
          selected: driver.user_id === selectedDriverId,
        },
        geometry: { type: "Point", coordinates: toPosition(driver) },
      };
      driverPoints.set(driver, feature);
      return feature;
    }),
  };
}

export function createEventFeatureCollection(
  events: MapboxEvent[],
  selectedEventId: string | null,
): PointFeatureCollection {
  return {
    type: "FeatureCollection",
    features: events.map((event) => ({
      type: "Feature",
      id: event.id,
      properties: {
        id: event.id,
        type: "event",
        title: event.title,
        selected: event.id === selectedEventId,
      },
      geometry: {
        type: "Point",
        coordinates: toPosition(event),
      },
    })),
  };
}

export function createRouteFeature(route: MapboxRoute | null): RouteFeature | null {
  const coordinates = route?.coordinates.filter(isValidLatLng) ?? [];
  if (coordinates.length < 2) return null;
  return {
    type: "Feature",
    properties: { id: "active-route" },
    geometry: {
      type: "LineString",
      coordinates: coordinates.map(toPosition),
    },
  };
}
