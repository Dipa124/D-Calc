// Compiles the Rust core to WebAssembly and puts it where the web app reads it.
import { execFileSync } from 'node:child_process'
import { copyFileSync, statSync } from 'node:fs'

const target = 'wasm32-unknown-unknown'
execFileSync('cargo', ['build', '--release', '--locked', '--target', target, '--manifest-path', 'core/Cargo.toml'], { stdio: 'inherit' })
const out = 'src/wasm/dcalc_core.wasm'
copyFileSync(`core/target/${target}/release/dcalc_core.wasm`, out)
console.log(`${out}: ${(statSync(out).size / 1024).toFixed(0)} KB`)
