SHELL := /bin/bash
.DEFAULT_GOAL := test

IMAGE := borderless-fullscreen-test:debian13
JS := $(wildcard *.js tests/*.js tests/*.mjs)
SH := $(wildcard tests/*.sh)
PY := $(wildcard tests/*.py)

.PHONY: pack clean check test-unit test-integration test docker-build docker-test

pack: $(filter-out extension.js prefs.js,$(wildcard *.js)) LICENSE
	mkdir -p dist
	gnome-extensions pack --force --out-dir=dist $(addprefix --extra-source=,$^) .

clean:
	rm -f dist/borderless-fullscreen@nejimakidoriiii.shell-extension.zip

check:
	@set -e; for file in $(JS); do node --check "$$file"; done
	@set -e; for file in $(SH); do bash -n "$$file"; done
	shellcheck $(SH) </dev/null
	python3 -B -c 'import pathlib, sys; [compile(pathlib.Path(p).read_bytes(), p, "exec") for p in sys.argv[1:]]' $(PY) </dev/null
	tsc --project tsconfig.json </dev/null

test-unit:
	timeout 45s node --test tests/*.test.mjs </dev/null
	timeout 15s python3 -B tests/test_observe_terminal.py </dev/null

test-integration:
	grep -qx VERSION_CODENAME=trixie /etc/os-release
	gnome-shell --version | grep -E '^GNOME Shell 48\.'
	dpkg-query -W -f='$${Package} $${Version}\n' gnome-shell libmutter-16-0 foot
	dpkg-query -W -f='$${Version}\n' libmutter-16-0 | grep -E '^48\.7([+~-]|$$)'
	timeout --kill-after=10s 320s bash tests/shell-smoke.sh "$(CURDIR)" </dev/null
	timeout --kill-after=10s 60s bash tests/shell-smoke.sh "$(CURDIR)" two-monitors </dev/null

test: check test-unit test-integration

docker-build:
	timeout --kill-after=15s 720s docker build --pull --no-cache --progress=plain -t "$(IMAGE)" . </dev/null
	docker image inspect --format '{{.Id}}' "$(IMAGE)" </dev/null

docker-test:
	docker image inspect --format '{{.Id}}' "$(IMAGE)" </dev/null
	timeout --kill-after=20s 400s docker run --rm --init --network=none "$(IMAGE)" make test </dev/null
