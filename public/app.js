let MAPBOX_TOKEN = "";

const els = {
  navItems: document.querySelectorAll(".nav-item"),
  views: document.querySelectorAll(".view"),
  mqttStatus: document.getElementById("mqttStatus"),
  mqttDot: document.getElementById("mqttDot"),
  databaseStatus: document.getElementById("databaseStatus"),
  databaseDot: document.getElementById("databaseDot"),
  sidebarCoverage: document.getElementById("sidebarCoverage"),
  kpiTotal: document.getElementById("kpiTotal"),
  kpiCoverage: document.getElementById("kpiCoverage"),
  kpiCritical: document.getElementById("kpiCritical"),
  kpiAlert: document.getElementById("kpiAlert"),
  kpiAverage: document.getElementById("kpiAverage"),
  kpiBattery: document.getElementById("kpiBattery"),
  kpiRoute: document.getElementById("kpiRoute"),
  containerId: document.getElementById("containerId"),
  containerName: document.getElementById("containerName"),
  containerSector: document.getElementById("containerSector"),
  containerStatus: document.getElementById("containerStatus"),
  locationAddress: document.getElementById("locationAddress"),
  locationZone: document.getElementById("locationZone"),
  locationCommune: document.getElementById("locationCommune"),
  locationMapBtn: document.getElementById("locationMapBtn"),
  locationHistoryBtn: document.getElementById("locationHistoryBtn"),
  fillLevel: document.getElementById("fillLevel"),
  fillVisual: document.getElementById("fillVisual"),
  temperature: document.getElementById("temperature"),
  weight: document.getElementById("weight"),
  battery: document.getElementById("battery"),
  quickCount: document.getElementById("quickCount"),
  quickContainerList: document.getElementById("quickContainerList"),
  quickFilters: document.querySelectorAll(".quick-filter"),
  communeBars: document.getElementById("communeBars"),
  priorityList: document.getElementById("priorityList"),
  mapStatus: document.getElementById("mapStatus"),
  mapFallback: document.getElementById("mapFallback"),
  fallbackMarker: document.getElementById("fallbackMarker"),
  routeSummary: document.getElementById("routeSummary"),
  routeDetail: document.getElementById("routeDetail"),
  routeMeta: document.getElementById("routeMeta"),
  activeSegmentTitle: document.getElementById("activeSegmentTitle"),
  activeSegmentDetail: document.getElementById("activeSegmentDetail"),
  activeSegmentMeta: document.getElementById("activeSegmentMeta"),
  segmentList: document.getElementById("segmentList"),
  prevSegmentBtn: document.getElementById("prevSegmentBtn"),
  nextSegmentBtn: document.getElementById("nextSegmentBtn"),
  fullRouteBtn: document.getElementById("fullRouteBtn"),
  routeZoneSelect: document.getElementById("routeZoneSelect"),
  searchInput: document.getElementById("searchInput"),
  comunaFilter: document.getElementById("comunaFilter"),
  sectorFilter: document.getElementById("sectorFilter"),
  zoneFilter: document.getElementById("zoneFilter"),
  statusFilter: document.getElementById("statusFilter"),
  tableCount: document.getElementById("tableCount"),
  containerTable: document.getElementById("containerTable"),
  alertsList: document.getElementById("alertsList"),
  routeTitle: document.getElementById("routeTitle"),
  routeSubtitle: document.getElementById("routeSubtitle"),
  routeStats: document.getElementById("routeStats"),
  routeStops: document.getElementById("routeStops"),
  topic: document.getElementById("topic"),
  history: document.getElementById("history"),
  systemDatabase: document.getElementById("systemDatabase"),
  systemSensors: document.getElementById("systemSensors"),
  simulateBtn: document.getElementById("simulateBtn"),
  seedBtn: document.getElementById("seedBtn"),
  scenarioButtons: document.querySelectorAll(".scenario-btn")
};

const STATUS_CLASS = {
  NORMAL: "status-normal",
  ALERTA: "status-alerta",
  CRITICO: "status-critico",
  "SIN DATOS": "status-empty"
};

const STATUS_COLOR = {
  NORMAL: "#15803d",
  ALERTA: "#d97706",
  CRITICO: "#dc2626",
  "SIN DATOS": "#64748b"
};

const DEFAULT_CENTER = [-71.585, -33.036];
const DEFAULT_ROUTE = [
  [-71.6127, -33.0472],
  [-71.6253, -33.0458],
  [-71.6042, -33.0574]
];

let map;
let mapReady = false;
let latestState;
let selectedContainerId = "VAL-001";
let containerMarkers = new Map();
let routeMarkers = new Map();
let filterOptionsReady = false;
let routeDirections = null;
let routeRequestSeq = 0;
let activeSegmentIndex = 0;
let activeSegmentSignature = "";
let segmentRequestSeq = 0;
let routeViewMode = "segment";
let quickFilter = "TODOS";
const segmentGeometryCache = new Map();

async function loadClientConfig() {
  try {
    const response = await fetch("/api/config");
    if (!response.ok) return;
    const config = await response.json();
    MAPBOX_TOKEN = config.mapboxToken || "";
  } catch (error) {
    console.warn("No se pudo cargar configuracion del cliente:", error.message);
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function markerLabel(id) {
  const value = String(id || "");
  if (value.startsWith("VINA-")) return `VI${Number(value.slice(-3))}`;
  if (value.startsWith("VAL-")) return `VA${Number(value.slice(-3))}`;
  return value.slice(0, 3);
}

function formatTime(timestamp) {
  if (!timestamp) return "Sin lectura";
  return new Date(timestamp).toLocaleString("es-CL", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function fillGradient(status) {
  if (status === "CRITICO") return "linear-gradient(180deg, #ef4444 0%, #b91c1c 100%)";
  if (status === "ALERTA") return "linear-gradient(180deg, #f59e0b 0%, #b45309 100%)";
  if (status === "NORMAL") return "linear-gradient(180deg, #22c55e 0%, #15803d 100%)";
  return "linear-gradient(180deg, #94a3b8 0%, #64748b 100%)";
}

function activeViewName() {
  const item = document.querySelector(".nav-item.active");
  return item?.dataset.view || "dashboard";
}

function switchView(viewName) {
  for (const item of els.navItems) {
    item.classList.toggle("active", item.dataset.view === viewName);
  }
  for (const view of els.views) {
    view.classList.toggle("active", view.id === `view-${viewName}`);
  }
  if (viewName === "mapa" && mapReady && map) {
    window.setTimeout(() => {
      map.resize();
      if (routeViewMode === "segment" && latestState?.route) {
        updateActiveSegmentLine(latestState.route, true);
      } else if (routeDirections?.geometry) {
        fitRouteBounds(routeDirections.geometry);
      } else if (latestState?.route) {
        renderMapData(latestState.containers || [], latestState.route);
      }
    }, 50);
  }
}

function routeIncludesContainer(id) {
  return Boolean(latestState?.route?.priorityContainers?.includes(id));
}

function forcedRouteIds() {
  return new Set(latestState?.config?.forcedRouteIds || latestState?.route?.forcedRouteIds || []);
}

function focusContainerOnMap(id, zoom = 14.5) {
  const container = (latestState?.containers || []).find((item) => item.id === id);
  if (!container || !mapReady || !map) return;
  map.flyTo({
    center: [container.lng, container.lat],
    zoom,
    speed: 0.7,
    curve: 1.35
  });
}

function initMapbox() {
  if (!window.mapboxgl || !MAPBOX_TOKEN) {
    els.mapStatus.textContent = "Mapa local";
    return;
  }

  try {
    els.mapStatus.textContent = "Mapbox cargando";
    mapboxgl.accessToken = MAPBOX_TOKEN;
    map = new mapboxgl.Map({
      container: "map",
      style: "mapbox://styles/mapbox/streets-v12",
      center: DEFAULT_CENTER,
      zoom: 11.3,
      pitch: 30,
      bearing: -13,
      attributionControl: false
    });

    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");

    map.on("load", () => {
      mapReady = true;
      els.mapFallback.classList.add("hidden");
      els.mapStatus.textContent = "Mapbox activo";

      map.addSource("sirr-route-full", {
        type: "geojson",
        data: routeGeoJson(DEFAULT_ROUTE)
      });

      map.addSource("sirr-route-active", {
        type: "geojson",
        data: routeGeoJson(DEFAULT_ROUTE.slice(0, 2))
      });

      map.addLayer({
        id: "sirr-route-full-casing",
        type: "line",
        source: "sirr-route-full",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ffffff",
          "line-width": 8,
          "line-opacity": 0.82
        }
      });

      map.addLayer({
        id: "sirr-route-full-line",
        type: "line",
        source: "sirr-route-full",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#64748b",
          "line-width": 4,
          "line-opacity": 0.48
        }
      });

      map.addLayer({
        id: "sirr-route-active-casing",
        type: "line",
        source: "sirr-route-active",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ffffff",
          "line-width": 11,
          "line-opacity": 0.96
        }
      });

      map.addLayer({
        id: "sirr-route-active-line",
        type: "line",
        source: "sirr-route-active",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#2563eb",
          "line-width": 6,
          "line-opacity": 0.96
        }
      });

      applyRouteLayerStyle();

      if (latestState) {
        renderMapData(latestState.containers || [], latestState.route);
      }
    });

    map.on("error", () => {
      els.mapStatus.textContent = "Mapa local";
      els.mapFallback.classList.remove("hidden");
    });

    window.setTimeout(() => {
      if (!mapReady) {
        els.mapStatus.textContent = "Mapa local";
        els.mapFallback.classList.remove("hidden");
      }
    }, 6000);
  } catch (_error) {
    els.mapStatus.textContent = "Mapa local";
    els.mapFallback.classList.remove("hidden");
  }
}

function routeGeoJson(coordinates) {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "LineString",
      coordinates
    }
  };
}

function routeCoordinates(route) {
  if (!route?.stops?.length) return DEFAULT_ROUTE;
  return route.stops.map((stop) => [stop.lng, stop.lat]);
}

function routeSignature(route) {
  return routeCoordinates(route)
    .map(([lng, lat]) => `${Number(lng).toFixed(5)},${Number(lat).toFixed(5)}`)
    .join(";");
}

function stopCoordinateKey(stop) {
  return `${Number(stop?.lng).toFixed(5)},${Number(stop?.lat).toFixed(5)}`;
}

function segmentSignature(segment) {
  return `${activeSegmentIndex}:${stopCoordinateKey(segment.from)}>${stopCoordinateKey(segment.to)}`;
}

function setFullRouteLine(coordinates) {
  const source = map?.getSource("sirr-route-full");
  if (source) {
    source.setData(routeGeoJson(coordinates?.length >= 2 ? coordinates : DEFAULT_ROUTE));
  }
}

function setActiveRouteLine(coordinates) {
  const source = map?.getSource("sirr-route-active");
  if (source) {
    source.setData(routeGeoJson(coordinates?.length >= 2 ? coordinates : DEFAULT_ROUTE.slice(0, 2)));
  }
}

function setRouteViewMode(mode) {
  routeViewMode = mode;
  applyRouteLayerStyle();
}

function applyRouteLayerStyle() {
  if (!mapReady || !map) return;
  const fullMode = routeViewMode === "full";

  if (map.getLayer("sirr-route-full-line")) {
    map.setPaintProperty("sirr-route-full-line", "line-color", fullMode ? "#2563eb" : "#64748b");
    map.setPaintProperty("sirr-route-full-line", "line-width", fullMode ? 6 : 4);
    map.setPaintProperty("sirr-route-full-line", "line-opacity", fullMode ? 0.92 : 0);
  }

  if (map.getLayer("sirr-route-full-casing")) {
    map.setPaintProperty("sirr-route-full-casing", "line-width", fullMode ? 11 : 8);
    map.setPaintProperty("sirr-route-full-casing", "line-opacity", fullMode ? 0.96 : 0);
  }

  if (map.getLayer("sirr-route-active-line")) {
    map.setPaintProperty("sirr-route-active-line", "line-opacity", fullMode ? 0 : 0.98);
  }

  if (map.getLayer("sirr-route-active-casing")) {
    map.setPaintProperty("sirr-route-active-casing", "line-opacity", fullMode ? 0 : 0.98);
  }
}

function orderedStopsFromWaypoints(route, waypoints) {
  if (!route?.stops?.length || !waypoints?.length) return route?.stops || [];

  return route.stops
    .map((stop, inputIndex) => ({
      stop,
      order: Number.isFinite(waypoints[inputIndex]?.waypoint_index)
        ? waypoints[inputIndex].waypoint_index
        : inputIndex
    }))
    .sort((a, b) => a.order - b.order)
    .map((entry) => entry.stop);
}

async function requestGpsRoute(route) {
  if (!route?.stops?.length || !MAPBOX_TOKEN || route.stops.length < 2) return null;

  const signature = routeSignature(route);
  const requestId = ++routeRequestSeq;
  const coordinates = routeCoordinates(route)
    .map(([lng, lat]) => `${lng},${lat}`)
    .join(";");

  if (route.stops.length > 12) {
    return requestGpsRouteBySegments(route, signature, requestId);
  }

  try {
    els.mapStatus.textContent = "Optimizando ruta GPS";
    const optimizedUrl = new URL(`https://api.mapbox.com/optimized-trips/v1/mapbox/driving/${coordinates}`);
    optimizedUrl.searchParams.set("geometries", "geojson");
    optimizedUrl.searchParams.set("overview", "full");
    optimizedUrl.searchParams.set("source", "first");
    optimizedUrl.searchParams.set("destination", "last");
    optimizedUrl.searchParams.set("roundtrip", "false");
    optimizedUrl.searchParams.set("access_token", MAPBOX_TOKEN);

    const response = await fetch(optimizedUrl);
    const payload = await response.json();
    if (!response.ok || !payload.trips?.length) {
      throw new Error(payload.message || "Sin ruta disponible");
    }

    if (requestId !== routeRequestSeq || signature !== routeSignature(latestState?.route)) {
      return null;
    }

    const gpsRoute = payload.trips[0];
    const orderedStops = orderedStopsFromWaypoints(route, payload.waypoints);

    return {
      signature,
      geometry: gpsRoute.geometry.coordinates,
      distanceKm: Number((gpsRoute.distance / 1000).toFixed(1)),
      minutes: Math.round(gpsRoute.duration / 60),
      legs: (gpsRoute.legs || []).map((leg) => ({
        distanceKm: Number((leg.distance / 1000).toFixed(1)),
        minutes: Math.max(1, Math.round(leg.duration / 60)),
        summary: leg.summary || ""
      })),
      orderedStops: orderedStops.length ? orderedStops : route.stops,
      provider: "Mapbox Optimization"
    };
  } catch (error) {
    console.warn("No se pudo optimizar ruta Mapbox:", error.message);
  }

  try {
    els.mapStatus.textContent = "Calculando ruta GPS";
    const directionsUrl = new URL(`https://api.mapbox.com/directions/v5/mapbox/driving/${coordinates}`);
    directionsUrl.searchParams.set("geometries", "geojson");
    directionsUrl.searchParams.set("overview", "full");
    directionsUrl.searchParams.set("steps", "false");
    directionsUrl.searchParams.set("alternatives", "false");
    directionsUrl.searchParams.set("access_token", MAPBOX_TOKEN);

    const response = await fetch(directionsUrl);
    const payload = await response.json();
    if (!response.ok || !payload.routes?.length) {
      throw new Error(payload.message || "Sin ruta disponible");
    }

    if (requestId !== routeRequestSeq || signature !== routeSignature(latestState?.route)) {
      return null;
    }

    const gpsRoute = payload.routes[0];
    return {
      signature,
      geometry: gpsRoute.geometry.coordinates,
      distanceKm: Number((gpsRoute.distance / 1000).toFixed(1)),
      minutes: Math.round(gpsRoute.duration / 60),
      legs: (gpsRoute.legs || []).map((leg) => ({
        distanceKm: Number((leg.distance / 1000).toFixed(1)),
        minutes: Math.max(1, Math.round(leg.duration / 60)),
        summary: leg.summary || ""
      })),
      orderedStops: route.stops,
      provider: "Mapbox Directions"
    };
  } catch (error) {
    console.warn("No se pudo obtener ruta GPS Mapbox:", error.message);
  }

  return null;
}

async function requestGpsRouteBySegments(route, signature, requestId) {
  const stops = route.stops || [];
  const geometry = [];
  const legs = [];
  let totalDistance = 0;
  let totalMinutes = 0;

  try {
    for (let index = 0; index < stops.length - 1; index += 1) {
      if (requestId !== routeRequestSeq || signature !== routeSignature(latestState?.route)) {
        return null;
      }

      els.mapStatus.textContent = `Calculando tramo ${index + 1}/${stops.length - 1}`;
      const from = stops[index];
      const to = stops[index + 1];
      const url = new URL(`https://api.mapbox.com/directions/v5/mapbox/driving/${from.lng},${from.lat};${to.lng},${to.lat}`);
      url.searchParams.set("geometries", "geojson");
      url.searchParams.set("overview", "full");
      url.searchParams.set("steps", "false");
      url.searchParams.set("alternatives", "false");
      url.searchParams.set("access_token", MAPBOX_TOKEN);

      const response = await fetch(url);
      const payload = await response.json();
      if (!response.ok || !payload.routes?.length) {
        throw new Error(payload.message || "Sin tramo disponible");
      }

      const leg = payload.routes[0];
      const legCoordinates = leg.geometry?.coordinates || [[from.lng, from.lat], [to.lng, to.lat]];
      geometry.push(...(index === 0 ? legCoordinates : legCoordinates.slice(1)));

      const distanceKm = Number((leg.distance / 1000).toFixed(1));
      const minutes = Math.max(1, Math.round(leg.duration / 60));
      totalDistance += leg.distance || 0;
      totalMinutes += minutes;
      legs.push({
        distanceKm,
        minutes,
        summary: leg.legs?.[0]?.summary || ""
      });
    }

    if (requestId !== routeRequestSeq || signature !== routeSignature(latestState?.route)) {
      return null;
    }

    return {
      signature,
      geometry,
      distanceKm: Number((totalDistance / 1000).toFixed(1)),
      minutes: totalMinutes,
      legs,
      orderedStops: route.stops,
      provider: "Mapbox Directions por tramos"
    };
  } catch (error) {
    console.warn("No se pudo calcular ruta GPS por tramos:", error.message);
    return null;
  }
}

function displayedRouteStops(route) {
  if (routeDirections?.signature === routeSignature(route) && routeDirections.orderedStops?.length) {
    return routeDirections.orderedStops;
  }
  return route?.stops || [];
}

function routeSegments(route) {
  const stops = displayedRouteStops(route);
  const legs = routeDirections?.signature === routeSignature(route) ? routeDirections.legs || [] : [];
  return stops.slice(1).map((to, index) => ({
    index,
    from: stops[index],
    to,
    distanceKm: legs[index]?.distanceKm ?? null,
    minutes: legs[index]?.minutes ?? null,
    summary: legs[index]?.summary || ""
  }));
}

function clampActiveSegment(route) {
  const segments = routeSegments(route);
  if (!segments.length) {
    activeSegmentIndex = 0;
    return;
  }
  activeSegmentIndex = Math.max(0, Math.min(activeSegmentIndex, segments.length - 1));
}

function addMapMarker(container) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = `mapbox-marker ${container.id === selectedContainerId ? "selected" : ""}`;
  element.style.backgroundColor = STATUS_COLOR[container.status] || STATUS_COLOR["SIN DATOS"];
  element.textContent = container.id === selectedContainerId ? markerLabel(container.id) : "";
  element.title = `${container.id} - ${container.referenceAddress || container.sector}`;

  const marker = new mapboxgl.Marker({ element })
    .setLngLat([container.lng, container.lat])
    .setPopup(new mapboxgl.Popup({ offset: 18 }).setText(`${container.id} - ${container.referenceAddress || container.sector}`))
    .addTo(map);

  element.addEventListener("click", () => selectContainer(container.id, "mapa"));
  return marker;
}

function addRouteMarker(stop, index) {
  const element = document.createElement("button");
  element.type = "button";
  const activeClass = routeViewMode === "segment" && index === activeSegmentIndex
    ? "current"
    : routeViewMode === "segment" && index === activeSegmentIndex + 1
      ? "target"
      : "";
  element.className = `route-map-marker ${activeClass} ${stop.kind === "container" ? STATUS_CLASS[stop.status] || "status-empty" : "route-terminal"}`;
  element.textContent = String(index + 1);
  element.title = stop.kind === "container"
    ? `${stop.containerId} - ${stop.fillLevel}% - ${stop.status}`
    : stop.label;

  const marker = new mapboxgl.Marker({ element })
    .setLngLat([stop.lng, stop.lat])
    .setPopup(new mapboxgl.Popup({ offset: 18 }).setText(element.title))
    .addTo(map);

  if (stop.kind === "container") {
    element.addEventListener("click", () => selectContainer(stop.containerId, "mapa"));
  }

  return marker;
}

function renderRouteMarkers(route) {
  for (const marker of routeMarkers.values()) {
    marker.remove();
  }
  routeMarkers = new Map();

  const stops = displayedRouteStops(route);
  const entries = stops
    .map((stop, index) => ({ stop, index }))
    .filter(({ index }) => routeViewMode === "full" || index === activeSegmentIndex || index === activeSegmentIndex + 1);

  for (const { stop, index } of entries) {
    routeMarkers.set(`${stop.label}-${index}`, addRouteMarker(stop, index));
  }
}

async function renderMapData(containers, route) {
  if (!mapReady || !map) return;

  for (const marker of containerMarkers.values()) {
    marker.remove();
  }
  containerMarkers = new Map();

  for (const container of containers) {
    containerMarkers.set(container.id, addMapMarker(container));
  }

  const signature = routeSignature(route);
  if (routeDirections?.signature !== signature) {
    routeDirections = null;
    activeSegmentSignature = "";
    activeSegmentIndex = 0;
    setRouteViewMode("segment");
    renderRouteMarkers(route);
    setFullRouteLine(routeCoordinates(route));
    updateActiveSegmentLine(route, false);
    renderRoute(route);

    const gpsRoute = await requestGpsRoute(route);
    if (gpsRoute) {
      routeDirections = gpsRoute;
      activeSegmentSignature = "";
      setFullRouteLine(gpsRoute.geometry);
      renderRouteMarkers(route);
      renderRoute(route);
      updateActiveSegmentLine(route, true);
      els.mapStatus.textContent = gpsRoute.provider === "Mapbox Optimization" ? "Ruta GPS optimizada" : "Ruta GPS activa";
      if (routeViewMode === "full") {
        fitRouteBounds(gpsRoute.geometry);
      }
    } else {
      els.mapStatus.textContent = "Ruta simple";
    }
  } else if (routeDirections?.geometry) {
    renderRouteMarkers(route);
    setFullRouteLine(routeDirections.geometry);
    if (routeViewMode === "segment") {
      updateActiveSegmentLine(route, false);
    }
  }
}

async function requestSegmentDirections(segment, signature) {
  const requestId = ++segmentRequestSeq;
  const coordinates = `${segment.from.lng},${segment.from.lat};${segment.to.lng},${segment.to.lat}`;
  const url = new URL(`https://api.mapbox.com/directions/v5/mapbox/driving/${coordinates}`);
  url.searchParams.set("geometries", "geojson");
  url.searchParams.set("overview", "full");
  url.searchParams.set("steps", "false");
  url.searchParams.set("alternatives", "false");
  url.searchParams.set("access_token", MAPBOX_TOKEN);

  try {
    const response = await fetch(url);
    const payload = await response.json();
    if (!response.ok || !payload.routes?.length) {
      throw new Error(payload.message || "Sin tramo disponible");
    }
    if (requestId !== segmentRequestSeq || signature !== activeSegmentSignature) {
      return null;
    }
    return payload.routes[0].geometry.coordinates;
  } catch (error) {
    console.warn("No se pudo obtener tramo GPS:", error.message);
    return null;
  }
}

async function updateActiveSegmentLine(route, fit = false) {
  if (!mapReady || !map || !route) return;
  setRouteViewMode("segment");
  const segments = routeSegments(route);
  clampActiveSegment(route);
  const segment = segments[activeSegmentIndex];

  if (!segment) {
    setActiveRouteLine([]);
    return;
  }

  const fallback = [[segment.from.lng, segment.from.lat], [segment.to.lng, segment.to.lat]];
  const signature = segmentSignature(segment);
  activeSegmentSignature = signature;
  const cached = segmentGeometryCache.get(signature);
  setActiveRouteLine(cached || fallback);

  if (cached) {
    if (fit) fitRouteBounds(cached, 15.4);
    return;
  }

  if (!MAPBOX_TOKEN) {
    if (fit) fitRouteBounds(fallback, 15.4);
    return;
  }

  const geometry = await requestSegmentDirections(segment, signature);
  const coordinates = geometry || fallback;
  if (geometry) {
    segmentGeometryCache.set(signature, geometry);
  }
  setActiveRouteLine(coordinates);
  if (fit) {
    fitRouteBounds(coordinates, 15.4);
  }
}

function setActiveSegment(index, fit = true) {
  if (!latestState?.route) return;
  setRouteViewMode("segment");
  activeSegmentIndex = index;
  clampActiveSegment(latestState.route);
  renderRoute(latestState.route);
  renderRouteMarkers(latestState.route);
  updateActiveSegmentLine(latestState.route, fit);
}

function fitRouteBounds(coordinates, maxZoom = 13.7) {
  if (!coordinates?.length || !mapReady || !map) return;
  const bounds = coordinates.reduce((currentBounds, coordinate) => currentBounds.extend(coordinate), new mapboxgl.LngLatBounds(coordinates[0], coordinates[0]));
  map.fitBounds(bounds, {
    padding: { top: 55, right: 55, bottom: 95, left: 55 },
    maxZoom,
    duration: 900
  });
}

function routeMeta(route) {
  if (routeDirections?.signature === routeSignature(route)) {
    return {
      distanceKm: routeDirections.distanceKm,
      minutes: routeDirections.minutes,
      provider: routeDirections.provider
    };
  }

  return {
    distanceKm: route?.estimatedDistanceKm || 0,
    minutes: route?.estimatedMinutes || 0,
    provider: "estimacion simple"
  };
}

function compactRouteSummary(route) {
  const count = (route?.stops || []).filter((stop) => stop.kind === "container").length;
  if (!count) return "Sin contenedores para recolectar";
  return `Recolectar ${count} ${count === 1 ? "contenedor" : "contenedores"}`;
}

function filteredContainers() {
  const containers = latestState?.containers || [];
  const search = els.searchInput.value.trim().toLowerCase();
  const comuna = els.comunaFilter.value;
  const sector = els.sectorFilter.value;
  const zone = els.zoneFilter.value;
  const status = els.statusFilter.value;

  return containers.filter((container) => {
    const text = `${container.id} ${container.comuna} ${container.sector} ${container.name} ${container.referenceAddress} ${container.operationalZoneLabel}`.toLowerCase();
    return (!search || text.includes(search))
      && (!comuna || container.comuna === comuna)
      && (!sector || container.sector === sector)
      && (!zone || container.operationalZone === zone)
      && (!status || container.status === status);
  });
}

function updateFilterOptions(containers) {
  if (filterOptionsReady) return;
  const communes = [...new Set(containers.map((container) => container.comuna))].sort();
  const sectors = [...new Set(containers.map((container) => container.sector))].sort();
  const zones = [...new Map(containers.map((container) => [
    container.operationalZone,
    container.operationalZoneLabel
  ])).entries()].sort((a, b) => a[1].localeCompare(b[1]));

  els.comunaFilter.innerHTML = `<option value="">Todas las comunas</option>${communes.map((comuna) => (
    `<option value="${escapeHtml(comuna)}">${escapeHtml(comuna)}</option>`
  )).join("")}`;

  els.sectorFilter.innerHTML = `<option value="">Todos los sectores</option>${sectors.map((sector) => (
    `<option value="${escapeHtml(sector)}">${escapeHtml(sector)}</option>`
  )).join("")}`;

  els.zoneFilter.innerHTML = `<option value="">Todas las zonas</option>${zones.map(([zoneId, label]) => (
    `<option value="${escapeHtml(zoneId)}">${escapeHtml(label)}</option>`
  )).join("")}`;

  filterOptionsReady = true;
}

function updateRouteZoneControl() {
  if (!els.routeZoneSelect) return;
  const zones = latestState?.config?.operationalZones || [];
  const selectedZone = latestState?.config?.operationalZoneId || latestState?.route?.operationalZoneId || "URBAN_CORE";

  if (!els.routeZoneSelect.options.length) {
    els.routeZoneSelect.innerHTML = zones.map((zone) => (
      `<option value="${escapeHtml(zone.id)}">${escapeHtml(zone.label)}</option>`
    )).join("");
  }

  els.routeZoneSelect.value = selectedZone;
}

function applyState(data) {
  if (!data) return;
  latestState = data;

  const localMode = data.mode === "local" || data.mqttStatus === "modo local";
  els.mqttStatus.textContent = localMode ? "Sensores simulados" : `MQTT ${data.mqttStatus || "desconocido"}`;
  els.mqttDot.classList.toggle("connected", localMode || data.mqttStatus === "conectado");

  els.databaseStatus.textContent = data.database?.label || "BD no disponible";
  els.databaseDot.classList.toggle("connected", Boolean(data.database?.connected));
  els.topic.textContent = localMode
    ? `Fuente: ${data.database?.label || "datos ficticios"}`
    : `Topic: ${data.topic || "-"}`;

  if (data.reading) {
    selectedContainerId = data.reading.containerId;
  }

  updateFilterOptions(data.containers || []);
  updateRouteZoneControl();
  renderAll();
}

function renderAll() {
  const containers = latestState?.containers || [];
  const reading = latestState?.reading;

  renderDashboard(latestState?.summary || {}, latestState?.route);
  if (reading) renderReading(reading);
  renderQuickSelection(containers);
  renderComunaBars(containers);
  renderPriorityList(containers);
  renderContainerTable();
  renderAlerts(containers);
  renderRoute(latestState?.route);
  renderHistory(latestState?.history || []);
  renderSystem();
  renderMapData(containers, latestState?.route);
}

function renderDashboard(summary, route) {
  const total = summary.total || 0;
  els.kpiTotal.textContent = total;
  els.sidebarCoverage.textContent = `${total} contenedores`;
  els.kpiCoverage.textContent = `${summary.communes?.Valparaiso || 0} Valparaiso | ${summary.communes?.["Vina del Mar"] || 0} Vina`;
  els.kpiCritical.textContent = summary.critico || 0;
  els.kpiAlert.textContent = summary.alerta || 0;
  els.kpiAverage.textContent = summary.averageFill || 0;
  els.kpiBattery.textContent = summary.lowBattery || 0;
  els.kpiRoute.textContent = route?.priorityContainers?.length || 0;
}

function renderReading(reading) {
  const status = reading.status || "SIN DATOS";
  const color = STATUS_COLOR[status] || STATUS_COLOR["SIN DATOS"];
  const id = reading.containerId || reading.id;

  els.containerId.textContent = id;
  els.containerName.textContent = reading.name || "Contenedor inteligente";
  els.containerSector.textContent = `${reading.comuna || "-"} | ${reading.sector || "Sector piloto"}`;
  els.locationAddress.textContent = reading.referenceAddress || "Referencia no disponible";
  els.locationZone.textContent = reading.operationalZoneLabel || "Zona no definida";
  els.locationCommune.textContent = `${reading.comuna || "-"} | ${reading.sector || "Sector piloto"}`;
  els.containerStatus.textContent = status;
  els.containerStatus.className = `status ${STATUS_CLASS[status] || "status-empty"}`;
  els.fillLevel.textContent = reading.fillLevel || 0;
  els.fillVisual.style.height = `${reading.fillLevel || 0}%`;
  els.fillVisual.style.background = fillGradient(status);
  els.temperature.textContent = `${Number(reading.temperature || 0).toFixed(1)} C`;
  els.weight.textContent = `${Number(reading.weightKg || 0).toFixed(1)} kg`;
  els.battery.textContent = `${reading.battery || 0}%`;
  els.fallbackMarker.textContent = markerLabel(id);
  els.fallbackMarker.style.background = color;

  if (mapReady && map && reading.lng && reading.lat && activeViewName() === "mapa") {
    map.flyTo({
      center: [reading.lng, reading.lat],
      zoom: status === "CRITICO" ? 14.3 : 13.2,
      speed: 0.7,
      curve: 1.4
    });
  }
}

function quickFilterMatches(container) {
  if (quickFilter === "CRITICO") return container.status === "CRITICO";
  if (quickFilter === "ALERTA") return container.status === "ALERTA";
  if (quickFilter === "BATERIA") return Number(container.battery || 0) <= 25;
  return true;
}

function containerPriorityScore(container) {
  const statusScore = { CRITICO: 400, ALERTA: 250, NORMAL: 80, "SIN DATOS": 0 };
  const batteryPenalty = Number(container.battery || 100) <= 25 ? 80 : 0;
  return (statusScore[container.status] || 0) + Number(container.fillLevel || 0) + batteryPenalty;
}

function renderQuickSelection(containers) {
  if (!els.quickContainerList) return;

  els.quickFilters.forEach((button) => {
    button.classList.toggle("active", button.dataset.quickFilter === quickFilter);
  });

  const rows = [...containers]
    .filter(quickFilterMatches)
    .sort((a, b) => {
      if (a.id === selectedContainerId) return -1;
      if (b.id === selectedContainerId) return 1;
      return containerPriorityScore(b) - containerPriorityScore(a) || a.id.localeCompare(b.id);
    });

  els.quickCount.textContent = `${rows.length} registros`;

  if (!rows.length) {
    els.quickContainerList.innerHTML = `<p class="empty">No hay contenedores para este filtro.</p>`;
    return;
  }

  els.quickContainerList.innerHTML = rows.map((container) => {
    const lowBattery = Number(container.battery || 0) <= 25;
    return `
      <button class="quick-item ${container.id === selectedContainerId ? "active" : ""}" type="button" data-id="${escapeHtml(container.id)}">
        <span class="quick-main">
          <strong>${escapeHtml(container.id)}</strong>
          <small>${escapeHtml(container.referenceAddress || container.sector)}</small>
        </span>
        <span class="quick-data">
          <strong>${container.fillLevel}%</strong>
          <small>${lowBattery ? `Bateria ${container.battery}%` : `${escapeHtml(container.sector)}`}</small>
        </span>
        <em class="${STATUS_CLASS[container.status] || "status-empty"}">${escapeHtml(container.status)}</em>
      </button>
    `;
  }).join("");

  els.quickContainerList.querySelectorAll("button[data-id]").forEach((button) => {
    button.addEventListener("click", () => selectContainer(button.dataset.id));
  });
}

function renderComunaBars(containers) {
  const groups = ["Valparaiso", "Vina del Mar"].map((comuna) => {
    const list = containers.filter((container) => container.comuna === comuna);
    const critical = list.filter((container) => container.status === "CRITICO").length;
    const alert = list.filter((container) => container.status === "ALERTA").length;
    const average = list.length
      ? Math.round(list.reduce((sum, container) => sum + Number(container.fillLevel || 0), 0) / list.length)
      : 0;
    return { comuna, total: list.length, critical, alert, average };
  });

  els.communeBars.innerHTML = groups.map((group) => `
    <div class="bar-row">
      <div>
        <strong>${escapeHtml(group.comuna)}</strong>
        <span>${group.total} contenedores | ${group.critical} criticos | ${group.alert} alertas</span>
      </div>
      <div class="bar-track"><span style="width:${group.average}%"></span></div>
      <em>${group.average}%</em>
    </div>
  `).join("");
}

function renderPriorityList(containers) {
  const priorities = [...containers]
    .filter((container) => container.status === "CRITICO" || container.status === "ALERTA" || Number(container.battery || 0) <= 25)
    .sort((a, b) => {
      const score = { CRITICO: 3, ALERTA: 2, NORMAL: 1, "SIN DATOS": 0 };
      return (score[b.status] - score[a.status]) || (b.fillLevel - a.fillLevel) || (a.battery - b.battery);
    })
    .slice(0, 7);

  if (!priorities.length) {
    els.priorityList.innerHTML = `<p class="empty">No hay contenedores priorizados.</p>`;
    return;
  }

  els.priorityList.innerHTML = priorities.map((container) => `
    <button class="priority-item" type="button" data-id="${escapeHtml(container.id)}">
      <span>
        <strong>${escapeHtml(container.id)}</strong>
        <small>${escapeHtml(container.referenceAddress || container.sector)}</small>
      </span>
      <span>${container.fillLevel}%</span>
      <em class="${STATUS_CLASS[container.status] || "status-empty"}">${escapeHtml(container.status)}</em>
    </button>
  `).join("");

  els.priorityList.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => selectContainer(button.dataset.id));
  });
}

function renderContainerTable() {
  const rows = filteredContainers();
  els.tableCount.textContent = `${rows.length} registros`;

  if (!rows.length) {
    els.containerTable.innerHTML = `<tr><td colspan="10">No hay contenedores para los filtros seleccionados.</td></tr>`;
    return;
  }

  els.containerTable.innerHTML = rows.map((container) => `
    <tr class="${container.id === selectedContainerId ? "selected-row" : ""}" data-id="${escapeHtml(container.id)}">
      <td><button class="link-button" type="button" data-id="${escapeHtml(container.id)}">${escapeHtml(container.id)}</button></td>
      <td>${escapeHtml(container.comuna)}</td>
      <td>${escapeHtml(container.sector)}</td>
      <td>${escapeHtml(container.referenceAddress || "-")}</td>
      <td><span class="zone-mini">${escapeHtml(container.operationalZoneLabel || "-")}</span></td>
      <td><strong>${container.fillLevel}%</strong></td>
      <td><span class="status-mini ${STATUS_CLASS[container.status] || "status-empty"}">${escapeHtml(container.status)}</span></td>
      <td>${container.battery}%</td>
      <td>${formatTime(container.lastReadingAt)}</td>
      <td><button class="table-action" type="button" data-action="map" data-id="${escapeHtml(container.id)}">Mapa</button></td>
    </tr>
  `).join("");

  els.containerTable.querySelectorAll("button[data-id]").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.action === "map") {
        selectContainer(button.dataset.id, "mapa");
        return;
      }
      selectContainer(button.dataset.id);
    });
  });
}

function renderAlerts(containers) {
  const alerts = [...containers]
    .filter((container) => container.status === "CRITICO" || container.status === "ALERTA" || Number(container.battery || 0) <= 25 || Number(container.temperature || 0) >= 30)
    .sort((a, b) => {
      const score = { CRITICO: 4, ALERTA: 3, NORMAL: 1, "SIN DATOS": 0 };
      return (score[b.status] - score[a.status]) || (b.fillLevel - a.fillLevel) || (a.battery - b.battery);
    });

  if (!alerts.length) {
    els.alertsList.innerHTML = `<p class="empty">No hay alertas activas.</p>`;
    return;
  }

  const forcedIds = forcedRouteIds();

  els.alertsList.innerHTML = alerts.map((container) => {
    const reason = container.status === "CRITICO"
      ? "Llenado critico"
      : container.status === "ALERTA"
        ? "Llenado en alerta"
        : Number(container.battery || 0) <= 25
          ? "Bateria baja"
          : "Temperatura elevada";
    const isForced = forcedIds.has(container.id);
    const isInRoute = routeIncludesContainer(container.id);

    return `
      <article class="alert-card" data-id="${escapeHtml(container.id)}">
        <span class="status-mini ${STATUS_CLASS[container.status] || "status-empty"}">${escapeHtml(container.status)}</span>
        <strong>${escapeHtml(container.id)} - ${escapeHtml(container.sector)}</strong>
        <small>${escapeHtml(container.referenceAddress || container.comuna)}</small>
        <p>${reason}: ${container.fillLevel}% llenado, ${container.battery}% bateria, ${Number(container.temperature || 0).toFixed(1)} C.</p>
        <div class="alert-actions">
          <button type="button" data-action="map" data-id="${escapeHtml(container.id)}">Ver ubicacion</button>
          <button type="button" data-action="history" data-id="${escapeHtml(container.id)}">Historial</button>
          <button class="${isForced ? "secondary" : ""}" type="button" data-action="force" data-forced="${isForced ? "false" : "true"}" data-id="${escapeHtml(container.id)}" ${isInRoute && !isForced ? "disabled" : ""}>
            ${isForced ? "Quitar forzado" : isInRoute ? "Ya en ruta" : "Forzar en ruta"}
          </button>
        </div>
      </article>
    `;
  }).join("");

  els.alertsList.querySelectorAll("button[data-id]").forEach((button) => {
    button.addEventListener("click", () => handleContainerAction(button.dataset.action, button.dataset.id, button.dataset.forced));
  });
}

function renderRoute(route) {
  if (!route) return;
  const meta = routeMeta(route);
  const stops = displayedRouteStops(route);
  const segments = routeSegments(route);
  clampActiveSegment(route);
  const activeSegment = segments[activeSegmentIndex];
  const detail = stops.map((stop) => stop.label).join(" -> ");

  els.routeSummary.textContent = compactRouteSummary(route);
  els.routeDetail.textContent = "";
  els.routeDetail.hidden = true;
  els.routeMeta.textContent = `${meta.distanceKm} km | ${meta.minutes} min`;
  els.routeTitle.textContent = route.summary || "Sin ruta inmediata";
  els.routeSubtitle.textContent = route.operationalZoneLabel
    ? `Zona operativa: ${route.operationalZoneLabel} | ${detail || "No hay paradas priorizadas."}`
    : detail || "No hay paradas priorizadas.";
  els.routeStats.textContent = `${meta.distanceKm} km | ${meta.minutes} min`;

  renderSegmentPanel(route, segments, activeSegment);

  els.routeStops.innerHTML = stops.map((stop, index) => {
    const isContainer = stop.kind === "container";
    const statusClass = STATUS_CLASS[stop.status] || "status-empty";
    return `
      <div class="route-stop ${isContainer ? "route-stop-container" : ""}">
        <span>${index + 1}</span>
        <div>
          <strong>${escapeHtml(stop.label)}</strong>
          <small>${isContainer ? `${escapeHtml(stop.referenceAddress || stop.containerId)} | ${stop.fillLevel}% llenado${stop.forced ? " | forzado" : ""}` : escapeHtml(stop.kind)}</small>
        </div>
        ${isContainer ? `<em class="${statusClass}">${escapeHtml(stop.status)}</em>` : "<em>Operacion</em>"}
      </div>
    `;
  }).join("");
}

function stopLabel(stop) {
  if (!stop) return "-";
  if (stop.kind === "container") {
    return `${stop.containerId} (${stop.fillLevel}% ${stop.status})`;
  }
  return stop.label;
}

function renderSegmentPanel(route, segments, activeSegment) {
  if (!els.activeSegmentTitle || !els.segmentList) return;

  if (!activeSegment) {
    els.activeSegmentTitle.textContent = "Sin tramo activo";
    els.activeSegmentDetail.textContent = "No hay paradas priorizadas.";
    els.activeSegmentMeta.textContent = "-";
    els.segmentList.innerHTML = "";
    return;
  }

  els.activeSegmentTitle.textContent = `Tramo ${activeSegment.index + 1}: ${activeSegment.from.label} -> ${activeSegment.to.label}`;
  els.activeSegmentDetail.textContent = `Origen: ${stopLabel(activeSegment.from)} | Destino: ${stopLabel(activeSegment.to)}`;
  els.activeSegmentMeta.textContent = `${activeSegment.distanceKm ?? "?"} km | ${activeSegment.minutes ?? "?"} min | ${routeDirections?.provider || "ruta simple"}`;

  els.prevSegmentBtn.disabled = activeSegment.index === 0;
  els.nextSegmentBtn.disabled = activeSegment.index >= segments.length - 1;

  els.segmentList.innerHTML = segments.map((segment) => `
    <button class="segment-item ${routeViewMode === "segment" && segment.index === activeSegmentIndex ? "active" : ""}" type="button" data-index="${segment.index}">
      <span>${segment.index + 1}</span>
      <strong>${escapeHtml(segment.from.label)} -> ${escapeHtml(segment.to.label)}</strong>
      <small>${segment.distanceKm ?? "?"} km | ${segment.minutes ?? "?"} min</small>
    </button>
  `).join("");

  els.segmentList.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => setActiveSegment(Number(button.dataset.index)));
  });
}

function renderHistory(items) {
  els.history.innerHTML = "";

  if (!items.length) {
    const item = document.createElement("li");
    item.textContent = "Sin lecturas recibidas.";
    els.history.appendChild(item);
    return;
  }

  for (const reading of items.slice(0, 20)) {
    const item = document.createElement("li");
    item.innerHTML = `
      <strong>${formatTime(reading.timestamp)}</strong>
      <span>${escapeHtml(reading.containerId)}</span>
      <span>${reading.fillLevel}%</span>
      <span>${Number(reading.temperature || 0).toFixed(1)} C</span>
      <span>${reading.battery}%</span>
      <em class="${STATUS_CLASS[reading.status] || "status-empty"}">${escapeHtml(reading.status)}</em>
    `;
    els.history.appendChild(item);
  }
}

function renderSystem() {
  const data = latestState || {};
  const localMode = data.mode === "local" || data.mqttStatus === "modo local";
  els.systemDatabase.textContent = data.database?.label || "BD no disponible";
  els.systemSensors.textContent = localMode ? "Simulacion local" : `MQTT ${data.mqttStatus || "desconocido"}`;
}

async function loadSnapshot(containerId) {
  const suffix = containerId ? `?containerId=${encodeURIComponent(containerId)}` : "";
  const response = await fetch(`/api/state${suffix}`);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "No se pudo cargar el estado");
  applyState(payload);
}

function connectSocket() {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${protocol}://${location.host}`);

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.type !== "error") {
      applyState(message);
    }
  });

  socket.addEventListener("close", () => {
    window.setTimeout(connectSocket, 2000);
  });
}

async function simulate(scenario) {
  const response = await fetch("/api/simulate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      scenario,
      containerId: selectedContainerId
    })
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "No se pudo simular lectura");
  applyState(payload.state);
}

async function changeOperationalZone(operationalZoneId) {
  const response = await fetch("/api/route/zone", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operationalZoneId })
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "No se pudo cambiar la zona operativa");
  routeDirections = null;
  activeSegmentSignature = "";
  activeSegmentIndex = 0;
  segmentGeometryCache.clear();
  setRouteViewMode("segment");
  applyState(payload.state);
}

async function forceContainerRoute(containerId, forced = true) {
  const response = await fetch("/api/routes/force", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ containerId, forced })
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "No se pudo actualizar la ruta forzada");
  routeDirections = null;
  activeSegmentSignature = "";
  activeSegmentIndex = 0;
  segmentGeometryCache.clear();
  setRouteViewMode("segment");
  applyState(payload.state);
  switchView("mapa");
  window.setTimeout(() => focusContainerOnMap(containerId), 120);
}

async function handleContainerAction(action, id, forcedValue) {
  if (action === "map") {
    await selectContainer(id, "mapa");
    return;
  }
  if (action === "history") {
    await selectContainer(id, "historial");
    return;
  }
  if (action === "force") {
    await forceContainerRoute(id, forcedValue !== "false");
  }
}

async function selectContainer(id, viewName) {
  selectedContainerId = id;
  await loadSnapshot(id);
  if (viewName) {
    switchView(viewName);
  }
  if (viewName === "mapa") {
    window.setTimeout(() => focusContainerOnMap(id), 120);
  }
}

els.navItems.forEach((item) => {
  item.addEventListener("click", () => switchView(item.dataset.view));
});

[els.searchInput, els.comunaFilter, els.sectorFilter, els.zoneFilter, els.statusFilter].forEach((control) => {
  control.addEventListener("input", renderContainerTable);
  control.addEventListener("change", renderContainerTable);
});

if (els.routeZoneSelect) {
  els.routeZoneSelect.addEventListener("change", () => {
    changeOperationalZone(els.routeZoneSelect.value).catch((error) => console.error(error));
  });
}

els.locationMapBtn.addEventListener("click", () => selectContainer(selectedContainerId, "mapa"));
els.locationHistoryBtn.addEventListener("click", () => selectContainer(selectedContainerId, "historial"));

els.simulateBtn.addEventListener("click", () => simulate());

els.seedBtn.addEventListener("click", async () => {
  const response = await fetch("/api/seed", { method: "POST" });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "No se pudo recargar seed");
  filterOptionsReady = false;
  applyState(payload);
});

els.scenarioButtons.forEach((button) => {
  button.addEventListener("click", () => simulate(button.dataset.scenario));
});

els.quickFilters.forEach((button) => {
  button.addEventListener("click", () => {
    quickFilter = button.dataset.quickFilter || "TODOS";
    renderQuickSelection(latestState?.containers || []);
  });
});

els.prevSegmentBtn.addEventListener("click", () => setActiveSegment(activeSegmentIndex - 1));
els.nextSegmentBtn.addEventListener("click", () => setActiveSegment(activeSegmentIndex + 1));
els.fullRouteBtn.addEventListener("click", () => {
  setRouteViewMode("full");
  renderRouteMarkers(latestState?.route);
  renderRoute(latestState?.route);
  if (routeDirections?.geometry) {
    setFullRouteLine(routeDirections.geometry);
    fitRouteBounds(routeDirections.geometry);
  } else if (latestState?.route) {
    fitRouteBounds(routeCoordinates(latestState.route));
  }
});

async function bootstrap() {
  await loadClientConfig();
  initMapbox();
  loadSnapshot().catch((error) => {
    console.error(error);
  });
  connectSocket();
}

bootstrap().catch((error) => {
  console.error(error);
});
