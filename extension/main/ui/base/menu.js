/**
 * @typedef {import('resource:///org/gnome/shell/ui/popupMenu.js').PopupMenu} PopupMenu
 * @typedef {import('resource:///org/gnome/shell/ui/popupMenu.js').PopupSubMenu} PopupSubMenu
 * @typedef {import('resource:///org/gnome/shell/ui/popupMenu.js').PopupMenuItem} PopupMenuItem
 * @typedef {import('resource:///org/gnome/shell/ui/popupMenu.js').PopupSeparatorMenuItem} PopupSeparatorMenuItem
 */

import Clutter from 'gi://Clutter';
import St from 'gi://St';
import { Slider } from 'resource:///org/gnome/shell/ui/slider.js';
import { Ornament,
         PopupSubMenuMenuItem,
         PopupBaseMenuItem,
         PopupMenuItem } from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { Icon } from './icon.js';
import { AnimationType } from './animation.js';
import { Event, PseudoClass } from '../../../shared/enums/general.js';

const MENU_STYLE_CLASS = 'rocketbar__popup-menu';
const MENU_TITLE_STYLE_CLASS = 'rocketbar__popup-menu_title';
const SECTION_TITLE_STYLE_CLASS = 'rocketbar__popup-menu_section_title';
const MENU_ITEM_BUTTON_PARENT_STYLE_CLASS = 'rocketbar__popup-menu_menu-item-button_parent';
const MENU_ITEM_BUTTON_STYLE_CLASS = 'icon-button flat';
const MENU_ITEM_ICON_STYLE_CLASS = 'popup-menu-icon';
const BASE_APP_MENU_STYLE_CLASS = 'app-menu';
const KEY_CONTROLLER_CLASS_NAME = 'Clutter_KeyController';

/** @type {{[prop: string]: *}} */
const MenuTitleProps = {
    style_class: MENU_TITLE_STYLE_CLASS,
    reactive: false,
    can_focus: false
};

/** @type {{[prop: string]: *}} */
const MenuItemIconProps = {
    style_class: MENU_ITEM_ICON_STYLE_CLASS
};

/** @type {{[prop: string]: *}} */
const SliderMenuItemProps = {
    activate: false
};

/** @type {{[prop: string]: *}} */
const SliderValueProps = {
    visible: false,
    y_expand: true,
    y_align: Clutter.ActorAlign.CENTER
};

/** @type {{[prop: string]: *}} */
const MenuItemButtonProps = {
    style_class: MENU_ITEM_BUTTON_STYLE_CLASS,
    y_align: Clutter.ActorAlign.CENTER,
    opacity: AnimationType.OpacityMin,
    width: 1
};

/**
 * @param {PopupMenu} source
 */
export const Menu = source => {
    const actor = source.actor;
    actor.remove_style_class_name(BASE_APP_MENU_STYLE_CLASS);
    actor.add_style_class_name(MENU_STYLE_CLASS);
};

/**
 * @param {PopupSeparatorMenuItem} source
 * @returns {PopupSeparatorMenuItem}
 */
export const SectionTitle = source => {
    const { label } = source;
    if (!label || !label.text) return source;
    source.set_child_above_sibling(label, null);
    source.set_orientation(Clutter.Orientation.VERTICAL);
    source.add_style_class_name(SECTION_TITLE_STYLE_CLASS);
    label.text = label.text.toUpperCase();
    return source;
};

export class MenuTitle {

    /** @type {PopupMenuItem?} */
    #actor = null;

    /** @param {boolean} value */
    set isActive(value) {
        if (!this.#actor) return;
        if (value) this.#actor.remove_style_pseudo_class(PseudoClass.Insensitive);
        else this.#actor.add_style_pseudo_class(PseudoClass.Insensitive);
    }

    /**
     * @param {string} title
     * @param {PopupMenu} parent
     */
    constructor(title, parent) {
        /** @type {*} */
        const props = [title, MenuTitleProps];
        this.#actor = new PopupMenuItem(...props);
        this.#actor.connect(Event.Destroy, () => this.#destroy());
        parent.addMenuItem(this.#actor, 0);
    }

    #destroy() {
        this.#actor = null;
    }

}

export class SliderMenuItem {

    /** @type {PopupBaseMenuItem?} */
    #actor = null;

    /** @type {Slider?} */
    #slider = null;

    /** @type {Icon?} */
    #icon = null;

    /** @type {St.Label?} */
    #value = null;

    /**
     * Note: Added in GNOME 51.
     *
     * @type {Clutter.Action?}
     */
    #keyController = null;

    /** @type {PopupBaseMenuItem} */
    get actor() {
        if (!this.#actor) throw new Error(`${this.constructor.name} is invalid.`);
        return this.#actor;
    }

    /** @type {Slider} */
    get slider() {
        if (!this.#slider) throw new Error(`${this.constructor.name} is invalid.`);
        return this.#slider;
    }

    /** @param {string?} value */
    set icon(value) {
        if (!this.#icon) return;
        this.#icon.iconPath = value || null;
    }

    /** @param {number?} value */
    set value(value) {
        if (!this.#value) return;
        const text = typeof value === 'number' ? Math.round(value).toString() : null;
        this.#value.set_text(text);
        this.#value.visible = !!text;
    }

    /** @param {boolean} value */
    set isVisible(value) {
        if (!this.#actor) return;
        this.#actor.visible = value;
    }

    /**
     * @param {(menuItem: SliderMenuItem, isClick: boolean) => void} callback
     * @param {string?} [icon]
     * @param {number?} [value]
     */
    constructor(callback, icon, value) {
        this.#actor = new PopupBaseMenuItem(SliderMenuItemProps);
        /** @type {*} */
        const defaultValue = 0;
        this.#slider = new Slider(defaultValue);
        this.#keyController = this.#slider.get_actions().find(
            action => action.constructor.name === KEY_CONTROLLER_CLASS_NAME) ?? null;
        this.#value = new St.Label(SliderValueProps);
        this.#icon = new Icon(icon);
        this.#icon.setProps(MenuItemIconProps);
        const iconButton = new St.Button();
        iconButton.set_child(this.#icon.actor);
        this.#actor.add_child(iconButton);
        this.#actor.add_child(this.#slider);
        this.#actor.add_child(this.#value);
        this.#actor.setOrnament(Ornament.HIDDEN);
        this.#actor.connect(Event.Destroy, () => this.#destroy());
        this.#actor.connect(Event.KeyPress, (_, event) =>
            this.#keyController?.vfunc_handle_event(event) ??
            this.#slider?.emit(Event.KeyPress, event));
        this.value = value ?? null;
        if (typeof callback !== 'function') return;
        this.#slider.connect(Event.ValueChanged, () => callback(this, false));
        iconButton.connect(Event.Clicked, () => callback(this, true));
    }

    #destroy() {
        this.#actor = null;
        this.#slider = null;
        this.#icon = null;
        this.#value = null;
        this.#keyController = null;
    }

}

export class MenuItemButton {

    /** @type {St.Button?} */
    #actor = null;

    /** @type {St.Button} */
    get actor() {
        if (!this.#actor) throw new Error(`${this.constructor.name} is invalid.`);
        return this.#actor;
    }

    /**
     * @param {string} icon
     * @param {string?} [label]
     */
    constructor(icon, label = null) {
        const icon_name = icon;
        const accessible_name = label;
        this.#actor = new St.Button({ ...MenuItemButtonProps, icon_name, accessible_name });
        this.#actor.connect(Event.Destroy, () => this.#destroy());
    }

    /**
     * @param {PopupMenuItem} parent
     */
    setParent(parent) {
        if (!this.#actor || this.#actor.get_parent()) return;
        parent.label?.set_x_expand(true);
        parent.add_style_class_name(MENU_ITEM_BUTTON_PARENT_STYLE_CLASS);
        parent.add_child(this.#actor);
        parent.connect(Event.Hover, () => parent.hover ?
            this.#actor?.set({ ...AnimationType.OpacityMax, width: -1 }) :
            this.#actor?.set(MenuItemButtonProps));
    }

    #destroy() {
        this.#actor = null;
    }

}

export class CollapsibleGroup {

    /** @type {PopupSubMenuMenuItem?} */
    #actor = null;

    /** @type {PopupSubMenuMenuItem} */
    get actor() {
        if (!this.#actor) throw new Error(`${this.constructor.name} is invalid.`);
        return this.#actor;
    }

    /** @type {PopupSubMenu} */
    get menu() {
        const menu = this.#actor?.menu;
        if (!menu) throw new Error(`${this.constructor.name} is invalid.`);
        return menu;
    }

    /** @type {boolean} */
    get isOpen() {
        return this.#actor?.menu?.isOpen ?? false;
    }

    /** @param {string} value */
    set title(value) {
        if (!this.#actor?.label) return;
        this.#actor.label.text = value;
    }

    /**
     * @param {string?} [title]
     */
    constructor(title) {
        /** @type {*} */
        const params = title;
        this.#actor = new PopupSubMenuMenuItem(params);
        this.#actor.connect(Event.Destroy, () => this.#destroy());
        const menuActor = this.#actor.menu?.actor;
        if (!menuActor) return;
        menuActor.connect(Event.HeightChanged, () => void (!!this.#actor &&
            menuActor.set_height(Math.round(menuActor.height))));
    }

    /**
     * @param {PopupBaseMenuItem|SliderMenuItem} menuItem
     */
    addMenuItem(menuItem) {
        if (!this.#actor) return;
        const actor = menuItem?.actor;
        const menu = this.#actor.menu;
        if (!actor || !menu) return;
        const parentMenu = actor._parent;
        if (parentMenu === menu) return;
        const parent = actor.get_parent();
        if (parent) parent.remove_child(actor);
        if (parentMenu) {
            parentMenu.disconnectObject(actor);
            actor.disconnectObject(parentMenu);
        }
        menu.addMenuItem(actor);
    }

    updateGroupVisibility() {
        if (!this.#actor) return;
        const menu = this.#actor?.menu;
        if (!menu) return;
        const isVisible = !!menu.box?.get_children().some(menuItem => menuItem.visible);
        if (!isVisible) menu.close();
        this.#actor.visible = isVisible;
    }

    #destroy() {
        this.#actor = null;
    }

}
