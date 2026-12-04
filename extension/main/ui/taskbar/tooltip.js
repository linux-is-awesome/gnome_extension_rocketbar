/**
 * @typedef {import('gi://Meta').Window} Meta.Window
 * @typedef {import('../../../shared/core/context/signals.js').Signals.SignalTracker} SignalTracker
 * @typedef {import('./appButton.js').AppButton} AppButton
 * @typedef {import('../../../shared/utils/config.js').Config} Config
 */

import Clutter from 'gi://Clutter';
import St from 'gi://St';
import Context from '../../core/context.js';
import { Component, ComponentEvent } from '../base/component.js';
import { Animation, AnimationType, AnimationDuration } from '../base/animation.js';
import { Icon } from '../base/icon.js';
import { Tooltip as BaseTooltip, TooltipEvent } from '../base/tooltip.js';
import { SharedConfig } from '../../../shared/utils/config.js';
import { SoundVolumeIcon, SoundInputIcon, SoundOutputIcon } from '../../utils/soundVolumeIcon.js';
import { Event } from '../../../shared/enums/general.js';
import { TooltipConfigField as ConfigField, ConfigOptions } from '../../../shared/enums/taskbar.js';

const MODULE_NAME = 'Rocketbar__Taskbar_Tooltip';
const LAYOUT_STYLE_CLASS = 'rocketbar__tooltip_layout';
const WINDOW_TITLE_STYLE_CLASS = 'rocketbar__tooltip_window-title';
const APP_STATUS_STYLE_CLASS = 'rocketbar__tooltip_app-status';
const APP_STATUS_ITEM_STYLE_CLASS = 'rocketbar__tooltip_app-status_item';

/** @enum {string} */
const AppStatusItemIcon = {
    Windows: 'window-symbolic',
    Notifications: 'notification-symbolic',
    Progress: 'document-open-recent-symbolic',
    SoundOutputVolume: SoundOutputIcon.Muted,
    SoundInputVolume: SoundInputIcon.Muted
};

/** @type {{[prop: string]: *}} */
const AppStatusProps = {
    name: `${MODULE_NAME}-AppStatus`,
    style_class: APP_STATUS_STYLE_CLASS
};

/** @type {{[prop: string]: *}} */
const AppStatusItemProps = {
    name: `${AppStatusProps.name}_Item`,
    style_class: APP_STATUS_ITEM_STYLE_CLASS,
    track_hover: true
};

/** @type {{[prop: string]: *}} */
const AppStatusItemLayoutProps = {
    name: `${AppStatusItemProps.name}-Layout`
};

/** @type {{[prop: string]: *}} */
const AppStatusItemValueProps = {
    name: `${AppStatusItemProps.name}-Value`,
    y_align: Clutter.ActorAlign.CENTER
};

/** @type {{[prop: string]: *}} */
const LayoutProps = {
    name: `${MODULE_NAME}-Layout`,
    style_class: LAYOUT_STYLE_CLASS,
    orientation: Clutter.Orientation.VERTICAL,
    clip_to_allocation: true,
    x_expand: true,
    y_expand: true
};

/** @type {{[prop: string]: *}} */
const WindowTitleProps = {
    name: `${MODULE_NAME}-WindowTitle`,
    style_class: WINDOW_TITLE_STYLE_CLASS
};

/** @type {{[prop: string]: *}} */
const AppNameProps = {
    name: `${MODULE_NAME}-AppName`
};

/**
 * @augments Component<St.Button>
 */
class AppStatusItem extends Component {

    /** @type {{[event: string]: (instance: AppStatusItem, data?: *) => *}} */
    static #events = {
        [ComponentEvent.Destroy]: instance => instance.#destroy()
    };

    static {
        this.notifyCallback = (instance, data) => this.#events[data?.event]?.(instance, data);
    }

    /** @type {Icon?} */
    #icon = null;

    /** @type {St.Label?} */
    #value = null;

    /** @param {string} value */
    set iconPath(value) {
        if (!this.#icon) return;
        this.#icon.iconPath = value;
    }

    /**
     * SHEXLI-FALSE-POSITIVE: EGO-L-002, EGO-L-005
     *   Root cause: shexli misses `#destroy` via `notifyCallback`.
     *   Actual outcome: `#value = null` in `#destroy`; `St.Label` gets destroyed with the actor tree.
     *
     * @param {string} name
     * @param {boolean} [reactive]
     */
    constructor(name, reactive = false) {
        super(new St.Button({ ...AppStatusItemProps, reactive }));
        this.#icon = new Icon(name, `${AppStatusItemProps.name}-Icon`);
        this.#value = new St.Label(AppStatusItemValueProps);
        const layout = new St.BoxLayout(AppStatusItemLayoutProps);
        layout.add_child(this.#icon.actor);
        layout.add_child(this.#value);
        this.actor.add_child(layout);
        this.actor.set_pivot_point(0.5, 0.5);
        if (!reactive) return;
        this.connect(Event.Clicked, () => this.notifyParents(Event.Clicked, { name }));
        this.connect(Event.Scroll, (_, event) => this.notifyParents(Event.Scroll, { name, event }));
    }

    /**
     * @param {number} [value]
     * @param {boolean} [canAnimate]
     * @returns {boolean}
     */
    update(value = -1, canAnimate = false) {
        if (!this.isValid) return false;
        const actor = this.actor;
        const isVisible = actor.visible;
        const visible = typeof value === 'number' && value >= 0;
        if (visible) this.#value?.set_text(`${value}`);
        if (visible === isVisible) return visible;
        if (!visible) {
            actor.remove_all_transitions();
            actor.hide();
            return visible;
        }
        const animationParams = { ...AnimationType.OpacityMax, ...AnimationType.ScaleNormal };
        const props = canAnimate ? { ...AnimationType.OpacityMin, ...AnimationType.ScaleMin } : animationParams;
        actor.set({ ...props, visible });
        if (canAnimate) Animation(actor, AnimationDuration.Slow, animationParams);
        return visible;
    }

    #destroy() {
        this.#icon = null;
        this.#value = null;
    }

}

/**
 * @augments Component<St.BoxLayout>
 */
class AppStatus extends Component {

    /** @type {{[event: string]: (instance: AppStatus, data?: *) => *}} */
    static #events = {
        [ComponentEvent.Destroy]: instance => instance.#destroy(),
        [Event.Clicked]: (instance, data) => (instance.#handleItemClick(data?.params), true),
        [Event.Scroll]: (instance, data) => (instance.#handleItemScroll(data?.params), true)
    };

    static {
        this.notifyCallback = (instance, data) => this.#events[data?.event]?.(instance, data);
    }

    /** @type {Map<string, AppStatusItem>?} */
    #items = null;

    /** @type {AppButton?} */
    #appButton = null;

    /**
     * @param {AppButton} appButton
     */
    constructor(appButton) {
        super(new St.BoxLayout(AppStatusProps));
        this.#appButton = appButton;
        this.#items = new Map();
        for (const icon in AppStatusItemIcon) {
            const iconName = AppStatusItemIcon[icon];
            const isReactive = iconName !== AppStatusItemIcon.Progress;
            const statusItem = new AppStatusItem(iconName, isReactive);
            this.#items.set(iconName, statusItem);
            statusItem.setParent(this);
        }
    }

    /**
     * @param {boolean} canAnimate
     */
    rerender(canAnimate) {
        if (!this.#items || !this.#appButton || !this.isValid) return;
        let visible = false;
        for (const [icon, item] of this.#items) {
            if (!this.#updateStatus(icon, item, canAnimate)) continue;
            visible = true;
        }
        this.setProps({ visible });
    }

    #destroy() {
        this.#items?.clear();
        this.#items = null;
        this.#appButton = null;
    }

    /**
     * @param {{name: string}} params
     */
    #handleItemClick(params) {
        const { name } = params ?? {};
        const item = this.#items?.get(name);
        if (!item) return;
        switch (name) {
            case AppStatusItemIcon.SoundInputVolume:
            case AppStatusItemIcon.SoundOutputVolume:
                const soundVolumeControl = this.#appButton?.soundVolumeControl;
                if (!soundVolumeControl) return;
                const isInput = name === AppStatusItemIcon.SoundInputVolume;
                const callback = () => this.#updateStatus(name, item);
                if (isInput) soundVolumeControl.toggleInputMute(callback);
                else soundVolumeControl.toggleOutputMute(callback);
                break;
            case AppStatusItemIcon.Windows:
                this.#appButton?.windows?.raise();
                break;
            case AppStatusItemIcon.Notifications:
                this.#appButton?.notifications?.clear();
                item.update();
                break;
        }
    }

    /**
     * @param {{name: string, event: Clutter.Event}} params
     */
    #handleItemScroll(params) {
        const { name, event } = params ?? {};
        if (!name || !event) return;
        const item = this.#items?.get(name);
        const scrollDirection = event.get_scroll_direction();
        if (!item || (scrollDirection !== Clutter.ScrollDirection.UP &&
                      scrollDirection !== Clutter.ScrollDirection.DOWN)) return;
        const isDirectionUp = scrollDirection === Clutter.ScrollDirection.UP;
        switch (name) {
            case AppStatusItemIcon.SoundInputVolume:
            case AppStatusItemIcon.SoundOutputVolume:
                const soundVolumeControl = this.#appButton?.soundVolumeControl;
                if (!soundVolumeControl) return;
                const multiplier = isDirectionUp ? 1 : -1;
                const isInput = name === AppStatusItemIcon.SoundInputVolume;
                if (isInput) soundVolumeControl.changeInputVolume(multiplier);
                else soundVolumeControl.changeOutputVolume(multiplier);
                break;
            case AppStatusItemIcon.Windows:
                if (!this.#appButton?.windows) return;
                const isCtrlPressed = !!(event.get_state() & Clutter.ModifierType.CONTROL_MASK);
                if (isCtrlPressed) this.#appButton.windows.resetQueue();
                this.#appButton.windows.cycle(false, isDirectionUp && !isCtrlPressed, true);
                return;
            default: return;
        }
        this.#updateStatus(name, item);
    }

    /**
     * @param {AppStatusItemIcon} icon
     * @param {AppStatusItem} item
     * @param {boolean} [canAnimate]
     * @returns {boolean}
     */
    #updateStatus(icon, item, canAnimate = false) {
        if (!this.isValid) return false;
        let value = -1;
        switch (icon) {
            case AppStatusItemIcon.Windows:
                const windowCount = this.#appButton?.windows?.size ?? 0;
                value = windowCount > 1 ? windowCount : value;
                break;
            case AppStatusItemIcon.Notifications:
                const notificationsCount = this.#appButton?.notifications?.count;
                value = notificationsCount ? notificationsCount : value;
                break;
            case AppStatusItemIcon.Progress:
                const progress = this.#appButton?.progress;
                value = progress ? Math.round(progress * 100) : value;
                break;
            case AppStatusItemIcon.SoundInputVolume: {
                const soundVolumeControl = this.#appButton?.soundVolumeControl;
                const hasInput = !!soundVolumeControl?.hasInput;
                if (!hasInput) break;
                const inputValue = soundVolumeControl.inputVolume;
                item.iconPath = SoundVolumeIcon(inputValue, true);
                value = Math.round(inputValue * 100);
                break;
            }
            case AppStatusItemIcon.SoundOutputVolume: {
                const soundVolumeControl = this.#appButton?.soundVolumeControl;
                const hasOutput = !!soundVolumeControl?.hasOutput;
                if (!hasOutput) break;
                const outputValue = soundVolumeControl.outputVolume;
                item.iconPath = SoundVolumeIcon(outputValue);
                value = Math.round(outputValue * 100);
                break;
            }
        }
        return item.update(value, canAnimate);
    }

}

export class Tooltip extends BaseTooltip {

    /** @type {SharedConfig?} */
    static #sharedConfig = null;

    /** @type {{[event: string]: (instance: Tooltip, data?: *) => *}} */
    static #events = {
        [ComponentEvent.Destroy]: instance => instance.#destroy(),
        [TooltipEvent.LongPress]: instance => instance.#longPress()
    };

    static {
        this.notifyCallback = (instance, data) => this.#events[data?.event]?.(instance, data);
    }

    /** @type {Config?} */
    #config = this.#configProvider.get(this, settingsKey => this.#handleConfig(settingsKey));

    /** @type {AppButton?} */
    #appButton = null;

    /** @type {St.BoxLayout?} */
    #layout = null;

    /** @type {St.Label?} */
    #appName = null;

    /** @type {St.Label?} */
    #windowTitle = null;

    /** @type {AppStatus?} */
    #status = null;

    /** @type {Meta.Window?} */
    #activeWindow = null;

    /** @type {SignalTracker?} */
    #windowSignals = null;

    /** @type {SharedConfig} */
    get #configProvider() {
        Tooltip.#sharedConfig ??= new SharedConfig(ConfigField, ConfigOptions);
        return Tooltip.#sharedConfig;
    }

    /**
     * @param {AppButton} appButton
     */
    constructor(appButton) {
        super(appButton, MODULE_NAME);
        super.trackHover = true;
        this.#appButton = appButton;
        this.#layout = new St.BoxLayout(LayoutProps);
        this.#windowTitle = new St.Label(WindowTitleProps);
        this.#appName = new St.Label(AppNameProps);
        this.#appName.set_text(appButton.app?.get_name() ?? null);
        this.#status = new AppStatus(appButton);
        this.#layout.add_child(this.#windowTitle);
        this.#layout.add_child(this.#appName);
        this.#layout.add_child(this.#status.actor);
        this.actor.add_child(this.#layout);
        this.connect(Event.Mapped, () => this.#handleMapped());
        this.#handleConfig();
    }

    /**
     * @override
     * @param {boolean} [hasChanges]
     */
    rerender(hasChanges = false) {
        if (this.isHidden) return;
        const isShown = this.isShown;
        if (isShown && !hasChanges) return;
        this.lockSize();
        this.#handleActiveWindow();
        this.#status?.rerender(isShown);
        super.rerender();
    }

    #destroy() {
        this.#windowSignals?.destroy();
        this.#windowSignals = null;
        this.#releaseActiveWindow();
        this.#layout = null;
        this.#appName = null;
        this.#windowTitle = null;
        this.#status = null;
        this.#config = null;
        this.#appButton = null;
        if (!Tooltip.#sharedConfig?.destroy(this)) return;
        Tooltip.#sharedConfig = null;
    }

    #handleMapped() {
        if (!this.isHidden) return;
        if (this.#activeWindow) this.#releaseActiveWindow();
    }

    /**
     * @param {string} [settingsKey]
     */
    #handleConfig(settingsKey) {
        if (!this.#config) return;
        switch (settingsKey) {
            case ConfigField.shrinkWindowTitles:
                this.#releaseActiveWindow();
                break;
            default:
                const { showDelay, hideDelay, maxLength } = this.#config;
                this.showDelay = showDelay;
                this.hideDelay = hideDelay;
                this.maxLength = maxLength;
        }
    }

    #handleActiveWindow() {
        if (!this.#windowTitle || !this.#appButton || !this.#config) return;
        const windowManager = this.#appButton.windows;
        const activeWindow = windowManager?.activeWindow;
        const isActiveWindowChanged = !activeWindow || this.#activeWindow !== activeWindow;
        if (isActiveWindowChanged && this.#activeWindow) this.#releaseActiveWindow();
        if (activeWindow && !this.#activeWindow) {
            this.#activeWindow = activeWindow;
            this.#windowSignals ??= Context.signals.new();
            this.#windowSignals.add([activeWindow,
                Event.Unmanaged, () => this.#windowSignals?.remove(activeWindow),
                Event.TitleChanged, () => this.rerender(true)]);
        }
        const { shrinkWindowTitles } = this.#config;
        const appName = shrinkWindowTitles ? this.#appButton.app?.get_name() : null;
        const title = activeWindow ? windowManager?.getTitle(activeWindow, appName) : appName;
        this.#windowTitle.visible = !!activeWindow;
        this.#windowTitle.set_text(title ?? null);
    }

    #releaseActiveWindow() {
        if (!this.#activeWindow) return;
        this.#windowSignals?.remove(this.#activeWindow);
        this.#activeWindow = null;
    }

    /**
     * @returns {boolean}
     */
    #longPress() {
        const windowManager = this.#appButton?.windows;
        if (this.#activeWindow) windowManager?.activate(this.#activeWindow);
        this.hide(true);
        return true;
    }

}
