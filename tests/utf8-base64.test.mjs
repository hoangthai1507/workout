import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeUtf8Base64, decodeUtf8Base64 } from '../app/core/utf8-base64.js';

test('encodeUtf8Base64 and decodeUtf8Base64 preserve Vietnamese diacritics, symbols, and multiline JSON', () => {
  const original = JSON.stringify(
    {
      title: 'Upper A — Ngực, Lưng, Vai',
      guide_note: 'Ép chặt bả vai, hạ tạ chậm 2 giây ở góc 45°',
      user_note: 'Hiệp cuối hơi mỏi cổ tay trái ✓ 💪',
    },
    null,
    2
  );

  const encoded = encodeUtf8Base64(original);
  assert.equal(typeof encoded, 'string');
  assert.ok(!encoded.includes('\n'), 'Encoded output must be single-line Base64');

  // GitHub Contents API wraps Base64 payloads with newlines every 60 chars
  const githubWrapped = encoded.replace(/(.{60})/g, '$1\n');
  const decoded = decodeUtf8Base64(githubWrapped);
  assert.equal(decoded, original);
});

test('encodeUtf8Base64 and decodeUtf8Base64 handle empty strings cleanly', () => {
  assert.equal(decodeUtf8Base64(encodeUtf8Base64('')), '');
});
