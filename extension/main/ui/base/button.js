/**
 * @typedef {import('gi://Mtk').Rectangle} Mtk.Rectangle
 * @typedef {import('resource:///org/gnome/shell/ui/popupMenu.js').PopupMenuTransitionParams} PopupMenuTransitionParams
 */

import Clutter from 'gi://Clutter';
import St from 'gi://St';
import { PopupMenu, PopupDummyMenu } from 'resource:///org/gnome/shell/ui/popupMenu.js';
import Context from '../../core/context.js';
import { Component } from './component.js';
import { Tooltip, TooltipEvent } from './tooltip.js';
import { Animation, AnimationType, AnimationDuration } from './animation.js';
import { ActorPressHandler } from './actorPressHandler.js';
import { Gradient } from '../../utils/gradient.js';
import { Event, PseudoClass, Alignment } from '../../../shared/enums/general.js';

const STYLE_CLASS = 'panel-button rocketbar__button';
const MENU_TRIGGER_NAME = 'Rocketbar__Button_MenuTrigger';

/** @type {{[prop: string]: *}} */
const DefaultProps = {
    reactive: true,
    can_focus: true,
    y_expand: false,
    x_expand: false,
    button_mask: (St.ButtonMask.PRIMARY ?? St.ButtonMask.ONE) |
                 (St.ButtonMask.MIDDLE ?? St.ButtonMask.TWO) |
                 (St.ButtonMask.SECONDARY ?? St.ButtonMask.THREE),
    style_class: STYLE_CLASS
};

/** @type {{[prop: string]: *}} */
const DisplayProps = {
    y_expand: true,
    x_expand: true,
    style_class: STYLE_CLASS
};

/** @type {{[prop: string]: *}} */
const MenuTriggerProps = {
    name: MENU_TRIGGER_NAME,
    reactive: true
};

/** @type {{[prop: string]: *}} */
const RuntimeButtonProps = {
    width: 0,
    ...AnimationType.OpacityMin,
    ...AnimationType.ScaleMin
};

/** @enum {string} */
const CssField = {
    MarginLeft: 'margin-left',
    MarginRight: 'margin-right',
    PaddingLeft: 'padding-left',
    PaddingRight: 'padding-right',
    BorderRadius: 'border-radius',
    Height: 'height',
    Width: 'width',
    BackgroundGradient: 'background-gradient'
};

/** @enum {number|string} */
const DefaultStyle = {
    spacingBefore: 0,
    spacingAfter: 1,
    width: 0,
    height: 0,
    roundness: 99,
    backlightColor: '',
    backlightIntensity: 0,
    backlightRatio: 1
};

/** @enum {string} */
export const ButtonEvent = {
    Click: 'button::click',
    Press: 'button::press',
    Hover: 'button::hover',
    LongPress: 'button::long-press',
    KeyClick: 'button::key-click',
    Focus: 'button::focus',
    RequestMenu: 'button::request-menu',
    RequestTooltip: 'button::request-tooltip'
};

class ButtonMenuTrigger extends PopupDummyMenu {

    /** @type {St.Widget?} */
    #actor = null;

    /** @type {Button?} */
    #button = null;

    /**
     * @param {Button} button
     */
    constructor(button) {
        const actor = new St.Widget(MenuTriggerProps);
        super(actor);
        this.#actor = actor;
        this.#button = button;
        this.sourceActor = button.actor;
        Context.desktop.addMenu(this);
        Context.signals.add(this, [this.sourceActor, Event.KeyPress, (_, event) => this.#keyPress(event)]);
    }

    /**
     * @override
     * @param {PopupMenuTransitionParams} [params]
     */
    open(params) {
        const menu = this.#button?.menu;
        if (!menu) return super.open();
        if (params) menu.open(params);
        else menu.toggle();
    }

    /**
     * @override
     */
    destroy() {
        if (!this.#actor) return;
        Context.signals.removeAll(this);
        Context.desktop.removeMenu(this);
        this.#actor?.destroy();
        this.#actor = null;
        this.#button = null;
        super.destroy();
    }

    /**
     * @param {Clutter.Event} event
     * @returns {boolean}
     */
    #keyPress(event) {
        if (!this.#button || !event) return Clutter.EVENT_PROPAGATE;
        let state = event.get_state();
        state &= ~Clutter.ModifierType.LOCK_MASK;
        state &= ~Clutter.ModifierType.MOD2_MASK;
        state &= Clutter.ModifierType.MODIFIER_MASK;
        if (state) return Clutter.EVENT_PROPAGATE;
        const keySymbol = event.get_key_symbol();
        const [_, y] = Context.monitors.getAlignment(this.#button.rect);
        const key = y === Alignment.Top ? Clutter.KEY_Down : Clutter.KEY_Up;
        if (keySymbol !== key) return Clutter.EVENT_PROPAGATE;
        const menu = this.#button?.menu;
        if (!menu) return Clutter.EVENT_PROPAGATE;
        menu.toggle();
        menu.actor?.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
        return Clutter.EVENT_STOP;
    }

}

/**
 * @template {St.Widget} ButtonDisplay
 * @augments Component<St.Button>
 */
export class Button extends Component {

    /** @type {{[prop: string]: *}?} */
    #style = DefaultStyle;

    /** @type {ButtonDisplay|St.Button?} */
    #display = this.actor;

    /** @type {Map<string, string>?} */
    #css = null;

    /** @type {boolean} */
    #isActive = false;

    /** @type {boolean} */
    #hasFocus = false;

    /** @type {boolean} */
    #hasHover = false;

    /** @type {boolean} */
    #requestMenu = false;

    /** @type {boolean} */
    #requestTooltip = false;

    /** @type {ButtonMenuTrigger?} */
    #menuTrigger = null;

    /** @type {PopupMenu?} */
    #menu = null;

    /** @type {Tooltip?} */
    #tooltip = null;

    /** @type {number?} */
    #pressedKey = null;

    /** @type {ActorPressHandler?} */
    #pressHandler = new ActorPressHandler(event => this.#longPress(event), this.actor);

    /**
     * Note: Using Math.round to match css width.
     *
     * @override
     * @type {Mtk.Rectangle?}
     */
    get rect() {
        if (!this.isValid) return null;
        const result = super.rect;
        if (!result || !this.#style) return result;
        const { width, spacingBefore, spacingAfter } = this.#style;
        if (!width) return result;
        const { fontScale, globalScale } = Context.desktop;
        const scale = fontScale * globalScale;
        result.width = Math.round((spacingBefore + width + spacingAfter) * scale);
        return result;
    }

    /**
     * Note: Using Math.round to match css width.
     *
     * @override
     * @type {Mtk.Rectangle?}
     */
    get centerRect() {
        if (!this.isValid) return null;
        const result = super.rect;
        if (!result || !this.#style) return result;
        const { width, height, spacingBefore, spacingAfter } = this.#style;
        if (!width && !spacingBefore && !spacingAfter) return result;
        const { fontScale, globalScale } = Context.desktop;
        const scale = fontScale * globalScale;
        if (width) {
            result.width = Math.round(width * scale);
        } else {
            result.width -= Math.round((spacingBefore + spacingAfter) * scale);
        }
        if (height) {
            result.y += Math.round((result.height - height) / 2 * scale);
            result.height = Math.round(height * scale);
        }
        result.x += Math.round(spacingBefore * scale);
        return result;
    }

    /** @type {boolean} */
    get hasFocus() {
        return this.#hasFocus;
    }

    /** @type {boolean} */
    get hasHover() {
        return this.#hasHover;
    }

    /** @type {boolean} */
    get hasTooltip() {
        return !!this.#tooltip;
    }

    /** @type {boolean} */
    get hasMenu() {
        return !!this.#menu;
    }

    /** @type {ButtonDisplay|St.Button} */
    get display() {
        return this.#display ?? this.actor;
    }

    /** @type {boolean} */
    get isActive() {
        return this.#isActive;
    }

    /** @param {boolean} value */
    set isActive(value) {
        if (!this.#display || this.#isActive === value) return;
        this.#isActive = value;
        if (this.#isActive) this.#display.add_style_pseudo_class(PseudoClass.Active);
        else this.#display.remove_style_pseudo_class(PseudoClass.Active);
    }

    /** @type {PopupMenu?} */
    get menu() {
        if (this.#menu) return this.#menu;
        if (!this.#requestMenu || !this.isValid) return null;
        this.menu = super.notifySelf(ButtonEvent.RequestMenu);
        return this.#menu;
    }

    /** @param {PopupMenu?} menu */
    set menu(menu) {
        if (!this.isValid) return;
        const isValidMenu = menu instanceof PopupMenu;
        if (isValidMenu && this.#menu === menu) return;
        if (!menu || isValidMenu) {
            this.#menu?.destroy();
            this.#menu = null;
        }
        if (isValidMenu) {
            this.#menuTrigger?.destroy();
            this.#menuTrigger = null;
        }
        if (!isValidMenu) {
            if (this.#menuTrigger) return;
            this.#menuTrigger = new ButtonMenuTrigger(this);
            this.#menuTrigger.connect(Event.OpenStateChanged, () => this.#focus());
            return;
        }
        this.#menu = menu;
        this.#menu.connect(Event.OpenStateChanged, () => this.#focus());
        Context.desktop.addMenu(this.#menu);
    }

    /** @type {Tooltip?} */
    get tooltip() {
        if (this.#tooltip) return this.#tooltip;
        if (!this.#requestTooltip || !this.isValid) return null;
        this.tooltip = super.notifySelf(ButtonEvent.RequestTooltip);
        return this.#tooltip;
    }

    /** @param {Tooltip?} tooltip */
    set tooltip(tooltip) {
        if (!this.isValid) return;
        const isValidTooltip = tooltip instanceof Tooltip;
        if (isValidTooltip && this.#tooltip === tooltip) return;
        if (!tooltip || isValidTooltip) {
            this.#tooltip?.destroy();
            this.#tooltip = null;
        }
        if (!isValidTooltip) return;
        this.#tooltip = tooltip;
    }

    /** @param {boolean} enabled */
    set requestMenu(enabled) {
        if (typeof enabled !== 'boolean' ||
            this.#requestMenu === enabled) return;
        this.#requestMenu = enabled;
        this.menu = this.#menu;
    }

    /** @param {boolean} enabled */
    set requestTooltip(enabled) {
        if (typeof enabled !== 'boolean') return;
        this.#requestTooltip = enabled;
    }

    /**
     * @param {ButtonDisplay?} [display]
     * @param {string?} [name]
     */
    constructor(display, name = null) {
        super(new St.Button({ name, ...DefaultProps }));
        this.connect(Event.Destroy, () => this.#destroy());
        this.connect(Event.Pressed, () => this.#press());
        this.connect(Event.Hover, () => this.#hover());
        this.connect(Event.Clicked, () => this.#click());
        this.connect(Event.FocusIn, () => this.#focus());
        this.connect(Event.FocusOut, () => this.#focus());
        this.connect(Event.KeyPress, (_, event) => this.#keyPress(event));
        this.connect(Event.KeyRelease, (_, event) => this.#keyRelease(event));
        if (display) this.#setDisplay(display, name);
    }

    /**
     * @override
     * @param {string} event
     * @param {*} [params]
     * @returns {*}
     */
    notifySelf(event, params) {
        if (event === TooltipEvent.StateChanged) this.#syncHover();
        return super.notifySelf(event, params);
    }

    /**
     * @param {{[prop: string]: string|number}} [style]
     * @returns {this}
     */
    overrideStyle(style = DefaultStyle) {
        if (!this.#display || !style) return this;
        const actor = this.actor;
        const scale = Context.desktop.fontScale;
        const css = new Map();
        const { spacingBefore, spacingAfter, roundness, height, width,
                backlightColor, backlightIntensity, backlightRatio = DefaultStyle.backlightRatio } = style;
        if (this.#display === actor) {
            if (typeof spacingBefore === 'number') {
                if (spacingBefore < 0) this.#css?.delete(CssField.MarginLeft);
                else css.set(CssField.MarginLeft, `${CssField.MarginLeft}:${spacingBefore * scale}px;`);
            }
            if (typeof spacingAfter === 'number') {
                if (spacingAfter < 0) this.#css?.delete(CssField.MarginRight);
                else css.set(CssField.MarginRight, `${CssField.MarginRight}:${spacingAfter * scale}px;`);
            }
        } else {
            const actorCss = [];
            if (typeof spacingBefore === 'number' && spacingBefore >= 0) {
                actorCss.push(`${CssField.PaddingLeft}:${spacingBefore * scale}px;`);
            }
            if (typeof spacingAfter === 'number' && spacingAfter >= 0) {
                actorCss.push(`${CssField.PaddingRight}:${spacingAfter * scale}px;`);
            }
            if (actorCss.length) actor.set_style(actorCss.join(''));
        }
        if (typeof roundness === 'number') {
            if (roundness < 0) this.#css?.delete(CssField.BorderRadius);
            else css.set(CssField.BorderRadius, `${CssField.BorderRadius}:${roundness * scale}px;`);
        }
        if (typeof height === 'number' && height > 0) {
            this.#display.set({ y_expand: false });
            css.set(CssField.Height, `${CssField.Height}:${height * scale}px;`);
        } else if (height === 0) {
            this.#display.set({ y_expand: true });
            this.#css?.delete(CssField.Height);
        }
        if (typeof width === 'number' && width > 0) {
            this.#display.set({ x_expand: false });
            css.set(CssField.Width, `${CssField.Width}:${width * scale}px;`);
        } else if (width === 0) {
            this.#display.set({ x_expand: true });
            this.#css?.delete(CssField.Width);
        }
        if (typeof backlightColor === 'string' &&
            typeof backlightIntensity === 'number' &&
            typeof backlightRatio === 'number' && backlightIntensity > 0) {
            css.set(CssField.BackgroundGradient, Gradient(backlightColor, backlightIntensity, backlightRatio));
        } else if (backlightIntensity === 0) {
            this.#css?.delete(CssField.BackgroundGradient);
        }
        this.#style = { ...this.#style, ...style };
        this.#css = this.#css ? new Map([...this.#css, ...css]) : css;
        this.#display.set_style([...this.#css.values()].join(''));
        return this;
    }

    #destroy() {
        this.#pressHandler?.destroy();
        this.#pressHandler = null;
        this.#menuTrigger?.destroy();
        this.#menuTrigger = null;
        this.#menu?.destroy();
        this.#menu = null;
        this.#tooltip?.destroy();
        this.#tooltip = null;
        this.#css = null;
        this.#style = null;
        if (!this.#display) return;
        this.#display._delegate = null;
        this.#display = null;
    }

    /**
     * @param {ButtonDisplay} display
     * @param {string?} [name]
     */
    #setDisplay(display, name) {
        if (display instanceof St.Widget === false) return;
        this.#display = display;
        this.#display._delegate = this;
        this.#display.set(DisplayProps);
        this.actor.set_style_class_name(null);
        if (typeof name !== 'string') return;
        this.#display.set_name(`${name}-Display`);
    }

    #hover() {
        if (!this.isValid) return;
        if (this.actor.hover) this.tooltip?.show();
        else this.#tooltip?.hide();
        this.#syncHover();
    }

    #syncHover() {
        if (!this.isValid) return;
        const hasHover = this.actor.hover || !!this.#tooltip?.isShown;
        if (this.#hasHover === hasHover) return;
        this.#hasHover = hasHover;
        if (hasHover) this.#display?.add_style_pseudo_class(PseudoClass.Hover);
        else this.#display?.remove_style_pseudo_class(PseudoClass.Hover);
        super.notifySelf(ButtonEvent.Hover);
    }

    #press() {
        if (!this.isValid) return;
        this.#pressedKey = null;
        this.#tooltip?.hide(true);
        const actor = this.actor;
        if (!actor.pressed) {
            actor.fake_release();
            this.#pressHandler?.release();
        } else this.#pressHandler?.press(Clutter.get_current_event());
        super.notifySelf(ButtonEvent.Press);
    }

    /**
     * @param {Clutter.Event} event
     */
    #longPress(event) {
        if (!this.#pressHandler || !this.isValid) return;
        this.actor.fake_release();
        if (super.cancelDragEvents().notifySelf(ButtonEvent.LongPress, { event })) return;
        this.menu?.toggle();
    }

    #click() {
        const event = Clutter.get_current_event();
        if (!event) return;
        const button = event.type() === Clutter.EventType.BUTTON_RELEASE ? event.get_button() : null;
        if (super.notifySelf(ButtonEvent.Click, { event, button })) return;
        this.menu?.toggle();
    }

    /**
     * @param {Clutter.Event} event
     * @returns {boolean}
     */
    #keyPress(event) {
        if (!this.isValid || !this.#hasFocus || !event) return Clutter.EVENT_PROPAGATE;
        if (event.get_flags() & Clutter.EventFlags.FLAG_REPEATED) return Clutter.EVENT_PROPAGATE;
        this.#pressedKey = event.get_key_symbol();
        return Clutter.EVENT_PROPAGATE;
    }

    /**
     * @param {Clutter.Event} event
     * @returns {boolean}
     */
    #keyRelease(event) {
        if (!this.isValid || !event) return Clutter.EVENT_PROPAGATE;
        const pressedKey = this.#pressedKey;
        const key = event.get_key_symbol();
        this.#pressedKey = null;
        if (!this.#hasFocus || pressedKey !== key) return Clutter.EVENT_PROPAGATE;
        if (super.notifySelf(ButtonEvent.KeyClick, { event, key })) return Clutter.EVENT_STOP;
        return Clutter.EVENT_PROPAGATE;
    }

    #focus() {
        if (!this.isValid) return;
        const hasKeyFocus = this.actor.has_key_focus();
        const isMenuOpen = !!this.#menu?.isOpen || !!this.#menuTrigger?.isOpen;
        const hasFocus = hasKeyFocus || isMenuOpen;
        const isTooltipShown = !!this.#tooltip?.isShown;
        if (hasKeyFocus && !isMenuOpen && !isTooltipShown) this.tooltip?.show();
        else if (!hasKeyFocus || isMenuOpen) this.#tooltip?.hide();
        if (this.#hasFocus === hasFocus) return;
        this.#pressedKey = null;
        this.#hasFocus = hasFocus;
        if (hasFocus) this.#display?.add_style_pseudo_class(PseudoClass.Focus);
        else this.#display?.remove_style_pseudo_class(PseudoClass.Focus);
        super.notifySelf(ButtonEvent.Focus);
    }

}

/**
 * @template {St.Widget} ButtonDisplay
 * @augments Button<ButtonDisplay>
 */
export class RuntimeButton extends Button {

    /** @type {boolean} */
    get isFadeInDone() {
        return this.actor.opacity === AnimationType.OpacityMax.opacity;
    }

    /**
     * @param {ButtonDisplay?} [display]
     * @param {string?} [name]
     */
    constructor(display, name = null) {
        super(display, name);
        this.actor.set_pivot_point(0, 0.5);
        this.setProps(RuntimeButtonProps);
    }

    /**
     * @param {number} width
     * @param {number} [opacity]
     * @returns {Promise<boolean>?}
     */
    fadeIn(width, opacity = AnimationType.OpacityMax.opacity) {
        if (!width || this.isFadeInDone) return null;
        const mode = Clutter.AnimationMode.EASE_OUT_QUAD;
        const animationParams = { opacity, width, mode, ...AnimationType.ScaleNormal };
        return Animation(this, AnimationDuration.Default, animationParams).then(isShown => {
            if (isShown) this.setSize();
            return isShown;
        });
    }

    /**
     * @returns {Promise<boolean>}
     */
    fadeOut() {
        const animationParams = { ...RuntimeButtonProps, mode: Clutter.AnimationMode.EASE_OUT_QUAD };
        return Animation(this, AnimationDuration.Slow, animationParams);
    }

}
