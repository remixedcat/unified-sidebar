# Unified System Sidebar

A comprehensive system monitor and desktop sidebar desklet for the Cinnamon desktop environment.

## Features

- **Date, Time & Calendar**: Live clock, date display, and interactive monthly calendar.
- **Weather & 5-Day Forecast**: Automatic IP geolocation with manual city/coordinate override, current conditions, and a 5-day forecast with configurable `°F` or `°C` units.
- **CPU & System Load**: Per-core usage bars, overall CPU load, and system uptime.
- **Memory & Swap**: Real-time RAM and swap usage indicators.
- **Storage & Live Disk Graphs**: Auto-detected mounted partitions with per-partition visibility toggles, space usage bars, and Cairo-rendered disk space and read/write I/O history graphs.
- **Hardware Sensors**: Auto-detected thermal sensors via `lm-sensors` / `/sys/class/hwmon` with independent `°C` or `°F` unit selection.
- **Network Monitor**: Live upload/download speeds and persistent session/total bandwidth statistics.
- **Customizable Appearance**: Configurable sidebar width, UI scale, background color, and opacity.

## Requirements

- Cinnamon 5.0 or newer
- Optional: `lm-sensors` for hardware temperature readings, `vnstat` for persistent historical network totals
