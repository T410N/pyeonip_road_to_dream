export const $ = (id) => document.getElementById(id);

export function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
}

export function paragraphs(parent, text) {
    for (const paragraph of String(text || '').split(/\n\s*\n/)) {
        parent.append(element('p', paragraph));
    }
}

export function disclosure(title) {
    const node = element('details');
    node.append(element('summary', title));
    return node;
}

export function button(text, action) {
    const node = element('button', text);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
}

export function safeUrl(value) {
    try {
        const url = new URL(value);
        return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

export async function copyText(value) {
    try {
        await navigator.clipboard.writeText(value);
    } catch {
        const field = element('textarea');
        field.value = value;
        document.body.append(field);
        field.select();
        document.execCommand('copy');
        field.remove();
    }
}
