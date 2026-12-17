import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const DBUS_IFACE = `
<node>
  <interface name="org.gnome.Shell.Extensions.InstantSnip">
    <method name="StartOcr"/>
  </interface>
</node>`;

export default class InstantSnipExtension extends Extension {
    enable() {
        this._idleId = 0;
        this._ocrMode = false;
        this._signals = [];

        const ui = Main.screenshotUI;
        if (!ui?._areaSelector)
            return;

        const selector = ui._areaSelector;
        const handles = [
            selector._topLeftHandle,
            selector._topRightHandle,
            selector._bottomLeftHandle,
            selector._bottomRightHandle,
        ].filter(Boolean);

        const setHandlesVisible = visible => {
            for (const h of handles)
                h.visible = visible;
        };

        // 1. Fresh selection on open: clear previous box so dragging anywhere starts a new snip
        this._connect(ui, 'notify::visible', () => {
            if (!ui.visible)
                return;
            if (ui._selectionButton?.checked && !ui._castButton?.checked) {
                selector._startX = 0;
                selector._startY = 0;
                selector._lastX = 0;
                selector._lastY = 0;
                selector._updateSelectionRect?.();
                setHandlesVisible(false);
            }
        });

        this._connect(selector, 'drag-started', () => {
            setHandlesVisible(true);
        });

        // 2. Instant capture on mouse release (no Enter/Space needed)
        this._connect(selector, 'drag-ended', () => {
            if (!ui.visible || !ui._selectionButton?.checked || ui._castButton?.checked)
                return;

            const [, , w, h] = selector.getGeometry();
            if (w <= 4 || h <= 4)
                return;

            if (this._idleId) {
                GLib.Source.remove(this._idleId);
                this._idleId = 0;
            }

            this._idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._idleId = 0;
                if (ui.visible && ui._selectionButton?.checked && !ui._castButton?.checked) {
                    if (this._ocrMode)
                        this._ocrPendingCapture = true;
                    ui._activate();
                }
                return GLib.SOURCE_REMOVE;
            });
        });

        // Reset OCR mode if user cancels with Esc
        this._connect(ui, 'closed', () => {
            if (!this._ocrPendingCapture)
                this._ocrMode = false;
        });

        // 3. Handle completed screenshot: either run OCR or add "Edit in Gradia" button
        this._connect(ui, 'screenshot-taken', (_ui, file) => {
            const path = file?.get_path?.();
            if (!path)
                return;

            if (this._ocrMode) {
                this._ocrMode = false;
                this._ocrPendingCapture = false;
                this._runOcr(file, path);
                return;
            }

            this._attachGradiaAction(path);
        });

        // Export D-Bus method so Super+Shift+T can trigger native OCR snip
        this._dbus = Gio.DBusExportedObject.wrapJSObject(DBUS_IFACE, this);
        this._dbus.export(Gio.DBus.session, '/org/gnome/Shell/Extensions/InstantSnip');
    }

    StartOcr() {
        const ui = Main.screenshotUI;
        if (!ui)
            return;
        this._ocrMode = true;
        this._ocrPendingCapture = false;
        ui.open(0).catch(logError);
    }

    _attachGradiaAction(path) {
        try {
            const sources = Main.messageTray.getSources();
            for (let i = sources.length - 1; i >= 0; i--) {
                const notifications = sources[i].notifications;
                if (!notifications?.length)
                    continue;
                const latest = notifications[notifications.length - 1];
                if (latest?.title === 'Screenshot Captured') {
                    latest.addAction('Edit in Gradia', () => {
                        try {
                            Gio.Subprocess.new(['gradia', path], Gio.SubprocessFlags.NONE);
                        } catch (e) {
                            logError(e, 'InstantSnip: failed to launch Gradia');
                        }
                    });
                    return;
                }
            }
        } catch (e) {
            logError(e, 'InstantSnip: failed to attach Gradia action');
        }
    }

    _runOcr(file, path) {
        try {
            const proc = Gio.Subprocess.new(
                ['tesseract', path, 'stdout', '-l', 'eng', '--psm', '6'],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE
            );
            proc.communicate_utf8_async(null, null, (_p, res) => {
                try {
                    const [, stdout] = proc.communicate_utf8_finish(res);
                    const text = (stdout ?? '').trim();
                    if (text.length > 0) {
                        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
                        const preview = text.length > 140 ? `${text.slice(0, 140)}…` : text;
                        this._notify('Text Copied to Clipboard', preview);
                    } else {
                        this._notify('OCR', 'No text detected in selected area');
                    }
                } catch (e) {
                    logError(e, 'InstantSnip: OCR failed');
                    this._notify('OCR Failed', e.message);
                } finally {
                    // Remove the temporary OCR capture so it doesn't clutter ~/Pictures/Screenshots
                    try {
                        file.delete(null);
                    } catch (_) {
                        // ignore
                    }
                }
            });
        } catch (e) {
            logError(e, 'InstantSnip: failed to spawn tesseract');
        }
    }

    _notify(title, body) {
        const source = new MessageTray.Source({
            title: 'Instant Snip',
            iconName: 'edit-copy-symbolic',
        });
        Main.messageTray.add(source);
        const notification = new MessageTray.Notification({
            source,
            title,
            body,
            isTransient: true,
        });
        source.addNotification(notification);
    }

    _connect(obj, signal, callback) {
        const id = obj.connect(signal, callback);
        this._signals.push([obj, id]);
    }

    disable() {
        if (this._idleId) {
            GLib.Source.remove(this._idleId);
            this._idleId = 0;
        }
        if (this._dbus) {
            this._dbus.unexport();
            this._dbus = null;
        }
        for (const [obj, id] of this._signals) {
            try {
                obj.disconnect(id);
            } catch (_) {
                // ignore
            }
        }
        this._signals = [];
        this._ocrMode = false;
        this._ocrPendingCapture = false;
    }
}
