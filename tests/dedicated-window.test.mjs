import assert from 'node:assert/strict';
import test from 'node:test';
import {setImmediate} from 'node:timers/promises';
import {AppSwitcherPopup, configSuffix, createShell, Gio, homeConfigPath, layoutManager, loadExtension, Meta,
    WindowSwitcherPopup} from './shell-fixture.mjs';

function config(shortcut, appId, ...args) {
    return {shortcut, command: ['foot', `--app-id=${appId}`, ...args], 'app-id': appId};
}

async function setup(t, contents, options) {
    let extension;
    t.after(() => extension?.disable());
    const shell = createShell(t, options);
    shell.editConfig(homeConfigPath, contents);
    t.mock.method(console, 'warn', (...args) => shell.config.warnings.push(args.map(String).join(' ')));
    const {default: Extension} = await loadExtension(t);
    extension = new Extension({uuid: 'test@example.invalid'});
    return {shell, extension};
}

function commands(shell) {
    return shell.launches.map(({argv}) => argv);
}

function assertBar(suppressed) {
    assert.equal(layoutManager.panelBox.opacity, suppressed ? 0 : 255, 'panel opacity');
    assert.equal(layoutManager.panelBox.hiddenFromPick, suppressed, 'panel pick suppression');
}

function assertPlaced(window, screen) {
    assert.deepEqual(window.get_frame_rect(), global.display.get_monitor_geometry(screen));
    assert.equal(window.get_maximized(), 0);
    assert.equal(window.is_fullscreen(), false);
    assert.equal(window.changes.some(([operation, value]) =>
        operation === 'fullscreen' || (operation === 'maximization' && value !== 0)), false);
}

async function start(t, screen = 1, options) {
    const settings = config('F1', 'dedicated');
    const {shell, extension} = await setup(t, JSON.stringify(settings), options);
    shell.pointAt(screen);
    extension.enable();
    shell.press('F1');
    await setImmediate();
    assert.deepEqual(commands(shell), [settings.command], 'the registered key starts exactly one client');
    return {shell, extension, settings, client: shell.launches[0].client};
}

for (const [label, xdg, selected] of [
    ['absolute', '/cfg', `/cfg/${configSuffix}`],
    ['unset', undefined, homeConfigPath],
    ['empty', '', homeConfigPath],
    ['relative', 'cfg', homeConfigPath],
]) {
    test(`launches using the selected config with ${label} XDG_CONFIG_HOME`, async t => {
        const homeSettings = config('F1', 'dedicated-home');
        const xdgSettings = config('F2', 'dedicated-xdg');
        const relativeSettings = config('F3', 'dedicated-relative');
        const {shell, extension} = await setup(t, JSON.stringify(homeSettings));
        if (xdg !== undefined)
            shell.config.environment.set('XDG_CONFIG_HOME', xdg);
        shell.editConfig(`/cfg/${configSuffix}`, JSON.stringify(xdgSettings));
        shell.editConfig(`cfg/${configSuffix}`, JSON.stringify(relativeSettings));
        const expected = selected === homeConfigPath ? homeSettings : xdgSettings;
        extension.enable();
        for (const other of [homeSettings, xdgSettings, relativeSettings].filter(value => value !== expected))
            shell.press(other.shortcut);
        await setImmediate();
        assert.deepEqual(commands(shell), []);
        shell.press(expected.shortcut);
        await setImmediate();

        assert.ok(shell.config.operations.some(([op, path]) => op === 'read' && path === selected));
        assert.deepEqual(commands(shell), [expected.command]);
        assert.deepEqual(shell.config.warnings, []);
    });
}

for (const [label, args] of [['simple arguments', []], ['literal arguments', ['--title', 'two words', 'sh', '-c', 'echo "$HOME"; true']]]) {
    test(`executes the dedicated app directly with ${label}`, async t => {
        const settings = config('F1', 'dedicated', ...args);
        const {shell, extension} = await setup(t, JSON.stringify(settings));
        extension.enable();
        assert.deepEqual(commands(shell), []);

        shell.press('F1');
        await setImmediate();

        assert.deepEqual(commands(shell), [settings.command]);
        assert.equal(shell.config.closedLaunchers, 1);
        assert.deepEqual(shell.config.warnings, []);
    });
}

const settings = config('F1', 'dedicated');
const without = key => JSON.stringify(Object.fromEntries(
    Object.entries(settings).filter(([name]) => name !== key)));
const withCommand = (...command) => JSON.stringify({...settings, command});

for (const [label, contents] of [
    ['missing shortcut', without('shortcut')],
    ['missing command', without('command')],
    ['missing app-id', without('app-id')],
    ['a command string', JSON.stringify({...settings, command: settings.command.join(' ')})],
    ['an empty command array', withCommand()],
    ['a non-string argument', withCommand(...settings.command, 42)],
    ['an empty executable name', withCommand('', '--app-id=dedicated')],
    ['no app-id option', withCommand('foot')],
    ['a different app-id option', withCommand('foot', '--app-id=other')],
    ['the app ID only as a title', withCommand('foot', '--title', 'dedicated')],
    ['an app-id option after the option terminator', withCommand('foot', '--', '--app-id=dedicated')],
    ['an app-id-looking title argument', withCommand('foot', '--title', '--app-id=dedicated')],
    ['an overridden app ID', withCommand('foot', '-adedicated', '--app-id=other')],
    ['a foot positional ID', withCommand('/usr/bin/foot', 'dedicated')],
    ['a footclient positional ID', withCommand('footclient', 'dedicated')],
    ['an app ID in a later positional argument', withCommand('example-app', 'other', 'dedicated')],
    ['malformed JSON', '{"command":'],
    ['a null configuration', 'null'],
    ['an array instead of a configuration object', '[]'],
    ['a conflicting key', JSON.stringify(settings)],
    ['only the old app-ids array', '{"app-ids":["foot"]}'],
]) {
    test(`warns and does not start or rewrite settings for ${label}`, async t => {
        const {shell, extension} = await setup(t, contents);
        const ordinary = shell.add();
        shell.focus(ordinary);
        const before = ordinary.get_frame_rect();
        if (label === 'a conflicting key')
            shell.conflicts.add('F1');

        extension.enable();
        shell.press('F1');
        await setImmediate();

        assert.deepEqual(commands(shell), []);
        assert.deepEqual(shell.config.operations.filter(([op]) => op !== 'read'), []);
        assert.deepEqual(shell.config.files.get(homeConfigPath), new TextEncoder().encode(contents));
        assert.deepEqual(ordinary.get_frame_rect(), before);
        assert.deepEqual(ordinary.changes, []);
        assertBar(false);
        if (label === 'a conflicting key')
            assert.ok(shell.config.shortcutAttempts.includes('F1'), 'the valid configuration reaches key registration');
        assert.ok(shell.config.warnings.length > 0, 'configuration rejection must warn');
    });
}

test('ignores repeated key notifications until a confirmed window appears', async t => {
    const {shell, settings, client} = await start(t, 0);
    shell.pointAt(1);
    shell.press('F1');
    shell.press('F1');
    const unowned = shell.open({appId: settings['app-id']});
    const wrongId = shell.open({appId: 'other', client});
    shell.press('F1');
    await setImmediate();
    assert.deepEqual(commands(shell), [settings.command]);
    assert.deepEqual(unowned.changes, []);
    assert.deepEqual(wrongId.changes, []);
    assert.equal(unowned.skip_taskbar, false);
    assert.equal(wrongId.skip_taskbar, false);
    assert.equal(global.display.focus_window, null);

    const dedicated = shell.open({appId: settings['app-id'], client});
    await setImmediate();

    assert.equal(global.display.focus_window, dedicated);
    assertPlaced(dedicated, 0);
    assertBar(false);
    assert.deepEqual(unowned.changes, []);
    assert.deepEqual(wrongId.changes, []);
    assert.equal(unowned.skip_taskbar, false);
    assert.equal(wrongId.skip_taskbar, false);
});

test('excludes the owned window when its app ID becomes known before it is shown', async t => {
    const {shell, settings, client} = await start(t);
    const ordinary = shell.open({appId: settings['app-id']});
    shell.focus(ordinary);
    const dedicated = shell.createBeforeShown({appId: null, client});
    const before = dedicated.get_frame_rect();

    dedicated.setAppId(settings['app-id']);

    assert.equal(dedicated.skip_taskbar, true);
    assert.equal(ordinary.skip_taskbar, false);
    assert.deepEqual(dedicated.get_frame_rect(), before);
    assert.equal(global.display.focus_window, ordinary);
    dedicated.emit('shown');
    await setImmediate();
    assert.equal(global.display.focus_window, dedicated);
    assertPlaced(dedicated, 1);
});

test('finishes presenting the same pending window when it is shown after re-enable', async t => {
    const {shell, extension, settings, client} = await start(t, 0);
    const dedicated = shell.createBeforeShown({appId: settings['app-id'], client});
    extension.disable();
    assert.equal(dedicated.skip_taskbar, false);
    extension.enable();
    shell.press('F1');
    assert.equal(global.display.focus_window, null);
    assert.equal(dedicated.skip_taskbar, true);
    dedicated.emit('shown');
    await setImmediate();
    assertPlaced(dedicated, 0);
    assert.equal(global.display.focus_window, dedicated);
    assert.deepEqual(commands(shell), [settings.command]);
});

for (const coexist of [false, true]) {
    test(`keeps dedicated window out of new switchers during minimization (${coexist ? 'shared app' : 'alone'})`, async t => {
        const {shell, extension, settings, client} = await start(t);
        const ordinary = coexist ? shell.open({appId: settings['app-id']}) : null;
        const dedicated = shell.open({appId: settings['app-id'], client});
        const expected = ordinary ? [ordinary] : [];
        let observed = false;
        dedicated.connect('notify::minimized', () => {
            observed = true;
            assert.equal(dedicated.skip_taskbar, false, 'Mutter permits minimization during this notification');
            assert.deepEqual(new AppSwitcherPopup()._items.flatMap(item => item.cachedWindows), expected);
            assert.deepEqual(new WindowSwitcherPopup()._getWindowList(), expected);
        });
        shell.press('F1');
        assert.equal(observed, true);
        assert.equal(dedicated.minimized, true);
        extension.disable();
        assert.deepEqual(new AppSwitcherPopup()._items.flatMap(item => item.cachedWindows), [...expected, dedicated]);
        assert.deepEqual(new WindowSwitcherPopup()._getWindowList(), [...expected, dedicated]);
    });
}

for (const [label, pinned, coexist, removed] of [
    ['unfixed dedicated-only item', false, false, true],
    ['favorite item', true, false, false],
    ['shared app item', false, true, false],
]) {
    test(`updates the existing Dash on re-enable: ${label}`, async t => {
        const {shell, extension, settings, client} = await start(t);
        const appId = settings['app-id'];
        const dedicated = shell.open({appId, client});
        const ordinary = coexist ? shell.open({appId}) : null;
        extension.disable();
        shell.setOverview(true);
        if (pinned)
            shell.favorites.add(appId);
        const app = {get_id: () => appId, get_windows: () => ordinary ? [dedicated, ordinary] : [dedicated]};
        const item = {child: {_delegate: {app}}, destroy: () => shell.dashItems.delete(item)};
        const unrelated = {
            child: {_delegate: {app: {get_id: () => appId, get_windows: () => []}}},
            destroy: () => assert.fail('an item without the managed window was destroyed'),
        };
        const nonApp = {destroy: () => assert.fail('a non-app item was destroyed')};
        shell.dashItems.add(item).add(unrelated).add(nonApp);
        assert.equal(dedicated.skip_taskbar, false);
        extension.enable();
        assert.equal(dedicated.skip_taskbar, true);
        assert.deepEqual([...shell.dashItems], removed ? [unrelated, nonApp] : [item, unrelated, nonApp]);
        assert.equal(shell.favorites.has(appId), pinned);
        if (ordinary)
            assert.equal(ordinary.skip_taskbar, false);
        extension.disable();
        assert.equal(dedicated.skip_taskbar, false);
    });
}

test('restores standard maximize when input leaves the owned window or the extension is disabled', async t => {
    const {shell, extension, settings, client} = await start(t);
    const ordinary = shell.open({appId: settings['app-id']});
    const dedicated = shell.open({appId: settings['app-id'], client});
    shell.maximizeFromKeyboard();
    assert.equal(dedicated.get_maximized(), 0);
    shell.focus(ordinary);
    shell.maximizeFromKeyboard();
    assert.equal(ordinary.get_maximized(), Meta.MaximizeFlags.BOTH);
    shell.focus(dedicated);
    shell.maximizeFromKeyboard();
    assert.equal(dedicated.get_maximized(), 0);
    extension.disable();
    shell.maximizeFromKeyboard();
    assert.equal(dedicated.get_maximized(), Meta.MaximizeFlags.BOTH);
    extension.enable();
    dedicated.unmaximize(Meta.MaximizeFlags.BOTH);
    shell.maximizeFromKeyboard();
    assert.equal(dedicated.get_maximized(), 0);
});

test('restores standard maximize if registration fails while re-enabling', async t => {
    const {shell, extension, settings, client} = await start(t);
    const dedicated = shell.open({appId: settings['app-id'], client});
    extension.disable();
    shell.config.unavailableBuiltin = 'unmaximize';
    assert.throws(() => extension.enable(), /unmaximize/);
    assert.equal(dedicated.skip_taskbar, false);
    shell.maximizeFromKeyboard();
    assert.equal(dedicated.get_maximized(), Meta.MaximizeFlags.BOTH);
});

test('maintains the foot configuration and original window while applying key operations', async t => {
    const {shell, extension} = await setup(t, JSON.stringify(settings));
    const footPath = '/home/test/.config/foot/foot.ini';
    const contents = '[colors]\nalpha=0.85\n';
    shell.editConfig(footPath, contents);
    extension.enable();
    shell.press('F1');
    const dedicated = shell.open({appId: settings['app-id'], client: shell.launches[0].client});
    shell.press('F1');
    assert.equal(dedicated.minimized, true);
    shell.press('F1');
    assert.equal(global.display.focus_window, dedicated);
    assert.equal(dedicated.minimized, false);
    assert.deepEqual(shell.config.operations.filter(([op]) => op !== 'read'), []);
    assert.deepEqual(shell.config.files.get(footPath), new TextEncoder().encode(contents));
    assert.equal(dedicated.actor.opacity, 255);
    assert.deepEqual(commands(shell), [settings.command]);
});

test('minimizes, restores on the other screen, and raises the same window without following the pointer', async t => {
    const {shell, settings, client} = await start(t);
    const dedicated = shell.open({appId: settings['app-id'], client});
    const ordinary = shell.open();
    await setImmediate();
    assertPlaced(dedicated, 1);
    assert.equal(global.display.focus_window, dedicated);
    assert.equal(dedicated.skip_taskbar, true);
    assertBar(true);
    assert.deepEqual(shell.panelGeometryChanges, []);

    shell.pointAt(0);
    assertPlaced(dedicated, 1);
    shell.press('F1');
    await setImmediate();
    assert.equal(dedicated.minimized, true);
    assert.equal(dedicated.skip_taskbar, true);
    assert.equal(ordinary.skip_taskbar, false);
    assertBar(false);

    shell.press('F1');
    shell.pointAt(1);
    await setImmediate();
    assert.equal(dedicated.minimized, false);
    assert.equal(dedicated.skip_taskbar, true);
    assert.equal(global.display.focus_window, dedicated);
    assertPlaced(dedicated, 0);

    shell.focus(ordinary);
    assert.equal(dedicated.minimized, false);
    assertPlaced(dedicated, 0);
    shell.press('F1');
    await setImmediate();

    assert.equal(global.display.focus_window, dedicated);
    assertPlaced(dedicated, 0);
    assertBar(false);
    assert.deepEqual(commands(shell), [settings.command]);
    assert.deepEqual(ordinary.changes, []);
});

test('restores panel input during a Shell grab even when a shrunken dedicated window still has display focus', async t => {
    const {shell, settings, client} = await start(t);
    const dedicated = shell.open({appId: settings['app-id'], client});
    await setImmediate();
    assertBar(true);
    const smaller = {...dedicated.get_frame_rect(), width: 900, height: 600};
    shell.manual(dedicated, smaller);
    await setImmediate();
    assert.deepEqual(dedicated.get_frame_rect(), smaller);
    assertBar(true);

    shell.focus(shell.open());
    assertBar(false);
    shell.focus(dedicated);
    assertBar(true);

    shell.grabStage(shell.panel);
    assert.equal(global.display.focus_window, dedicated);
    assertBar(false);
    shell.grabStage(null);

    assertBar(true);
    assert.deepEqual(dedicated.get_frame_rect(), smaller);
});

test('reapplies full geometry on a GNOME restore using the displayed monitor instead of the pointer', async t => {
    const {shell, settings, client} = await start(t);
    const dedicated = shell.open({appId: settings['app-id'], client});
    await setImmediate();
    assertPlaced(dedicated, 1);
    const smaller = {...dedicated.get_frame_rect(), width: 900, height: 600};
    shell.manual(dedicated, smaller);
    assert.deepEqual(dedicated.get_frame_rect(), smaller);
    shell.pointAt(0);

    shell.press('F1');
    await setImmediate();
    assert.equal(dedicated.minimized, true);
    assert.equal(dedicated.skip_taskbar, true);
    dedicated.unminimize();
    await setImmediate();

    assert.equal(dedicated.minimized, false);
    assert.equal(dedicated.skip_taskbar, true);
    assertPlaced(dedicated, 1);
    assert.deepEqual(commands(shell), [settings.command]);
});

for (const minimized of [false, true]) {
    test(`keeps the same ${minimized ? 'minimized' : 'focused'} window across disable and a changed configuration`, async t => {
        const {shell, extension, settings, client} = await start(t);
        const dedicated = shell.open({appId: settings['app-id'], client});
        await setImmediate();
        assert.equal(global.display.focus_window, dedicated);
        assertBar(true);
        assert.equal(dedicated.skip_taskbar, true);
        if (minimized) {
            shell.press('F1');
            await setImmediate();
            assert.equal(dedicated.skip_taskbar, true);
        }

        extension.disable();
        assertBar(false);
        assert.equal(dedicated.skip_taskbar, false);
        assert.equal(dedicated.minimized, minimized);
        assert.ok(global.get_window_actors().includes(dedicated.actor));
        const next = config('F2', 'next-dedicated', '--title', 'next session');
        shell.editConfig(homeConfigPath, JSON.stringify(next));
        extension.enable();
        assert.equal(dedicated.skip_taskbar, true);
        shell.press('F1');
        await setImmediate();
        assert.equal(dedicated.minimized, minimized);
        shell.press('F2');
        await setImmediate();

        assert.equal(dedicated.minimized, !minimized);
        assert.deepEqual(commands(shell), [settings.command]);
        if (minimized)
            assert.equal(global.display.focus_window, dedicated);
        shell.close(dedicated);
        shell.launches[0].exit(0);
        await setImmediate();
        shell.press('F2');
        await setImmediate();
        assert.deepEqual(commands(shell), [settings.command, next.command]);
    });
}

test('allows a new launch after the tracked app exits before showing a window', async t => {
    const {shell, settings} = await start(t);
    shell.launches[0].exit(1);
    await setImmediate();

    shell.press('F1');
    await setImmediate();

    assert.deepEqual(commands(shell), [settings.command, settings.command]);
});

for (const appIdArgs of [['--app-id', 'dedicated'], ['-a', 'dedicated'], ['-adedicated']]) {
    test(`passes the app ID option ${appIdArgs[0]} without rewriting it`, async t => {
        const command = ['foot', ...appIdArgs];
        const {shell, extension} = await setup(t, withCommand(...command));
        extension.enable();
        shell.press('F1');
        assert.deepEqual(commands(shell), [command]);
    });
}

const footIdOverrides = [
    ['short separate', id => ['-o', `app-id=${id}`]],
    ['short attached', id => [`-oapp-id=${id}`]],
    ['long separate', id => ['--override', `main.app-id=${id}`]],
    ['long attached', id => [`--override=app-id=${id}`]],
    ['short option group', id => [`-Loapp-id=${id}`]],
    ['quoted value with whitespace', id => ['-o', ` app-id = '${id}' `]],
    ['quoted direct value with whitespace', id => ['--app-id', ` "${id}" `]],
];

for (const [label, args, accepted, appId = 'dedicated'] of [
    ...footIdOverrides.flatMap(([form, options]) => [
        [`matching ${form}`, options('dedicated'), true],
        [`mismatched ${form}`, options('other'), false],
    ]),
    ['last direct ID wins', ['-o', 'app-id=other', '--app-id=dedicated'], true],
    ['last override ID wins', ['--app-id=other', '-o', 'app-id=dedicated'], true],
    ['last override replaces matching ID', ['--app-id=dedicated', '-o', 'app-id=other'], false],
    ['quoted empty override replaces matching ID', ['--app-id=dedicated', '-o', 'app-id=""'], false],
    ['last of multiple overrides matches', ['-o', 'app-id=other', '--override=main.app-id=dedicated'], true],
    ['last of multiple overrides differs', ['--override=main.app-id=dedicated', '-o', 'app-id=other'], false],
    ['unrelated key preserves ID', ['-adedicated', '-o', 'title=other'], true],
    ['title override is not an ID', ['-o', 'title=dedicated'], false],
    ['environment override is not an ID', ['-o', 'environment.app-id=dedicated'], false],
    ['title value is not an override', ['--title', 'app-id=dedicated'], false],
    ['override after terminator is ignored', ['--', '-o', 'app-id=dedicated'], false],
    ['override after positional argument is ignored', ['sh', '-o', 'app-id=dedicated'], false],
    ['escaped quote and backslash in override', ['-o', String.raw`app-id="a\"\\b"`], true, 'a"\\b'],
]) {
    test(`validates the effective foot app ID: ${label}`, async t => {
        const command = ['foot', ...args];
        const contents = JSON.stringify({shortcut: 'F1', command, 'app-id': appId});
        const {shell, extension} = await setup(t, contents);
        extension.enable();
        shell.press('F1');
        await setImmediate();

        assert.deepEqual(commands(shell), accepted ? [command] : []);
        assert.deepEqual(shell.config.operations.filter(([op]) => op !== 'read'), []);
        assert.deepEqual(shell.config.files.get(homeConfigPath), new TextEncoder().encode(contents));
        assert.equal(shell.config.warnings.length > 0, !accepted);
        if (accepted) {
            const window = shell.open({appId, client: shell.launches[0].client});
            await setImmediate();
            assert.equal(global.display.focus_window, window);
            assertPlaced(window, 1);
            assert.deepEqual(commands(shell), [command]);
        }
    });
}

for (const [label, args, accepted] of [
    ['matching', ['org.example.BorderlessTest'], true],
    ['mismatched', ['org.example.Other'], false],
    ['missing', [], false],
]) {
    test(`validates a ${label} leading positional app ID`, async t => {
        const appId = 'org.example.BorderlessTest';
        const command = ['tests/test-window.py', ...args];
        const contents = JSON.stringify({shortcut: 'F1', command, 'app-id': appId});
        const {shell, extension} = await setup(t, contents);
        extension.enable();
        shell.press('F1');
        await setImmediate();

        assert.deepEqual(commands(shell), accepted ? [command] : []);
        assert.deepEqual(shell.config.operations.filter(([op]) => op !== 'read'), []);
        assert.deepEqual(shell.config.files.get(homeConfigPath), new TextEncoder().encode(contents));
        assert.equal(shell.config.warnings.length > 0, !accepted);
        if (accepted) {
            const window = shell.open({appId, client: shell.launches[0].client});
            await setImmediate();
            assert.equal(global.display.focus_window, window);
            assertPlaced(window, 1);
        }
    });
}

test('does not launch again after a wait failure leaves the dedicated process unconfirmed', async t => {
    const {shell, settings} = await start(t);
    shell.launches[0].exit(new Error('wait failed'));
    await setImmediate();
    shell.press('F1');
    assert.deepEqual(commands(shell), [settings.command]);
    assert.ok(shell.config.warnings.length > 0);
});

test('retries a synchronous launch failure on the next notification only', async t => {
    const {shell, extension} = await setup(t, JSON.stringify(settings));
    shell.config.spawnError = new Error('launch rejected');
    extension.enable();
    shell.press('F1');
    shell.fireTimers();
    assert.ok(shell.config.warnings.length > 0);
    assert.deepEqual(commands(shell), []);
    assert.equal(shell.config.closedLaunchers, 1);
    delete shell.config.spawnError;
    shell.press('F1');
    assert.deepEqual(commands(shell), [settings.command]);
    assert.equal(shell.config.closedLaunchers, 2);
});

test('warns about a delayed window without restarting and acts once per key notification', async t => {
    const {shell, settings, client} = await start(t);
    assert.deepEqual(shell.config.warnings, []);
    shell.fireTimers();
    assert.ok(shell.config.warnings.length > 0);
    shell.press('F1');
    assert.deepEqual(commands(shell), [settings.command]);
    const dedicated = shell.open({appId: settings['app-id'], client});
    const ordinary = shell.open();
    await setImmediate();
    const changes = dedicated.changes.length;
    shell.press('F1');
    assert.equal(dedicated.minimized, true);
    assert.deepEqual(ordinary.changes, []);
    const minimized = dedicated.changes.slice(changes);
    assert.equal(minimized.some(([op]) => op === 'activate'), false);
    shell.fireTimers();
    assert.equal(dedicated.minimized, true);
    shell.press('F1');
    assert.equal(dedicated.minimized, false);
    assert.equal(global.display.focus_window, dedicated);
    assert.deepEqual(commands(shell), [settings.command]);
});

test('keeps workspace 1 when the first key notification starts a dedicated window', async t => {
    const {shell, extension} = await setup(t, JSON.stringify(settings));
    shell.switchWorkspace(1);
    extension.enable();
    assert.equal(shell.currentWorkspace().index, 1);
    assert.deepEqual(commands(shell), []);

    shell.press('F1');
    assert.equal(shell.currentWorkspace().index, 1);
    assert.deepEqual(commands(shell), [settings.command]);

    const dedicated = shell.open({appId: settings['app-id'], client: shell.launches[0].client});
    await setImmediate();
    assert.equal(shell.currentWorkspace().index, 1);
    assert.equal(dedicated.workspace.index, 1);
    assert.equal(global.display.focus_window, dedicated);
    assertPlaced(dedicated, 1);
    assert.deepEqual(commands(shell), [settings.command]);
});

for (const phase of ['Focused', 'Blurred', 'Minimized']) {
    test(`keeps one ${phase} dedicated window on the active workspace across a round trip`, async t => {
        const {shell, settings, client} = await start(t, 0);
        const dedicated = shell.open({appId: settings['app-id'], client});
        const ordinary = shell.open();
        if (phase === 'Blurred')
            shell.focus(ordinary);
        if (phase === 'Minimized')
            shell.press('F1');
        const first = shell.currentWorkspace();
        shell.switchWorkspace(1);
        const second = shell.currentWorkspace();
        assert.equal(dedicated.workspace, second);
        assert.equal(ordinary.workspace, first);
        assert.equal(dedicated.minimized, phase === 'Minimized');
        assertPlaced(dedicated, 0);
        shell.switchWorkspace(0);
        assert.equal(dedicated.workspace, first);
        assert.equal(dedicated.minimized, phase === 'Minimized');
        assertPlaced(dedicated, 0);
        shell.pointAt(0);
        shell.press('F1');
        assert.equal(shell.currentWorkspace(), first);
        assert.deepEqual(commands(shell), [settings.command]);
    });
}

test('disable does not clear a workspace setting the extension did not add', async t => {
    const {shell, extension, settings, client} = await start(t);
    const dedicated = shell.createBeforeShown({appId: null, client});
    dedicated.stick();
    dedicated.setAppId(settings['app-id']);
    dedicated.emit('shown');
    extension.disable();
    assert.equal(dedicated.is_on_all_workspaces(), true);
    assert.deepEqual(dedicated.changes.filter(([op]) => op === 'sticky'), [['sticky', true]]);
});

test('uses the only screen for launch and key restore', async t => {
    const {shell, settings, client} = await start(t, 0, {single: true});
    const dedicated = shell.open({appId: settings['app-id'], client});
    assertPlaced(dedicated, 0);
    shell.press('F1');
    assert.equal(dedicated.minimized, true);
    shell.press('F1');
    assert.equal(dedicated.minimized, false);
    assert.equal(global.display.focus_window, dedicated);
    assertPlaced(dedicated, 0);
});

for (const screen of [0, 1]) {
    test(`launch and key restore on monitor ${screen} use the press-time position`, async t => {
        const {shell, extension} = await setup(t, JSON.stringify(settings));
        extension.enable();
        await setImmediate();
        shell.pointAt(screen);
        shell.press('F1');
        shell.pointAt(1 - screen);
        const dedicated = shell.open({appId: settings['app-id'], client: shell.launches[0].client});
        assertPlaced(dedicated, screen);
        shell.press('F1');
        assert.equal(dedicated.minimized, true);
        shell.pointAt(screen);
        shell.press('F1');
        shell.pointAt(1 - screen);
        assertPlaced(dedicated, screen);
        assert.equal(global.display.focus_window, dedicated);
    });
}

for (const change of ['resolution', 'scale']) {
    test(`reconfigures the same shown window after a ${change} change`, async t => {
        const {shell, settings, client} = await start(t, 0);
        const dedicated = shell.open({appId: settings['app-id'], client});
        const before = dedicated.get_frame_rect();
        const [secondary, primary] = shell.monitors;
        const replacement = {...secondary, width: 1280, height: 800,
            geometry_scale: change === 'scale' ? 2 : secondary.geometry_scale};
        shell.changeMonitors([replacement, {...primary, x: 1280}], 1);
        await setImmediate();
        assert.notDeepEqual(dedicated.get_frame_rect(), before);
        assertPlaced(dedicated, 0);
        assert.equal(global.display.focus_window, dedicated);
        assert.deepEqual(commands(shell), [settings.command]);
    });
}

for (const phase of ['Starting', 'Focused', 'Blurred']) {
    for (const loss of ['target', 'all']) {
        test(`uses the primary after loss of ${loss} displays in ${phase}`, async t => {
            const {shell, settings, client} = await start(t, 0);
            const ordinary = shell.open();
            const dedicated = phase === 'Starting'
                ? shell.add({appId: settings['app-id'], client}) : shell.open({appId: settings['app-id'], client});
            if (phase === 'Blurred')
                shell.focus(ordinary);
            const focus = global.display.focus_window;
            const [secondary, primary] = shell.monitors;
            const remaining = {...primary, x: 0, index: 0};
            const before = dedicated.changes.length;
            shell.changeMonitors(loss === 'all' ? [] : [remaining], loss === 'all' ? -1 : 0);
            await setImmediate();
            if (loss === 'all') {
                assert.equal(dedicated.changes.length, before);
                if (phase === 'Starting')
                    shell.map(dedicated);
                assert.equal(global.display.focus_window, focus);
                const changes = dedicated.changes.slice(before);
                assert.deepEqual(changes.filter(([operation]) => !['sticky', 'skip-taskbar'].includes(operation)), []);
                if (phase === 'Starting')
                    assert.equal(dedicated.skip_taskbar, true);
                shell.changeMonitors([{...secondary, width: 1300}, {...primary, x: 1300}], 1);
            } else if (phase === 'Starting') {
                shell.map(dedicated);
            }
            await setImmediate();
            assertPlaced(dedicated, loss === 'all' ? 1 : 0);
            assert.equal(global.display.focus_window, phase === 'Starting' ? dedicated : focus);
            assert.deepEqual(commands(shell), [settings.command]);
        });
    }
}

for (const phase of ['Focused', 'Blurred']) {
    test(`keeps the ${phase} window on the target output when another output disappears and indices change`, async t => {
        const {shell, extension} = await setup(t, JSON.stringify(settings));
        const [other, target] = shell.monitors;
        const primary = {...other, x: 3136, connector: 'HDMI-1', index: 2};
        shell.changeMonitors([other, target, primary], 2);
        shell.pointAt(1);
        extension.enable();
        await setImmediate();
        shell.press('F1');
        const {client} = shell.launches[0];
        const dedicated = shell.open({appId: settings['app-id'], client});
        const ordinary = shell.open();
        if (phase === 'Blurred')
            shell.focus(ordinary);
        const focused = global.display.focus_window;
        assertPlaced(dedicated, 1);
        shell.changeMonitors([{...target, index: 0, x: 0}, {...primary, index: 1, x: target.width}], 1);
        await setImmediate();

        assertPlaced(dedicated, 0);
        assert.equal(dedicated.get_monitor(), 0);
        assert.equal(dedicated.minimized, false);
        assert.equal(global.display.focus_window, focused);
        assert.deepEqual(commands(shell), [settings.command]);
        assertBar(false);
    });
}

for (const [reply, appearance, removed] of [
    ['early', 'after', 'DP-1'],
    ['old', 'before', 'DP-1'],
    ['old', 'after', 'DP-1'],
    ['new', 'before', 'DP-1'],
    ['new', 'after', 'DP-1'],
    ['old', 'after', 'DP-2'],
    ['new', 'after', 'DP-2'],
]) {
    test(`preserves the press-time output with ${reply} identification, window ${appearance} reply, and ${removed} removed`, async t => {
        const {shell, extension} = await setup(t, JSON.stringify(settings));
        const [other, target] = shell.monitors;
        const primary = {...other, x: 3136, connector: 'HDMI-1', index: 2};
        const initial = [other, target, primary];
        const remaining = initial.filter(monitor => monitor.connector !== removed)
            .map((monitor, index) => ({...monitor, index}));
        const replies = [];
        t.mock.method(Gio.DBus.session, 'call', (...args) => {
            const callback = args.at(-1);
            replies.push(monitors => {
                const logical = monitors.map(({x, y, geometry_scale, connector}) =>
                    [x, y, geometry_scale, 0, connector === 'HDMI-1', [[connector, '', '', '']], {}]);
                callback({call_finish: () => ({deep_unpack: () => [0, [], logical, {}]})}, {});
            });
        });
        shell.changeMonitors(initial, 2);
        shell.pointAt(1);
        extension.enable();
        const initialReply = replies.shift();
        if (reply === 'early')
            initialReply(initial);
        assert.deepEqual(commands(shell), []);

        shell.press('F1');
        assert.deepEqual(commands(shell), [settings.command]);
        shell.changeMonitors(remaining, 1);
        shell.pointAt(1);
        assert.equal(global.display.focus_window, null);
        assert.deepEqual(commands(shell), [settings.command]);
        const open = () => shell.open({appId: settings['app-id'], client: shell.launches[0].client});
        let window = appearance === 'before' ? open() : null;
        if (reply !== 'early')
            initialReply(reply === 'old' ? initial : remaining);
        replies.shift()(remaining);
        window ??= open();
        await setImmediate();

        const expected = removed === 'DP-2' ? 1 : 0;
        const rect = global.display.get_monitor_geometry(expected);
        assert.equal(window.get_monitor(), expected);
        assertPlaced(window, expected);
        assert.deepEqual(window.changes.filter(([op]) => op === 'placement'), [['placement', rect]]);
        assert.equal(global.display.focus_window, window);
        assert.deepEqual(commands(shell), [settings.command]);
        assertBar(expected === 1);
        t.diagnostic(JSON.stringify({selected: target.connector, removed, reply, appearance,
            placed: remaining[window.get_monitor()].connector, monitor: window.get_monitor(),
            frame: window.get_frame_rect(), launches: shell.launches.length, focused: true}));
    });
}

test('does not substitute the primary when the press-time output was not identified', async t => {
    const {shell, extension} = await setup(t, JSON.stringify(settings));
    const [other, target] = shell.monitors;
    const primary = {...other, x: 3136, connector: 'HDMI-1', index: 2};
    shell.changeMonitors([other, target, primary], 2);
    const views = global.stage.peek_stage_views;
    t.mock.method(global.stage, 'peek_stage_views', () =>
        layoutManager.monitors.length === 3 ? [] : views());
    extension.enable();
    shell.pointAt(1);
    shell.press('F1');
    shell.changeMonitors([{...target, index: 0}, {...primary, index: 1}], 1);
    const dedicated = shell.open({appId: settings['app-id'], client: shell.launches[0].client});
    await setImmediate();

    assert.equal(global.display.focus_window, null);
    assert.deepEqual(dedicated.changes.filter(([op]) => op === 'placement'), []);
    assert.deepEqual(commands(shell), [settings.command]);
});

test('restores a manually shrunken window to another monitor at a different scale', async t => {
    const {shell, settings, client} = await start(t, 1, {scale: 2});
    const dedicated = shell.open({appId: settings['app-id'], client});
    const smaller = {...dedicated.get_frame_rect(), width: 840, height: 600};
    shell.manual(dedicated, smaller);
    assert.deepEqual(dedicated.get_frame_rect(), smaller);
    shell.press('F1');
    assert.equal(dedicated.minimized, true);
    shell.pointAt(0);
    shell.press('F1');
    shell.pointAt(1);
    await setImmediate();
    assertPlaced(dedicated, 0);
    assert.equal(global.display.focus_window, dedicated);
    assert.deepEqual(commands(shell), [settings.command]);
});

test('never restores a minimized window across display change, loss and reattachment', async t => {
    const {shell, settings, client} = await start(t);
    const dedicated = shell.open({appId: settings['app-id'], client});
    shell.press('F1');
    const changes = dedicated.changes.length;
    for (const [monitors, primary] of [
        [[{...shell.monitors[0], width: 1400}], 0],
        [[], -1],
        [shell.monitors, 1],
    ]) {
        shell.changeMonitors(monitors, primary);
        await setImmediate();
        assert.equal(dedicated.minimized, true);
        assert.deepEqual(dedicated.changes.slice(changes), []);
    }
    shell.pointAt(0);
    shell.press('F1');
    assertPlaced(dedicated, 0);
    assert.equal(global.display.focus_window, dedicated);
    assert.deepEqual(commands(shell), [settings.command]);
});

for (const change of ['resolution', 'scale', 'disconnected target', 'disconnected other', 'disconnected all']) {
    test(`keeps a minimized window and its process across ${change}`, async t => {
        const {shell, settings, client} = await start(t, 1);
        const dedicated = shell.open({appId: settings['app-id'], client});
        shell.press('F1');
        assert.equal(dedicated.minimized, true);
        const [secondary, primary] = shell.monitors;
        const configs = {
            resolution: [[secondary, {...primary, height: 810}], 1],
            scale: [[secondary, {...primary, geometry_scale: 2, width: 1370}], 1],
            'disconnected target': [[secondary], 0],
            'disconnected other': [[{...primary, index: 0, x: 0}], 0],
            'disconnected all': [[], -1],
        };
        const before = dedicated.changes.length;
        shell.changeMonitors(...configs[change]);
        await setImmediate();
        assert.equal(dedicated.minimized, true);
        assert.equal(dedicated.skip_taskbar, true);
        assert.deepEqual(dedicated.changes.slice(before), []);
        assert.deepEqual(commands(shell), [settings.command]);
    });
}

for (const action of ['Overview', 'key focus', 'Application Switcher', 'Window Switcher', 'Shell menu',
    'other window', 'secondary screen', 'minimize']) {
    test(`returns the panel to standard presentation for ${action}`, async t => {
        const {shell, settings, client} = await start(t);
        const dedicated = shell.open({appId: settings['app-id'], client});
        assertBar(true);
        switch (action) {
        case 'Overview': shell.setOverview(true); break;
        case 'key focus': shell.divertKeys(shell.panel); break;
        case 'Application Switcher':
        case 'Window Switcher':
        case 'Shell menu': shell.grabStage(shell.panel); break;
        case 'other window': shell.focus(shell.open()); break;
        case 'secondary screen': shell.manual(dedicated, {x: 100, y: 50, width: 700, height: 600}); break;
        case 'minimize': shell.press('F1'); break;
        }
        await setImmediate();
        assertBar(false);
        switch (action) {
        case 'Overview': shell.setOverview(false); break;
        case 'key focus': shell.divertKeys(null); break;
        case 'Application Switcher':
        case 'Window Switcher':
        case 'Shell menu': shell.grabStage(null); break;
        case 'other window': shell.focus(dedicated); break;
        case 'secondary screen': shell.manual(dedicated, {x: 1700, y: 50, width: 700, height: 600}); break;
        case 'minimize': shell.press('F1'); break;
        }
        await setImmediate();
        assertBar(true);
    });
}

test('leaves the panel standard on the secondary screen when input arrives and returns', async t => {
    const {shell, settings, client} = await start(t, 0);
    const dedicated = shell.open({appId: settings['app-id'], client});
    assert.equal(global.display.focus_window, dedicated);
    assertBar(false);
    const ordinary = shell.open();
    shell.focus(ordinary);
    assertBar(false);
    shell.focus(dedicated);
    assertBar(false);
    assertPlaced(dedicated, 0);
});

test('suppresses the panel on primary input before the full placement has committed', async t => {
    const {shell, settings, client} = await start(t);
    const dedicated = shell.createBeforeShown({appId: settings['app-id'], client});
    dedicated.deferPlacement = true;
    dedicated.emit('shown');
    assert.equal(global.display.focus_window, dedicated);
    assert.notDeepEqual(dedicated.get_frame_rect(), shell.currentFrame());
    assertBar(true);
    dedicated.setFrame(shell.currentFrame());
    assertPlaced(dedicated, 1);
    assertBar(true);
});

for (const apps of [['foot'], ['other'], ['foot', 'other']]) {
    test(`preserves ordinary windows during launch, minimize, restore and exit: ${apps.join(' and ')}`, async t => {
        const {shell, extension} = await setup(t, JSON.stringify(settings));
        extension.enable();
        const ordinary = [];
        for (let i = 0; i < 3; i++) {
            assert.equal(global.get_window_actors().length, i);
            ordinary.push(shell.open({appId: apps[i % apps.length]}));
        }
        assert.equal(global.get_window_actors().length, 3);
        const original = ordinary.map(w => w.get_frame_rect());
        shell.press('F1');
        const dedicated = shell.open({appId: settings['app-id'], client: shell.launches[0].client});
        const assertOrdinary = () => {
            assert.deepEqual(ordinary.map(w => w.get_frame_rect()), original);
            assert.deepEqual(ordinary.map(w => w.changes), [[], [], []]);
        };
        assertOrdinary();
        shell.press('F1');
        assert.equal(dedicated.minimized, true);
        assertOrdinary();
        shell.press('F1');
        assert.equal(dedicated.minimized, false);
        assertOrdinary();
        shell.close(dedicated);
        shell.launches[0].exit(0);
        await setImmediate();
        assertOrdinary();
    });
}

for (const coverage of ['none', 'partial', 'complete']) {
    test(`raises the same blurred window with ${coverage} coverage`, async t => {
        const {shell, settings, client} = await start(t, 0);
        const dedicated = shell.open({appId: settings['app-id'], client});
        const ordinary = shell.open({screen: coverage === 'none' ? 1 : 0,
            mode: coverage === 'complete' ? 'maximized' : 'normal'});
        shell.focus(ordinary);
        const before = dedicated.get_frame_rect();
        shell.pointAt(1);
        shell.press('F1');
        assert.equal(global.display.focus_window, dedicated);
        assert.deepEqual(dedicated.get_frame_rect(), before);
        assert.deepEqual(commands(shell), [settings.command]);
        assert.deepEqual(ordinary.changes, []);
    });
}

test('ignores late show and placement notifications after disable', async t => {
    const {shell, extension, settings, client} = await start(t);
    const vanished = shell.createBeforeShown({appId: null, client});
    shell.close(vanished);
    vanished.setAppId(settings['app-id']);
    vanished.emit('shown');
    assert.deepEqual(vanished.changes, []);
    const pending = shell.createBeforeShown({appId: settings['app-id'], client});
    pending.deferPlacement = true;
    pending.emit('shown');
    assert.equal(shell.stageChildren.size, 1);
    extension.disable();
    pending.setFrame(shell.currentFrame());
    await setImmediate();
    assert.equal(shell.stageChildren.size, 0);
    assertBar(false);
});

for (const operation of ['move', 'enlarge', 'shrink', 'maximize', 'unmaximize', 'left placement', 'right placement']) {
    test(`allows ${operation} before the next focus or restore operation`, async t => {
        const {shell, settings, client} = await start(t, 1, {scale: 2});
        const dedicated = shell.open({appId: settings['app-id'], client});
        const before = dedicated.get_frame_rect();
        const tiled = operation === 'left placement' || operation === 'right placement';
        if (operation === 'maximize' || operation === 'unmaximize')
            dedicated.maximize(Meta.MaximizeFlags.BOTH);
        if (tiled)
            dedicated.maximize(Meta.MaximizeFlags.VERTICAL);
        if (operation === 'unmaximize')
            dedicated.unmaximize(Meta.MaximizeFlags.BOTH);
        const changed = operation === 'move' ? {x: 120, y: 80, width: 810, height: 620}
            : operation === 'shrink' ? {...before, width: 800}
                : operation === 'enlarge' ? {...before, width: before.width + 80}
                     : tiled ? {
                         x: before.x + (operation === 'right placement' ? 768 : 0), y: 29, width: 768, height: 930,
                     } : before;
        if (changed !== before)
            shell.manual(dedicated, changed);
        await setImmediate();
        assert.deepEqual(dedicated.get_frame_rect(), changed);
        assert.equal(dedicated.minimized, false);
        const maximized = operation === 'maximize' ? 3 : tiled ? 2 : 0;
        assert.equal(dedicated.get_maximized(), maximized);
        shell.focus(shell.open());
        shell.pointAt(operation === 'move' ? 1 : 0);
        const offset = dedicated.changes.length;
        shell.press('F1');
        await setImmediate();
        await setImmediate();
        assert.equal(global.display.focus_window, dedicated);
        assert.equal(dedicated.minimized, false);
        const restoration = dedicated.changes.slice(offset);
        assert.equal(restoration.some(([op, value]) => op === 'maximization' && value !== 0), false);
        assert.deepEqual(dedicated.get_frame_rect(),
            global.display.get_monitor_geometry(operation === 'move' ? 0 : 1));
        assert.equal(dedicated.get_maximized(), 0);
    });
}

for (const [id, phase, target, pointer, scale] of [
    ['B01', 'Idle', 0, 0, 1],
    ['B02', 'Starting', 1, 0, 2],
    ['B03', 'Minimized', 0, 0, 2],
    ['B04', 'Blurred', 1, 1, 1],
    ['B05', 'Idle', 0, 1, 2],
    ['B06', 'Minimized', 1, 0, 1],
    ['B07', 'Blurred', 0, 1, 2],
    ['B08', 'Focused', 0, 1, 1],
    ['B09', 'Idle', 1, 0, 1],
    ['B10', 'Focused', 1, 1, 2],
    ['B11', 'Starting', 0, 0, 1],
]) {
    test(`${id}: ${phase} uses the correct display when the pointer moves after the key notification`, async t => {
        const {shell, extension} = await setup(t, JSON.stringify(settings), {scale});
        const ordinary = shell.open({screen: target});
        shell.focus(ordinary);
        extension.enable();
        let dedicated;
        const appear = () => shell.open({appId: settings['app-id'], client: shell.launches[0].client});
        if (phase !== 'Idle') {
            shell.pointAt(target);
            shell.press('F1');
            await setImmediate();
            assert.deepEqual(commands(shell), [settings.command]);
            if (phase !== 'Starting') {
                dedicated = appear();
                await setImmediate();
                assertPlaced(dedicated, target);
                assert.equal(global.display.focus_window, dedicated);
                if (phase === 'Minimized') {
                    shell.press('F1');
                    await setImmediate();
                    assert.equal(dedicated.minimized, true);
                } else if (phase === 'Blurred') {
                    shell.focus(ordinary);
                    assert.equal(dedicated.minimized, false);
                }
            }
        }
        shell.pointAt(pointer);
        shell.press('F1');
        shell.pointAt(1 - pointer);
        await setImmediate();
        assert.deepEqual(commands(shell), [settings.command]);
        if (phase === 'Idle' || phase === 'Starting') {
            assert.equal(global.display.focus_window, ordinary);
            dedicated = appear();
            await setImmediate();
        }

        const expectedScreen = phase === 'Idle' || phase === 'Minimized' ? pointer : target;
        const expectedMinimized = phase === 'Focused';
        assertPlaced(dedicated, expectedScreen);
        assert.equal(dedicated.minimized, expectedMinimized);
        assert.equal(global.display.focus_window === dedicated, !expectedMinimized);
        assertBar(!expectedMinimized && expectedScreen === 1);
        assert.deepEqual(ordinary.changes, []);
    });
}
