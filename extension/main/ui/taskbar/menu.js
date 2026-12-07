/**
 * @typedef {import('resource:///org/gnome/shell/ui/popupMenu.js').PopupBaseMenuItem} PopupBaseMenuItem
 * @typedef {import('resource:///org/gnome/shell/ui/popupMenu.js').PopupMenuItem} PopupMenuItem
 * @typedef {import('resource:///org/gnome/shell/ui/popupMenu.js').PopupSeparatorMenuItem} PopupSeparatorMenuItem
 * @typedef {import('resource:///org/gnome/shell/ui/popupMenu.js').PopupMenuTransitionParams} PopupMenuTransitionParams
 * @typedef {import('./appButton.js').AppButton} AppButton
 * @typedef {import('../../utils/taskbar/windowManager.js').WindowManager} Taskbar.WindowManager
 * @typedef {import('../../../shared/utils/config.js').Config} Config
 */

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import St from 'gi://St';
import { AppMenu } from 'resource:///org/gnome/shell/ui/appMenu.js';
import { Ornament,
         PopupMenuSection,
         PopupSeparatorMenuItem } from 'resource:///org/gnome/shell/ui/popupMenu.js';
import Context from '../../core/context.js';
import { SliderMenuItem, CollapsibleGroup } from '../base/menu.js';
import { AnimationType } from '../base/animation.js';
import { SharedConfig } from '../../../shared/utils/config.js';
import { SoundVolumeIcon } from '../../utils/soundVolumeIcon.js';
import { Event, PreferencesPage } from '../../../shared/enums/general.js';
import { SettingsKey } from '../../../shared/enums/settings.js';
import { Label } from '../../../shared/enums/labels.js';
import { ConfigOptions, ActivationBehavior } from '../../../shared/enums/taskbar.js';

const UNWANTED_STYLE_CLASS = 'app-menu';
const STYLE_CLASS = 'rocketbar__popup-menu';
const WINDOW_CLOSE_BUTTON_STYLE_CLASS = 'icon-button flat';
const WINDOW_CLOSE_BUTTON_ICON = 'window-close-symbolic';
const MAX_HEIGHT_THRESHOLD = 0.95;

/** @type {{favoritesSection: boolean, showSingleWindow: boolean}} */
const DefaultProps = {
    favoritesSection: true,
    showSingleWindow: true
};

/** @type {{[prop: string]: *}} */
const WindowCloseButtonProps = {
    style_class: WINDOW_CLOSE_BUTTON_STYLE_CLASS,
    icon_name: WINDOW_CLOSE_BUTTON_ICON,
    accessible_name: Label.Close,
    y_align: Clutter.ActorAlign.CENTER,
    opacity: AnimationType.OpacityMin,
    width: 1
};

/** @enum {number} */
const MonitorDirection = {
    CurrentMonitor: -1,
    MonitorLeft: Meta.DisplayDirection.LEFT,
    MonitorRight: Meta.DisplayDirection.RIGHT,
    MonitorAbove: Meta.DisplayDirection.UP,
    MonitorBelow: Meta.DisplayDirection.DOWN
};

/** @enum {string} */
const ConfigField = {
    isolateWorkspaces: SettingsKey.IsolateWorkspaces,
    showFavorites: SettingsKey.ShowFavorites
};

class SoundVolumeControlGroup extends CollapsibleGroup {

    /** @type {AppButton?} */
    #appButton = null;

    /** @type {SliderMenuItem?} */
    #inputVolumeSlider = null;

    /** @type {SliderMenuItem?} */
    #outputVolumeSlider = null;

    /** @type {boolean} */
    #isSyncing = false;

    /**
     * @param {AppButton} appButton
     */
    constructor(appButton) {
        super(Label.SoundVolumeControl);
        this.#appButton = appButton;
        this.#inputVolumeSlider = new SliderMenuItem((...args) => this.#setVolume(...args));
        this.#outputVolumeSlider = new SliderMenuItem((...args) => this.#setVolume(...args));
        this.addMenuItem(this.#inputVolumeSlider);
        this.addMenuItem(this.#outputVolumeSlider);
        this.menu.connect(Event.OpenStateChanged, () => this.#syncVolume());
        this.actor.connect(Event.Destroy, () => this.#destroy());
    }

    update() {
        if (!this.#inputVolumeSlider || !this.#outputVolumeSlider) return;
        const soundVolumeControl = this.#appButton?.soundVolumeControl;
        this.#inputVolumeSlider.isVisible = !!soundVolumeControl?.hasInput;
        this.#outputVolumeSlider.isVisible = !!soundVolumeControl?.hasOutput;
        this.updateGroupVisibility();
    }

    /**
     * @param {SliderMenuItem} menuItem
     * @param {boolean} isMute
     */
    #setVolume(menuItem, isMute) {
        if (this.#isSyncing) return;
        if (isMute) return this.#toggleMute(menuItem);
        const soundVolumeControl = this.#appButton?.soundVolumeControl;
        if (!soundVolumeControl) return;
        const slider = menuItem?.slider;
        if (!slider) return;
        const sliderValue = slider.value;
        const isInput = menuItem === this.#inputVolumeSlider;
        if (isInput) {
            soundVolumeControl.inputVolume = sliderValue;
        } else {
            soundVolumeControl.outputVolume = sliderValue;
        }
        menuItem.icon = SoundVolumeIcon(sliderValue, isInput);
    }

    /**
     * @param {SliderMenuItem} menuItem
     */
    #toggleMute(menuItem) {
        const soundVolumeControl = this.#appButton?.soundVolumeControl;
        if (!soundVolumeControl) return;
        const isInput = menuItem === this.#inputVolumeSlider;
        if (isInput) soundVolumeControl.toggleInputMute(() => this.#syncVolume());
        else soundVolumeControl.toggleOutputMute(() => this.#syncVolume());
    }

    #syncVolume() {
        if (!this.isOpen || !this.#inputVolumeSlider || !this.#outputVolumeSlider) return;
        const soundVolumeControl = this.#appButton?.soundVolumeControl;
        if (!soundVolumeControl) return;
        const inputVolume = soundVolumeControl.inputVolume;
        const outputVolume = soundVolumeControl.outputVolume;
        this.#isSyncing = true;
        this.#inputVolumeSlider.slider.value = inputVolume;
        this.#outputVolumeSlider.slider.value = outputVolume;
        this.#inputVolumeSlider.icon = SoundVolumeIcon(inputVolume, true);
        this.#outputVolumeSlider.icon = SoundVolumeIcon(outputVolume);
        this.#isSyncing = false;
    }

    #destroy() {
        this.#appButton = null;
        this.#inputVolumeSlider = null;
        this.#outputVolumeSlider = null;
    }

}

class AppManagementGroup extends CollapsibleGroup {

    /** @type {AppMenu?} */
    #parent = null;

    /** @type {AppButton?} */
    #appButton = null;

    /** @type {Config?} */
    #config = null;

    /** @type {PopupMenuItem?} */
    #customizeMenuItem = null;

    /**
     * @param {Menu} parent
     * @param {AppButton} appButton
     * @param {Config?} config
     */
    constructor(parent, appButton, config) {
        super(Label.AppManagement);
        this.#parent = parent;
        this.#appButton = appButton;
        this.#config = config;
        const { _toggleFavoriteItem, _detailsItem } = parent;
        if (_toggleFavoriteItem) this.addMenuItem(_toggleFavoriteItem);
        if (_detailsItem) this.addMenuItem(_detailsItem);
        this.#customizeMenuItem = this.menu.addAction(Label.Customize, () => this.#customize());
        this.actor.connect(Event.Destroy, () => this.#destroy());
        this.actor.hide();
    }

    update() {
        if (!this.#parent || !this.#customizeMenuItem) return;
        const { _appSystem, _appFavorites, _toggleFavoriteItem, _detailsItem } = this.#parent;
        const app = this.#appButton?.app;
        const appId = app?.id ?? null;
        const isInstalledApp = appId && app?.get_app_info() ? !!_appSystem?.lookup_app(appId) : false;
        if (!isInstalledApp) _detailsItem?.hide();
        if (!isInstalledApp || !this.#config?.showFavorites) _toggleFavoriteItem?.hide();
        this.#customizeMenuItem.visible = isInstalledApp;
        this.updateGroupVisibility();
        if (!this.actor.visible) return;
        const isFavorite = appId ? _appFavorites?.isFavorite(appId) : null;
        if (isFavorite) return;
        _toggleFavoriteItem?.label?.set_text(Label.Pin);
    }

    #customize() {
        const appId = this.#appButton?.app?.id;
        if (!appId) return;
        this.#parent?.close();
        Context.navigationApi.navigate(PreferencesPage.TaskbarAppConfig, { appId });
    }

    #destroy() {
        this.#parent = null;
        this.#appButton = null;
        this.#config = null;
        this.#customizeMenuItem = null;
    }

}

class CurrentWorkspaceSection extends PopupMenuSection {

    /** @type {AppButton?} */
    #appButton = null;

    /** @type {Meta.Window[]?} */
    #windows = null;

    /** @type {PopupSeparatorMenuItem?} */
    #title = null;

    /** @type {Map<number, PopupMenuItem?>?} */
    #actions = new Map();

    /** @type {PopupBaseMenuItem?} */
    #minimizeAllItem = null;

    /** @param {Meta.Window[]} windows */
    set windows(windows) {
        if (!this.actor) return;
        this.#windows = windows?.length ? windows : null;
        this.actor.visible = !!this.#windows;
        if (this.#windows) this.#update();
    }

    /** @param {boolean} value */
    set isTitleVisible(value) {
        if (!this.#title?.label || typeof value !== 'boolean') return;
        this.#title.label.visible = value;
    }

    /**
     * @param {AppButton} appButton
     */
    constructor(appButton) {
        super();
        this.#appButton = appButton;
        /** @type {*} */
        const params = Label.CurrentWorkspace;
        this.#title = new PopupSeparatorMenuItem(params);
        this.addMenuItem(this.#title);
        this.#minimizeAllItem = this.addAction(Label.MinimizeAll, () => appButton.windows?.minimize());
        this.addAction(Label.RaiseAll, () => appButton.windows?.raise());
        this.addAction(Label.CloseAll, () => appButton.windows?.closeAll());
        this.actor.connect(Event.Destroy, () => this.#destroy());
        this.actor.hide();
    }

    #destroy() {
        this.#actions?.clear();
        this.#actions = null;
        this.#windows = null;
        this.#title = null;
        this.#minimizeAllItem = null;
        this.#appButton = null;
    }

    #update() {
        if (!this.#appButton || !this.#actions ||
            !this.#minimizeAllItem || !this.#windows) return;
        this.#minimizeAllItem.visible = !!this.#windows.find(window => !window.minimized);
        if (this.#actions.size) {
            const menuItems = this.#actions.values();
            for (const menuItem of menuItems) menuItem?.destroy();
            this.#actions.clear();
        }
        const monitors = Context.monitors;
        if (!monitors.hasMultipleMonitors) return;
        const currentMonitor = monitors.getMonitorIndex(this.#appButton.rect);
        const ignoredMonitors = new Set();
        for (const window of this.#windows) {
            const windowMonitor = window.get_monitor();
            if (windowMonitor < 0) continue;
            ignoredMonitors.add(windowMonitor);
        }
        if (ignoredMonitors.size > 1) ignoredMonitors.clear();
        for (const monitor in MonitorDirection) {
            const direction = MonitorDirection[monitor];
            const index = direction === MonitorDirection.CurrentMonitor ? currentMonitor :
                          monitors.getMonitorIndex(direction, currentMonitor);
            if (index < 0 || ignoredMonitors.has(index)) continue;
            const actionLabel = `${Label.MoveTo} ${Label[monitor]}`;
            this.#actions.set(index, this.addAction(actionLabel, () => this.#moveToMonitor(index)));
        }
    }

    /**
     * @param {number} monitorIndex
     */
    #moveToMonitor(monitorIndex) {
        if (!this.#windows?.length) return;
        for (const window of this.#windows) window.move_to_monitor(monitorIndex);
    }

}

class OtherWorkspacesSection extends PopupMenuSection {

    /** @param {boolean} value */
    set isVisible(value) {
        if (!this.actor) return;
        this.actor.visible = value;
    }

    /**
     * @param {AppButton} appButton
     */
    constructor(appButton) {
        super();
        /** @type {*} */
        const params = Label.OtherWorkspaces;
        this.addMenuItem(new PopupSeparatorMenuItem(params));
        this.addAction(Label.FindWindow, () => appButton.activate(ActivationBehavior.FindWindow));
        this.addAction(Label.MoveWindows, () => appButton.activate(ActivationBehavior.MoveWindows));
        this.actor.hide();
    }

}

class WindowsSection {

    /** @type {PopupMenuSection?} */
    #section = null;

    /** @type {AppMenu?} */
    #parent = null;

    /** @type {AppButton?} */
    #appButton = null;

    /**
     * @param {Menu} parent
     * @param {AppButton} appButton
     */
    constructor(parent, appButton) {
        this.#section = parent?._windowSection ?? null;
        if (!this.#section) return;
        this.#parent = parent;
        this.#appButton = appButton;
        this.#section.actor.connect(Event.Destroy, () => this.#destroy());
    }

    /**
     * @param {(windowManager: Taskbar.WindowManager) => void} callback
     */
    update(callback) {
        if (!this.#section || !this.#parent) return;
        let lastFocusedMenuItemIndex = this.#section.box?.get_children().findIndex(
            item => item.has_key_focus()) ?? -1;
        this.disconnectWindows();
        this.#section.removeAll();
        const windowManager = this.#appButton?.windows;
        if (!windowManager) return;
        const appName = this.#appButton?.app?.get_name();
        const windows = windowManager.list ?? new Set();
        const activeWindow = windowManager.activeWindow;
        const hasMultipleWindows = windows.size > 1;
        const menuItems = [];
        for (const window of windows) {
            const menuItem = this.#addWindow(window, windowManager, appName);
            if (!menuItem) continue;
            menuItems.push(menuItem);
            if (!hasMultipleWindows) continue;
            const isActive = window === activeWindow;
            menuItem.setOrnament(isActive ? Ornament.DOT : Ornament.NO_DOT);
        }
        const { actor, _openWindowsHeader } = this.#parent;
        if (_openWindowsHeader) {
            _openWindowsHeader.visible = !!menuItems.length;
        }
        callback(windowManager);
        if (lastFocusedMenuItemIndex < 0) return;
        const maxIndex = menuItems.length - 1;
        if (maxIndex < 0) actor.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
        else menuItems[Math.min(lastFocusedMenuItemIndex, maxIndex)].grab_key_focus();
    }

    disconnectWindows() {
        Context.signals.removeAll(this);
    }

    /**
     * @param {Meta.Window} window
     * @param {Taskbar.WindowManager} windowManager
     * @param {string?} [appName]
     * @returns {PopupMenuItem?}
     */
    #addWindow(window, windowManager, appName) {
        if (!this.#section) return null;
        const menuItem = this.#section.addAction(
            windowManager.getTitle(window, appName), event => this.#handleMenuItemClick(window, event));
        menuItem.label?.set_x_expand(true);
        menuItem.connect(Event.KeyPress, (_, event) => this.#handleMenuItemKeyPress(window, event));
        Context.signals.add(this, [window,
            Event.Unmanaged, () => Context.signals.remove(this, window),
            Event.TitleChanged, () => menuItem.label?.set_text(windowManager.getTitle(window, appName))]);
        if (!window.can_close()) return menuItem;
        const closeButton = new St.Button(WindowCloseButtonProps);
        menuItem.add_child(closeButton);
        menuItem.connect(Event.Hover, () => menuItem.hover ?
            closeButton.set({ ...AnimationType.OpacityMax, width: -1 }) :
            closeButton.set(WindowCloseButtonProps));
        closeButton.connect(Event.Clicked, () => windowManager.close(window));
        return menuItem;
    }

    /**
     * @param {Meta.Window} window
     * @param {Clutter.Event} event
     */
    #handleMenuItemClick(window, event) {
        const windowManager = this.#appButton?.windows;
        if (!window || !windowManager) return;
        const button = event.type() === Clutter.EventType.BUTTON_RELEASE ? event.get_button() : null;
        if (button === Clutter.BUTTON_MIDDLE) windowManager.close(window);
        else windowManager.activate(window);
    }

    /**
     * @param {Meta.Window} window
     * @param {Clutter.Event} event
     * @returns {boolean}
     */
    #handleMenuItemKeyPress(window, event) {
        const windowManager = this.#appButton?.windows;
        if (!event || !windowManager) return Clutter.EVENT_PROPAGATE;
        const key = event.get_key_symbol();
        switch (key) {
            case Clutter.KEY_Delete:
            case Clutter.KEY_KP_Delete:
                windowManager.close(window);
                return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    #destroy() {
        Context.signals.removeAll(this);
        this.#section = null;
        this.#parent = null;
        this.#appButton = null;
    }

}

export class Menu extends AppMenu {

    /** @type {SharedConfig?} */
    static #sharedConfig = null;

    /** @type {AppButton?} */
    #appButton = null;

    /** @type {WindowsSection?} */
    #windowsSection = null;

    /** @type {CurrentWorkspaceSection?} */
    #currentWorkspaceSection = null;

    /** @type {OtherWorkspacesSection?} */
    #otherWorkspacesSection = null;

    /** @type {SoundVolumeControlGroup?} */
    #soundVolumeControlGroup = null;

    /** @type {AppManagementGroup?} */
    #appManagementGroup = null;

    /** @type {Config?} */
    #config = this.#configProvider.get(this, settingsKey => this.#handleConfig(settingsKey));

    /** @type {SharedConfig} */
    get #configProvider() {
        Menu.#sharedConfig ??= new SharedConfig(ConfigField, ConfigOptions);
        return Menu.#sharedConfig;
    }

    /**
     * @param {AppButton} appButton
     */
    constructor(appButton) {
        super(appButton.actor, St.Side.TOP, DefaultProps);
        this.#appButton = appButton;
        this.actor.remove_style_class_name(UNWANTED_STYLE_CLASS);
        this.actor.add_style_class_name(STYLE_CLASS);
        const app = appButton?.app;
        this.#createMenuItems();
        if (app) this.setApp(app);
        this._app?.disconnectObject(this);
        this._updateDetailsVisibility();
        const monitorManager = global.backend.get_monitor_manager();
        Context.signals.add(this, [monitorManager, Event.MonitorsChanged, () => this.close()]);
    }

    /**
     * Note: There is a bug in the AppMenu that leads to exceptions while destroying the menu.
     *       Set this._app as null to avoid the exceptions.
     *
     * @override
     */
    destroy() {
        Context.signals.removeAll(this);
        this.close();
        this._app = null;
        this.#appButton = null;
        this.#windowsSection = null;
        this.#currentWorkspaceSection = null;
        this.#otherWorkspacesSection = null;
        this.#soundVolumeControlGroup = null;
        this.#appManagementGroup = null;
        this.#config = null;
        super.destroy();
        if (!Menu.#sharedConfig?.destroy(this)) return;
        Menu.#sharedConfig = null;
    }

    /**
     * @override
     * @param {PopupMenuTransitionParams} [params]
     */
    open(params) {
        if (!this.#appButton) return;
        this.rerender();
        this.#updateMaxHeight();
        super.open(params);
    }

    /**
     * @override
     * @param {PopupMenuTransitionParams} [params]
     */
    close(params) {
        this.#windowsSection?.disconnectWindows();
        super.close(params);
    }

    rerender() {
        if (!this._app) return;
        this.#appManagementGroup?.update();
        this.#soundVolumeControlGroup?.update();
        this.#handleWindows();
        this.#updateSeparators();
    }

    /**
     * @param {string} settingsKey
     */
    #handleConfig(settingsKey) {
        switch (settingsKey) {
            case ConfigField.showFavorites:
                this._updateFavoriteItem();
                break;
        }
    }

    #createMenuItems() {
        this.#addSeparatorAbove(this._onGpuMenuItem);
        if (!this.#appButton) return;
        this.#appManagementGroup = new AppManagementGroup(this, this.#appButton, this.#config);
        this.addMenuItem(this.#appManagementGroup.actor);
        this.#soundVolumeControlGroup = new SoundVolumeControlGroup(this.#appButton);
        this.addMenuItem(this.#soundVolumeControlGroup.actor);
        this.addMenuItem(new PopupSeparatorMenuItem());
        this.moveMenuItem(this._quitItem, this.numMenuItems);
        this.#windowsSection = new WindowsSection(this, this.#appButton);
        this.#currentWorkspaceSection = new CurrentWorkspaceSection(this.#appButton);
        this.#addSection(this.#currentWorkspaceSection, this._windowSection);
        this.#otherWorkspacesSection = new OtherWorkspacesSection(this.#appButton);
        this.#addSection(this.#otherWorkspacesSection, this._actionSection);
    }

    /**
     * @param {PopupMenuSection} section
     * @param {PopupMenuSection} [sibling]
     */
    #addSection(section, sibling) {
        if (!section) return;
        this.addMenuItem(section);
        if (!sibling) return;
        this.box.set_child_above_sibling(section.actor, sibling.actor);
    }

    /**
     * @param {PopupMenuItem} menuItem
     */
    #addSeparatorAbove(menuItem) {
        if (!menuItem?.actor) return;
        const separator = new PopupSeparatorMenuItem();
        this.addMenuItem(separator);
        this.box.set_child_below_sibling(separator.actor, menuItem.actor);
    }

    #updateSeparators() {
        if (!this.isOpen) return;
        this.emit(Event.OpenStateChanged, true);
    }

    #updateMaxHeight() {
        if (!this.#appButton) return;
        const monitorInfo = Context.monitors.getMonitorInfo(this.#appButton.rect);
        if (!monitorInfo?.workArea) return;
        const { globalScale } = Context.desktop;
        const { workArea } = monitorInfo;
        const maxHeight = Math.round(workArea.height / globalScale * MAX_HEIGHT_THRESHOLD);
        this.actor.style = `max-height: ${maxHeight}px;`;
    }

    #handleWindows() {
        this.#windowsSection?.update(windowManager => {
            if (!this.#config ||
                !this.#currentWorkspaceSection ||
                !this.#otherWorkspacesSection) return;
            const { isolateWorkspaces } = this.#config;
            const workspaceWindows = windowManager.workspaceWindows;
            const hasAppWindows = !!this._app?.get_windows().length;
            const hasWorkspaceWindows = !!workspaceWindows.length;
            this.#currentWorkspaceSection.isTitleVisible = !isolateWorkspaces;
            this.#currentWorkspaceSection.windows = workspaceWindows;
            const isSectionVisible = isolateWorkspaces && hasAppWindows && !hasWorkspaceWindows;
            this.#otherWorkspacesSection.isVisible = isSectionVisible;
        });
    }

    /**
     * @override
     * @param {Clutter.Actor} [actor] Deprecated since GNOME 51.
     * @param {Clutter.Event} [event] Deprecated since GNOME 51.
     * @returns {boolean}
     */
    _onKeyPress(/** @deprecated */actor, /** @deprecated */event) {
        const [, keySymbol] = this._keyController?.get_key() ?? [];
        const key = keySymbol ?? event?.get_key_symbol();
        if (key === Clutter.KEY_space ||
            key === Clutter.KEY_Return) return Clutter.EVENT_PROPAGATE;
        return super._onKeyPress(actor, event);
    }

    /**
     * @override
     */
    _updateDetailsVisibility() {
        if (!this._app) return;
        super._updateDetailsVisibility();
        this._updateFavoriteItem();
    }

    /**
     * @override
     */
    _updateFavoriteItem() {
        if (!this._app) return;
        super._updateFavoriteItem();
        if (!this.isOpen) return;
        this.#appManagementGroup?.update();
        this.#updateSeparators();
    }

    /**
     * @override
     */
    _updateNewWindowItem() {
        super._updateNewWindowItem();
        this.#updateSeparators();
    }

    /**
     * @override
     * @param {PopupBaseMenuItem} menuItem
     */
    _updateSeparatorVisibility(menuItem) {
        if (!this._app || !this.isOpen) return;
        super._updateSeparatorVisibility(menuItem);
    }

    /**
     * @override
     */
    _animateLaunch() {
        this.#appButton?.animateLaunch();
    }

    /**
     * Note: Replaced by `#handleWindows` function.
     *
     * @override
     */
    _queueUpdateWindowsSection() {}

    /**
     * Note: Replaced by `#handleWindows` function.
     *
     * @override
     */
    _updateWindowsSection() {}

}
