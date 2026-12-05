const SEPARATORS = /(?:[,、;\/·ㆍᆞ|\n]+|\s+(?:또는|혹은)\s+)(?![^()]*\))/u;

function normalizeAnswer(value) {
    return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function alternatives(text) {
    return text.normalize('NFKC').split(SEPARATORS);
}

export function vocabularyKey(articleId, word, definition) {
    return JSON.stringify([articleId, word.normalize('NFKC').trim().toLowerCase(), definition]);
}

export function vocabularyAttempt(definition, answer, previous, acceptByUser = false) {
    const submitted = alternatives(answer).map(normalizeAnswer).filter(Boolean);
    if (!submitted.length) return null;

    // Accept definitions both with and without their parenthetical qualifiers.
    const accepted = previous?.accepted ?? [];
    const expected = new Set([
        ...accepted,
        normalizeAnswer(definition),
        ...alternatives(definition).flatMap((part) => [
            normalizeAnswer(part), normalizeAnswer(part.replace(/\([^()]*\)/gu, '')),
        ]),
    ]);
    return {
        answer: answer.trim(),
        correct: acceptByUser || expected.has(normalizeAnswer(answer))
            || submitted.every((part) => expected.has(part)),
        accepted: acceptByUser ? [...new Set([...accepted, ...submitted])] : accepted,
    };
}
