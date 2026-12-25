#!/usr/bin/env bash
# Low-concurrency ARM64 build on Ubuntu. Generate android/ with Expo first.
set -eu
cd "$(dirname "$0")/../android"
case "${1:-debug}" in
  debug) variant=Debug ;;
  release) variant=Release ;;
  *) echo "Kullanım: $0 [debug|release]" >&2; exit 2 ;;
esac
export NODE_ENV=production
export JAVA_TOOL_OPTIONS="${JAVA_TOOL_OPTIONS:-} -XX:ActiveProcessorCount=2"
export CMAKE_BUILD_PARALLEL_LEVEL=1
exec taskset -c 0,1 ./gradlew "app:assemble$variant" \
  -PreactNativeArchitectures=arm64-v8a --max-workers=1 --no-parallel --no-daemon \
  -Pkotlin.compiler.execution.strategy=in-process \
  "-Dorg.gradle.jvmargs=-Xmx1800m -XX:MaxMetaspaceSize=512m -XX:ActiveProcessorCount=2"
