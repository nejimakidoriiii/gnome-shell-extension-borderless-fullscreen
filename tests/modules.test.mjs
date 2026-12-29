import assert from 'node:assert/strict';
import test from 'node:test';

import {WindowController} from '../controller.js';
import {PanelPresentation} from '../panel.js';
import {hasPlacement, requestPlacement} from '../placement.js';
import {isCandidate} from '../selection.js';
import {createShell, layoutManager, Meta, Shell} from './shell-fixture.mjs';

test('selection requires the exact registered Wayland app ID and a permitted initial state', t => {
    const shell = createShell(t);
    const registered = new Set(['foot']);
    assert.equal(isCandidate(registered, shell.add(), 1, Meta), true);
    assert.equal(isCandidate(registered, shell.add({mode: 'maximized'}), 1, Meta), true);
    assert.equal(isCandidate(registered, shell.add({appId: 'foot-other'}), 1, Meta), false);
    assert.equal(isCandidate(registered, shell.add({mode: 'left'}), 1, Meta), false);
    assert.equal(isCandidate(registered, shell.add({screen: 0}), 1, Meta), false);
});

test('a placement request is not treated as a confirmed client rectangle', t => {
    const shell = createShell(t);
    const window = shell.add({mode: 'maximized'});
    const requested = {x: 1579, y: 37, width: 1382, height: 891};
    window.deferPlacement = true;

    requestPlacement(window, requested, Meta.MaximizeFlags.BOTH);
    assert.deepEqual(window.changes, [['maximization', 0], ['placement', requested]]);
    assert.equal(hasPlacement(window, requested), false);
    window.setFrame(requested);
    assert.equal(hasPlacement(window, requested), true);
});

test('panel suppression restores the previous opacity without forcing visibility', t => {
    const {panel} = createShell(t);
    panel.opacity = 127;
    const presentation = new PanelPresentation(panel, Shell.util_set_hidden_from_pick);

    presentation.setSuppressed(true);
    presentation.setSuppressed(true);
    assert.equal(panel.opacity, 0);
    assert.equal(panel.hiddenFromPick, true);

    panel.hide();
    presentation.setSuppressed(false);
    assert.equal(panel.opacity, 127);
    assert.equal(panel.hiddenFromPick, false);
    assert.equal(panel.visible, false);
});

test('window control stops accepting shown and focus changes after stop', t => {
    const shell = createShell(t);
    const bar = new PanelPresentation(layoutManager.panelBox, Shell.util_set_hidden_from_pick);
    const controller = new WindowController({
        layout: layoutManager,
        display: global.display,
        stage: global.stage,
        panel: bar,
        meta: Meta,
        registered: new Set(['foot']),
        keepPainting() {
            assert.fail('This scenario must not create a placement clone');
        },
    });
    const existing = shell.add();
    shell.focus(existing);
    controller.start(global.get_window_actors());
    assert.equal(layoutManager.panelBox.opacity, 0);

    const pending = shell.createBeforeShown();
    controller.stop();
    pending.emit('shown');
    shell.focus(pending);
    assert.deepEqual(pending.changes, []);
    assert.equal(layoutManager.panelBox.opacity, 255);
    assert.equal(layoutManager.panelBox.hiddenFromPick, false);
});
