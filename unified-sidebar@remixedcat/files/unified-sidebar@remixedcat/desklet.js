const Desklet = imports.ui.desklet;
const Settings = imports.ui.settings;
const St = imports.gi.St;
const GLib = imports.gi.GLib;
const Gio = imports.gi.Gio;
const Clutter = imports.gi.Clutter;
const Cairo = imports.cairo;
const Soup = imports.gi.Soup;
const ByteArray = imports.byteArray;
const Gettext = imports.gettext;

const UUID = "unified-sidebar@remixedcat";
Gettext.bindtextdomain(UUID, GLib.get_home_dir() + "/.local/share/locale");

function _(str) {
    return Gettext.dgettext(UUID, str);
}

function UnifiedSidebarDesklet(metadata, deskletId) {
    this._init(metadata, deskletId);
}

UnifiedSidebarDesklet.prototype = {
    __proto__: Desklet.Desklet.prototype,

    _init: function(metadata, deskletId) {
        Desklet.Desklet.prototype._init.call(this, metadata, deskletId);
        this.setHeader(_("Unified System Sidebar"));

        this._prevCpu = null;
        this._prevDiskIo = {};
        this._prevNet = null;
        this._diskHistory = {};
        this._weatherCache = null;
        this._coordsCache = null;
        this._timeoutId = 0;
        this._weatherTimeoutId = 0;

        this._httpSession = new Soup.Session();

        this.settings = new Settings.DeskletSettings(this, metadata.uuid, deskletId);
        const keys = [
            "sidebar-width", "ui-scale", "bg-color", "bg-opacity", "refresh-interval",
            "show-clock", "show-calendar", "show-weather", "show-cpu", "show-memory",
            "show-storage", "show-sensors", "show-network",
            "auto-location", "manual-location", "weather-unit", "weather-refresh-mins",
            "show-disk-graphs", "excluded-mounts", "temp-unit", "excluded-sensors",
            "net-interface", "use-vnstat"
        ];
        for (let k of keys) {
            this.settings.bind(k, k.replace(/-/g, "_"), this._onSettingsChanged.bind(this));
        }

        this._buildUI();
        this._applyContainerStyle();
        this._refreshAll();
        this._refreshWeather();
        this._startTimers();
    },

    _startTimers: function() {
        if (this._timeoutId > 0) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }
        if (this._weatherTimeoutId > 0) {
            GLib.source_remove(this._weatherTimeoutId);
            this._weatherTimeoutId = 0;
        }
        let sec = Math.max(1, this.refresh_interval || 2);
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, sec, () => {
            this._refreshAll();
            return GLib.SOURCE_CONTINUE;
        });
        let wSec = Math.max(600, (this.weather_refresh_mins || 30) * 60);
        this._weatherTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, wSec, () => {
            this._refreshWeather();
            return GLib.SOURCE_CONTINUE;
        });
    },

    _onSettingsChanged: function() {
        this._applyContainerStyle();
        this._updateVisibility();
        this._startTimers();
        this._refreshAll();
        this._refreshWeather();
    },

    _parseRgba: function(colorStr, opacity) {
        let r = 18, g = 22, b = 30;
        if (colorStr) {
            let m = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
            if (m) {
                r = parseInt(m[1], 10);
                g = parseInt(m[2], 10);
                b = parseInt(m[3], 10);
            }
        }
        let a = (typeof opacity === "number") ? Math.min(1, Math.max(0, opacity)) : 0.88;
        return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
    },

    _applyContainerStyle: function() {
        let w = this.sidebar_width || 320;
        let sc = this.ui_scale || 1.0;
        let bg = this._parseRgba(this.bg_color, this.bg_opacity);
        let fontPx = Math.round(12 * sc);
        this._mainBox.set_style(
            `width: ${w}px; background-color: ${bg}; font-size: ${fontPx}px;`
        );
        if (this._clockLabel) {
            this._clockLabel.set_style(`font-size: ${Math.round(24 * sc)}px;`);
        }
        if (this._calLabel) {
            this._calLabel.set_style(`font-size: ${Math.round(11 * sc)}px;`);
        }
    },

    _buildUI: function() {
        this._mainBox = new St.BoxLayout({
            vertical: true,
            style_class: "unified-sidebar-container"
        });

        // Clock & Calendar
        this._clockBox = new St.BoxLayout({ vertical: true });
        this._clockLabel = new St.Label({ text: "--:--", style_class: "usb-clock" });
        this._dateLabel = new St.Label({ text: "", style_class: "usb-date" });
        this._clockBox.add_child(this._clockLabel);
        this._clockBox.add_child(this._dateLabel);
        this._mainBox.add_child(this._clockBox);

        this._calBox = new St.BoxLayout({ vertical: true, style_class: "usb-section" });
        this._calLabel = new St.Label({ text: "", style_class: "usb-cal-grid" });
        this._calBox.add_child(this._calLabel);
        this._mainBox.add_child(this._calBox);

        // Weather
        this._weatherBox = this._createSection(_("Weather"));
        this._weatherSummary = new St.Label({ text: _("Loading weather..."), style_class: "usb-value" });
        this._weatherForecast = new St.BoxLayout({ vertical: true });
        this._weatherBox.content.add_child(this._weatherSummary);
        this._weatherBox.content.add_child(this._weatherForecast);
        this._mainBox.add_child(this._weatherBox.actor);

        // CPU
        this._cpuBox = this._createSection(_("CPU & Uptime"));
        this._cpuSummary = new St.Label({ text: "CPU: 0%", style_class: "usb-value" });
        this._cpuCoresBox = new St.BoxLayout({ vertical: true });
        this._cpuBox.content.add_child(this._cpuSummary);
        this._cpuBox.content.add_child(this._cpuCoresBox);
        this._mainBox.add_child(this._cpuBox.actor);

        // Memory
        this._memBox = this._createSection(_("Memory"));
        this._memSummary = new St.Label({ text: "RAM: 0 / 0 GB", style_class: "usb-value" });
        this._memBarFill = this._createProgressBar(this._memBox.content);
        this._swapSummary = new St.Label({ text: "Swap: 0 / 0 GB", style_class: "usb-label-muted" });
        this._swapBarFill = this._createProgressBar(this._memBox.content);
        this._memBox.content.insert_child_at_index(this._swapSummary, 2);
        this._mainBox.add_child(this._memBox.actor);

        // Storage
        this._storageBox = this._createSection(_("Storage"));
        this._storageList = new St.BoxLayout({ vertical: true });
        this._storageBox.content.add_child(this._storageList);
        this._mainBox.add_child(this._storageBox.actor);

        // Sensors
        this._sensorsBox = this._createSection(_("Temperatures"));
        this._sensorsList = new St.BoxLayout({ vertical: true });
        this._sensorsBox.content.add_child(this._sensorsList);
        this._mainBox.add_child(this._sensorsBox.actor);

        // Network
        this._netBox = this._createSection(_("Network"));
        this._netSummary = new St.Label({ text: "Down: 0 B/s | Up: 0 B/s", style_class: "usb-value" });
        this._netTotals = new St.Label({ text: "", style_class: "usb-label-muted" });
        this._netBox.content.add_child(this._netSummary);
        this._netBox.content.add_child(this._netTotals);
        this._mainBox.add_child(this._netBox.actor);

        this.setContent(this._mainBox);
        this._updateVisibility();
    },

    _createSection: function(title) {
        let actor = new St.BoxLayout({ vertical: true, style_class: "usb-section" });
        let header = new St.Label({ text: title, style_class: "usb-section-title" });
        let content = new St.BoxLayout({ vertical: true });
        actor.add_child(header);
        actor.add_child(content);
        return { actor: actor, content: content };
    },

    _createProgressBar: function(parent) {
        let bg = new St.Bin({ style_class: "usb-bar-bg", x_expand: true });
        let fill = new St.Widget({ style_class: "usb-bar-fill" });
        bg.set_child(fill);
        parent.add_child(bg);
        return { bg: bg, fill: fill };
    },

    _setBarPercent: function(barObj, pct) {
        let clamped = Math.max(0, Math.min(100, pct));
        let maxW = Math.max(60, (this.sidebar_width || 320) - 32);
        barObj.fill.set_width(Math.round((clamped / 100.0) * maxW));
        barObj.fill.style_class = clamped >= 90 ? "usb-bar-crit" : (clamped >= 75 ? "usb-bar-warn" : "usb-bar-fill");
    },

    _updateVisibility: function() {
        this._clockBox.visible = !!this.show_clock;
        this._calBox.visible = !!this.show_calendar;
        this._weatherBox.actor.visible = !!this.show_weather;
        this._cpuBox.actor.visible = !!this.show_cpu;
        this._memBox.actor.visible = !!this.show_memory;
        this._storageBox.actor.visible = !!this.show_storage;
        this._sensorsBox.actor.visible = !!this.show_sensors;
        this._netBox.actor.visible = !!this.show_network;
    },

    _readTextFile: function(path) {
        try {
            let [ok, contents] = GLib.file_get_contents(path);
            if (ok) {
                return ByteArray.toString(contents);
            }
        } catch (e) {}
        return null;
    },

    _formatBytes: function(bytes) {
        if (!bytes || bytes <= 0) return "0 B";
        const units = ["B", "KB", "MB", "GB", "TB"];
        let i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
        return (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1) + " " + units[i];
    },

    _refreshAll: function() {
        if (this.show_clock || this.show_calendar) this._updateClockAndCalendar();
        if (this.show_cpu) this._updateCpu();
        if (this.show_memory) this._updateMemory();
        if (this.show_storage) this._updateStorage();
        if (this.show_sensors) this._updateSensors();
        if (this.show_network) this._updateNetwork();
    },

    _updateClockAndCalendar: function() {
        let now = GLib.DateTime.new_now_local();
        if (this.show_clock) {
            this._clockLabel.set_text(now.format("%H:%M:%S"));
            this._dateLabel.set_text(now.format("%A, %B %e, %Y"));
        }
        if (this.show_calendar) {
            let year = now.get_year();
            let month = now.get_month();
            let today = now.get_day_of_month();
            let first = GLib.DateTime.new_local(year, month, 1, 0, 0, 0);
            let startDow = first.get_day_of_week() % 7;
            let daysInMonth = GLib.Date.get_days_in_month(month, year);

            let lines = [now.format("     %B %Y"), "Su Mo Tu We Th Fr Sa"];
            let row = "   ".repeat(startDow);
            for (let d = 1; d <= daysInMonth; d++) {
                let cell = (d < 10 ? " " + d : "" + d);
                if (d === today) cell = "[" + (d < 10 ? " " + d : d) + "]";
                else cell = cell + " ";
                row += cell;
                if ((startDow + d) % 7 === 0 || d === daysInMonth) {
                    lines.push(row.trimEnd());
                    row = "";
                }
            }
            this._calLabel.set_text(lines.join("\n"));
        }
    },

    _updateCpu: function() {
        let stat = this._readTextFile("/proc/stat");
        let uptimeTxt = this._readTextFile("/proc/uptime");
        let upStr = "";
        if (uptimeTxt) {
            let secs = Math.floor(parseFloat(uptimeTxt.split(" ")[0]) || 0);
            let d = Math.floor(secs / 86400);
            let h = Math.floor((secs % 86400) / 3600);
            let m = Math.floor((secs % 3600) / 60);
            upStr = d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m`;
        }
        if (!stat) return;

        let lines = stat.split("\n").filter(l => l.startsWith("cpu"));
        let curr = {};
        for (let line of lines) {
            let parts = line.trim().split(/\s+/);
            let name = parts[0];
            let nums = parts.slice(1).map(n => parseInt(n, 10) || 0);
            let idle = (nums[3] || 0) + (nums[4] || 0);
            let total = nums.reduce((a, b) => a + b, 0);
            curr[name] = { idle: idle, total: total };
        }

        if (this._prevCpu && curr["cpu"] && this._prevCpu["cpu"]) {
            let dt = curr["cpu"].total - this._prevCpu["cpu"].total;
            let di = curr["cpu"].idle - this._prevCpu["cpu"].idle;
            let pct = dt > 0 ? Math.round(((dt - di) / dt) * 100) : 0;
            this._cpuSummary.set_text(`CPU: ${pct}%  |  Up: ${upStr}`);

            this._cpuCoresBox.destroy_all_children();
            let coreKeys = Object.keys(curr).filter(k => k !== "cpu");
            for (let ck of coreKeys) {
                if (!this._prevCpu[ck]) continue;
                let cdt = curr[ck].total - this._prevCpu[ck].total;
                let cdi = curr[ck].idle - this._prevCpu[ck].idle;
                let cpct = cdt > 0 ? Math.round(((cdt - cdi) / cdt) * 100) : 0;
                let lbl = new St.Label({
                    text: `${ck.toUpperCase()}: ${cpct}%`,
                    style_class: "usb-label-muted"
                });
                this._cpuCoresBox.add_child(lbl);
            }
        }
        this._prevCpu = curr;
    },

    _updateMemory: function() {
        let info = this._readTextFile("/proc/meminfo");
        if (!info) return;
        let map = {};
        for (let line of info.split("\n")) {
            let m = line.match(/^(\w+):\s+(\d+)/);
            if (m) map[m[1]] = parseInt(m[2], 10) * 1024;
        }
        let memTotal = map["MemTotal"] || 1;
        let memAvail = map["MemAvailable"] || 0;
        let memUsed = Math.max(0, memTotal - memAvail);
        let memPct = Math.round((memUsed / memTotal) * 100);
        this._memSummary.set_text(`RAM: ${this._formatBytes(memUsed)} / ${this._formatBytes(memTotal)} (${memPct}%)`);
        this._setBarPercent(this._memBarFill, memPct);

        let swapTotal = map["SwapTotal"] || 0;
        let swapFree = map["SwapFree"] || 0;
        if (swapTotal > 0) {
            let swapUsed = Math.max(0, swapTotal - swapFree);
            let swapPct = Math.round((swapUsed / swapTotal) * 100);
            this._swapSummary.set_text(`Swap: ${this._formatBytes(swapUsed)} / ${this._formatBytes(swapTotal)} (${swapPct}%)`);
            this._setBarPercent(this._swapBarFill, swapPct);
        } else {
            this._swapSummary.set_text("Swap: Disabled");
            this._setBarPercent(this._swapBarFill, 0);
        }
    },

    _updateStorage: function() {
        let mountsTxt = this._readTextFile("/proc/mounts");
        if (!mountsTxt) return;

        let excluded = (this.excluded_mounts || "").split(",").map(s => s.trim()).filter(Boolean);
        let validFs = new Set(["ext4", "ext3", "btrfs", "xfs", "zfs", "ntfs", "ntfs3", "vfat", "exfat", "f2fs"]);
        let seenDevs = new Set();
        let mounts = [];

        for (let line of mountsTxt.split("\n")) {
            let parts = line.split(" ");
            if (parts.length < 3) continue;
            let dev = parts[0];
            let mnt = parts[1].replace(/\\040/g, " ");
            let fstype = parts[2];
            if (!dev.startsWith("/dev/") || !validFs.has(fstype)) continue;
            if (mnt.startsWith("/snap") || mnt.startsWith("/boot/efi")) continue;
            if (excluded.includes(mnt) || seenDevs.has(dev)) continue;
            seenDevs.add(dev);
            mounts.push({ dev: dev, mnt: mnt });
        }

        this._storageList.destroy_all_children();
        for (let item of mounts) {
            try {
                let file = Gio.File.new_for_path(item.mnt);
                let info = file.query_filesystem_info("filesystem::size,filesystem::free", null);
                let total = info.get_attribute_uint64("filesystem::size");
                let free = info.get_attribute_uint64("filesystem::free");
                if (total <= 0) continue;
                let used = Math.max(0, total - free);
                let pct = Math.round((used / total) * 100);

                let rowBox = new St.BoxLayout({ vertical: true, style_class: "usb-row" });
                let lbl = new St.Label({
                    text: `${item.mnt}: ${this._formatBytes(used)} / ${this._formatBytes(total)} (${pct}%)`,
                    style_class: "usb-value"
                });
                rowBox.add_child(lbl);
                let bar = this._createProgressBar(rowBox);
                this._setBarPercent(bar, pct);

                if (this.show_disk_graphs) {
                    if (!this._diskHistory[item.mnt]) this._diskHistory[item.mnt] = [];
                    this._diskHistory[item.mnt].push(pct);
                    if (this._diskHistory[item.mnt].length > 30) this._diskHistory[item.mnt].shift();
                    let hist = this._diskHistory[item.mnt].slice();
                    let area = new St.DrawingArea({
                        width: Math.max(60, (this.sidebar_width || 320) - 32),
                        height: 28,
                        style_class: "usb-graph-area"
                    });
                    area.connect("repaint", (widget) => {
                        let cr = widget.get_context();
                        let [w, h] = widget.get_surface_size();
                        cr.setSourceRGBA(1, 1, 1, 0.06);
                        cr.rectangle(0, 0, w, h);
                        cr.fill();
                        if (hist.length > 1) {
                            cr.setSourceRGBA(0.34, 0.71, 0.76, 0.9);
                            cr.setLineWidth(1.5);
                            for (let i = 0; i < hist.length; i++) {
                                let x = (i / 29.0) * w;
                                let y = h - (hist[i] / 100.0) * (h - 4) - 2;
                                if (i === 0) cr.moveTo(x, y);
                                else cr.lineTo(x, y);
                            }
                            cr.stroke();
                        }
                        cr.$dispose();
                    });
                    rowBox.add_child(area);
                }

                this._storageList.add_child(rowBox);
            } catch (e) {}
        }
    },

    _updateSensors: function() {
        let excluded = (this.excluded_sensors || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
        let useF = (this.temp_unit === "F");
        let readings = [];

        try {
            let hwmonDir = Gio.File.new_for_path("/sys/class/hwmon");
            let enumerator = hwmonDir.enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null);
            let info;
            while ((info = enumerator.next_file(null)) !== null) {
                let dirPath = "/sys/class/hwmon/" + info.get_name();
                let chipName = (this._readTextFile(dirPath + "/name") || info.get_name()).trim();
                for (let idx = 1; idx <= 12; idx++) {
                    let inputTxt = this._readTextFile(`${dirPath}/temp${idx}_input`);
                    if (!inputTxt) continue;
                    let milliC = parseInt(inputTxt.trim(), 10);
                    if (isNaN(milliC) || milliC <= 0) continue;
                    let lblTxt = this._readTextFile(`${dirPath}/temp${idx}_label`);
                    let label = lblTxt ? `${chipName} (${lblTxt.trim()})` : `${chipName} #${idx}`;
                    if (excluded.some(ex => label.toLowerCase().includes(ex))) continue;
                    let valC = milliC / 1000.0;
                    let disp = useF ? `${((valC * 9 / 5) + 32).toFixed(1)}°F` : `${valC.toFixed(1)}°C`;
                    readings.push(`${label}: ${disp}`);
                }
            }
        } catch (e) {}

        this._sensorsList.destroy_all_children();
        if (readings.length === 0) {
            this._sensorsList.add_child(new St.Label({ text: _("No thermal sensors detected"), style_class: "usb-label-muted" }));
        } else {
            for (let r of readings.slice(0, 10)) {
                this._sensorsList.add_child(new St.Label({ text: r, style_class: "usb-row" }));
            }
        }
    },

    _updateNetwork: function() {
        let netTxt = this._readTextFile("/proc/net/dev");
        if (!netTxt) return;
        let targetIface = (this.net_interface || "auto").trim();
        let rxTotal = 0, txTotal = 0;

        for (let line of netTxt.split("\n")) {
            if (!line.includes(":")) continue;
            let [ifaceRaw, rest] = line.split(":");
            let iface = ifaceRaw.trim();
            if (iface === "lo") continue;
            if (targetIface !== "auto" && targetIface !== "" && iface !== targetIface) continue;
            let cols = rest.trim().split(/\s+/).map(n => parseInt(n, 10) || 0);
            rxTotal += cols[0] || 0;
            txTotal += cols[8] || 0;
        }

        let nowSec = GLib.get_monotonic_time() / 1000000.0;
        if (this._prevNet) {
            let dt = Math.max(0.1, nowSec - this._prevNet.time);
            let rxRate = Math.max(0, (rxTotal - this._prevNet.rx) / dt);
            let txRate = Math.max(0, (txTotal - this._prevNet.tx) / dt);
            this._netSummary.set_text(`Down: ${this._formatBytes(rxRate)}/s  |  Up: ${this._formatBytes(txRate)}/s`);
        }
        this._prevNet = { rx: rxTotal, tx: txTotal, time: nowSec };
        this._netTotals.set_text(`Session Total — RX: ${this._formatBytes(rxTotal)}  |  TX: ${this._formatBytes(txTotal)}`);
    },

    _httpGetJson: function(url, callback) {
        let msg = Soup.Message.new("GET", url);
        if (!msg) {
            callback(null);
            return;
        }
        if (this._httpSession.send_and_read_async) {
            this._httpSession.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (session, res) => {
                try {
                    let bytes = session.send_and_read_finish(res);
                    let txt = ByteArray.toString(bytes.get_data());
                    callback(JSON.parse(txt));
                } catch (e) {
                    callback(null);
                }
            });
        } else {
            this._httpSession.queue_message(msg, (session, message) => {
                try {
                    callback(JSON.parse(message.response_body.data));
                } catch (e) {
                    callback(null);
                }
            });
        }
    },

    _refreshWeather: function() {
        if (!this.show_weather) return;
        let manual = (this.manual_location || "").trim();
        if (!this.auto_location && manual.length > 0) {
            let coordMatch = manual.match(/^(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)$/);
            if (coordMatch) {
                this._fetchForecast(parseFloat(coordMatch[1]), parseFloat(coordMatch[2]), manual);
            } else {
                let geoUrl = "https://geocoding-api.open-meteo.com/v1/search?count=1&format=json&name=" + encodeURIComponent(manual);
                this._httpGetJson(geoUrl, (data) => {
                    if (data && data.results && data.results.length > 0) {
                        let r = data.results[0];
                        this._fetchForecast(r.latitude, r.longitude, r.name);
                    } else {
                        this._weatherSummary.set_text(_("Location not found"));
                    }
                });
            }
        } else {
            this._httpGetJson("https://ipapi.co/json/", (geo) => {
                if (geo && geo.latitude && geo.longitude) {
                    this._fetchForecast(geo.latitude, geo.longitude, geo.city || "Local");
                } else {
                    this._weatherSummary.set_text(_("Unable to detect location"));
                }
            });
        }
    },

    _fetchForecast: function(lat, lon, placeName) {
        let unitParam = (this.weather_unit === "C") ? "celsius" : "fahrenheit";
        let unitSym = (this.weather_unit === "C") ? "°C" : "°F";
        let url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&daily=temperature_2m_max,temperature_2m_min&temperature_unit=${unitParam}&timezone=auto&forecast_days=5`;
        this._httpGetJson(url, (data) => {
            if (!data || !data.current_weather) {
                this._weatherSummary.set_text(_("Weather unavailable"));
                return;
            }
            let curTemp = Math.round(data.current_weather.temperature);
            this._weatherSummary.set_text(`${placeName}: ${curTemp}${unitSym}`);
            this._weatherForecast.destroy_all_children();
            if (data.daily && data.daily.time) {
                for (let i = 0; i < Math.min(5, data.daily.time.length); i++) {
                    let day = data.daily.time[i].slice(5);
                    let hi = Math.round(data.daily.temperature_2m_max[i]);
                    let lo = Math.round(data.daily.temperature_2m_min[i]);
                    this._weatherForecast.add_child(new St.Label({
                        text: `${day}: ${lo}${unitSym} / ${hi}${unitSym}`,
                        style_class: "usb-label-muted"
                    }));
                }
            }
        });
    },

    on_desklet_removed: function() {
        if (this._timeoutId > 0) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }
        if (this._weatherTimeoutId > 0) {
            GLib.source_remove(this._weatherTimeoutId);
            this._weatherTimeoutId = 0;
        }
    }
};

function main(metadata, deskletId) {
    return new UnifiedSidebarDesklet(metadata, deskletId);
}
