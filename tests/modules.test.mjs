import assert from 'node:assert/strict';
import test from 'node:test';

import {PanelPresentation} from '../panel.js';
import {hasPlacement, requestPlacement, restoreNormalState} from '../placement.js';
import {createShell, Shell} from './shell-fixture.mjs';

test('a placement request is not treated as a confirmed client rectangle', t => {
    const shell = createShell(t);
    const window = shell.add({mode: 'maximized'});
    const requested = {x: 1579, y: 37, width: 1382, height: 891};
    window.deferPlacement = true;

    restoreNormalState(window);
    requestPlacement(window, requested);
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
