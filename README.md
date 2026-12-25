# Unified System Sidebar (`unified-sidebar@remixedcat`)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Desktop: Cinnamon](https://img.shields.io/badge/Desktop-Cinnamon-orange.svg)](https://projects.linuxmint.com/cinnamon/)
[![OS: Linux Mint](https://img.shields.io/badge/OS-Linux%20Mint%2022.x-87cf3e.svg)](https://linuxmint.com/)
[![GJS / Cairo](https://img.shields.io/badge/Built%20With-GJS%20%7C%20Bash%20%7C%20Python%203-3776ab.svg)](#project-structure)

An all-in-one, dark-themed native Cinnamon desklet for Linux Mint that displays your clock, uptime, monthly calendar, 5-day weather forecast, per-core CPU bars, RAM/Swap usage, hardware temperature sensors, network speeds/totals, and live Cairo space & I/O history graphs for every detected disk partition.

---

## Screenshots

| Full Sidebar View | Disk Partitions & Live I/O Graphs | Desklet Configuration |
| :---: | :---: | :---: |
| ![Full Sidebar Preview](screenshots/sidebar-full.png) | ![Disk Partitions & Graphs](screenshots/disk-partitions.png) | ![Settings Window](screenshots/settings-dialog.png) |

> *Replace the placeholder paths inside `screenshots/` with your own desktop captures.*

---

## Features

* **Clock & System Uptime:** Live 12-hour or 24-hour clock, full date display, and formatted system uptime from `/proc/uptime`.
* **Native JavaScript Calendar:** Self-contained monthly calendar grid with current-day highlighting (zero external `cal` binary dependency).
* **5-Day Weather Forecast & IP Geolocation:**
  * Powered by the [Open-Meteo API](https://open-meteo.com/) (no API key required).
  * **Automatic IP Geolocation** toggle (`ipwho.is` with automatic `ipapi.co` fallback) plus a one-click **Detect Location from IP Now** button, or manual latitude/longitude entry.
  * Independent weather temperature unit selector (**°F** or **°C**).
* **CPU & Memory Telemetry:**
  * Overall CPU percentage plus individual real-time Cairo usage bars for every logical CPU core (`/proc/stat`).
  * RAM and Swap usage counters with live progress bar (`/proc/meminfo`).
* **All Disk Partitions with Live Cairo Graphs:**
  * Automatically enumerates all block device partitions (`part`, `crypt`, `lvm`, `raid`, and leaf disk filesystems) via `lsblk` during installation.
  * Individual configuration switches for every detected partition, plus master toggles for **Show ALL detected partitions** and **Include unmounted partitions**.
  * Live used/total/free space metrics with color-coded usage bars and real-time Cairo Read/Write I/O throughput history graphs (`/proc/diskstats`).
* **Hardware Temperature Sensors:**
  * Automatically scans `/sys/class/hwmon` during installation and creates per-sensor toggle switches.
  * Dedicated system sensor temperature unit selector (**°C** or **°F**), independent of your weather unit setting.
* **Network Speeds & Totals:**
  * Live download/upload rates and cumulative RX/TX byte counters (`/proc/net/dev`), supporting automatic aggregation across all active interfaces or binding to a specific interface (e.g., `enp7s0`, `wlp2s0`).
* **Customizable Dark Frame:**
  * Adjustable sidebar width (`240px`–`520px`), background opacity slider, refresh interval (`1s`–`30s`), and per-section visibility toggles.

---

## Requirements

* **Desktop Environment:** Cinnamon (tested on Linux Mint 22.x)
* **System Utilities (pre-installed on Linux Mint):** `bash`, `python3`, `lsblk` (`util-linux`), `dbus-send`, `gsettings`
* **Cinnamon / GJS Bindings (pre-installed on Cinnamon):** `St`, `GLib`, `Gio`, `Pango`, `Cairo`, `Soup`

---

## Installation

1. Make the installer script executable and run it:
   ```bash
   chmod +x install_unified_sidebar-v10.sh
   ./install_unified_sidebar-v10.sh
   ```
   The installer automatically:
   * Creates `~/.local/share/cinnamon/desklets/unified-sidebar@remixedcat/`
   * Scans your system's disk partitions (`lsblk`) and hardware temperature sensors (`/sys/class/hwmon`)
   * Generates `metadata.json`, `settings-schema.json`, `partitions.json`, `sensors.json`, `stylesheet.css`, and `desklet.js`
   * Reloads the desklet in Cinnamon via D-Bus

2. **Add the Desklet to Your Desktop:**
   * Right-click your desktop and select **Add Desklets** (or open **System Settings → Desklets**).
   * Select **Unified System Sidebar** and click the **`+`** button at the bottom.
   * Drag the desklet to your preferred edge of the screen.

> **Tip:** If you add or repartition drives later, re-run `./install_unified_sidebar-v10.sh` to refresh the detected partition list in the configuration menu.

---

## Configuration

Right-click the desklet on your desktop and select **Configure** to access three settings tabs:

### 1. General & Layout
* **Appearance & Refresh:** Adjust **Sidebar width**, **Dark background opacity**, **Refresh interval**, and **24-hour clock format**.
* **Visible Sections:** Show or hide individual modules (Clock, Calendar, Weather, CPU, Memory, Disks, Sensors, Network).
* **Weather & Geolocation Settings:** Toggle **Automatic IP Geolocation**, click **Detect Location from IP Now**, enter manual coordinates/location label, or switch **Weather Temperature Unit** (`°F` / `°C`).

### 2. Disk Partitions
* **Disk Partition Display Options:** Toggle **Show ALL detected partitions**, **Include unmounted partitions**, **Visual space usage bar**, and **Live Cairo Read/Write I/O history graph**.
* **Individual Detected Partitions:** Enable or disable specific partitions individually (e.g., `/`, `/home`, external drives, NVMe partitions).

### 3. Sensors & Network
* **Network Interface:** Set to `auto` to sum all non-loopback interfaces, or specify an interface name such as `enp7s0` or `wlp2s0`.
* **Hardware Temperature Display:** Choose **System Sensor Temperature Unit** (`°C` or `°F`).
* **Detected Hardware Temperature Sensors:** Toggle individual `hwmon` temperature sensors on or off.

---

## Project Structure

```text
~/.local/share/cinnamon/desklets/unified-sidebar@remixedcat/
├── desklet.js             # Main GJS desklet logic, UI layout, Cairo graphs, and API polling
├── stylesheet.css         # Dark frame styling, cards, typography, and spacing
├── metadata.json          # Cinnamon desklet metadata (UUID, version, window decorations)
├── settings-schema.json   # Dynamically generated Cinnamon settings UI schema
├── partitions.json        # Auto-detected block device partitions from lsblk
├── sensors.json           # Auto-detected /sys/class/hwmon temperature sensors
└── icons/                 # SVG section icons (cpu.svg, disk.svg, network.svg, temp.svg)
```

---

## Troubleshooting

* **Desklet does not appear immediately after install:** Restart Cinnamon with `Alt + F2`, type `r`, and press `Enter` (X11 sessions), or log out and back in.
* **Viewing live debug logs:** Check `~/.xsession-errors` or open Cinnamon Looking Glass (`Alt + F2` → `lg` → **Extensions / Logs**).
* **Weather forecast not loading:** Verify your internet connection or toggle **Automatic IP Geolocation** off and enter your latitude and longitude manually under **General & Layout → Weather & Geolocation Settings**.

---

## Uninstallation

Run the included uninstaller script to disable the desklet in Cinnamon and remove all installed files and saved configuration:

```bash
chmod +x uninstall_unified_sidebar.sh
./uninstall_unified_sidebar.sh
```

---

## License

This project is open-source and available under the [MIT License](LICENSE).
