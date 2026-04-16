import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class GnomeIslePreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage({
            title: 'Appearance',
            icon_name: 'preferences-desktop-theme-symbolic',
        });
        const group = new Adw.PreferencesGroup({
            title: 'Appearance',
            description: 'Configure the backdrop and bubble appearance separately.',
        });

        const backdropOpacityRow = new Adw.SpinRow({
            title: 'Background opacity',
            subtitle: 'Top backdrop only, range: 0 to 100',
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 100,
                step_increment: 1,
                page_increment: 5,
                value: settings.get_int('background-opacity'),
            }),
        });
        settings.bind('background-opacity', backdropOpacityRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        const bubbleOpacityRow = new Adw.SpinRow({
            title: 'Bubble opacity',
            subtitle: 'Island bubbles only, range: 0 to 100',
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 100,
                step_increment: 1,
                page_increment: 5,
                value: settings.get_int('bubble-opacity'),
            }),
        });
        settings.bind('bubble-opacity', bubbleOpacityRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        const colorRow = new Adw.ComboRow({
            title: 'Theme color',
            subtitle: 'Temporary black and white themes',
            model: Gtk.StringList.new(['Black', 'White']),
            selected: settings.get_string('color-scheme') === 'white' ? 1 : 0,
        });
        colorRow.connect('notify::selected', row => {
            settings.set_string('color-scheme', row.selected === 1 ? 'white' : 'black');
        });
        settings.connect('changed::color-scheme', () => {
            colorRow.selected = settings.get_string('color-scheme') === 'white' ? 1 : 0;
        });

        group.add(backdropOpacityRow);
        group.add(bubbleOpacityRow);
        group.add(colorRow);
        page.add(group);
        window.add(page);
    }
}
