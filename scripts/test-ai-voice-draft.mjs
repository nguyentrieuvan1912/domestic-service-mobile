import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../src/hooks/useAiChatVoice.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

const state = [];
const requests = [];
const drafts = [];
let cursor = 0;
let onBuffer;
const react = {
  useRef(initial) {
    const index = cursor++;
    return state[index] ??= { current: initial };
  },
  useState(initial) {
    const index = cursor++;
    if (!(index in state)) state[index] = initial;
    return [state[index], value => { state[index] = value; }];
  },
  useEffect(effect) { effect(); },
  useCallback(callback) { return callback; },
};
const stream = { start: async () => {}, stop() {} };
const native = {
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  Keyboard: { dismiss() {} },
  Platform: { OS: 'android' },
};
const dependencies = {
  react,
  'react-native': native,
  'expo-router': { useFocusEffect() {} },
  'expo-audio': {
    AudioModule: { requestRecordingPermissionsAsync: async () => ({ granted: true }) },
    RecordingPresets: { HIGH_QUALITY: {} },
    useAudioRecorder: () => ({}),
  },
  'expo-speech': {},
  './useAiVoiceStream': { useAiVoiceStream: callback => { onBuffer = callback; return stream; } },
  '@/api/ai-voice': {
    discardVoice() {},
    transcribePcm: async () => ({ text: 'Vệ xinh máy lạnh lúc 8 giờ' }),
    refineVoiceText: (text, signal) => new Promise(resolve => requests.push({ text, signal, resolve })),
  },
};
const module = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  name => { assert.ok(name in dependencies, name); return dependencies[name]; }, module, module.exports);
const { useAiChatVoice } = module.exports;
const render = () => {
  cursor = 0;
  return useAiChatVoice('test-customer', text => drafts.push(text));
};
const settle = () => new Promise(resolve => setImmediate(resolve));
async function record() {
  await render().startRecording();
  onBuffer({ channels: 1, sampleRate: 16000, data: new Int16Array([100, -510, 1024]).buffer });
  await render().stopRecording();
  await settle();
}

await record();
assert.equal(requests.length, 1);
assert.equal(drafts.at(-1), requests[0].text, 'Original appears even while refinement is pending');
assert.equal(render().isBusy(), false, 'A pending refinement must not block editing or sending');
requests[0].resolve({ text: 'Vệ sinh máy lạnh lúc 8 giờ', corrected: true });
await settle();
assert.equal(drafts.at(-1), 'Vệ sinh máy lạnh lúc 8 giờ');
assert.equal(render().canCompare, true);
render().toggleOriginal();
assert.equal(drafts.at(-1), requests[0].text);

await record();
render().clearNotice();
assert.equal(requests[1].signal.aborted, true, 'Editing or sending cancels the refinement');
const before = drafts.length;
requests[1].resolve({ text: 'Kết quả trả muộn', corrected: true });
await settle();
assert.equal(drafts.length, before, 'A delayed correction cannot replace the edited or sent draft');
assert.equal(render().canCompare, false);
console.log('Voice draft checks passed: immediate editable text, correction comparison and stale-response rejection.');
