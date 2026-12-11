// Package web holds the browser client, embedded into the server binary.
package web

import "embed"

// FS is the web client: index.html, css, js, fonts and images.
//
//go:embed index.html favicon.svg manifest.webmanifest css js fonts img
var FS embed.FS
