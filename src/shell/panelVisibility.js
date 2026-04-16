import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class PanelVisibilityController {
    constructor() {
        this._panel = Main.panel;
        this._state = null;
    }

    hide() {
        if (this._state)
            return;

        this._state = {
            visible: this._panel.visible,
            reactive: this._panel.reactive,
            opacity: this._panel.opacity,
        };

        this._panel.visible = false;
        this._panel.reactive = false;
        this._panel.opacity = 0;
    }

    restore() {
        if (!this._state)
            return;

        this._panel.visible = this._state.visible;
        this._panel.reactive = this._state.reactive;
        this._panel.opacity = this._state.opacity;
        this._state = null;
    }
}
