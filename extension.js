import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {ShellController} from './src/shell/shellController.js';

export default class GnomeIsleExtension extends Extension {
    enable() {
        this._shellController = new ShellController(this);
        this._shellController.enable();
    }

    disable() {
        this._shellController?.disable();
        this._shellController = null;
    }
}
