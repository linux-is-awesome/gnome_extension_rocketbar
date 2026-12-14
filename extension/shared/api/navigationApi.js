/**
 * @typedef {{page: string, params: {[field: string]: *}, animate?: boolean}} NavigationPayload
 * @typedef {(page: string, params: {[field: string]: *}, animate?: boolean) => void} NavigationCallback
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Context from '../core/context.js';
import { MetadataField, Event } from '../enums/general.js';

const API_ENDPOINT_REGEXP = /[^A-Za-z0-9_]/g;
const API_BASE_NAME = 'org.gnome.Shell.Extensions';
const API_INTERFACE = `${API_BASE_NAME}.Rocketbar.NavigationApi`;
const API_SIGNAL_NAVIGATE = 'Navigate';
const API_PARAMS_SIGNATURE = '(sa{sv}b)';
const API_NAVIGATION_CANCEL_DELAY = 5000;
const API_NAVIGATION_RETRY_DELAY = API_NAVIGATION_CANCEL_DELAY / 2;

const SYSTEM_API_BASE_NAME = 'org.freedesktop.DBus';
const SYSTEM_API_METHOD_GET_PID = 'GetConnectionUnixProcessID';
const SYSTEM_API_METHOD_GET_PID_PARAMS_SIGNATURE = '(s)';
const SYSTEM_API_METHOD_GET_PID_RESULT_TYPE = '(u)';

/**
 * @param {string} name
 * @returns {string}
 */
const ApiPath = name => `/${name.replaceAll('.', '/')}`;

/**
 * @param {string} uuid
 * @returns {{name: string, path: string}}
 */
const Api = uuid => {
    const endpoint = uuid.replace(API_ENDPOINT_REGEXP, '_');
    const name = `${API_BASE_NAME}.${endpoint}`;
    const path = `${ApiPath(API_BASE_NAME)}/${endpoint}`;
    return { name, path };
};

/**
 * @param {*} value
 * @returns {GLib.Variant?}
 */
const GLibVariantValue = value => {
    const valueType = typeof value;
    switch (valueType) {
        case 'string':
            return GLib.Variant.new_string(value);
        case 'boolean':
            return GLib.Variant.new_boolean(value);
        case 'number':
            return Number.isInteger(value) ?
                   GLib.Variant.new_int32(value) :
                   GLib.Variant.new_double(value);
    }
    return null;
};

class NavigationApi {

    /** @type {NavigationCallback?} */
    #callback = null;

    /** @type {number?} */
    #dbusId = null;

    /** @type {number?} */
    #signalId = null;

    /**
     * @param {string} uuid
     * @param {NavigationCallback} callback
     */
    constructor(uuid, callback) {
        if (!uuid || typeof uuid !== 'string') return;
        const { name, path } = Api(uuid);
        this.#callback = callback;
        this.#dbusId = Gio.DBus.session.own_name(
            name, Gio.BusNameOwnerFlags.NONE, null, () => this.destroy());
        this.#signalId = Gio.DBus.session.signal_subscribe(
            null, API_INTERFACE, API_SIGNAL_NAVIGATE, path, null, Gio.DBusSignalFlags.NONE,
            (_, __, ___, ____, _____, payload) => this.#handlePayload(payload));
    }

    destroy() {
        if (this.#signalId) Gio.DBus.session.signal_unsubscribe(this.#signalId);
        if (this.#dbusId) Gio.DBus.session.unown_name(this.#dbusId);
        this.#signalId = null;
        this.#dbusId = null;
        this.#callback = null;
    }

    /**
     * @param {GLib.Variant} payload
     */
    #handlePayload(payload) {
        if (!payload || typeof this.#callback !== 'function') return;
        const [page = null, params = {}, animate = true] = payload.deepUnpack();
        if (!page) return;
        const callbackParams = {};
        for (const key in params) {
            const value = params[key];
            callbackParams[key] = value instanceof GLib.Variant ?
                                  value.deepUnpack() : value;
        }
        this.#callback(page, callbackParams, animate);
    }

}

export class NavigationApiService {

    /** @type {NavigationApi?} */
    static #api = null;

    /**
     * @param {NavigationCallback} callback
     */
    constructor(callback) {
        const uuid = Context.metadata?.[MetadataField.Uuid];
        if (!uuid || typeof uuid !== 'string' || typeof callback !== 'function') return;
        NavigationApiService.#api ??= new NavigationApi(uuid, callback);
    }

    destroy() {
        NavigationApiService.#api?.destroy();
        NavigationApiService.#api = null;
    }

}

export class NavigationApiClient {

    /** @type {string?} */
    #uuid = null;

    /** @type {(() => void)?} */
    #startServiceCallback = null;

    /** @type {number?} */
    #watcherId = null;

    /** @type {NavigationPayload?} */
    #payload = null;

    /**
     * @param {(() => void)?} [startServiceCallback]
     */
    constructor(startServiceCallback) {
        const uuid = Context.metadata?.[MetadataField.Uuid] ?? null;
        this.#uuid = typeof uuid === 'string' ? uuid : null;
        this.#startServiceCallback = startServiceCallback ?? null;
    }

    destroy() {
        this.#cancel();
        this.#startServiceCallback = null;
        this.#uuid = null;
    }

    /**
     * @param {string} page
     * @param {{[field: string]: *}} [params]
     */
    async navigate(page, params = {}) {
        if (!page || !this.#uuid ||
            typeof page !== 'string' ||
            typeof this.#startServiceCallback !== 'function') return;
        try {
            const { name } = Api(this.#uuid);
            this.#payload = { page, params, animate: this.#payload?.animate };
            const isApiConnected = !!await this.#getApiOwnerPid(name);
            if (isApiConnected) return this.#emit();
            if (typeof this.#watcherId === 'number') return;
            Context.jobs.new(this, API_NAVIGATION_CANCEL_DELAY).destroy(() => this.#cancel());
            this.#watcherId = Gio.bus_watch_name(
                Gio.BusType.SESSION, name, Gio.BusNameWatcherFlags.NONE,
                () => this.#emit(), null);
            await this.#connect(isServiceReady => {
                if (isServiceReady || !this.#payload ||
                    !this.#startServiceCallback || typeof this.#watcherId !== 'number') return;
                this.#payload.animate = false;
                Context.jobs.new(this, API_NAVIGATION_RETRY_DELAY).destroy(() =>
                this.#startServiceCallback?.());
                this.#startServiceCallback();
            });
        } catch (e) {
            this.#cancel();
            Context.logError(`${this.constructor.name} failed to start navigation.`, e);
        }
    }

    /**
     * @param {(isServiceReady: boolean) => void} callback
     */
    async #connect(callback) {
        if (typeof global === 'undefined') return callback(false);
        const pid = await this.#getApiOwnerPid(API_BASE_NAME);
        if (!pid) return callback(false);
        const window = global.get_window_actors().find(
            actor => actor.get_meta_window()?.get_pid() === pid)?.get_meta_window();
        if (!window) return callback(false);
        const extensionName = Context.metadata?.[MetadataField.Name];
        if (window.get_title() === extensionName) return callback(true);
        Context.signals.add(this, [window,
            Event.Unmanaged, () => (Context.signals.removeAll(this), callback(false))]);
        window.delete(global.get_current_time());
    }

    /**
     * @param {string} name
     * @returns {Promise<number>}
     */
    #getApiOwnerPid(name) {
        return new Promise(resolve => Gio.DBus.session.call(
            SYSTEM_API_BASE_NAME, ApiPath(SYSTEM_API_BASE_NAME),
            SYSTEM_API_BASE_NAME, SYSTEM_API_METHOD_GET_PID,
            new GLib.Variant(SYSTEM_API_METHOD_GET_PID_PARAMS_SIGNATURE, [name]),
            GLib.VariantType.new(SYSTEM_API_METHOD_GET_PID_RESULT_TYPE),
            Gio.DBusCallFlags.NONE, -1, null,
            (connection, result) => resolve(
                this.#handleDbusResponse(connection, result)?.[0] ?? 0)));
    }

    /**
     * @param {Gio.DBusConnection} connection
     * @param {Gio.AsyncResult} result
     * @returns {*[]?}
     */
    #handleDbusResponse(connection, result) {
        try {
            return connection.call_finish(result).deepUnpack();
        } catch {
            return null;
        }
    }

    #emit() {
        if (!this.#payload || !this.#uuid) return;
        const { page, params, animate = true } = this.#payload;
        this.#cancel();
        try {
            const { name, path } = Api(this.#uuid);
            const dbusParams = [page, this.#packParams(params), animate];
            Gio.DBus.session.emit_signal(
                name, path, API_INTERFACE, API_SIGNAL_NAVIGATE,
                new GLib.Variant(API_PARAMS_SIGNATURE, dbusParams));
        } catch (e) {
            Context.logError(`${this.constructor.name} failed to emit dbus signal.`, e);
        }
    }

    #cancel() {
        Context.signals.removeAll(this);
        Context.jobs.removeAll(this);
        if (this.#watcherId) Gio.bus_unwatch_name(this.#watcherId);
        this.#watcherId = null;
        this.#payload = null;
    }

    /**
     * @param {{[field: string]: *}} params
     * @returns {{[key: string]: GLib.Variant}}
     */
    #packParams(params) {
        /** @type {{[key: string]: GLib.Variant}} */
        const result = {};
        for (const key in params) {
            const resultValue = GLibVariantValue(params[key]);
            if (!resultValue) continue;
            result[key] = resultValue;
        }
        return result;
    }

}
