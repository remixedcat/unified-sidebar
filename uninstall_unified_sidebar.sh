#!/usr/bin/env bash
# ==============================================================================
# Unified System Sidebar Cinnamon Desklet Uninstaller
# UUID: unified-sidebar@remixedcat
# ==============================================================================

set -euo pipefail

UUID="unified-sidebar@remixedcat"
DESKLET_DIR="$HOME/.local/share/cinnamon/desklets/$UUID"
CONFIG_DIR="$HOME/.config/cinnamon/spices/$UUID"
OLD_CONFIG_DIR="$HOME/.cinnamon/configs/$UUID"

echo "============================================================"
echo " Uninstalling Unified System Sidebar Desklet ($UUID)"
echo "============================================================"

# 1. Remove desklet UUID from Cinnamon's enabled-desklets gsettings list
if command -v gsettings >/dev/null 2>&1; then
    CURRENT_DESKLETS=$(gsettings get org.cinnamon enabled-desklets 2>/dev/null || echo "@as []")
    if [[ "$CURRENT_DESKLETS" == *"$UUID"* ]]; then
        echo "[1/3] Removing $UUID from enabled Cinnamon desklets..."
        UPDATED_DESKLETS=$(python3 -c '
import ast, sys
uuid = sys.argv[1]
raw = sys.argv[2].strip()
if raw.startswith("@as "):
    raw = raw[4:].strip()
try:
    items = ast.literal_eval(raw)
except Exception:
    items = []
filtered = [item for item in items if uuid not in str(item)]
print(repr(filtered) if filtered else "@as []")
' "$UUID" "$CURRENT_DESKLETS")
        gsettings set org.cinnamon enabled-desklets "$UPDATED_DESKLETS" >/dev/null 2>&1 || true
    else
        echo "[1/3] Desklet is not currently active in enabled-desklets."
    fi
else
    echo "[1/3] gsettings not found; skipping active desklet list cleanup."
fi

# 2. Remove desklet installation directory and cached settings
echo "[2/3] Removing desklet files and saved configuration..."
REMOVED_ANY=false

if [ -d "$DESKLET_DIR" ]; then
    rm -rf "$DESKLET_DIR"
    echo "      Removed: $DESKLET_DIR"
    REMOVED_ANY=true
fi

if [ -d "$CONFIG_DIR" ]; then
    rm -rf "$CONFIG_DIR"
    echo "      Removed: $CONFIG_DIR"
    REMOVED_ANY=true
fi

if [ -d "$OLD_CONFIG_DIR" ]; then
    rm -rf "$OLD_CONFIG_DIR"
    echo "      Removed: $OLD_CONFIG_DIR"
    REMOVED_ANY=true
fi

if [ "$REMOVED_ANY" = false ]; then
    echo "      No installed files or config directories found."
fi

# 3. Reload Cinnamon desklet registry if running
echo "[3/3] Refreshing Cinnamon desktop..."
if command -v dbus-send >/dev/null 2>&1; then
    dbus-send --session --dest=org.Cinnamon --type=method_call \
        /org/Cinnamon org.Cinnamon.ReloadXlet \
        string:"$UUID" string:"DESKLET" >/dev/null 2>&1 || true
fi

echo "============================================================"
echo " Uninstallation complete!"
echo "============================================================"
