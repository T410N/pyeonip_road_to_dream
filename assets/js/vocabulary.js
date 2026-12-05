import { button, disclosure, element } from './dom.js';
import { vocabularyAttempt, vocabularyKey } from './vocab-grading.js';

function renderMeanings(card, vocab) {
    const rows = element('div');
    const controls = [];
    const all = button('뜻 모두 보기', () => {
        const show = !controls.every((control) => control.visible);
        controls.forEach((control) => control.set(show));
        updateAllLabel();
    });
    function updateAllLabel() {
        all.textContent = controls.every((control) => control.visible) ? '뜻 모두 숨기기' : '뜻 모두 보기';
    }

    for (const [word, definition] of vocab) {
        const row = element('div', undefined, 'word');
        const meaning = element('span', '········', 'meaning');
        const toggle = button('보기', () => {
            control.set(!control.visible);
            updateAllLabel();
        });
        const control = {
            visible: false,
            set(show) {
                this.visible = show;
                meaning.textContent = show ? definition : '········';
                toggle.textContent = show ? '숨기기' : '보기';
                toggle.setAttribute('aria-pressed', String(show));
            },
        };
        control.set(false);
        controls.push(control);
        row.append(element('strong', word), meaning, toggle);
        rows.append(row);
    }
    card.append(all, rows);
}

function renderQuestion(entry, saveAttempt) {
    const { word, definition } = entry;
    const form = element('form', undefined, 'vocab-question');
    const controls = element('div', undefined, 'vocab-controls');
    const label = element('label');
    const input = element('input');
    input.type = 'text';
    input.placeholder = '한국어 뜻 입력';
    input.autocomplete = 'off';
    input.required = true;
    input.maxLength = 300;
    label.append(element('strong', word), input);
    const submit = element('button', '정답 확인');
    submit.type = 'submit';

    const feedback = element('p', undefined, 'vocab-feedback');
    feedback.setAttribute('role', 'status');
    const accept = button('내 답도 정답으로 인정', () => finish(true));
    accept.hidden = true;
    let gradedAnswer = '';
    function finish(acceptByUser) {
        const attempt = saveAttempt(entry, gradedAnswer, acceptByUser);
        if (!attempt) {
            feedback.textContent = '한국어 뜻을 입력하세요.';
            return;
        }
        if (document.activeElement === accept || document.activeElement === submit) input.focus();
        input.readOnly = true;
        submit.disabled = true;
        accept.hidden = attempt.correct;
        feedback.className = `vocab-feedback ${attempt.correct ? 'ok' : 'wrong'}`;
        feedback.textContent = `${attempt.correct ? '정답입니다' : '오답입니다'}. 학습 뜻 ${definition}`;
    }
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
    });
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (input.readOnly) return;
        gradedAnswer = input.value;
        finish(false);
    });
    controls.append(label, submit);
    form.append(controls, feedback, accept);
    return form;
}

function renderPractice(card, article, store) {
    const practice = disclosure('어휘 시험 및 오답 노트');
    const entries = article.vocab.map(([word, definition]) => ({
        word, definition, key: vocabularyKey(article.id, word, definition),
    }));
    const questions = element('div');
    const note = disclosure('오답 노트');
    const wrongWords = element('div');
    const status = element('p', undefined, 'meta');
    status.setAttribute('role', 'status');
    note.append(wrongWords);

    const controls = element('div', undefined, 'vocab-controls');
    const start = button('전체 단어 시험', () => startTest(entries));
    const retry = button('오답만 다시 시험', () => startTest(incorrect()));
    controls.append(start, retry);
    practice.append(controls, status, questions, note);
    card.append(practice);

    function incorrect() {
        return entries.filter(({ key }) => store.state.vocabProgress[key]?.correct === false);
    }

    function updateNotes() {
        const missed = incorrect();
        note.querySelector('summary').textContent = `오답 노트 (${missed.length})`;
        retry.disabled = !missed.length;
        wrongWords.replaceChildren();
        if (!missed.length) {
            wrongWords.append(element('p', '다시 풀 오답이 없습니다.'));
            return;
        }
        for (const { key, word, definition } of missed) {
            const entry = element('p');
            entry.append(
                element('strong', word), document.createTextNode(` · 내 답 ${store.state.vocabProgress[key].answer} · 학습 뜻 ${definition}`),
            );
            wrongWords.append(entry);
        }
    }

    function saveAttempt({ key, definition }, answer, acceptByUser) {
        const attempt = vocabularyAttempt(definition, answer, store.state.vocabProgress[key], acceptByUser);
        if (!attempt) return null;
        store.state.vocabProgress[key] = attempt;
        store.save();
        updateNotes();
        return attempt;
    }

    function startTest(words) {
        const forms = words.map((entry) => renderQuestion(entry, saveAttempt));
        questions.replaceChildren(...forms);
        status.textContent = `${words.length}개 단어`;
        questions.querySelector('input')?.focus();
    }

    updateNotes();
}

export function renderVocabulary(card, article, store) {
    if (!article.vocab.length) return;
    card.append(element('h3', '주요 어휘'));
    renderMeanings(card, article.vocab);
    renderPractice(card, article, store);
}
