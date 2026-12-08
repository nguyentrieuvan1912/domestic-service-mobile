import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire, Module } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
Module._extensions['.ts'] = (module, filename) => module._compile(
  ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  filename,
);

const { installFormDataPatch } = require('../node_modules/expo/src/winter/FormData.ts');
const { convertFormDataAsync } = require('../node_modules/expo/src/winter/fetch/convertFormData.ts');
globalThis.FormData = installFormDataPatch(class {
  _parts = [];
});

const originalPhoto = '/picker/photo.unusual';
const convertedPhoto = '/cache/photo.jpg';
const originalVideo = '/picker/clip';
const jpegBytes = Uint8Array.of(255, 216, 255, 217);
const disk = new Map([[originalVideo, Uint8Array.of(1, 2, 3)]]);
class File {
  constructor(...parts) { this.uri = parts.join('/'); }
  get name() { return this.uri.split('/').at(-1); }
  get type() {
    if (this.name.endsWith('.jpg')) return 'image/jpeg';
    if (this.name.endsWith('.mp4')) return 'video/mp4';
    return '';
  }
  get size() { return disk.get(this.uri)?.length ?? 0; }
  get exists() { return disk.has(this.uri); }
  bytes() { return disk.get(this.uri); }
  copy(destination) { disk.set(destination.uri, disk.get(this.uri)); }
  delete() { disk.delete(this.uri); }
}

let request;
let serverStatus = 'OPEN';
const dependencies = {
  'react-native': { Platform: { OS: 'android' } },
  'expo-file-system': { File, Paths: { cache: '/cache' } },
  'expo-image-manipulator': {
    SaveFormat: { JPEG: 'jpeg' },
    ImageManipulator: {
      manipulate(uri) {
        assert.equal(uri, originalPhoto);
        return {
          resize(options) { assert.deepEqual(options, { width: 2560 }); },
          async renderAsync() {
            return {
              async saveAsync(options) {
                assert.equal(options.format, 'jpeg');
                disk.set(convertedPhoto, jpegBytes);
                return { uri: convertedPhoto };
              },
            };
          },
        };
      },
    },
  },
  './operations': {
    async operationRequest(service, path, method, body) {
      request = { service, path, method, body: Buffer.from((await convertFormDataAsync(body, 'test-boundary')).body) };
      return { id: 1, status: serverStatus };
    },
  },
};

const load = Module._load;
Module._load = function (name, ...args) {
  return Object.hasOwn(dependencies, name) ? dependencies[name] : load.call(this, name, ...args);
};
const { complaintDraftFile, sendBookingComplaint } = require('../src/api/bookingComplaints.ts');
Module._load = load;

const legacy = new FormData();
legacy.append('files', { uri: originalPhoto, name: 'photo.jpg', type: 'image/jpeg' });
await assert.rejects(convertFormDataAsync(legacy), /Unsupported FormDataPart/);

const files = [
  complaintDraftFile({ uri: originalPhoto, type: 'image', mimeType: 'image/png', fileSize: 13 * 1024 * 1024, width: 4000, height: 3000 }),
  complaintDraftFile({ uri: originalVideo, type: 'video', mimeType: 'video/mp4', fileSize: 3 }),
];
const draft = { reason: 'Ảnh đính kèm', staffId: '8', requestKey: 'test-complaint-key' };
const signal = new AbortController().signal;
await sendBookingComplaint('42', draft, files, signal);
assert.deepEqual([request.service, request.path, request.method], ['booking', '/bookings/42/incidents', 'POST']);
assert.match(request.body.toString(), /filename="photo\.jpg"\r\ncontent-type: image\/jpeg/);
assert.match(request.body.toString(), /filename="[^"]+\.mp4"\r\ncontent-type: video\/mp4/);
assert.ok(request.body.includes(jpegBytes));
assert.ok(request.body.includes(Buffer.from(draft.requestKey)));
assert.deepEqual([...disk.keys()], [originalVideo]);

serverStatus = 'PENDING';
await assert.rejects(sendBookingComplaint('42', draft, files, signal), /chưa xác nhận/);
assert.deepEqual([...disk.keys()], [originalVideo]);
console.log('Complaint image normalization, Expo multipart encoding, video upload, save confirmation and cache cleanup passed.');
