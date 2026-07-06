#include <WiFi.h>
#include <PubSubClient.h>

const char* WIFI_SSID = "Wokwi-GUEST";
const char* WIFI_PASSWORD = "";

const char* MQTT_HOST = "broker.hivemq.com";
const int MQTT_PORT = 1883;
const char* MQTT_TOPIC = "sirr/demo/jorda/contenedor-001/data";

const int PIN_FILL = 34;
const int PIN_TEMP = 35;
const int LED_GREEN = 25;
const int LED_YELLOW = 26;
const int LED_RED = 27;

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);

unsigned long lastPublish = 0;

void setup() {
  Serial.begin(115200);

  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_YELLOW, OUTPUT);
  pinMode(LED_RED, OUTPUT);

  connectWiFi();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
}

void loop() {
  if (!mqtt.connected()) {
    connectMQTT();
  }

  mqtt.loop();

  if (millis() - lastPublish >= 3000) {
    lastPublish = millis();
    publishContainerReading();
  }
}

void connectWiFi() {
  Serial.print("Conectando a WiFi");
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD, 6);

  while (WiFi.status() != WL_CONNECTED) {
    delay(250);
    Serial.print(".");
  }

  Serial.println(" conectado");
}

void connectMQTT() {
  while (!mqtt.connected()) {
    String clientId = "sirr-wokwi-" + String(random(0xffff), HEX);
    Serial.print("Conectando a MQTT...");

    if (mqtt.connect(clientId.c_str())) {
      Serial.println(" conectado");
    } else {
      Serial.print(" error=");
      Serial.println(mqtt.state());
      delay(2000);
    }
  }
}

void publishContainerReading() {
  int fillRaw = analogRead(PIN_FILL);
  int tempRaw = analogRead(PIN_TEMP);

  int fillLevel = map(fillRaw, 0, 4095, 0, 100);
  float temperature = map(tempRaw, 0, 4095, 100, 450) / 10.0;
  float weightKg = fillLevel * 0.85;
  int battery = 94;

  String status = "NORMAL";
  if (fillLevel >= 85) {
    status = "CRITICO";
  } else if (fillLevel >= 70) {
    status = "ALERTA";
  }

  updateLeds(status);

  char payload[256];
  snprintf(payload, sizeof(payload),
    "{\"containerId\":\"CONT-001\",\"fillLevel\":%d,\"temperature\":%.1f,\"weightKg\":%.1f,\"battery\":%d,\"status\":\"%s\"}",
    fillLevel,
    temperature,
    weightKg,
    battery,
    status.c_str()
  );

  mqtt.publish(MQTT_TOPIC, payload);
  Serial.println(payload);
}

void updateLeds(String status) {
  digitalWrite(LED_GREEN, status == "NORMAL");
  digitalWrite(LED_YELLOW, status == "ALERTA");
  digitalWrite(LED_RED, status == "CRITICO");
}
