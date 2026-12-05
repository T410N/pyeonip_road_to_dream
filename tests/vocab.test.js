import test from 'node:test';
import assert from 'node:assert/strict';
import { vocabularyAttempt, vocabularyKey } from '../assets/js/vocab-grading.js';

test('grades alternative meanings, punctuation and spacing', () => {
    const definition = '파급 효과, 후폭풍 또는 여파(간접 영향)';
    for (const answer of ['파급효과', '「후폭풍」.', '여파', '여파 (간접 영향)', '후폭풍 / 여파']) {
        assert.equal(vocabularyAttempt(definition, answer).correct, true, answer);
    }
    assert.equal(vocabularyAttempt(definition, '효과').correct, false);
    assert.equal(vocabularyAttempt(definition, '파급 효과, 부작용').correct, false);
    assert.equal(vocabularyAttempt(definition, ' ,, …'), null);
});

test('records a manual synonym for retries and preserves it after a mistake', () => {
    const definition = '축소하다, 삭감하다';
    const wrong = vocabularyAttempt(definition, '감축하다');
    assert.equal(wrong.correct, false);
    const accepted = vocabularyAttempt(definition, wrong.answer, wrong, true);
    assert.equal(accepted.correct, true);
    assert.deepEqual(accepted.accepted, ['감축하다']);
    const retry = vocabularyAttempt(definition, '확대하다', accepted);
    assert.equal(retry.correct, false);
    assert.equal(vocabularyAttempt(definition, '감축 하다!', retry).correct, true);
});

test('tracks separate articles and definitions for a repeated word', () => {
    const key = vocabularyKey('day1', 'incentive', '동기');
    assert.equal(key, vocabularyKey('day1', ' Incentive ', '동기'));
    assert.notEqual(key, vocabularyKey('day2', 'incentive', '동기'));
    assert.notEqual(key, vocabularyKey('day1', 'incentive', '장려금'));
});
