import * as bindings from '@ballot/domain-wasm';
import wasmModule from '@ballot/domain-wasm/domain.wasm';

let ready = false;

/** The Rust domain core, instantiated once per isolate. */
export function domainCore(): typeof bindings {
  if (!ready) {
    bindings.initSync({ module: wasmModule });
    ready = true;
  }

  return bindings;
}
