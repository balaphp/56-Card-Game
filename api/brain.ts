// A worker: a virtual player thinks here, so that the server keeps answering everybody meanwhile.
import { botMove } from "./game.ts";
declare const self: Worker;
self.onmessage = e => { const { id, view, ms } = e.data; self.postMessage({ id, move: botMove(view, ms) }); };
