import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url), ts = require('typescript');
const file = new URL('../src/utils/booking-payment-intent.ts', import.meta.url);
const source = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const module = { exports: {} };
new Function('module', 'exports', source)(module, module.exports);
const { confirmedPayment, prepareBookingQr, walletBalanceRejected } = module.exports;
const booking = { id: '91', status: 'AWAITING_PAYMENT', paymentMethod: 'BANK_TRANSFER_QR' };
const intent = { id: 2000000000091, bookingId: 91, status: 'PENDING', qrCode: 'test-only-provider-payload', amount: 2500, amountReceived: 0, expiresAt: new Date(Date.now() + 60000).toISOString() };
const calls = [];
const request = async (...args) => { calls.push(args); return { topup: intent }; };
assert.equal(await prepareBookingQr(booking, null, request), intent);
assert.deepEqual(calls[0].slice(0, 4), ['finance', '/customer/bookings/91/pay?method=BANK_TRANSFER_QR', 'POST', undefined], 'Automatic creation uses the server-priced booking and cannot debit a wallet');
calls.length = 0;
assert.equal(await prepareBookingQr(booking, intent, request), intent);
assert.equal(calls.length, 0, 'A persisted QR is reused when opening the payment screen');
for (const status of ['PAID', 'REVIEW']) {
  const previous = { ...intent, status, amountReceived: 1000, expiresAt: '2000-01-01T00:00:00Z' };
  assert.equal(await prepareBookingQr(booking, previous, request), previous);
}
assert.equal(calls.length, 0, 'A payment with money received cannot be replaced');
for (const status of ['EXPIRED', 'CANCELLED', 'PENDING']) {
  await prepareBookingQr(booking, { ...intent, status, expiresAt: '2000-01-01T00:00:00Z' }, request);
}
assert.equal(calls.length, 3, 'Finance verifies expired attempts before issuing replacements');
calls.length = 0;
await prepareBookingQr(booking, { ...intent, status: 'CREATING', qrCode: null }, request);
assert.equal(calls.length, 1, 'An interrupted creation recovers through the same booking endpoint');
calls.length = 0;
for (const paymentMethod of ['WALLET', 'CASH']) assert.equal(await prepareBookingQr({ ...booking, paymentMethod }, null, request), null);
for (const status of ['CANCELLED', 'MATCHING', 'NO_STAFF_FOUND', 'COMPLETED']) assert.equal(await prepareBookingQr({ ...booking, status }, null, request), null);
assert.equal(calls.length, 0, 'Opening the screen cannot debit a wallet or initiate collection for a closed booking');
await assert.rejects(prepareBookingQr(booking, null, async () => { throw new Error('Provider unavailable'); }), /Provider unavailable/);
const controller = new AbortController();
await prepareBookingQr(booking, null, request, controller.signal);
assert.equal(calls[0][4], controller.signal);
for (const [screen, persisted] of [['new', 'created'], ['rebook', 'saved']]) {
  const screenCode = readFileSync(new URL(`../src/app/booking/${screen}.tsx`, import.meta.url), 'utf8');
  const guard = `if (bookingRequiresPayment(${persisted}.status))`;
  const start = screenCode.indexOf(guard);
  assert.ok(start >= 0, `${screen} branches on any persisted booking awaiting payment`);
  const route = screenCode.slice(start).match(/router\.replace\([^\r\n]+/);
  assert.equal(route?.[0], `router.replace({ pathname: '/booking/payment', params: { ...params, method: ${persisted}.paymentMethod } });`,
    `${screen} opens wallet or QR payment before any waiting or success screen`);
  const celebration = screen === 'new' ? 'setBookingCelebration({ code:' : 'setCelebration({ code:';
  assert.ok(start < screenCode.indexOf(celebration), `${screen} routes QR before starting the celebration`);
}
for (const status of ['AWAITING_PAYMENT', 'CANCELLED', 'NO_STAFF_FOUND', 'REFUNDING', 'REFUNDED']) {
  assert.equal(confirmedPayment({ status, paymentStatus: 'PAID' }), false, `No success effect for ${status}`);
}
assert.equal(confirmedPayment({ status: 'STAFF_ASSIGNED', paymentStatus: 'PENDING' }), false);
assert.equal(confirmedPayment({ status: 'STAFF_ASSIGNED', paymentStatus: 'PAID' }), true);
assert.equal(confirmedPayment({ status: 'MATCHING', paymentStatus: 'PAID' }), true);
assert.equal(walletBalanceRejected(new Error('Số dư ví không đủ. Vui lòng nạp thêm tiền.')), true);
assert.equal(walletBalanceRejected(new Error('Kết nối quá lâu. Vui lòng thử lại.')), false);
console.log('Booking payment checks passed: direct wallet and QR routes, persisted QR intent, insufficient wallet balance and confirmed payment states.');
