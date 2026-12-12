import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeText,
  fnv1a,
  messageKey,
  parseConversationId,
  isNewChatPath,
  newId,
  draftId,
  shortId,
} from '../src/core/keys.js';

test('normalizeText：换行/零宽/NBSP/行尾空白/空行', () => {
  assert.equal(normalizeText('a\r\nb\rc'), 'a\nb\nc');
  assert.equal(normalizeText('a\u200Bb\uFEFFc'), 'abc');
  assert.equal(normalizeText('a\u00A0b'), 'a b');
  assert.equal(normalizeText('a  \nb\t\n'), 'a\nb');
  assert.equal(normalizeText('a\n\n\n\nb'), 'a\n\nb');
  assert.equal(normalizeText('  x  '), 'x');
  assert.equal(normalizeText(''), '');
  assert.equal(normalizeText(null), '');
  assert.equal(normalizeText(undefined), '');
  assert.equal(normalizeText(123), '123');
});

test('normalizeText 幂等', () => {
  const raw = ' a  \r\n\r\n\r\n b \u200B c ';
  assert.equal(normalizeText(normalizeText(raw)), normalizeText(raw));
});

test('fnv1a 与标准向量一致', () => {
  assert.equal(fnv1a(''), '811c9dc5');
  assert.equal(fnv1a('a'), 'e40c292c');
  assert.equal(fnv1a('abc'), '1a47e90b');
  assert.equal(fnv1a('hello'), '4f9f2cab');
  assert.equal(fnv1a('同一段文字'), fnv1a('同一段文字'));
  assert.match(fnv1a('x'), /^[0-9a-f]{8}$/);
});

test('messageKey：归一化后同键、角色敏感、空文本为 null', () => {
  const k1 = messageKey('user', '  hello  ');
  const k2 = messageKey('user', 'hello');
  assert.equal(k1, k2);
  assert.match(k1, /^u:[0-9a-f]{8}$/);
  assert.equal(messageKey('assistant', 'hello'), `a:${k1.slice(2)}`);
  assert.equal(messageKey('selection', 'hello').slice(0, 2), 's:');
  assert.equal(messageKey('weird-role', 'hello').slice(0, 2), 'x:');
  assert.equal(messageKey('user', '   \n  '), null);
});

test('parseConversationId：真实 URL / 带前缀 / 带查询 / 新对话', () => {
  assert.equal(parseConversationId('https://chat.deepseek.com/a/chat/s/5f0e6a1b-2c3d').id, '5f0e6a1b-2c3d');
  assert.equal(parseConversationId('https://chat.deepseek.com/a/chat/s/5f0e6a1b-2c3d?from=share#x').kind, 'conversation');
  assert.equal(parseConversationId('/a/chat/s/abc123?x=1').id, 'abc123');
  assert.equal(parseConversationId('/en/a/chat/s/xyz789').id, 'xyz789');
  assert.equal(parseConversationId('https://chat.deepseek.com/').kind, 'draft');
  assert.equal(parseConversationId('/').kind, 'draft');
  assert.equal(parseConversationId('').kind, 'draft');
  assert.equal(parseConversationId('/a/chat/s/ab').kind, 'draft', '过短的 id 不算会话');
});

test('isNewChatPath', () => {
  assert.equal(isNewChatPath('/'), true);
  assert.equal(isNewChatPath(''), true);
  assert.equal(isNewChatPath('//'), true);
  assert.equal(isNewChatPath('/?x=1'), true);
  assert.equal(isNewChatPath('/a/chat/s/abc123'), false);
});

test('newId / draftId / shortId', () => {
  assert.equal(newId('p_', () => 0, 6), 'p_aaaaaa');
  assert.equal(newId('p_', () => 0.999, 4).length, 6);
  assert.match(draftId(() => 0), /^draft-[a-z0-9]{8}$/);
  assert.equal(shortId('abcdefghijk', 8), 'abcdefgh');
  assert.equal(shortId('abc', 8), 'abc');
  assert.equal(shortId(null), '');
});
