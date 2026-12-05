import { button, element } from './dom.js';
import { vocabularyAttempt, vocabularyKey } from './vocab-grading.js';

function renderWord(word, definition, key, store, updateToolbar) {
    const row = element('form', undefined, 'word');
    const line = element('div', undefined, 'word-line');
    const controls = element('div', undefined, 'word-input');
    const term = element('strong', word);
    term.lang = 'en';

    const toggle = button('보기', () => {
        showMeaning(meaning.hidden);
        updateToolbar();
    });
    const input = element('input');
    input.type = 'text';
    input.placeholder = '뜻 입력';
    input.setAttribute('aria-label', `${word}의 한국어 뜻`);
    input.autocomplete = 'off';
    input.required = true;
    input.maxLength = 300;
    const submit = element('button', '확인');
    submit.type = 'submit';
    submit.setAttribute('aria-label', `${word} 정답 확인`);

    const meaning = element('p', definition, 'meaning');
    const feedback = element('p', undefined, 'vocab-feedback');
    feedback.setAttribute('role', 'status');
    const accept = button('내 답도 정답으로 인정', () => {
        grade(store.state.vocabProgress[key].answer, true);
        input.focus();
    });

    function showMeaning(show) {
        meaning.hidden = !show;
        toggle.textContent = show ? '숨기기' : '보기';
        toggle.setAttribute('aria-pressed', String(show));
        toggle.setAttribute('aria-label', `${word} 뜻 ${show ? '숨기기' : '보기'}`);
    }

    function showFeedback(attempt) {
        accept.hidden = attempt?.correct !== false;
        feedback.className = 'vocab-feedback';
        if (!attempt) {
            feedback.textContent = '';
            return;
        }
        feedback.classList.add(attempt.correct ? 'ok' : 'wrong');
        feedback.textContent = attempt.correct ? '정답입니다.' : `오답입니다. 내 답 ${attempt.answer}`;
    }

    function grade(answer, acceptByUser = false) {
        const attempt = vocabularyAttempt(definition, answer, store.state.vocabProgress[key], acceptByUser);
        if (!attempt) {
            feedback.textContent = '한국어 뜻을 입력하세요.';
            return;
        }
        store.state.vocabProgress[key] = attempt;
        store.save();
        showMeaning(true);
        showFeedback(attempt);
        updateToolbar();
    }

    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
    });
    input.addEventListener('input', () => showFeedback(null));
    row.addEventListener('submit', (event) => {
        event.preventDefault();
        grade(input.value);
    });

    showMeaning(false);
    showFeedback(store.state.vocabProgress[key]);
    controls.append(toggle, input, submit);
    line.append(term, controls);
    row.append(line, meaning, feedback, accept);
    return { row, key, showMeaning, meaningVisible: () => !meaning.hidden };
}

export function renderVocabulary(card, article, store) {
    if (!article.vocab.length) return;

    const toolbar = element('div', undefined, 'vocab-toolbar');
    const rows = element('div');
    let showingWrong = false;
    const all = button('뜻 모두 보기', () => {
        const visible = visibleEntries();
        const show = !visible.every((entry) => entry.meaningVisible());
        visible.forEach((entry) => entry.showMeaning(show));
        updateToolbar();
    });
    const wrong = button('오답 노트 (0)', () => {
        showingWrong = !showingWrong;
        for (const entry of entries) {
            entry.row.hidden = showingWrong && !isWrong(entry);
            if (showingWrong && !entry.row.hidden) entry.showMeaning(false);
        }
        updateToolbar();
    });
    const entries = article.vocab.map(([word, definition]) =>
        renderWord(word, definition, vocabularyKey(article.id, word, definition), store, updateToolbar));

    function isWrong({ key }) {
        return store.state.vocabProgress[key]?.correct === false;
    }

    function visibleEntries() {
        return entries.filter(({ row }) => !row.hidden);
    }

    function updateToolbar() {
        const allVisible = visibleEntries().every((entry) => entry.meaningVisible());
        const wrongCount = entries.filter(isWrong).length;
        all.textContent = allVisible ? '뜻 모두 숨기기' : '뜻 모두 보기';
        wrong.textContent = showingWrong ? '전체 어휘 보기' : `오답 노트 (${wrongCount})`;
        wrong.disabled = !showingWrong && !wrongCount;
    }

    updateToolbar();
    toolbar.append(all, wrong);
    rows.append(...entries.map(({ row }) => row));
    card.append(element('h3', '주요 어휘'), toolbar, rows);
}
