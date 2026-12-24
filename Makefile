# 50 Hz build helpers.
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
BIN     := bin/50hz
GOFLAGS := -trimpath -buildvcs=false
LDFLAGS := -s -w -X main.version=$(VERSION)

# CGO must be off: the sandbox uses syscall.AllThreadsSyscall, which is only
# available in cgo-free binaries. The result is a fully static executable.
export CGO_ENABLED=0

.PHONY: all build test vet i18n-check run dev certs install uninstall simcheck cover clean

all: build

build:
	go build $(GOFLAGS) -ldflags '$(LDFLAGS)' -o $(BIN) ./cmd/50hz

test: vet i18n-check
	go test ./...

# every text has a Swedish translation (needs node)
i18n-check:
	node --test tools/i18n.test.mjs

vet:
	go vet ./...
	GOOS=darwin GOARCH=arm64 go vet ./...

# make run PORT=9000
PORT ?= 8050
run: build
	$(BIN) -port $(PORT) -data-dir data

# serves web/ from disk: edit JS/CSS and reload the browser
dev: build
	$(BIN) -port $(PORT) -data-dir data -static-dir web -log-level debug -sandbox=false

certs:
	scripts/gen-selfsigned.sh -o tls/50hz

install: build
	sudo scripts/install.sh -b $(BIN)

uninstall:
	sudo scripts/install.sh --uninstall

# a bot plays every level headless with the real simulation (needs node)
DIFF ?= normal
simcheck:
	go run ./tools/dumplevels > /tmp/50hz-levels.json
	node tools/simcheck.mjs /tmp/50hz-levels.json $(DIFF)

# 960x600 cover for the arcade launcher (needs node + playwright, server running)
cover:
	node tools/cover.mjs http://localhost:$(PORT)/ web/img/cover.jpg
	cp web/img/cover.jpg deploy/arcade/50hz.jpg

clean:
	rm -rf bin data tls
