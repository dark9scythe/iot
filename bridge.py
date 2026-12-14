import os
import re
import time
import serial
import requests

SERIAL_PORT = "COM12"
BAUD_RATE   = 115200
SERVER_URL  = "https://iot-i0v0.onrender.com/api/readings"
API_KEY     = os.getenv("IOT_API_KEY", "Diwakar@Disha1234")  # better: set IOT_API_KEY as an env variable

ser = serial.Serial(SERIAL_PORT, BAUD_RATE, timeout=2)
print(f"Connected to {SERIAL_PORT}. Streaming MQ Gas + DHT11 telemetry to {SERVER_URL}...")

# Matches:
# Raw ADC: 615 | Pin: 0.50V | Sensor AO: 0.74V | Rs/R0: 9.83 || LPG: 12 ppm | CH4: 8 ppm | H2: 14 ppm |
# Alcohol: 6 ppm | Smoke: 16 ppm || Temp: 27.0 C | Humidity: 55 % | DO: Normal
# Also handles "--" before the first good DHT read, and the "(DHT read failed...)" note.
LINE_PATTERN = re.compile(
    r"Raw ADC:\s*(\d+)\s*\|\s*"
    r"Pin:\s*([\d.]+)V\s*\|\s*"
    r"Sensor AO:\s*([\d.]+)V\s*\|\s*"
    r"Rs/R0:\s*([\d.]+)\s*\|\|\s*"
    r"LPG:\s*(\d+)\s*ppm\s*\|\s*"
    r"CH4:\s*(\d+)\s*ppm\s*\|\s*"
    r"H2:\s*(\d+)\s*ppm\s*\|\s*"
    r"Alcohol:\s*(\d+)\s*ppm\s*\|\s*"
    r"Smoke:\s*(\d+)\s*ppm\s*\|\|\s*"
    r"Temp:\s*(--|-?[\d.]+)\s*C\s*\|\s*"
    r"Humidity:\s*(--|[\d.]+)\s*%"
    r"(\s*\(DHT read failed[^)]*\))?\s*\|\s*"
    r"DO:\s*(ALERT!|Normal)"
)


def to_float_or_none(value):
    return None if value == "--" else float(value)


while True:
    try:
        line = ser.readline().decode("utf-8", errors="ignore").strip()
        if not line:
            continue

        print("STM32:", line)
        match = LINE_PATTERN.search(line)

        if match:
            payload = {
                "rawAdc": int(match.group(1)),
                "pinVoltage": float(match.group(2)),
                "sensorVoltage": float(match.group(3)),
                "rsR0Ratio": float(match.group(4)),
                "lpg": int(match.group(5)),
                "ch4": int(match.group(6)),
                "h2": int(match.group(7)),
                "alcohol": int(match.group(8)),
                "smoke": int(match.group(9)),
                "temperature": to_float_or_none(match.group(10)),  # deg C
                "humidity": to_float_or_none(match.group(11)),     # % RH
                "dhtStale": match.group(12) is not None,           # True if the last DHT read failed
                "alert": (match.group(13) == "ALERT!")
            }

            r = requests.post(
                SERVER_URL,
                json=payload,
                headers={"x-api-key": API_KEY},
                timeout=15
            )
            if r.status_code != 200:
                print("Server warning:", r.status_code, r.text)

    except Exception as e:
        print("Retrying after error:", e)
        time.sleep(2)
