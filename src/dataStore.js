const { createClient } = require("@supabase/supabase-js");

const CENTRAL = {
  label: "Central municipal",
  kind: "central",
  lat: -33.0472,
  lng: -71.6127
};

const BASE = {
  label: "Base",
  kind: "base",
  lat: -33.0574,
  lng: -71.6042
};

const CONTAINERS_PER_SECTOR = 5;

const MUNICIPAL_SECTORS = {
  Valparaiso: [
    { sector: "Centro", lat: -33.0458, lng: -71.6253 },
    { sector: "Cerro Alegre", lat: -33.0419, lng: -71.6282 },
    { sector: "Cerro Concepcion", lat: -33.0428, lng: -71.6265 },
    { sector: "Cerro Baron", lat: -33.0477, lng: -71.6059 },
    { sector: "Playa Ancha", lat: -33.0317, lng: -71.6423 },
    { sector: "El Almendral", lat: -33.0497, lng: -71.6141 },
    { sector: "Bellavista", lat: -33.0448, lng: -71.6208 },
    { sector: "Rodelillo", lat: -33.0615, lng: -71.5837 },
    { sector: "Placilla", lat: -33.1177, lng: -71.5701 },
    { sector: "Curauma", lat: -33.1334, lng: -71.5483 }
  ],
  "Vina del Mar": [
    { sector: "Centro", lat: -33.0245, lng: -71.5506 },
    { sector: "Renaca", lat: -32.9697, lng: -71.5418 },
    { sector: "Miraflores", lat: -33.0081, lng: -71.5324 },
    { sector: "Gomez Carreno", lat: -32.9995, lng: -71.5107 },
    { sector: "Forestal", lat: -33.0345, lng: -71.5335 },
    { sector: "Recreo", lat: -33.0351, lng: -71.5618 },
    { sector: "Agua Santa", lat: -33.0301, lng: -71.5482 },
    { sector: "Santa Julia", lat: -32.9957, lng: -71.4996 },
    { sector: "Achupallas", lat: -32.9993, lng: -71.4932 },
    { sector: "Nueva Aurora", lat: -33.0416, lng: -71.5427 }
  ]
};

const COASTAL_SECTORS = new Set([
  "Valparaiso:Playa Ancha",
  "Vina del Mar:Centro",
  "Vina del Mar:Renaca",
  "Vina del Mar:Recreo"
]);

const OPERATIONAL_ZONES = [
  {
    id: "URBAN_CORE",
    label: "Valparaiso + Vina urbano",
    description: "Ruta urbana combinada sin Placilla ni Curauma."
  },
  {
    id: "VALPARAISO_URBANO",
    label: "Valparaiso urbano",
    description: "Centro, cerros y borde urbano de Valparaiso."
  },
  {
    id: "VINA_URBANO",
    label: "Vina del Mar urbano",
    description: "Sectores urbanos de Vina del Mar."
  },
  {
    id: "INTERIOR_VALPARAISO",
    label: "Interior Valparaiso",
    description: "Placilla y Curauma como macrozona separada."
  }
];

const INTERIOR_VALPARAISO_SECTORS = new Set(["Placilla", "Curauma"]);

const REFERENCE_ADDRESSES = {
  Valparaiso: {
    Centro: "Entorno Plaza Victoria / Av. Pedro Montt",
    "Cerro Alegre": "Paseo Yugoslavo / subida Almirante Montt",
    "Cerro Concepcion": "Paseo Gervasoni / calle Templeman",
    "Cerro Baron": "Av. Espana / acceso Cerro Baron",
    "Playa Ancha": "Av. Playa Ancha / sector universitario",
    "El Almendral": "Av. Argentina / Mercado Cardonal",
    Bellavista: "Ascensor Espiritu Santo / Bellavista",
    Rodelillo: "Av. Rodelillo / acceso barrial",
    Placilla: "Ruta 68 / sector Placilla Oriente",
    Curauma: "Av. Curauma Sur / sector residencial"
  },
  "Vina del Mar": {
    Centro: "Plaza Vergara / Av. Valparaiso",
    Renaca: "Av. Borgono / sector Renaca",
    Miraflores: "Av. Frei / sector Miraflores",
    "Gomez Carreno": "Av. Gomez Carreno / sector comercial",
    Forestal: "Camino Internacional / sector Forestal",
    Recreo: "Av. Espana / sector Recreo",
    "Agua Santa": "Agua Santa / subida principal",
    "Santa Julia": "Av. Alessandri / sector Santa Julia",
    Achupallas: "Av. Principal / sector Achupallas",
    "Nueva Aurora": "Nueva Aurora / eje vecinal"
  }
};

function operationalZoneIdFor(comuna, sector) {
  if (comuna === "Valparaiso" && INTERIOR_VALPARAISO_SECTORS.has(sector)) {
    return "INTERIOR_VALPARAISO";
  }
  if (comuna === "Valparaiso") return "VALPARAISO_URBANO";
  if (comuna === "Vina del Mar") return "VINA_URBANO";
  return "URBAN_CORE";
}

function operationalZoneLabel(zoneId) {
  return OPERATIONAL_ZONES.find((zone) => zone.id === zoneId)?.label || "Zona no definida";
}

function matchesOperationalZone(container, zoneId = "URBAN_CORE") {
  if (zoneId === "URBAN_CORE") {
    return container.operationalZone === "VALPARAISO_URBANO" || container.operationalZone === "VINA_URBANO";
  }
  return container.operationalZone === zoneId;
}

function referenceAddressFor(comuna, sector) {
  return REFERENCE_ADDRESSES[comuna]?.[sector] || `${comuna || "Comuna"} / ${sector || "Sector operativo"}`;
}

function coordinateOffset(index, comuna, sector) {
  const regularOffsets = [
    { lat: -0.00115, lng: -0.0012 },
    { lat: -0.00115, lng: 0.0012 },
    { lat: 0, lng: 0 },
    { lat: 0.00115, lng: -0.0012 },
    { lat: 0.00115, lng: 0.0012 }
  ];
  const coastalOffsets = [
    { lat: -0.001, lng: 0.0009 },
    { lat: -0.00045, lng: 0.0021 },
    { lat: 0, lng: 0.0015 },
    { lat: 0.00055, lng: 0.0028 },
    { lat: 0.0011, lng: 0.0036 }
  ];
  const offsets = COASTAL_SECTORS.has(`${comuna}:${sector}`) ? coastalOffsets : regularOffsets;
  const selected = offsets[index % offsets.length];
  return {
    lat: selected.lat,
    lng: selected.lng
  };
}

function buildMunicipalContainers() {
  const valparaiso = MUNICIPAL_SECTORS.Valparaiso.flatMap((point, sectorIndex) => (
    Array.from({ length: CONTAINERS_PER_SECTOR }, (_, slot) => {
      const number = sectorIndex * CONTAINERS_PER_SECTOR + slot + 1;
      const offset = coordinateOffset(slot, "Valparaiso", point.sector);
      return {
        id: `VAL-${String(number).padStart(3, "0")}`,
        name: `Contenedor ${point.sector} ${slot + 1}`,
        comuna: "Valparaiso",
        sector: point.sector,
        lat: Number((point.lat + offset.lat).toFixed(6)),
        lng: Number((point.lng + offset.lng).toFixed(6)),
        capacityKg: 90 + ((number % 5) * 12)
      };
    })
  ));

  const vina = MUNICIPAL_SECTORS["Vina del Mar"].flatMap((point, sectorIndex) => (
    Array.from({ length: CONTAINERS_PER_SECTOR }, (_, slot) => {
      const number = sectorIndex * CONTAINERS_PER_SECTOR + slot + 1;
      const offset = coordinateOffset(slot, "Vina del Mar", point.sector);
      return {
        id: `VINA-${String(number).padStart(3, "0")}`,
        name: `Contenedor ${point.sector} ${slot + 1}`,
        comuna: "Vina del Mar",
        sector: point.sector,
        lat: Number((point.lat + offset.lat).toFixed(6)),
        lng: Number((point.lng + offset.lng).toFixed(6)),
        capacityKg: 95 + ((number % 6) * 10)
      };
    })
  ));

  return [...valparaiso, ...vina];
}

function buildMunicipalReadings(containers) {
  return containers.map((container, index) => {
    const critical = index % 11 === 0 || index % 17 === 0;
    const alert = !critical && (index % 5 === 0 || index % 7 === 0);
    const fillLevel = critical
      ? 90 + (index % 9)
      : alert
        ? 75 + (index % 14)
        : 34 + ((index * 7) % 37);
    const temperature = 20.8 + ((index * 1.7) % 10.5) + (critical ? 2.2 : 0);
    const battery = Math.max(18, 96 - ((index * 4) % 72) - (index % 13 === 0 ? 18 : 0));

    return {
      containerId: container.id,
      fillLevel,
      temperature: Number(temperature.toFixed(1)),
      weightKg: Number(((fillLevel / 100) * container.capacityKg).toFixed(1)),
      battery,
      source: "seed-municipal"
    };
  });
}

const SEED_CONTAINERS = buildMunicipalContainers();
const SEED_READINGS = buildMunicipalReadings(SEED_CONTAINERS);

function createDataStore() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  if (url && key) {
    return new SupabaseStore(url, key);
  }

  return new MemoryStore();
}

function clamp(value, min, max) {
  const numeric = Number(value);
  if (Number.isNaN(numeric)) return min;
  return Math.max(min, Math.min(max, numeric));
}

function statusFromFill(fillLevel) {
  if (fillLevel >= 90) return "CRITICO";
  if (fillLevel >= 75) return "ALERTA";
  return "NORMAL";
}

function actionFromStatus(status) {
  if (status === "CRITICO") return "Recolectar ahora";
  if (status === "ALERTA") return "Monitorear";
  if (status === "NORMAL") return "Omitir ruta";
  return "Esperar lectura";
}

function normalizeReading(payload, source = "api") {
  const fillLevel = clamp(payload.fillLevel ?? payload.fill_level ?? 0, 0, 100);
  const temperature = clamp(payload.temperature ?? 22, -10, 80);
  const weightKg = clamp(payload.weightKg ?? payload.weight_kg ?? fillLevel * 0.85, 0, 140);
  const battery = clamp(payload.battery ?? 100, 0, 100);
  const status = statusFromFill(fillLevel);

  return {
    containerId: String(payload.containerId || payload.container_id || "VAL-001"),
    fillLevel: Math.round(fillLevel),
    temperature: Number(temperature.toFixed(1)),
    weightKg: Number(weightKg.toFixed(1)),
    battery: Math.round(battery),
    status,
    action: actionFromStatus(status),
    source,
    timestamp: payload.timestamp || payload.created_at || new Date().toISOString()
  };
}

function normalizeContainer(row, latestReading) {
  const reading = latestReading || {};
  const status = reading.status || "SIN DATOS";
  const id = String(row.id);
  const comuna = row.comuna || (id.startsWith("VINA-") ? "Vina del Mar" : "Valparaiso");
  const sector = row.sector;
  const operationalZone = operationalZoneIdFor(comuna, sector);

  return {
    id,
    name: row.name,
    comuna,
    sector,
    operationalZone,
    operationalZoneLabel: operationalZoneLabel(operationalZone),
    referenceAddress: referenceAddressFor(comuna, sector),
    lat: Number(row.lat),
    lng: Number(row.lng),
    capacityKg: Number(row.capacity_kg ?? row.capacityKg ?? 0),
    fillLevel: reading.fillLevel ?? reading.fill_level ?? 0,
    temperature: reading.temperature ?? 0,
    weightKg: reading.weightKg ?? reading.weight_kg ?? 0,
    battery: reading.battery ?? 0,
    status,
    action: actionFromStatus(status),
    lastReadingAt: reading.timestamp || reading.created_at || null
  };
}

function toDbContainer(container, includeComuna = true) {
  const row = {
    id: container.id,
    name: container.name,
    sector: container.sector,
    lat: container.lat,
    lng: container.lng,
    capacity_kg: container.capacityKg
  };

  if (includeComuna) {
    row.comuna = container.comuna;
  }

  return row;
}

function toDbReading(reading) {
  return {
    container_id: reading.containerId,
    fill_level: reading.fillLevel,
    temperature: reading.temperature,
    weight_kg: reading.weightKg,
    battery: reading.battery,
    status: reading.status,
    source: reading.source,
    created_at: reading.timestamp
  };
}

function fromDbReading(row) {
  return {
    id: row.id,
    containerId: row.container_id,
    fillLevel: row.fill_level,
    temperature: Number(row.temperature),
    weightKg: Number(row.weight_kg),
    battery: row.battery,
    status: row.status,
    action: actionFromStatus(row.status),
    source: row.source,
    timestamp: row.created_at
  };
}

function chooseSelectedContainer(containers, selectedContainerId) {
  if (!containers.length) return null;
  return containers.find((container) => container.id === selectedContainerId)
    || containers.find((container) => container.status === "CRITICO")
    || containers.find((container) => container.status === "ALERTA")
    || containers[0];
}

function distanceKm(a, b) {
  const radius = 6371;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLng = (b.lng - a.lng) * Math.PI / 180;
  const latA = a.lat * Math.PI / 180;
  const latB = b.lat * Math.PI / 180;
  const value = Math.sin(dLat / 2) ** 2
    + Math.cos(latA) * Math.cos(latB) * Math.sin(dLng / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function routeDistance(stops) {
  return stops.slice(1).reduce((total, stop, index) => total + distanceKm(stops[index], stop), 0);
}

function routeOrderDistance(order) {
  return routeDistance([CENTRAL, ...order, BASE]);
}

function urgencyRank(container) {
  const statusScore = { CRITICO: 2, ALERTA: 1, NORMAL: 0 };
  return statusScore[container.status] || 0;
}

function operationalTieBreak(a, b) {
  return (urgencyRank(b) - urgencyRank(a))
    || (Number(b.fillLevel || 0) - Number(a.fillLevel || 0))
    || (Number(a.battery || 0) - Number(b.battery || 0))
    || String(a.id).localeCompare(String(b.id));
}

function nearestNeighborOrder(candidates) {
  const remaining = [...candidates].sort(operationalTieBreak);
  const order = [];
  let current = CENTRAL;

  while (remaining.length) {
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (let index = 0; index < remaining.length; index += 1) {
      const candidate = remaining[index];
      const distance = distanceKm(current, candidate);
      const currentBest = remaining[bestIndex];
      const closeEnough = Math.abs(distance - bestDistance) < 0.15;

      if (distance < bestDistance || (closeEnough && operationalTieBreak(candidate, currentBest) < 0)) {
        bestIndex = index;
        bestDistance = distance;
      }
    }

    const [next] = remaining.splice(bestIndex, 1);
    order.push(next);
    current = next;
  }

  return order;
}

function improveRouteTwoOpt(order) {
  if (order.length < 4) return order;

  let best = [...order];
  let bestDistance = routeOrderDistance(best);
  let improved = true;
  let passes = 0;

  while (improved && passes < 30) {
    improved = false;
    passes += 1;

    for (let start = 0; start < best.length - 1; start += 1) {
      for (let end = start + 1; end < best.length; end += 1) {
        const candidate = [
          ...best.slice(0, start),
          ...best.slice(start, end + 1).reverse(),
          ...best.slice(end + 1)
        ];
        const candidateDistance = routeOrderDistance(candidate);

        if (candidateDistance + 0.01 < bestDistance) {
          best = candidate;
          bestDistance = candidateDistance;
          improved = true;
        }
      }
    }
  }

  return best;
}

function optimizeOperationalRoute(candidates) {
  return improveRouteTwoOpt(nearestNeighborOrder(candidates));
}

function buildSummary(containers) {
  const total = containers.length || 1;
  const count = (status) => containers.filter((container) => container.status === status).length;
  const averageFill = containers.reduce((sum, container) => sum + Number(container.fillLevel || 0), 0) / total;
  const lowBattery = containers.filter((container) => Number(container.battery || 0) <= 25).length;
  const highTemperature = containers.filter((container) => Number(container.temperature || 0) >= 30).length;

  return {
    total: containers.length,
    normal: count("NORMAL"),
    alerta: count("ALERTA"),
    critico: count("CRITICO"),
    averageFill: Math.round(averageFill),
    lowBattery,
    highTemperature,
    priority: containers.filter((container) => container.fillLevel >= 75).length,
    communes: {
      Valparaiso: containers.filter((container) => container.comuna === "Valparaiso").length,
      "Vina del Mar": containers.filter((container) => container.comuna === "Vina del Mar").length
    }
  };
}

function buildSuggestedRoute(containers, options = {}) {
  const operationalZoneId = OPERATIONAL_ZONES.some((zone) => zone.id === options.operationalZoneId)
    ? options.operationalZoneId
    : "URBAN_CORE";
  const forcedRouteIds = new Set(options.forcedRouteIds || []);
  const scopedContainers = containers.filter((container) => matchesOperationalZone(container, operationalZoneId));
  const prioritized = optimizeOperationalRoute(
    scopedContainers.filter((container) => container.fillLevel >= 75 || forcedRouteIds.has(container.id))
  );

  const stops = [
    CENTRAL,
    ...prioritized.map((container) => ({
      label: container.id,
      kind: "container",
      containerId: container.id,
      lat: container.lat,
      lng: container.lng,
      status: container.status,
      fillLevel: container.fillLevel,
      sector: container.sector,
      comuna: container.comuna,
      referenceAddress: container.referenceAddress,
      operationalZone: container.operationalZone,
      operationalZoneLabel: container.operationalZoneLabel,
      forced: forcedRouteIds.has(container.id)
    })),
    BASE
  ];

  const criticalCount = prioritized.filter((container) => container.status === "CRITICO").length;
  const alertCount = prioritized.filter((container) => container.status === "ALERTA").length;
  const forcedCount = prioritized.filter((container) => forcedRouteIds.has(container.id)).length;
  const estimatedDistanceKm = Number(routeDistance(stops).toFixed(1));
  const zoneLabel = operationalZoneLabel(operationalZoneId);

  return {
    id: "RUTA-DEMO-001",
    operationalZoneId,
    operationalZoneLabel: zoneLabel,
    forcedRouteIds: [...forcedRouteIds],
    summary: prioritized.length
      ? `Recolectar ${prioritized.length} contenedor(es) en ${zoneLabel} (${criticalCount} critico(s), ${alertCount} alerta(s), ${forcedCount} forzado(s))`
      : `Sin ruta inmediata en ${zoneLabel}`,
    detail: stops.map((stop) => stop.label).join(" -> "),
    estimatedDistanceKm,
    estimatedMinutes: Math.round(estimatedDistanceKm * 4.2),
    priorityContainers: prioritized.map((container) => container.id),
    stops
  };
}

class MemoryStore {
  constructor() {
    this.mode = "memoria local";
    this.containers = [];
    this.readings = [];
    this.nextId = 1;
  }

  async init() {
    await this.seed();
  }

  async seed() {
    this.containers = SEED_CONTAINERS.map((container) => ({ ...container }));
    this.readings = [];
    this.nextId = 1;

    for (const [index, seedReading] of SEED_READINGS.entries()) {
      const reading = normalizeReading({
        ...seedReading,
        timestamp: new Date(Date.now() - index * 90_000).toISOString()
      }, seedReading.source);
      this.readings.unshift({ ...reading, id: this.nextId++ });
    }
  }

  async getState(selectedContainerId, routeOptions = {}) {
    const containers = this.containers.map((container) => {
      const latest = this.readings.find((reading) => reading.containerId === container.id);
      return normalizeContainer(container, latest);
    });

    const selected = chooseSelectedContainer(containers, selectedContainerId);
    const history = selected
      ? this.readings.filter((reading) => reading.containerId === selected.id).slice(0, 20)
      : [];

    return {
      database: {
        mode: this.mode,
        connected: false,
        label: "BD local en memoria"
      },
      containers,
      summary: buildSummary(containers),
      reading: selected ? { ...selected, containerId: selected.id, timestamp: selected.lastReadingAt } : null,
      history,
      route: buildSuggestedRoute(containers, routeOptions)
    };
  }

  async addReading(payload, source = "api") {
    const reading = normalizeReading(payload, source);
    const exists = this.containers.some((container) => container.id === reading.containerId);

    if (!exists) {
      this.containers.push({
        id: reading.containerId,
        name: `Contenedor ${reading.containerId}`,
        comuna: reading.containerId.startsWith("VINA-") ? "Vina del Mar" : "Valparaiso",
        sector: "Sector no definido",
        lat: -33.0458,
        lng: -71.6253,
        capacityKg: 100
      });
    }

    const stored = { ...reading, id: this.nextId++ };
    this.readings = [stored, ...this.readings].slice(0, 250);
    return stored;
  }
}

class SupabaseStore {
  constructor(url, key) {
    this.mode = "supabase";
    this.client = createClient(url, key, {
      auth: { persistSession: false },
      realtime: { transport: require("ws") }
    });
  }

  async init() {
    if (process.env.SEED_FAKE_DATA !== "0") {
      await this.seed();
    }
  }

  async seed() {
    let { error: containerError } = await this.client
      .from("containers")
      .upsert(SEED_CONTAINERS.map(toDbContainer), { onConflict: "id" });

    if (containerError && /comuna/i.test(containerError.message)) {
      const legacyRows = SEED_CONTAINERS.map((container) => toDbContainer(container, false));
      const response = await this.client
        .from("containers")
        .upsert(legacyRows, { onConflict: "id" });
      containerError = response.error;
    }

    if (containerError) {
      throw new Error(`No se pudieron cargar contenedores en Supabase: ${containerError.message}`);
    }

    const seedIds = SEED_CONTAINERS.map((container) => container.id);
    const { data: existingRows, error: countError } = await this.client
      .from("readings")
      .select("container_id")
      .in("container_id", seedIds);

    if (countError) {
      throw new Error(`No se pudo consultar readings en Supabase: ${countError.message}`);
    }

    const existingIds = new Set((existingRows || []).map((row) => row.container_id));
    const missingSeedReadings = SEED_READINGS.filter((reading) => !existingIds.has(reading.containerId));

    if (missingSeedReadings.length) {
      const rows = missingSeedReadings.map((reading, index) => toDbReading(normalizeReading({
        ...reading,
        timestamp: new Date(Date.now() - index * 90_000).toISOString()
      }, reading.source)));

      const { error: readingError } = await this.client.from("readings").insert(rows);
      if (readingError) {
        throw new Error(`No se pudieron cargar lecturas en Supabase: ${readingError.message}`);
      }
    }
  }

  async getState(selectedContainerId, routeOptions = {}) {
    const seedIds = SEED_CONTAINERS.map((container) => container.id);
    const { data: containerRows, error: containerError } = await this.client
      .from("containers")
      .select("*")
      .in("id", seedIds)
      .order("id", { ascending: true });

    if (containerError) {
      throw new Error(`Error consultando contenedores: ${containerError.message}`);
    }

    const { data: readingRows, error: readingError } = await this.client
      .from("readings")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(250);

    if (readingError) {
      throw new Error(`Error consultando lecturas: ${readingError.message}`);
    }

    const readings = (readingRows || []).map(fromDbReading);
    const latestByContainer = new Map();

    for (const reading of readings) {
      if (!latestByContainer.has(reading.containerId)) {
        latestByContainer.set(reading.containerId, reading);
      }
    }

    const containers = (containerRows || []).map((container) => {
      const row = {
        ...container,
        capacityKg: container.capacity_kg
      };
      return normalizeContainer(row, latestByContainer.get(container.id));
    });

    const selected = chooseSelectedContainer(containers, selectedContainerId);
    const history = selected
      ? readings.filter((reading) => reading.containerId === selected.id).slice(0, 20)
      : [];

    return {
      database: {
        mode: this.mode,
        connected: true,
        label: "Supabase conectado"
      },
      containers,
      summary: buildSummary(containers),
      reading: selected ? { ...selected, containerId: selected.id, timestamp: selected.lastReadingAt } : null,
      history,
      route: buildSuggestedRoute(containers, routeOptions)
    };
  }

  async addReading(payload, source = "api") {
    const reading = normalizeReading(payload, source);
    const { data, error } = await this.client
      .from("readings")
      .insert(toDbReading(reading))
      .select("*")
      .single();

    if (error) {
      throw new Error(`No se pudo guardar lectura en Supabase: ${error.message}`);
    }

    return fromDbReading(data);
  }
}

module.exports = {
  BASE,
  CENTRAL,
  OPERATIONAL_ZONES,
  SEED_CONTAINERS,
  SEED_READINGS,
  buildSuggestedRoute,
  createDataStore,
  normalizeReading,
  statusFromFill
};
