/**
 * @typedef {import('resource:///org/gnome/shell/extensions/extension.js').Extension} Extension
 */

import { MainLayout, Session } from './shell.js';
import SharedContext from '../../shared/core/context.js';
import Desktop from './context/desktop.js';
import Hooks from './context/hooks.js';
import Monitors from './context/monitors.js';
import Modules from '../services/modules.js';
import LauncherApi from '../../shared/api/launcherApi.js';
import SessionModes from '../services/sessionModes.js';
import { NavigationApiClient } from '../../shared/api/navigationApi.js';
import { SessionMode, Event } from '../../shared/enums/general.js';

export default class Context extends SharedContext {

    /** @type {Context?} store another context instance in this class to optimize the call path */
    static #instance = null;

    /**
     * @override
     * @type {Context}
     */
    static get instance() {
        if (!this.#instance) throw new Error(`${this.name} has no instance.`);
        return this.#instance;
    }

    /** @type {Desktop} */
    static get desktop() {
        const instance = this.instance;
        instance.#desktop ??= new Desktop();
        return instance.#desktop;
    }

    /** @type {Hooks} */
    static get hooks() {
        const instance = this.instance;
        instance.#hooks ??= new Hooks();
        return instance.#hooks;
    }

    /** @type {Monitors} */
    static get monitors() {
        const instance = this.instance;
        instance.#monitors ??= new Monitors();
        return instance.#monitors;
    }

    /** @type {LauncherApi} */
    static get launcherApi() {
        const result = this.instance.#launcherApi;
        if (!result) throw new Error(`${this.name} has invalid ${LauncherApi.name} instance.`);
        return result;
    }

    /** @type {NavigationApiClient} */
    static get navigationApi() {
        const instance = this.instance;
        instance.#navigationApi ??= new NavigationApiClient(instance.#navigationCallback);
        return instance.#navigationApi;
    }

    /**
     * @override
     * @param {*} client
     */
    static clearStorage(client) {
        if (this.#instance && !this.#instance.#isSessionUnlocked) return;
        super.clearStorage(client);
    }

    /** @type {SessionModes?} */
    #sessionModes = null;

    /** @type {Modules?} */
    #modules = null;

    /** @type {LauncherApi?} */
    #launcherApi = null;

    /** @type {NavigationApiClient?} */
    #navigationApi = null;

    /** @type {Desktop?} */
    #desktop = null;

    /** @type {Hooks?} */
    #hooks = null;

    /** @type {Monitors?} */
    #monitors = null;

    /** @type {(() => void)?} */
    #navigationCallback = null;

    /** @type {boolean} */
    get #isSessionUnlocked() {
        if (!Context.#instance) return true;
        return Session.currentMode !== SessionMode.Locksreen &&
               !MainLayout.screenShieldGroup?.visible;
    }

    /**
     * @param {Extension} extension
     */
    constructor(extension) {
        super(extension, () => this.#destroy());
        Context.#instance = this;
        this.#navigationCallback = () => extension.openPreferences();
        if (this.#isSessionUnlocked) this.#initialize();
        else Context.jobs.new(this).destroy(() => this.#initialize());
        Context.signals.add(this, [MainLayout.uiGroup, Event.Destroy, () => this.destroy()]);
    }

    /**
     * @override
     */
    destroy() {
        super.destroy();
        Context.#instance = null;
    }

    #initialize() {
        this.#launcherApi = new LauncherApi();
        this.#sessionModes = new SessionModes();
        this.#modules = new Modules();
    }

    /**
     * @returns {boolean}
     */
    #destroy() {
        const isFinal = this.#isSessionUnlocked;
        try {
            this.#hooks?.destroy();
            this.#modules?.destroy();
            this.#desktop?.destroy();
            this.#monitors?.destroy();
            this.#navigationApi?.destroy();
            this.#sessionModes?.destroy();
            this.#launcherApi?.destroy(isFinal);
        } finally {
            this.#sessionModes = null;
            this.#modules = null;
            this.#launcherApi = null;
            this.#navigationApi = null;
            this.#desktop = null;
            this.#hooks = null;
            this.#monitors = null;
            this.#navigationCallback = null;
        }
        return isFinal;
    }

}
