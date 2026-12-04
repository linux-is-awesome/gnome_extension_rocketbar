import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import Gio from 'gi://St';
import { DesktopAppInfo } from 'gi://Gio';

declare global {
    var global: Shell.Global
    var imports: {
        _gi: {
            gobject_prototype_symbol: symbol
            hook_up_vfunc_symbol: symbol
        }
    }
}

declare module 'gi://GObject' {

    interface Object {

        constructor: Function & { $gtype: GType }

        connectObject(...args): void

        disconnectObject(target): void

    }

}

declare module 'gi://Clutter' {

    interface Actor {

        _delegate: any;

        set(props: object): void

        ease(props: object): void

    }

}

declare module 'gi://St' {

    interface Adjustment {

        ease(value: any, props: object): void
    }

    interface ThemeNode {

        adjust_preferred_height(min_height_p: number | null, natural_height_p: number): [number, number]

        adjust_preferred_width(min_width_p: number | null, natural_width_p: number): [number, number]
    }

}

declare module 'resource:///org/gnome/shell/misc/signals.js' {

    interface EventEmitter {

        emit(event: string, ...args): void

        connect(event: string, callback: function): number

        disconnect(event: string): void

    }

}

declare module 'resource:///org/gnome/shell/ui/dnd.js' {

    interface _Draggable {

        /**
         * Introduced in GNOME 49
         */
        startGesture?: St.DndStartGesture

        /**
         * @deprecated since GNOME 49
         */
        fakeRelease(): void

        connectObject(...args): void

        disconnectObject(target): void

        /**
         * @deprecated since GNOME 49
         */
        _onButtonPress(actor: Clutter.Actor, event: Clutter.Event): void

        /**
         * @deprecated since GNOME 49
         */
        _onTouchEvent(actor: Clutter.Actor, event: Clutter.Event): void

    }

    function makeDraggable(actor: Clutter.Actor, params?: Object): _Draggable

}

declare module 'resource:///org/gnome/shell/ui/popupMenu.js' {

    /**
     * `open()` / `close()` transition arg.
     * GNOME ≤50: `BoxPointer.PopupAnimation` bitflags (`number`), or `boolean` animate on/off.
     * GNOME 51+: `{animate?, fadeOnly?, triggerEvent?}` object only.
     */
    type PopupMenuTransitionParams = {
        animate?: boolean
        fadeOnly?: boolean
        triggerEvent?: Clutter.Event
    } | boolean | number

    interface PopupMenuBase {

        // Shell subclasses that redeclare open/close in .js need the same wider
        // signatures on their own interface merge — this base alone is not enough.

        /**
         * GNOME ≤50: `BoxPointer.PopupAnimation` / `boolean`; GNOME 51+: `{animate?, fadeOnly?, triggerEvent?}`.
         */
        open(params?: PopupMenuTransitionParams): boolean | void

        /**
         * GNOME ≤50: `BoxPointer.PopupAnimation` / `boolean`; GNOME 51+: `{animate?, fadeOnly?, triggerEvent?}`.
         */
        close(params?: PopupMenuTransitionParams): boolean | void

    }

    interface PopupMenu {

        // open/close duplicated: Shell redeclares them on PopupMenu (not only PopupMenuBase).

        /** Introduced in GNOME 51 */
        _keyController?: {
            get_key(): [boolean, number]
            get_state(): [boolean, boolean, boolean]
        }

        /**
         * GNOME ≤50: `(actor, event)` from `key-press-event`; GNOME 51: no args, use `_keyController`.
         */
        _onKeyPress(actor?: Clutter.Actor, event?: Clutter.Event): boolean

        /**
         * GNOME ≤50: `BoxPointer.PopupAnimation` / `boolean`; GNOME 51+: `{animate?, fadeOnly?, triggerEvent?}`.
         */
        open(params?: PopupMenuTransitionParams): boolean | void

        /**
         * GNOME ≤50: `BoxPointer.PopupAnimation` / `boolean`; GNOME 51+: `{animate?, fadeOnly?, triggerEvent?}`.
         */
        close(params?: PopupMenuTransitionParams): boolean | void

    }

    interface PopupDummyMenu {

        // Own open/close: Shell PopupDummyMenu extends EventEmitter, not PopupMenuBase.

        /**
         * GNOME ≤50: `BoxPointer.PopupAnimation` / `boolean`; GNOME 51+: `{animate?, fadeOnly?, triggerEvent?}`.
         */
        open(params?: PopupMenuTransitionParams): void

        /**
         * GNOME ≤50: `BoxPointer.PopupAnimation` / `boolean`; GNOME 51+: `{animate?, fadeOnly?, triggerEvent?}`.
         */
        close(params?: PopupMenuTransitionParams): void

    }

}

declare module 'resource:///org/gnome/shell/ui/appMenu.js' {

    import type { PopupMenuTransitionParams } from 'resource:///org/gnome/shell/ui/popupMenu.js';

    interface AppMenu {

        // open/close duplicated: Menu.super resolves through AppMenu's redeclaration chain.

        /**
         * GNOME ≤50: `BoxPointer.PopupAnimation` / `boolean`; GNOME 51+: `{animate?, fadeOnly?, triggerEvent?}`.
         */
        open(params?: PopupMenuTransitionParams): boolean | void

        /**
         * GNOME ≤50: `BoxPointer.PopupAnimation` / `boolean`; GNOME 51+: `{animate?, fadeOnly?, triggerEvent?}`.
         */
        close(params?: PopupMenuTransitionParams): boolean | void

    }

}

declare module 'resource:///org/gnome/shell/ui/appFavorites.js' {

    interface AppFavorites {

        _parentalControlsManager

        getFavoriteMap(): {[appId: string]: Shell.App}

        addFavoriteAtPos(appId: string, pos: number): void

        moveFavoriteToPos(appId: string, pos: number): void

        removeFavorite(appId: string): void

    }

}

declare module 'resource:///org/gnome/shell/misc/parentalControlsManager.js' {

    interface ParentalControlsManager {

        shouldShowApp(appInfo: Gio.DesktopAppInfo): boolean

    }

}
