import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import {AppSwitcherPopup, WindowSwitcherPopup} from 'resource:///org/gnome/shell/ui/altTab.js';
import {getAppFavorites} from 'resource:///org/gnome/shell/ui/appFavorites.js';
import {DashIcon} from 'resource:///org/gnome/shell/ui/dash.js';
import {layoutManager, overview, uiGroup} from 'resource:///org/gnome/shell/ui/main.js';
import {Workspace} from 'resource:///org/gnome/shell/ui/workspace.js';
import {WorkspaceThumbnail} from 'resource:///org/gnome/shell/ui/workspaceThumbnail.js';

function* descendants(actor) {
    for (const child of actor.get_children()) {
        yield child;
        yield* descendants(child);
    }
}

export class WindowLists {
    #session;
    #activate = DashIcon.prototype.activate;
    #isOverviewWindow = Workspace.prototype._isOverviewWindow;
    #addOverviewWindow = Workspace.prototype._doAddWindow;
    #isThumbnailWindow = WorkspaceThumbnail.prototype._isOverviewWindow;
    #appSwitcherInit = AppSwitcherPopup.prototype._init;
    #getSwitcherWindows = WindowSwitcherPopup.prototype._getWindowList;

    constructor(session) {
        this.#session = session;
    }

    start() {
        const lists = this;
        const activate = this.#activate;
        const isOverviewWindow = this.#isOverviewWindow;
        const addOverviewWindow = this.#addOverviewWindow;
        const isThumbnailWindow = this.#isThumbnailWindow;
        const appSwitcherInit = this.#appSwitcherInit;
        const getSwitcherWindows = this.#getSwitcherWindows;
        DashIcon.prototype.activate = function (button) {
            if (lists.#activateOrdinaryWindow(this.app, button))
                return;
            activate.call(this, button);
        };
        Workspace.prototype._isOverviewWindow = function (window) {
            return window !== lists.#session.excludedWindow && isOverviewWindow.call(this, window);
        };
        Workspace.prototype._doAddWindow = function (window) {
            if (window === lists.#session.window) {
                const signal = this._skipTaskbarSignals.get(window);
                if (signal !== undefined) {
                    if (window === lists.#session.excludedWindow)
                        return;
                    window.disconnect(signal);
                    this._skipTaskbarSignals.delete(window);
                }
            }
            addOverviewWindow.call(this, window);
        };
        WorkspaceThumbnail.prototype._isOverviewWindow = function (actor) {
            return actor.get_meta_window() !== lists.#session.excludedWindow && isThumbnailWindow.call(this, actor);
        };
        AppSwitcherPopup.prototype._init = function () {
            appSwitcherInit.call(this);
            lists.#excludeFromAppSwitcher(this);
        };
        WindowSwitcherPopup.prototype._getWindowList = function () {
            return getSwitcherWindows.call(this).filter(window => window !== lists.#session.excludedWindow);
        };
    }

    stop() {
        DashIcon.prototype.activate = this.#activate;
        Workspace.prototype._isOverviewWindow = this.#isOverviewWindow;
        Workspace.prototype._doAddWindow = this.#addOverviewWindow;
        WorkspaceThumbnail.prototype._isOverviewWindow = this.#isThumbnailWindow;
        AppSwitcherPopup.prototype._init = this.#appSwitcherInit;
        WindowSwitcherPopup.prototype._getWindowList = this.#getSwitcherWindows;
    }

    #excludeFromAppSwitcher(popup) {
        const excluded = this.#session.excludedWindow;
        if (!excluded)
            return;
        const item = popup._items.find(icon => icon.cachedWindows.includes(excluded));
        if (!item)
            return;
        item.cachedWindows = item.cachedWindows.filter(window => window !== excluded);
        if (item.cachedWindows.length === 0)
            popup._switcherList._removeIcon(item.app);
    }

    refresh(window, excluded) {
        if (overview.visible) {
            if (excluded && window === this.#session.excludedWindow)
                this.#removeExcludedDashItems(window);
            for (const actor of descendants(layoutManager.overviewGroup)) {
                if (actor instanceof WorkspaceThumbnail) {
                    if (excluded)
                        actor._doRemoveWindow(window);
                    else
                        actor._doAddWindow(window);
                }
            }
        }
        for (const popup of uiGroup.get_children()) {
            if (popup instanceof AppSwitcherPopup || popup instanceof WindowSwitcherPopup)
                this.#refreshPopup(popup, window, excluded);
        }
    }

    #removeExcludedDashItems(window) {
        const running = Shell.AppSystem.get_default().get_running();
        const favorites = getAppFavorites();
        for (const item of overview.dash._box.get_children()) {
            const app = item.child?._delegate?.app;
            if (app && app.get_windows().includes(window) && !running.includes(app) &&
                !favorites.isFavorite(app.get_id()))
                item.destroy();
        }
    }

    #refreshPopup(popup, window, excluded) {
        const apps = popup instanceof AppSwitcherPopup;
        const windowsOf = item => apps ? item.cachedWindows : [item.window];
        const oldItems = popup._items;
        if (excluded && !oldItems.some(item => windowsOf(item).includes(window)))
            return;
        const previous = oldItems[popup._selectedIndex];
        const selected = previous && windowsOf(previous)[apps ? Math.max(0, popup._currentWindow) : 0];
        const List = popup._switcherList.constructor;
        const listArgs = apps ? [Shell.AppSystem.get_default().get_running(), popup] :
            [popup._getWindowList(), popup._settings.get_enum('app-icon-mode')];
        const list = new List(...listArgs);
        if (!excluded && !list.icons.some(item => windowsOf(item).includes(window))) {
            list.destroy();
            return;
        }
        if (list.icons.length === 0) {
            list.destroy();
            popup.destroy();
            return;
        }
        const thumbnailsFocused = popup._thumbnailsFocused;
        if (popup._thumbnails) {
            popup._thumbnails.destroy();
            popup.thumbnailsVisible = false;
        }
        popup._switcherList.destroy();
        popup._switcherList = list;
        popup._items = list.icons;
        popup.add_child(list);
        list.connect('item-activated', popup._itemActivated.bind(popup));
        list.connect('item-entered', popup._itemEntered.bind(popup));
        list.connect('item-removed', popup._itemRemoved.bind(popup));
        const index = list.icons.findIndex(item => windowsOf(item).includes(selected));
        const next = index >= 0 ? index : Math.min(popup._selectedIndex, list.icons.length - 1);
        popup._select(next, ...(apps && thumbnailsFocused && index >= 0 ?
            [windowsOf(list.icons[next]).indexOf(selected)] : []));
    }

    #activateOrdinaryWindow(app, button) {
        const excluded = this.#session.excludedWindow;
        if (!excluded || app.state !== Shell.AppState.RUNNING)
            return false;
        const [first, next] = app.get_windows();
        if (first !== excluded)
            return false;
        const modifiers = Clutter.get_current_event()?.get_state();
        if (app.can_open_new_window() && (button === Clutter.BUTTON_MIDDLE ||
            (modifiers !== undefined && (modifiers & Clutter.ModifierType.CONTROL_MASK))))
            return false;
        if (!next)
            return false;
        app.activate_window(next, global.get_current_time());
        overview.hide();
        return true;
    }
}
