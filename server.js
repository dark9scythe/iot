const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.API_KEY || "Sidhu@lechu22";

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Fixed coordinates for Gokulam, Mysuru
const LATITUDE = 12.3334;
const LONGITUDE = 76.6283;

let ambientCache = {
  tempC: null,
  humidity: null,
  fetchedAt: 0
};

function createEmptyReading() {
  return {
    alert: false,
    rawAdc: 0,
    pinVoltage: 0,
    sensorVoltage: 0,
    rsR0Ratio: 0,
    lpg: 0,
    ch4: 0,
    h2: 0,
    alcohol: 0,
    smoke: 0,
    tempC: null,
    humidity: null,
    updatedAt: null
  };
}

let latestReading = createEmptyReading();
const history = []; // Keeps up to 60 recent samples

async function getAmbientValues() {
  const now = Date.now();
  if (
    ambientCache.tempC !== null &&
    ambientCache.humidity !== null &&
    now - ambientCache.fetchedAt < 60000
  ) {
    return ambientCache;
  }

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${LATITUDE}` +
      `&longitude=${LONGITUDE}` +
      `&current=temperature_2m,relative_humidity_2m`;

    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();

    if (data && data.current) {
      ambientCache = {
        tempC: Number(data.current.temperature_2m),
        humidity: Number(data.current.relative_humidity_2m),
        fetchedAt: now
      };
    }
  } catch (err) {
    console.error("Ambient fetch error:", err.message);
  }

  return ambientCache;
}

// Endpoint for bridge.py to push incoming STM32 MQ sensor packets
app.post("/api/readings", async (req, res) => {
  const key = req.headers["x-api-key"];
  if (key !== API_KEY) {
    return res.status(401).json({ error: "Invalid API key" });
  }

  const {
    alert,
    rawAdc,
    pinVoltage,
    sensorVoltage,
    rsR0Ratio,
    lpg,
    ch4,
    h2,
    alcohol,
    smoke
  } = req.body;

  const now = new Date();
  const ambient = await getAmbientValues();

  latestReading = {
    alert: Boolean(alert),
    rawAdc: Number(rawAdc) || 0,
    pinVoltage: Number(pinVoltage) || 0,
    sensorVoltage: Number(sensorVoltage) || 0,
    rsR0Ratio: Number(rsR0Ratio) || 0,
    lpg: Number(lpg) || 0,
    ch4: Number(ch4) || 0,
    h2: Number(h2) || 0,
    alcohol: Number(alcohol) || 0,
    smoke: Number(smoke) || 0,
    tempC: ambient.tempC,
    humidity: ambient.humidity,
    updatedAt: now.toISOString()
  };

  history.push({
    time: now.toLocaleTimeString([], {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    }),
    alert: latestReading.alert,
    rawAdc: latestReading.rawAdc,
    pinVoltage: latestReading.pinVoltage,
    sensorVoltage: latestReading.sensorVoltage,
    rsR0Ratio: latestReading.rsR0Ratio,
    lpg: latestReading.lpg,
    ch4: latestReading.ch4,
    h2: latestReading.h2,
    alcohol: latestReading.alcohol,
    smoke: latestReading.smoke,
    tempC: latestReading.tempC,
    humidity: latestReading.humidity
  });

  if (history.length > 60) {
    history.shift();
  }

  res.json({ ok: true });
});

// Endpoint for the Reset button to clear all stored values
app.post("/api/reset", (req, res) => {
  latestReading = createEmptyReading();
  history.length = 0;
  ambientCache = { tempC: null, humidity: null, fetchedAt: 0 };
  res.json({ ok: true });
});

// Public endpoint polled every second by the dashboard
app.get("/api/latest", (req, res) => {
  res.json({
    latest: latestReading,
    history
  });
});

app.listen(PORT, () => {
  console.log(`MQ Gas Telemetry server running on port ${PORT}`);
});