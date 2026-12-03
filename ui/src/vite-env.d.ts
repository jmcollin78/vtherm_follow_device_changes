/**
 * The Vite globals the tests and the bundle configuration rely on.
 *
 * `import.meta.glob` is Vite's, not the language's, so it has to be declared:
 * without this the test file that reads the drawing's source does not compile,
 * and a `@ts-expect-error` would hide the day the signature changes.
 */
/// <reference types="vite/client" />
