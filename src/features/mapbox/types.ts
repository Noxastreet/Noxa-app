import type { EventCategory } from "@/src/lib/eventExperience";
import type { MotionSample } from "@/src/features/social/driveMetrics";

export type LatLng = { latitude: number; longitude: number; timestamp?: number; accuracy?: number | null };

export type MapRegion = LatLng & {
  latitudeDelta: number;
  longitudeDelta: number;
};

export type MapboxDriver = {
  user_id: string;
  latitude: number;
  longitude: number;
  label: string;
  avatar_url: string | null;
  vehicle_label?: string | null;
  is_relevant?: boolean;
  is_dimmed?: boolean;
};

export type MapboxEvent = {
  id: string;
  title: string;
  category: EventCategory;
  latitude: number;
  longitude: number;
};

export type MapboxMapFilter = "all" | "drivers" | "events";

export type MapboxRoute = {
  coordinates: LatLng[];
};

export type MapboxLiveMapProps = {
  initialRegion: MapRegion;
  driverLocation: LatLng | null;
  activeDrivers: MapboxDriver[];
  events: MapboxEvent[];
  route: MapboxRoute | null;
  routeDestination?: LatLng | null;
  isDestinationPicking?: boolean;
  onMapPress?: (point: LatLng) => void;
  selectedEventId: string | null;
  selectedDriverId?: string | null;
  selectionFocusEnabled?: boolean;
  selectionReturnEnabled?: boolean;
  /** Null until the selected preview has measured its layout. */
  selectionBottomExcess?: number | null;
  mapFilter: MapboxMapFilter;
  isRouteMode: boolean;
  drivingMode?: boolean;
  drivingOrnamentBottom?: number;
  followUserLocation: boolean;
  onFollowUserLocationChange: (following: boolean) => void;
  onUserPan: () => void;
  onUserLocationChange?: (point: LatLng) => void;
  onLocalMotion?: (sample: MotionSample) => void;
  onDriverPress: (driverId: string) => void;
  onEventPress: (event: MapboxEvent) => void;
};

export type LiveMapHandle = {
  animateToRegion: (region: MapRegion, duration?: number) => void;
  fitToCoordinates: (
    points: LatLng[],
    options?: {
      animated?: boolean;
      edgePadding?: {
        top: number;
        right: number;
        bottom: number;
        left: number;
      };
    },
  ) => void;
};
