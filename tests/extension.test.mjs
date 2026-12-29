import assert from 'node:assert/strict';
import test from 'node:test';
import {configSuffix, createShell, homeConfigPath, layoutManager, loadExtension, Meta} from './shell-fixture.mjs';

async function setup(t, options) {
    const shell = createShell(t, options);
    const {default: Extension} = await loadExtension(t);
    const extension = new Extension({uuid: 'test@example.invalid'});
    return {shell, extension};
}

function barState(shell) {
    const {panelBox} = layoutManager;
    return {
        drawn: panelBox.visible && shell.panel.visible && panelBox.opacity > 0 && shell.panel.opacity > 0,
        picked: [panelBox, shell.panel].every(actor => actor.visible && !actor.hiddenFromPick) &&
            shell.panel.reactive,
    };
}

function assertBar(shell, hidden) {
    assert.deepEqual(barState(shell), {drawn: !hidden, picked: !hidden});
}

function assertPlacement(shell, window) {
    assert.deepEqual(window.get_frame_rect(), shell.currentFrame());
    assert.equal(window.get_maximized(), 0);
    assert.equal(window.fullscreen, false);
    assert.equal(window.actor.opacity, 255);
}

function windowState(window) {
    return {frame: window.get_frame_rect(), maximized: window.get_maximized(), fullscreen: window.is_fullscreen()};
}

async function setupConfig(t, options) {
    const {shell, extension} = await setup(t, options);
    t.mock.method(console, 'warn', (...args) => shell.config.warnings.push(args.map(String).join(' ')));
    return {shell, extension};
}

function observe(t, shell, label, windows, selected, before = new Map(), alreadyPlaced = new Set()) {
    const states = windows.map(window => {
        shell.focus(window);
        return {
            appId: window.appId,
            ...windowState(window),
            changes: window.changes.slice(before.get(window) ?? 0),
            bar: barState(shell),
        };
    });
    t.diagnostic(JSON.stringify({label, states, ...configHistory(shell)}));
    for (const [index, state] of states.entries()) {
        const targeted = selected.includes(state.appId);
        assert.deepEqual(state.bar, {drawn: !targeted, picked: !targeted}, `${label}: ${state.appId} bar`);
        if (!targeted || !alreadyPlaced.has(windows[index]) || state.changes.length > 0)
            assert.deepEqual(state.changes,
                targeted ? [['placement', shell.currentFrame()]] : [], `${label}: ${state.appId} placement`);
        if (targeted)
            assertPlacement(shell, windows[index]);
    }
    return states;
}

function configHistory(shell) {
    const {operations, oldSettingsOperations, warnings} = shell.config;
    return {operations, oldSettingsOperations, warnings};
}

function assertReads(shell, paths) {
    assert.deepEqual(shell.config.operations, paths.map(path => ['read', path]));
}

function changeOffsets(windows) {
    return new Map(windows.map(window => [window, window.changes.length]));
}

for (const [label, xdg, path] of [
    ['absolute', '/cfg', `/cfg/${configSuffix}`],
    ['unset', undefined, homeConfigPath],
    ['empty', '', homeConfigPath],
    ['relative', 'cfg', homeConfigPath],
]) {
    test(`reads only the selected config once with ${label} XDG_CONFIG_HOME`, async t => {
        const {shell, extension} = await setupConfig(t);
        if (xdg !== undefined)
            shell.config.environment.set('XDG_CONFIG_HOME', xdg);
        for (const candidate of [homeConfigPath, `/cfg/${configSuffix}`, `cfg/${configSuffix}`])
            shell.editConfig(candidate, JSON.stringify({'app-ids': [path === candidate ? 'foot' : 'other']}));
        const existing = ['foot', 'other'].map(appId => shell.add({appId}));
        assertReads(shell, []);
        extension.enable();
        observe(t, shell, 'enabled', [...existing, shell.open({appId: 'other'})], ['foot']);
        extension.disable();
        assertReads(shell, [path]);
        assert.deepEqual(shell.config.warnings, []);
    });
}

test('matches literal app IDs and ignores unknown keys and duplicate entries', async t => {
    const {shell, extension} = await setupConfig(t);
    const ids = ['', ' A ', 'other', 'A', ' a ', 'foot'];
    const files = [
        {'app-ids': ['', ' A ', ' A ', 'other'], unknown: ['foot']},
        {'app-ids': ['', ' A ', ' A ', 'other']},
        {'app-ids': ['', ' A ', 'other'], unknown: ['foot']},
    ];
    let baseline;
    for (const [index, config] of files.entries()) {
        shell.editConfig(homeConfigPath, JSON.stringify(config));
        const windows = ids.map(appId => shell.add({appId}));
        extension.enable();
        const states = observe(t, shell, `literal ID comparison ${index + 1}`, windows, ['', ' A ', 'other']);
        if (baseline === undefined)
            baseline = states;
        else
            assert.deepEqual(states, baseline);
        extension.disable();
        assertReads(shell, Array(index + 1).fill(homeConfigPath));
        assert.deepEqual(shell.config.warnings, []);
        for (const window of windows)
            shell.close(window);
    }
});

for (const [contents, selected, rejected] of [
    ['{"app-ids":["sample"]}', 'sample', 'foot'],
    ['{"app-ids":["other"],"unknown":["foot"]}', 'other', 'foot'],
    ['{"app-ids":["foot"],"unknown":["other"]}', 'foot', 'other'],
]) {
    test(`registers only ${selected} from app-ids`, async t => {
        const {shell, extension} = await setupConfig(t);
        shell.editConfig(homeConfigPath, contents);
        const windows = [selected, rejected].map(appId => shell.add({appId}));
        extension.enable();
        observe(t, shell, 'enabled', windows, [selected]);
        extension.disable();
        assertReads(shell, [homeConfigPath]);
        assert.deepEqual(shell.config.warnings, []);
    });
}

for (const [label, contents] of [
    ['missing file', undefined],
    ['read error', new Error('Permission denied')],
    ['malformed JSON', '{'],
    ['array root', '[]'],
    ['null root', 'null'],
    ['missing key', '{}'],
    ['non-array app-ids', '{"app-ids":"foot"}'],
    ['mixed element types', '{"app-ids":["sample",null]}'],
]) {
    test(`warns and excludes existing and new windows for ${label}`, async t => {
        const {shell, extension} = await setupConfig(t, {apps: ['other']});
        const ids = ['other', 'foot', 'sample'];
        const existing = ids.map(appId => shell.add({appId}));
        extension.enable();
        observe(t, shell, 'valid initial config', existing, ['other']);
        assert.deepEqual(shell.config.warnings, []);
        extension.disable();
        shell.editConfig(homeConfigPath, contents);
        const before = changeOffsets(existing);
        extension.enable();
        const opened = ids.map(appId => shell.open({appId}));
        observe(t, shell, label, [...existing, ...opened], [], before);
        extension.disable();
        assert.ok(shell.config.warnings.length > 0, 'invalid config must warn');
        assertReads(shell, [homeConfigPath, homeConfigPath]);
    });
}

test('file edits keep the active registration until re-enable, including invalid and repaired JSON', async t => {
    const {shell, extension} = await setupConfig(t);
    const ids = ['foot', 'other'];
    const windows = ids.map(appId => shell.add({appId}));
    let active = ['foot'];
    extension.enable();
    observe(t, shell, 'initial config', windows, active);
    assert.deepEqual(shell.config.warnings, []);
    assertReads(shell, [homeConfigPath]);

    let enables = 1;
    for (const [label, contents, next] of [
        ['other', '{"app-ids":["other"]}', ['other']],
        ['invalid', '{', []],
        ['repaired foot', '{"app-ids":["foot"]}', ['foot']],
    ]) {
        const beforeEdit = changeOffsets(windows);
        const warnings = [...shell.config.warnings];
        shell.editConfig(homeConfigPath, contents);
        const existing = windows.map(window => {
            shell.focus(window);
            return {appId: window.appId, ...windowState(window), bar: barState(shell),
                changes: window.changes.slice(beforeEdit.get(window))};
        });
        t.diagnostic(JSON.stringify({label: `existing windows after edit to ${label}`, existing, ...configHistory(shell)}));
        for (const {appId, bar, changes} of existing) {
            const targeted = active.includes(appId);
            assert.deepEqual(bar, {drawn: !targeted, picked: !targeted});
            assert.deepEqual(changes, []);
        }
        const edited = ids.map(appId => shell.open({appId}));
        observe(t, shell, `edited to ${label}, still enabled`, edited, active);
        windows.push(...edited);
        assert.deepEqual(shell.config.warnings, warnings);
        assertReads(shell, Array(enables).fill(homeConfigPath));

        extension.disable();
        assertBar(shell, false);
        assertReads(shell, Array(enables).fill(homeConfigPath));
        const beforeEnable = changeOffsets(windows);
        const alreadyPlaced = new Set(windows.filter(window =>
            Object.entries(shell.currentFrame()).every(([key, value]) => window.frame[key] === value)));
        extension.enable();
        enables++;
        const opened = ids.map(appId => shell.open({appId}));
        observe(t, shell, `re-enabled with ${label}`, [...windows, ...opened], next, beforeEnable, alreadyPlaced);
        windows.push(...opened);
        assertReads(shell, Array(enables).fill(homeConfigPath));
        if (label === 'invalid')
            assert.ok(shell.config.warnings.length > warnings.length);
        else
            assert.deepEqual(shell.config.warnings, warnings);
        active = next;
    }
    extension.disable();
    assertReads(shell, Array(enables).fill(homeConfigPath));
});

for (const [label, contents, selected] of [
    ['missing JSON', undefined, []],
    ['valid JSON', '{ "app-ids": ["other"] }\n', ['other']],
    ['invalid JSON', '{', []],
]) {
    test(`leaves the user's files and legacy registration untouched with ${label}`, async t => {
        const {shell, extension} = await setupConfig(t);
        shell.editConfig(homeConfigPath, contents);
        const before = structuredClone(shell.config.files);
        const windows = ['foot', 'other'].map(appId => shell.add({appId}));
        extension.enable();
        observe(t, shell, label, windows, selected);
        extension.disable();
        assertReads(shell, [homeConfigPath]);
        assert.deepEqual(shell.config.files, before);
        assert.deepEqual(shell.config.oldSettingsOperations, []);
    });
}

const selectionCases = [
    ['P07 initial foot', ['foot'], 'foot', 'primary', 'normal', 'existing', true],
    ['initial footclient', ['foot'], 'footclient', 'primary', 'normal', 'existing', false],
    ['empty registration', [], 'foot', 'primary', 'normal', 'existing', false],
    ['two registrations: foot', ['foot', 'footclient'], 'foot', 'primary', 'normal', 'existing', true],
    ['two registrations: footclient', ['foot', 'footclient'], 'footclient', 'primary', 'normal', 'existing', true],
    ['unregistered maximized Firefox', ['foot'], 'firefox', 'primary', 'maximized', 'existing', false],
    ['secondary normal foot', ['foot'], 'foot', 'secondary', 'normal', 'existing', false],
    ['primary fullscreen foot', ['foot'], 'foot', 'primary', 'full', 'existing', false],
    ['primary left-tiled foot', ['foot'], 'foot', 'primary', 'left', 'existing', false],
    ['primary right-tiled foot', ['foot'], 'foot', 'primary', 'right', 'existing', false],
    ['P01 new primary fullscreen foot', ['foot'], 'foot', 'primary', 'full', 'new', false],
    ['P02 existing secondary left-tiled foot', ['foot'], 'foot', 'secondary', 'left', 'existing', false],
    ['P03 existing primary right-tiled footclient', ['foot'], 'footclient', 'primary', 'right', 'existing', false],
    ['P04 new secondary right-tiled footclient', ['foot'], 'footclient', 'secondary', 'right', 'new', false],
    ['P05 new secondary normal footclient', ['foot'], 'footclient', 'secondary', 'normal', 'new', false],
    ['P06 existing primary maximized footclient', ['foot'], 'footclient', 'primary', 'maximized', 'existing', false],
    ['P08 existing secondary right-tiled foot', ['foot'], 'foot', 'secondary', 'right', 'existing', false],
    ['P09 new primary left-tiled footclient', ['foot'], 'footclient', 'primary', 'left', 'new', false],
    ['P10 new secondary maximized foot', ['foot'], 'foot', 'secondary', 'maximized', 'new', false],
    ['P11 existing secondary fullscreen footclient', ['foot'], 'footclient', 'secondary', 'full', 'existing', false],
];

for (const [name, apps, appId, screen, mode, timing, selected] of selectionCases) {
    test(`selection: ${name}`, async t => {
        const {shell, extension} = await setup(t, {apps, scale: 1.25});
        const options = {appId, screen: screen === 'primary' ? 1 : 0, mode};
        if (timing === 'new')
            extension.enable();
        const window = shell.add(options);
        const before = windowState(window);
        if (timing === 'existing')
            extension.enable();
        else
            shell.map(window);

        const after = windowState(window);
        if (selected)
            assertPlacement(shell, window);
        else {
            assert.deepEqual(after, before);
            assert.deepEqual(window.changes, []);
        }
        assertBar(shell, false);
        shell.focus(window);
        assertBar(shell, selected);
        t.diagnostic(JSON.stringify({apps, appId, screen, mode, timing, before, after, barOnInput: barState(shell)}));
    });
}

test('duplicate registration applies the same placement and panel state as one entry', async t => {
    const {shell, extension} = await setup(t);
    const window = shell.add({mode: 'maximized'});
    const initialFrame = window.get_frame_rect();
    shell.focus(window);

    extension.enable();
    assertPlacement(shell, window);
    assertBar(shell, true);
    const single = structuredClone(window.changes);
    const expected = {window: windowState(window), barOnInput: barState(shell)};
    t.diagnostic(JSON.stringify({apps: ['foot'], ...expected, changes: single}));
    extension.disable();
    window.setFrame(initialFrame);
    window.maximize(Meta.MaximizeFlags.BOTH);
    window.changes.length = 0;
    shell.setApps(['foot', 'foot']);
    extension.enable();

    assertPlacement(shell, window);
    assertBar(shell, true);
    assert.deepEqual(window.changes, single);
    const duplicate = {window: windowState(window), barOnInput: barState(shell)};
    assert.deepEqual(duplicate, expected);
    t.diagnostic(JSON.stringify({apps: ['foot', 'foot'], ...duplicate, changes: window.changes}));
});

test('registration edits affect existing and new windows only on re-enable', async t => {
    const {shell, extension} = await setupConfig(t);
    const existing = shell.add();
    const client = shell.add({appId: 'footclient'});
    const clientBefore = windowState(client);
    let opened;
    function record(step, apps) {
        t.diagnostic(JSON.stringify({
            step, apps, existing: windowState(existing), client: windowState(client),
            opened: opened && windowState(opened), barOnInput: barState(shell), ...configHistory(shell),
        }));
    }
    shell.focus(existing);
    extension.enable();
    assertPlacement(shell, existing);
    assertBar(shell, true);
    record('foot input on initial enable', ['foot']);
    shell.focus(client);
    assertBar(shell, false);
    assert.deepEqual(windowState(client), clientBefore);
    record('footclient input on initial enable', ['foot']);

    shell.focus(existing);
    shell.setApps([]);
    assertBar(shell, true);
    record('existing foot keeps input after editing to empty', []);
    opened = shell.open();
    assertPlacement(shell, opened);
    shell.focus(opened);
    assertBar(shell, true);
    record('new foot input after editing to empty', []);
    shell.focus(existing);
    assertBar(shell, true);
    record('existing foot input after editing to empty', []);

    extension.disable();
    const before = [existing.changes.length, opened.changes.length];
    extension.enable();
    assertBar(shell, false);
    record('existing foot input after enabling empty', []);
    shell.focus(opened);
    assertBar(shell, false);
    record('previously opened foot input after enabling empty', []);
    shell.focus(client);
    assertBar(shell, false);
    assert.deepEqual(windowState(client), clientBefore);
    record('footclient input after enabling empty', []);
    assert.deepEqual([existing.changes.length, opened.changes.length], before);
    observe(t, shell, 'new windows with empty registration', [shell.open(), shell.open({appId: 'footclient'})], []);
    assert.deepEqual(shell.config.warnings, []);

    extension.disable();
    shell.setApps(['foot', 'footclient']);
    extension.enable();
    assertPlacement(shell, client);
    assertBar(shell, true);
    record('footclient input after enabling both registrations', ['foot', 'footclient']);
    shell.focus(existing);
    assertPlacement(shell, existing);
    assertBar(shell, true);
    record('foot input after enabling both registrations', ['foot', 'footclient']);
    extension.disable();
    assertReads(shell, Array(3).fill(homeConfigPath));
});

for (const [timing, mode, scale] of [
    ['existing', 'normal', 1],
    ['existing', 'maximized', 1.25],
    ['new', 'normal', 1],
    ['new', 'maximized', 1.25],
]) {
    test(`placement: ${timing} ${mode} window uses the primary rectangle`, async t => {
        const {shell, extension} = await setup(t, {scale});
        const window = timing === 'existing' ? shell.add({mode}) : null;
        extension.enable();
        assertPlacement(shell, window ?? shell.open({mode}));
    });
}

test('focus changes toggle drawing and picking without geometry operations', async t => {
    const {shell, extension} = await setup(t);
    const a = shell.add();
    const b = shell.add();
    const firefox = shell.add({appId: 'firefox', mode: 'maximized'});
    const otherScreen = shell.add({screen: 0});
    const fullscreen = shell.add({appId: 'other', mode: 'full'});
    shell.focus(firefox);
    extension.enable();
    assertPlacement(shell, a);
    assertPlacement(shell, b);
    assertBar(shell, false);
    const windows = [a, b, firefox, otherScreen, fullscreen];
    const windowHistory = windows.map(window => structuredClone(window.changes));
    const baseline = windows.map(windowState);
    const geometryEvents = [];
    for (const [index, window] of windows.entries()) {
        for (const event of ['position-changed', 'size-changed'])
            window.connect(event, () => geometryEvents.push({index, event, state: windowState(window)}));
    }
    assert.deepEqual(shell.panelGeometryChanges, []);

    const labels = ['A', 'B', 'X', 'secondary', 'fullscreen'];
    t.diagnostic(JSON.stringify({input: 'X', windows: baseline, labels, barOnInput: barState(shell)}));
    for (const [window, hidden] of [
        [a, true], [b, true], [firefox, false], [b, true], [a, true], [firefox, false],
        [a, true], [otherScreen, false], [a, true],
    ]) {
        shell.focus(window);
        assertBar(shell, hidden);
        assert.deepEqual(shell.panelGeometryChanges, []);
        assert.deepEqual(windows.map(window => window.changes), windowHistory);
        assert.deepEqual(geometryEvents, []);
        const states = windows.map(windowState);
        assert.deepEqual(states, baseline);
        t.diagnostic(JSON.stringify({input: labels[windows.indexOf(window)], windows: states,
            labels, barOnInput: barState(shell)}));
    }

    layoutManager.panelBox.hide();
    shell.focus(fullscreen);
    assert.deepEqual(barState(shell), {drawn: false, picked: false});
    assert.equal(layoutManager.panelBox.visible, false);
    layoutManager.panelBox.show();
    assertBar(shell, false);
    assert.deepEqual(shell.panelGeometryChanges, []);
    assert.deepEqual(windows.map(window => window.changes), windowHistory);
    assert.deepEqual(geometryEvents, []);
    assert.deepEqual(windows.map(windowState), baseline);
});

test('stage key focus diverts input while the display still focuses a target', async t => {
    const {shell, extension} = await setup(t);
    const a = shell.add();
    shell.focus(a);
    extension.enable();
    assertBar(shell, true);

    shell.divertKeys(shell.panel);
    assertBar(shell, false);
    shell.divertKeys(null);
    assertBar(shell, true);
    shell.grabStage(shell.panel);
    assertBar(shell, false);
    shell.grabStage(null);
    assertBar(shell, true);
    shell.focus(null);
    assertBar(shell, false);
});

test('a new window is placed when shown without waiting for a painted frame', async t => {
    const {shell, extension} = await setup(t);
    extension.enable();
    const window = shell.createBeforeShown();
    shell.focus(window);
    assertBar(shell, false);

    window.emit('shown');
    assertPlacement(shell, window);
    assertBar(shell, true);
});

test('closing a new window before it is shown cancels placement', async t => {
    const {shell, extension} = await setup(t);
    extension.enable();
    const window = shell.createBeforeShown();
    shell.close(window);
    window.emit('shown');
    assert.deepEqual(window.changes, []);
    assertBar(shell, false);
});

for (const end of ['placement', 'close', 'manual', 'stop', 'disable', 'request failure']) {
    test(`background placement releases its transparent clone on ${end}`, async t => {
        const {shell, extension} = await setup(t);
        const x = shell.add({appId: 'unregistered'});
        shell.focus(x);
        extension.enable();
        const a = shell.createBeforeShown();
        a.deferPlacement = true;
        if (end === 'request failure') {
            a.move_resize_frame = () => {
                assert.equal(shell.stageChildren.size, 1);
                throw new Error('placement failed');
            };
            assert.throws(() => a.emit('shown'), /placement failed/);
        } else {
            a.emit('shown');
            assert.equal(shell.stageChildren.size, 1);
            const [clone] = shell.stageChildren;
            assert.equal(clone.source, a.actor);
            assert.equal(clone.opacity, 0);
            assert.equal(clone.reactive, false);
            assertBar(shell, false);
            switch (end) {
            case 'placement':
                a.setFrame(shell.currentFrame());
                break;
            case 'close':
                shell.close(a);
                break;
            case 'manual':
                a.maximize(Meta.MaximizeFlags.BOTH);
                break;
            case 'stop':
                shell.changeMonitors(shell.monitors, 0);
                break;
            case 'disable':
                extension.disable();
                break;
            }
        }
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(shell.stageChildren.size, 0);
        assertBar(shell, false);
    });
}

test('late placement commits do not resume control after stop or disable', async t => {
    const {shell, extension} = await setup(t);
    const a = shell.add();
    a.deferPlacement = true;
    shell.focus(a);
    extension.enable();
    assertBar(shell, false);
    a.setFrame({...shell.currentFrame(), height: 910});
    assertBar(shell, false);
    a.setFrame(shell.currentFrame());
    assertBar(shell, true);
    assert.equal(a.changes.length, 1);

    const b = shell.createBeforeShown();
    b.deferPlacement = true;
    b.emit('shown');
    const c = shell.createBeforeShown();
    shell.changeMonitors(shell.monitors, 0);
    assertBar(shell, false);
    c.emit('shown');
    b.setFrame(a.get_frame_rect());
    shell.focus(b);
    assertBar(shell, false);
    assert.deepEqual(c.changes, []);

    extension.disable();
    extension.enable();
    const d = shell.createBeforeShown();
    d.deferPlacement = true;
    d.emit('shown');
    shell.focus(d);
    extension.disable();
    d.setFrame(shell.currentFrame());
    assertBar(shell, false);
    assert.equal(d.changes.length, 1);
});

test('opening and closing background windows do not change panel ownership', async t => {
    const {shell, extension} = await setup(t);
    const firefox = shell.add({appId: 'firefox'});
    shell.focus(firefox);
    extension.enable();

    const background = shell.open();
    assertPlacement(shell, background);
    assertBar(shell, false);
    shell.close(background);
    assertBar(shell, false);
    const a = shell.open();
    shell.focus(a);
    assertBar(shell, true);
    const b = shell.open();
    assertPlacement(shell, b);
    assertBar(shell, true);
    shell.close(b);
    assertBar(shell, true);
    shell.close(a);
    assertBar(shell, false);
});

for (const [operation, delta, maximize] of [
    ['move', {x: 20}, false],
    ['grow', {width: 20}, false],
    ['shrink', {height: -20}, false],
    ['maximize', {}, true],
]) {
    test(`manual ${operation} excludes only that window until re-enable`, async t => {
        const {shell, extension} = await setup(t);
        const a = shell.add();
        const b = shell.add();
        shell.focus(a);
        extension.enable();
        assertBar(shell, true);
        const manualFrame = a.get_frame_rect();
        for (const [key, amount] of Object.entries(delta))
            manualFrame[key] += amount;

        shell.manual(a, manualFrame, maximize);
        const manualState = [a.get_frame_rect(), a.get_maximized()];
        assertBar(shell, false);
        shell.focus(b);
        assertBar(shell, true);
        shell.focus(a);
        assertBar(shell, false);
        assert.deepEqual([a.get_frame_rect(), a.get_maximized()], manualState);

        extension.disable();
        extension.enable();
        assertPlacement(shell, a);
        assertBar(shell, true);
    });
}

test('a new window with the same app-id is eligible after the excluded window closes', async t => {
    const {shell, extension} = await setup(t);
    const a = shell.add();
    shell.focus(a);
    extension.enable();
    shell.manual(a, {...a.get_frame_rect(), y: 71}, false);
    assertBar(shell, false);

    shell.close(a);
    const replacement = shell.open();
    shell.focus(replacement);
    assertPlacement(shell, replacement);
    assertBar(shell, true);
});

for (const [change, apply] of [
    ['topology', (shell, monitors) => shell.changeMonitors([monitors[0]], 0)],
    ['primary monitor', (shell, monitors) => shell.changeMonitors(monitors, 0)],
    ['resolution', (shell, monitors) => shell.changeMonitors([monitors[0], {...monitors[1], width: 1400}], 1)],
    ['scale', (shell, monitors) => shell.changeMonitors([monitors[0], {...monitors[1], geometry_scale: 1.5}], 1)],
]) {
    test(`${change} stops existing and new control until re-enable`, async t => {
        const {shell, extension} = await setup(t);
        const a = shell.add({mode: 'maximized'});
        const onOtherScreen = shell.add({screen: 0});
        shell.focus(a);
        extension.enable();
        assertBar(shell, true);

        apply(shell, shell.monitors);
        assertBar(shell, false);
        const duringStop = shell.open();
        shell.focus(duringStop);
        assertBar(shell, false);
        assert.deepEqual(duringStop.changes, []);
        shell.changeMonitors(shell.monitors, 1);
        shell.focus(a);
        assertBar(shell, false);
        const afterReturn = shell.open();
        shell.focus(afterReturn);
        assertBar(shell, false);
        assert.deepEqual(afterReturn.changes, []);

        shell.changeMonitors(shell.monitors, 0);
        shell.focus(onOtherScreen);
        extension.disable();
        extension.enable();
        assertPlacement(shell, onOtherScreen);
        assertBar(shell, true);
        assert.deepEqual(afterReturn.changes, []);
    });
}

test('disable restores drawing and picking without restoring terminal geometry or maximization', async t => {
    const {shell, extension} = await setup(t);
    const window = shell.add({mode: 'maximized'});
    shell.focus(window);
    extension.enable();
    assertPlacement(shell, window);
    assertBar(shell, true);
    const frame = window.get_frame_rect();
    const history = structuredClone(window.changes);

    extension.disable();
    assertBar(shell, false);
    assert.deepEqual(window.get_frame_rect(), frame);
    assert.equal(window.get_maximized(), 0);
    assert.deepEqual(window.changes, history);
    const opened = shell.open();
    shell.focus(opened);
    assert.deepEqual(opened.changes, []);
    assertBar(shell, false);
});
