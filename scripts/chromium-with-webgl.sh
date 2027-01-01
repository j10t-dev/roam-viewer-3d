#!/bin/sh
# Chromium as the page tests start it, which leaves out the graphics card, but with WebGL drawn by the processor.
for name in google-chrome google-chrome-stable chromium chromium-browser chrome; do
	if command -v "$name" >/dev/null; then exec "$name" "$@" --enable-unsafe-swiftshader; fi
done
echo "No Chrome or Chromium on the PATH" >&2
exit 1
