import Clutter from 'gi://Clutter';
import Context from '../core/context.js';
import { MainPanel, MainLayout, Overview } from '../core/shell.js';
import { Component, ComponentEvent } from './base/component.js';
import { ActorPressHandler } from './base/actorPressHandler.js';
import { ModuleManager } from '../services/modules.js';
import { TransparencyManager } from './panel/transparencyManager.js';
import { Config, InnerConfig } from '../../shared/utils/config.js';
import { Event, Module, Alignment, Delay } from '../../shared/enums/general.js';
import { ConfigOptions, ConfigKey, ConfigField } from '../../shared/enums/panel.js';

const CLICK_GESTURE_DEFAULT_BUTTON = 0;
const STYLE_CLASS = 'rocketbar__panel';
const DEFAULT_POSITION = Alignment.Top;
const DEFAULT_SPREAD = Alignment.Center;
const DEFAULT_HEIGHT = -1;
const SCROLL_CONTROLLER_CLASS_NAME = 'Clutter_ScrollController';

/**
 * @augments Component<MainPanel>
 */
export default class Panel extends Component {

    /** @type {{[event: string]: (instance: Panel, data?: *) => *}} */
    static #events = {
        [ComponentEvent.Destroy]: instance => instance.#destroy()
    };

    static {
        this.notifyCallback = (instance, data) => this.#events[data?.event]?.(instance, data);
    }

    /** @type {Map<string, [alignment?: Alignment, position?: number]>?} */
    #items = null;

    /** @type {TransparencyManager?} */
    #transparencyManager = null;

    /** @type {Alignment} */
    #position = DEFAULT_POSITION;

    /** @type {Alignment} */
    #spread = DEFAULT_SPREAD;

    /** @type {number} */
    #height = DEFAULT_HEIGHT;

    /** @type {ActorPressHandler?} */
    #pressHandler = new ActorPressHandler(null, this.actor);

    /** @type {ModuleManager?} */
    #moduleManager = new ModuleManager(newModules => this.#updateItems([...newModules.values()]));

    /** @type {Config?} */
    #config = Config(this, ConfigField, settingsKey => this.#handleConfig(settingsKey), ConfigOptions);

    constructor() {
        super(MainPanel, true);
        this.actor.add_style_class_name(STYLE_CLASS);
        this.connect(Event.ButtonPress, (_, event) => this.#pressHandler?.press(event));
        this.connect(Event.ButtonRelease, () => this.#pressHandler?.release(event => this.#click(event)));
        this.connect(Event.Leave, () => this.#pressHandler?.release());
        this.connect(Event.Scroll, (_, event) => this.#scroll(event));
        Context.desktop.connectInit(this, () => this.#initialize())
                       .connectScale(this, () => this.#setHeight());
    }

    #initialize() {
        this.#setSpread();
        this.#setHeight();
        this.#setPosition();
        this.#toggleTransparency();
        this.#handleItems();
        if (!this.#setClickGestureButton(Clutter.BUTTON_PRIMARY)) return;
        Context.signals.add(this, [Overview,
            Event.Showing, () => void this.#setClickGestureButton(Clutter.BUTTON_SECONDARY + 1),
            Event.Hiding, () => void this.#setClickGestureButton(Clutter.BUTTON_PRIMARY)]);
    }

    #destroy() {
        Context.desktop.disconnect(this);
        Context.jobs.removeAll(this);
        Context.signals.removeAll(this);
        this.actor.remove_style_class_name(STYLE_CLASS);
        this.#setClickGestureButton();
        this.#moduleManager?.destroy();
        this.#pressHandler?.destroy();
        this.#transparencyManager?.destroy();
        this.#setSpread(DEFAULT_SPREAD);
        this.#setHeight(true);
        this.#setPosition(DEFAULT_POSITION);
        this.#transparencyManager = null;
        this.#moduleManager = null;
        this.#pressHandler = null;
        this.#config = null;
        this.#items = null;
    }

    /**
     * @param {number} [button]
     * @returns {boolean}
     */
    #setClickGestureButton(button = CLICK_GESTURE_DEFAULT_BUTTON) {
        const clickGesture = this.actor._clickGesture;
        if (!clickGesture) return false;
        clickGesture.set_required_button(button);
        return true;
    }

    /**
     * @param {string} settingsKey
     */
    #handleConfig(settingsKey) {
        if (!settingsKey) return;
        switch (settingsKey) {
            case ConfigField.items:
                this.#handleItems();
                break;
            case ConfigField.position:
                this.#setPosition();
                break;
            case ConfigField.heightAdjustment:
            case ConfigField.height:
                this.#setHeight();
                break;
            case ConfigField.transparency:
            case ConfigField.dynamicTransparency:
                this.#toggleTransparency();
                break;
            case ConfigField.spread:
                this.#setSpread();
                break;
        }
    }

    /**
     * @param {Alignment} [mode]
     */
    #setSpread(mode = this.#config?.spread) {
        if (!mode || mode === this.#spread) return;
        switch (mode) {
            case DEFAULT_SPREAD:
                Context.hooks.remove(this, MainPanel);
                break;
            case Alignment.Left:
            case Alignment.Right:
                Context.hooks.add(this, MainPanel, MainPanel.vfunc_allocate,
                    (_, allocationBox) => this.#handleAllocate(allocationBox), true);
                break;
            default: return;
        }
        this.#spread = mode;
        MainPanel.queue_relayout();
    }

    /**
     * @param {Alignment} [position]
     */
    #setPosition(position = this.#config?.position) {
        if (!position || position === this.#position) return;
        const { desktop, signals, hooks } = Context;
        switch (position) {
            case DEFAULT_POSITION:
                Overview._overview?.controls?.dash?.set_style(null);
                desktop.removeStyleClass(`${STYLE_CLASS}-${Alignment.Bottom}`);
                signals.remove(this, this.actor);
                hooks.remove(this, MainLayout);
                break;
            case Alignment.Bottom:
                if (typeof MainLayout._updateBoxes !== 'function') return;
                desktop.addStyleClass(`${STYLE_CLASS}-${Alignment.Bottom}`);
                signals.add(this, [this.actor, Event.HeightChanged, () =>
                    Context.jobs.replace(this, Delay.Redraw).destroy(() => MainLayout._updateBoxes())]);
                hooks.add(this, MainLayout, MainLayout._updateBoxes, () => {
                    const { primaryMonitor, panelBox } = MainLayout;
                    if (!primaryMonitor || !panelBox) return;
                    const [_, height] = panelBox.get_transformed_size();
                    panelBox.set_y(primaryMonitor.y + primaryMonitor.height - height);
                    Overview._overview?.controls?.dash?.set_style(`margin-bottom: ${height}px;`);
                });
                break;
            default: return;
        }
        this.#position = position;
        MainLayout._updateBoxes();
    }

    /**
     * @param {boolean} [isDefault]
     */
    #setHeight(isDefault = false) {
        if (!this.#config) return;
        const { heightAdjustment, height } = this.#config;
        const canAdjustHeight = !isDefault && !!heightAdjustment && typeof height === 'number';
        if (!canAdjustHeight && this.#height === DEFAULT_HEIGHT) return;
        this.#height = canAdjustHeight ? height * Context.desktop.fontScale : DEFAULT_HEIGHT;
        this.actor.set_height(this.#height);
    }

    #toggleTransparency() {
        if (!this.#config) return;
        const { transparency, dynamicTransparency } = this.#config;
        if (!transparency) {
            this.#transparencyManager?.destroy();
            this.#transparencyManager = null;
            return;
        }
        this.#transparencyManager ??= new TransparencyManager(this, dynamicTransparency);
        this.#transparencyManager.isDynamic = dynamicTransparency;
    }

    /**
     * @param {Clutter.ActorBox} allocationBox
     * @returns {boolean|undefined}
     */
    #handleAllocate(allocationBox) {
        if (this.#spread === DEFAULT_SPREAD) return;
        const actor = this.actor;
        actor.set_allocation(allocationBox);
        const { _leftBox, _centerBox, _rightBox } = actor;
        if (!_leftBox || !_centerBox || !_rightBox) return;
        const isRtl = actor.get_text_direction() === Clutter.TextDirection.RTL;
        const { x1, x2, y1, y2 } = allocationBox;
        const width = x2 - x1;
        const height = y2 - y1;
        const [, centerWidth] = _centerBox.get_preferred_width(-1);
        let [, leftWidth] = _leftBox.get_preferred_width(-1);
        let [, rightWidth] = _rightBox.get_preferred_width(-1);
        let centerX1 = 0;
        switch (this.#spread) {
            case Alignment.Right:
                rightWidth = Math.min(rightWidth, Math.max(0, width));
                centerX1 = Math.max(0, width - rightWidth - centerWidth);
                leftWidth = centerX1;
                centerX1 = isRtl ? rightWidth : centerX1;
                break;
            case Alignment.Left:
                leftWidth = Math.min(leftWidth, Math.max(0, width));
                rightWidth = Math.max(0, width - leftWidth - centerWidth);
                centerX1 = isRtl ? rightWidth : leftWidth;
                break;
            default: return;
        }
        allocationBox.y1 = 0;
        allocationBox.y2 = height;
        allocationBox.x1 = isRtl ? Math.max(width - leftWidth, 0) : 0;
        allocationBox.x2 = isRtl ? width : leftWidth;
        _leftBox.x_align = Clutter.ActorAlign.START;
        _leftBox.allocate(allocationBox);
        allocationBox.x1 = centerX1;
        allocationBox.x2 = centerX1 + centerWidth;
        _centerBox.allocate(allocationBox);
        allocationBox.x1 = isRtl ? 0 : width - rightWidth;
        allocationBox.x2 = isRtl ? rightWidth : width;
        _rightBox.x_align = isRtl ? Clutter.ActorAlign.START : Clutter.ActorAlign.END;
        _rightBox.allocate(allocationBox);
        return true;
    }

    async #handleItems() {
        if (!this.#config || !this.#moduleManager) return;
        const items = new Map();
        const modules = [];
        const updatedItems = [];
        const configItems = InnerConfig(this.#config, ConfigKey.Items) ?? {};
        for (const id in configItems) {
            const itemConfig = configItems[id];
            if (!Array.isArray(itemConfig)) continue;
            const [itemName, alignment = null, position = null] = itemConfig;
            const module = Module[itemName];
            if (!module) continue;
            modules.push(module);
            const itemNewConfig = [alignment, position];
            const itemOldConfig = this.#items?.get(itemName) ?? [];
            items.set(itemName, itemNewConfig);
            if (`${itemNewConfig}` === `${itemOldConfig}`) continue;
            updatedItems.push(itemName);
        }
        this.#items = null;
        await this.#moduleManager.update(modules);
        this.#items = items;
        if (!updatedItems.length) return;
        this.#updateItems(updatedItems);
    }

    /**
     * @param {string[]} items
     */
    #updateItems(items) {
        if (!this.#items || !this.#moduleManager || !items?.length) return;
        const activeModules = this.#moduleManager.modules;
        for (const item of items) {
            const module = Module[item];
            if (!module) continue;
            const instance = activeModules?.get(module);
            if (instance instanceof Component === false) continue;
            const [alignment, position] = this.#items.get(item) ?? [];
            if (!alignment) continue;
            this.#setItemPosition(instance, alignment, position);
        }
    }

    /**
     * @param {Component} item
     * @param {Alignment} alignment
     * @param {number} [position]
     */
    #setItemPosition(item, alignment, position) {
        if (!item || !alignment) return;
        let parent = null;
        switch (alignment) {
            case Alignment.Left:
                parent = this.actor._leftBox;
                break;
            case Alignment.Center:
                parent = this.actor._centerBox;
                break;
            case Alignment.Right:
                parent = this.actor._rightBox;
                position ??= 0;
                break;
        }
        if (!parent) return;
        item.setParent(parent, position);
    }

    /**
     * @param {Clutter.Event} event
     */
    #click(event) {
        switch (event.get_button()) {
            case Clutter.BUTTON_PRIMARY:
                return this.#hideOverview();
            case Clutter.BUTTON_MIDDLE:
                return this.#muteSoundVolume();
            case Clutter.BUTTON_SECONDARY:
                break;
        }
    }

    /**
     * @param {Clutter.Event} event
     * @returns {boolean}
     */
    #scroll(event) {
        if (Context.desktop.pointerTarget !== this.actor) return Clutter.EVENT_PROPAGATE;
        return this.#changeSoundVolume(event);
    }

    #hideOverview() {
        const canCloseOverview = Overview.visible && !!this.#config?.clickToHideOverview;
        if (canCloseOverview) Overview.hide();
    }

    #muteSoundVolume() {
        if (!this.#config?.soundVolumeControl) return;
        const quickSettings = this.actor.statusArea?.quickSettings;
        const outputVolumeIndicator = quickSettings?._volumeOutput;
        const outputVolumeSlider = outputVolumeIndicator?.quickSettingsItems?.[0];
        if (outputVolumeSlider instanceof Clutter.Actor === false) return;
        outputVolumeSlider.emit(Event.IconClicked);
    }

    /**
     * @param {Clutter.Event} event
     * @returns {boolean}
     */
    #changeSoundVolume(event) {
        if (!event || !this.#config?.soundVolumeControl) return Clutter.EVENT_PROPAGATE;
        const quickSettings = this.actor?.statusArea?.quickSettings;
        const outputVolumeIndicator = quickSettings?._volumeOutput?._indicator;
        if (outputVolumeIndicator instanceof Clutter.Actor === false) return Clutter.EVENT_PROPAGATE;
        const isCtrlPressed = !!(event.get_state() & Clutter.ModifierType.CONTROL_MASK);
        const scrollController = outputVolumeIndicator.get_actions().find(
            action => action.constructor.name === SCROLL_CONTROLLER_CLASS_NAME);
        const scrollHandler = scrollController ?? outputVolumeIndicator;
        if (!isCtrlPressed) this.#triggerSoundVolumeChange(event, scrollHandler);
        this.#triggerSoundVolumeChange(event, scrollHandler);
        return Clutter.EVENT_STOP;
    }

    /**
     * Note: `scrollHandler` is a `Clutter.Action` since GNOME 51.
     *
     * @param {Clutter.Event} event
     * @param {Clutter.Action|Clutter.Actor} scrollHandler
     */
    #triggerSoundVolumeChange(event, scrollHandler) {
        if (scrollHandler instanceof Clutter.Action) scrollHandler.vfunc_handle_event(event);
        else scrollHandler.emit(Event.Scroll, event);
    }

}
