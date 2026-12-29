import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import test from 'node:test';

const metadata = new URL('../metadata.json', import.meta.url);

test('distribution does not ship a dedicated GSettings schema or metadata reference', t => {
    const fields = JSON.parse(readFileSync(metadata, 'utf8'));
    const schemas = new URL('../schemas/', import.meta.url);
    const assets = existsSync(schemas) ? readdirSync(schemas, {recursive: true}) : [];
    t.diagnostic(JSON.stringify({metadata: fields, schemas: assets}));
    assert.equal(Object.hasOwn(fields, 'settings-schema'), false);
    assert.deepEqual(assets.filter(name => name.endsWith('.gschema.xml') || name.endsWith('gschemas.compiled')), []);
});

test('the installed extension does not expose a Shell preferences entry', () => {
    readFileSync(metadata, 'utf8');
    assert.equal(existsSync(new URL('../prefs.js', import.meta.url)), false);
});
