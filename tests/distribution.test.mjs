import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const metadata = new URL('../metadata.json', import.meta.url);

test('the extension schema defaults to a registration of foot only', t => {
    const schema = JSON.parse(readFileSync(metadata, 'utf8'))['settings-schema'];
    assert.equal(typeof schema, 'string');
    const schemas = fileURLToPath(new URL('../schemas/', import.meta.url));
    const scratch = mkdtempSync(fileURLToPath(new URL('./.schemas-', import.meta.url)));
    t.after(() => rmSync(scratch, {recursive: true}));
    const options = {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 5000,
        env: {
            PATH: process.env.PATH,
            LC_ALL: 'C',
            HOME: scratch,
            XDG_CONFIG_HOME: scratch,
            GSETTINGS_BACKEND: 'memory',
        },
    };
    execFileSync('glib-compile-schemas', ['--strict', '--targetdir', scratch, schemas], options);
    const gsettings = (verb, ...args) =>
        execFileSync('gsettings', ['--schemadir', scratch, verb, schema, ...args], options).trim();
    assert.equal(gsettings('range', 'app-ids'), 'type as');
    assert.equal(gsettings('get', 'app-ids'), "['foot']");
});

test('the installed extension does not expose a Shell preferences entry', () => {
    readFileSync(metadata, 'utf8');
    assert.equal(existsSync(new URL('../prefs.js', import.meta.url)), false);
});
