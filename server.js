require("dotenv").config();

const express = require("express");
const http = require("http");
const path = require("path");
const mqtt = require("mqtt");
const WebSocket = require("ws");

const {
  createDataStore,
  normalizeReading,
  OPERATIONAL_ZONES
} = require("./src/dataStore");

const PORT = Number(process.env.PORT || 3010);
const USE_MQTT = process.env.USE_MQTT === "1";
const MQTT_BROKER = process.env.MQTT_BROKER || "mqtt://broker.hivemq.com:1883";
const MQTT_TOPIC = process.env.MQTT_TOPIC || "sirr/demo/jorda/val-001/data";
const MAPBOX_TOKEN = process.env.MAPBOX_TOKEN || "";

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
const store = createDataStore();

let mqttStatus = USE_MQTT ? "desconectado" : "modo local";
let selectedContainerId = "VAL-001";
let selectedOperationalZoneId = "URBAN_CORE";
let forcedRouteIds = new Set();
let scenarioIndex = 0;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function broadcast(message) {
  const data = JSON.stringify(message);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

async function getDashboardState(containerId = selectedContainerId) {
  const state = await store.getState(containerId, {
    operationalZoneId: selectedOperationalZoneId,
    forcedRouteIds: [...forcedRouteIds]
  });
  return {
    ...state,
    config: {
      operationalZoneId: selectedOperationalZoneId,
      operationalZones: OPERATIONAL_ZONES,
      forcedRouteIds: [...forcedRouteIds]
    },
    mqttStatus,
    mode: USE_MQTT ? "mqtt" : "local",
    broker: MQTT_BROKER,
    topic: MQTT_TOPIC
  };
}

function isValidOperationalZone(zoneId) {
  return OPERATIONAL_ZONES.some((zone) => zone.id === zoneId);
}

async function publishState(type = "snapshot") {
  try {
    const state = await getDashboardState();
    broadcast({ type, ...state });
  } catch (error) {
    console.error("No se pudo publicar estado:", error.message);
  }
}

function asyncHandler(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

app.get("/api/state", asyncHandler(async (req, res) => {
  const containerId = req.query.containerId ? String(req.query.containerId) : selectedContainerId;
  selectedContainerId = containerId;
  res.json(await getDashboardState(containerId));
}));

app.get("/api/config", (_req, res) => {
  res.json({
    mapboxToken: MAPBOX_TOKEN
  });
});

app.get("/api/containers", asyncHandler(async (_req, res) => {
  const state = await getDashboardState();
  res.json({
    database: state.database,
    containers: state.containers
  });
}));

app.get("/api/readings/:containerId", asyncHandler(async (req, res) => {
  const state = await getDashboardState(req.params.containerId);
  res.json({
    containerId: req.params.containerId,
    readings: state.history
  });
}));

app.get("/api/routes/suggested", asyncHandler(async (_req, res) => {
  const state = await getDashboardState();
  res.json(state.route);
}));

app.post("/api/route/zone", asyncHandler(async (req, res) => {
  const zoneId = String(req.body?.operationalZoneId || selectedOperationalZoneId);
  if (!isValidOperationalZone(zoneId)) {
    res.status(400).json({ ok: false, error: "Zona operativa invalida" });
    return;
  }

  selectedOperationalZoneId = zoneId;
  const state = await getDashboardState(selectedContainerId);
  broadcast({ type: "route-zone", ...state });
  res.json({ ok: true, state });
}));

app.post("/api/routes/force", asyncHandler(async (req, res) => {
  const containerId = String(req.body?.containerId || selectedContainerId);
  const forced = req.body?.forced !== false;
  const snapshot = await getDashboardState(containerId);
  const container = snapshot.containers.find((item) => item.id === containerId);

  if (!container) {
    res.status(404).json({ ok: false, error: "Contenedor no encontrado" });
    return;
  }

  selectedContainerId = containerId;
  selectedOperationalZoneId = container.operationalZone || selectedOperationalZoneId;

  if (forced) {
    forcedRouteIds.add(containerId);
  } else {
    forcedRouteIds.delete(containerId);
  }

  const state = await getDashboardState(containerId);
  broadcast({ type: "route-force", ...state });
  res.json({ ok: true, forced, state });
}));

app.post("/api/seed", asyncHandler(async (_req, res) => {
  await store.seed();
  forcedRouteIds = new Set();
  const state = await getDashboardState(selectedContainerId);
  broadcast({ type: "seed", ...state });
  res.json({ ok: true, ...state });
}));

app.post("/api/ingest", asyncHandler(async (req, res) => {
  const reading = await store.addReading(req.body, req.body?.source || "api");
  selectedContainerId = reading.containerId;
  const state = await getDashboardState(selectedContainerId);
  broadcast({ type: "reading", ...state });
  res.json({ ok: true, reading, state });
}));

app.post("/api/simulate", asyncHandler(async (req, res) => {
  const scenarios = [
    { fillLevel: 48, temperature: 21.4, battery: 97 },
    { fillLevel: 78, temperature: 24.8, battery: 94 },
    { fillLevel: 92, temperature: 29.1, battery: 91 }
  ];
  const requested = String(req.body?.scenario || "").toUpperCase();
  const selected = requested === "NORMAL"
    ? scenarios[0]
    : requested === "ALERTA"
      ? scenarios[1]
      : requested === "CRITICO"
        ? scenarios[2]
        : scenarios[scenarioIndex++ % scenarios.length];

  const targetContainerId = String(req.body?.containerId || selectedContainerId || "VAL-001");
  const simulated = normalizeReading({
    containerId: targetContainerId,
    fillLevel: selected.fillLevel,
    temperature: selected.temperature,
    weightKg: selected.fillLevel * 0.85,
    battery: selected.battery
  }, "simulacion-local");

  const reading = await store.addReading(simulated, "simulacion-local");
  selectedContainerId = reading.containerId;
  const state = await getDashboardState(selectedContainerId);
  broadcast({ type: "reading", ...state });
  res.json({ ok: true, reading, state });
}));

wss.on("connection", async (socket) => {
  try {
    socket.send(JSON.stringify({
      type: "snapshot",
      ...(await getDashboardState())
    }));
  } catch (error) {
    socket.send(JSON.stringify({
      type: "error",
      message: error.message
    }));
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({
    ok: false,
    error: error.message
  });
});

function configureMqtt() {
  if (!USE_MQTT) return;

  const mqttClient = mqtt.connect(MQTT_BROKER, {
    clientId: `sirr_dashboard_${Math.random().toString(16).slice(2)}`,
    reconnectPeriod: 3000,
    connectTimeout: 10000
  });

  mqttClient.on("connect", () => {
    mqttStatus = "conectado";
    mqttClient.subscribe(MQTT_TOPIC, (error) => {
      if (error) {
        mqttStatus = "error al suscribir";
        console.error("No se pudo suscribir al topic MQTT:", error.message);
      }
      publishState("status");
    });
  });

  mqttClient.on("message", async (_topic, message) => {
    try {
      const payload = JSON.parse(message.toString());
      const reading = await store.addReading(payload, "wokwi-mqtt");
      selectedContainerId = reading.containerId;
      await publishState("reading");
    } catch (error) {
      console.error("Mensaje MQTT invalido:", message.toString(), error.message);
    }
  });

  mqttClient.on("reconnect", () => {
    mqttStatus = "reconectando";
    publishState("status");
  });

  mqttClient.on("close", () => {
    mqttStatus = "desconectado";
    publishState("status");
  });

  mqttClient.on("error", (error) => {
    mqttStatus = "error mqtt";
    console.error("Error MQTT:", error.message);
    publishState("status");
  });
}

async function start() {
  await store.init();
  configureMqtt();

  server.listen(PORT, () => {
    console.log(`SIRR disponible en http://localhost:${PORT}`);
    console.log(`Base de datos: ${process.env.SUPABASE_URL ? "Supabase" : "memoria local con datos ficticios"}`);
    console.log(`Modo sensores: ${USE_MQTT ? "MQTT/Wokwi opcional" : "simulacion local"}`);
    if (USE_MQTT) {
      console.log(`Broker MQTT: ${MQTT_BROKER}`);
      console.log(`Topic MQTT: ${MQTT_TOPIC}`);
    }
  });
}

start().catch((error) => {
  console.error("No se pudo iniciar SIRR:", error);
  process.exit(1);
});
