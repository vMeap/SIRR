# SIRR - Plataforma operativa demo

Plataforma funcional para presentar SIRR como centro operativo municipal. Trabaja con un seed de 100 contenedores ficticios, distribuidos entre Valparaiso y Vina del Mar, y puede funcionar de dos formas:

- **Modo local en memoria:** no requiere credenciales ni internet para la base de datos.
- **Modo Supabase:** guarda contenedores y lecturas en una base real de Supabase.

La plataforma mantiene MQTT/Wokwi como opcion tecnica, pero la presentacion principal puede hacerse con datos precargados y simulacion local.

```text
Seed municipal / Supabase -> Node.js -> Dashboard web -> Mapbox Directions -> ruta GPS por tramos, alertas y decision operativa
```

## 1. Ejecutar sin Supabase

```powershell
cd "c:\Users\jorda\OneDrive\Documentos\ddasd\u (1)\Trabajo_ProyectoU\demo-sirr"
npm install
npm start
```

Abrir:

```text
http://localhost:3010
```

En este modo se cargan 100 contenedores ficticios en memoria. Sirve para presentar sin configurar nada.

## 2. Ejecutar con Supabase

1. Crear un proyecto en Supabase.
2. Abrir **SQL Editor**.
3. Ejecutar el contenido de:

```text
supabase/schema.sql
```

4. Copiar `.env.example` como `.env`.
5. Completar:

```env
MAPBOX_TOKEN=TU_TOKEN_PUBLICO_MAPBOX
SUPABASE_URL=https://TU-PROYECTO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=TU_SERVICE_ROLE_KEY
SEED_FAKE_DATA=1
```

6. Iniciar:

```powershell
npm start
```

Al iniciar, el backend crea o actualiza los 100 contenedores del piloto y agrega lecturas iniciales para los contenedores que todavia no tengan datos.

## 3. Mapbox

Para que el mapa y las rutas GPS funcionen, configura `MAPBOX_TOKEN` en `.env`.
No subas `.env` al repositorio. Si `MAPBOX_TOKEN` queda vacio, la plataforma sigue funcionando, pero el mapa queda en modo respaldo.

## 4. Endpoints principales

```text
GET  /api/state
GET  /api/containers
GET  /api/readings/:containerId
GET  /api/routes/suggested
POST /api/simulate
POST /api/ingest
POST /api/seed
```

Ejemplo para insertar una lectura manual:

```powershell
Invoke-RestMethod `
  -Method Post `
  -Uri http://localhost:3010/api/ingest `
  -ContentType "application/json" `
  -Body '{"containerId":"VAL-001","fillLevel":91,"temperature":28.5,"weightKg":77.3,"battery":89,"source":"prueba-api"}'
```

## 5. Que mostrar en la demo

1. Abrir `http://localhost:3010`.
2. Mostrar estado de base de datos: local o Supabase.
3. Mostrar KPIs: total, criticos, alertas, promedio de llenado, bateria baja y paradas de ruta.
4. Entrar a **Mapa operativo** para ver marcadores de ambas comunas y ruta GPS sugerida.
5. Usar **Anterior**, **Siguiente** y **Ruta completa** para explicar el modo operativo por tramos.
6. Entrar a **Contenedores** y filtrar por comuna, sector o estado.
7. Entrar a **Alertas** para explicar los motivos de priorizacion.
8. Presionar **Normal**, **Alerta** o **Critico** sobre el contenedor seleccionado.
9. Mostrar que la lectura queda en historial y actualiza la ruta GPS.
10. Explicar que Supabase almacena contenedores y lecturas, Node.js calcula estado y prioridad, y Mapbox Directions dibuja la ruta sobre calles reales por tramos operativos.

## 6. MQTT/Wokwi opcional

Para activar MQTT real en el backend local:

```powershell
$env:USE_MQTT="1"
npm start
```

Topic por defecto:

```text
sirr/demo/jorda/val-001/data
```

Broker por defecto:

```text
broker.hivemq.com:1883
```
