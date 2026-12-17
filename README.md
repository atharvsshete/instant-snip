# Instant Snip

A GNOME Shell extension for **GNOME 49–51** that streamlines GNOME's built-in screenshot UI into a fast drag-to-capture snipping tool, with built-in OCR and [Gradia](https://github.com/AlexanderVanhee/Gradia) editor integration.

## Features

- **Instant capture on release:** Drag a selection in GNOME's screenshot UI and release the mouse button to capture immediately — no need to press Enter or Space.
- **Fresh selection every time:** Clears the previous selection box when opening the screenshot UI so dragging anywhere starts a clean new snip.
- **Native OCR snip via D-Bus:** Exposes `org.gnome.Shell.Extensions.InstantSnip.StartOcr` on `/org/gnome/Shell/Extensions/InstantSnip` to open the screenshot UI, run `tesseract` on the selected region, copy the extracted text to the clipboard, and automatically delete the temporary image.
- **Edit in Gradia:** Adds an **Edit in Gradia** action button directly to GNOME's "Screenshot Captured" notification.

## Requirements

- GNOME Shell **49, 50, or 51**
- Optional: `tesseract` (with English language data) for OCR snips
- Optional: `gradia` for the **Edit in Gradia** notification action

## Installation

### From source

```bash
git clone https://github.com/atharvsshete/instant-snip.git
cd instant-snip
./install.sh
```

Log out and log back in on Wayland if GNOME Shell hasn't discovered the extension yet.

### Building a distributable `.zip` bundle

```bash
gnome-extensions pack --force --extra-source=LICENSE
```

## Triggering OCR Snip

Bind a custom GNOME keyboard shortcut (for example **Super+Shift+T**) to:

```bash
gdbus call --session \
  --dest org.gnome.Shell \
  --object-path /org/gnome/Shell/Extensions/InstantSnip \
  --method org.gnome.Shell.Extensions.InstantSnip.StartOcr
```

## Uninstall

```bash
gnome-extensions disable instant-snip@local
rm -rf "${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/instant-snip@local"
```

## License

Licensed under the [GNU General Public License v3.0 or later](LICENSE).
