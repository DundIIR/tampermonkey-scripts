// ==UserScript==
// @name         Кнопки копирования задач Jira
// @namespace    http://tampermonkey.net/
// @version      1.3.4
// @description  Копирует данные задач Jira и позволяет отмечать задачи на ревью
// @author       DundIIR
// @match        https://jira.silaunion.ru/*
// @grant        none
// @updateURL    https://raw.githubusercontent.com/DundIIR/tampermonkey-scripts/main/jira-issue-copier.user.js
// @downloadURL  https://raw.githubusercontent.com/DundIIR/tampermonkey-scripts/main/jira-issue-copier.user.js
// ==/UserScript==

(function() {
    'use strict';

    const REVIEW_STORAGE_KEY = 'jira-issue-copier:reviewed-issues';
    const reviewKeyGetters = new WeakMap();
    const reviewedIssues = loadReviewedIssues();
    const REVIEW_ICON = '<svg width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:block;pointer-events:none;"><circle cx="10" cy="10" r="8.5" fill="var(--jira-review-fill)" stroke="currentColor" stroke-width="1.5"/><path d="m6 10 2.5 2.5L14 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    function loadReviewedIssues() {
        try {
            const keys = JSON.parse(sessionStorage.getItem(REVIEW_STORAGE_KEY) || '[]');
            return new Set(Array.isArray(keys) ? keys.filter(key => typeof key === 'string') : []);
        } catch {
            return new Set();
        }
    }

    function syncReviewButtons() {
        document.querySelectorAll('.jira-issue-review-btn').forEach(btn => {
            const key = reviewKeyGetters.get(btn)?.();
            const reviewed = reviewedIssues.has(key);
            const title = reviewed ? 'Задача уже на ревью — снять отметку' : 'Отметить задачу как взятую на ревью';
            btn.disabled = !key;
            btn.title = title;
            btn.setAttribute('aria-label', title);
            btn.setAttribute('aria-pressed', String(reviewed));
            btn.style.setProperty('--jira-review-fill', reviewed ? '#108548' : '#ffffff');
            btn.style.color = reviewed ? '#ffffff' : '#737278';
        });
    }

    function createReviewButton(getKey) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'jira-issue-review-btn';
        btn.innerHTML = REVIEW_ICON;
        btn.style.cssText = 'margin-right:6px;padding:2px;background:none;border:none;border-radius:50%;cursor:pointer;vertical-align:middle;flex-shrink:0;';
        reviewKeyGetters.set(btn, getKey);
        btn.addEventListener('mousedown', e => e.stopPropagation());
        btn.addEventListener('pointerdown', e => e.stopPropagation());
        btn.addEventListener('dblclick', e => e.stopPropagation());
        btn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            const key = getKey();
            if (!key) return;
            if (reviewedIssues.has(key)) reviewedIssues.delete(key);
            else reviewedIssues.add(key);
            try {
                sessionStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify([...reviewedIssues]));
            } catch {
                console.warn('Jira: не удалось сохранить отметки ревью в sessionStorage. Отметки сохранятся только до обновления страницы.');
            }
            syncReviewButtons();
        });
        return btn;
    }

    const COPY_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg" style="vertical-align:middle;pointer-events:none;"><path fill="currentColor" d="M10 0H2a2 2 0 0 0-2 2v10h2V2h8V0Zm3 4H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 10H6V6h7v8Z"></path></svg>';
    const LINK_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg" style="vertical-align:middle;pointer-events:none;"><path fill="currentColor" d="M6.5 9.5a1 1 0 0 0 1.42 1.42l3-3a2.5 2.5 0 1 0-3.54-3.54l-1 1a1 1 0 1 0 1.42 1.42l1-1a.5.5 0 1 1 .7.7l-3 3a.5.5 0 0 1-.7 0 1 1 0 0 0-1.3-.02Zm3-3a1 1 0 0 0-1.42-1.42l-3 3a2.5 2.5 0 1 0 3.54 3.54l1-1a1 1 0 1 0-1.42-1.42l-1 1a.5.5 0 1 1-.7-.7l3-3a.5.5 0 0 1 .7 0 1 1 0 0 0 1.3.02Z"></path></svg>';

    const FULL_COPY_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg" style="vertical-align:middle;pointer-events:none;"><path fill="currentColor" d="M3 1h6l4 4v10H3V1Zm1.5 1.5v11h7V6H8V2.5H4.5ZM6 8h4v1H6V8Zm0 2.5h4v1H6v-1Z"></path></svg>';

    async function copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            const ta = document.createElement('textarea');
            ta.value = text;
            document.body.appendChild(ta);
            try {
                ta.select();
                if (!document.execCommand('copy')) throw new Error('Не удалось записать текст в буфер обмена');
            } finally {
                ta.remove();
            }
        }
    }

    async function getFullIssueText(key) {
        if (!key) return null;

        const response = await fetch(`/rest/api/2/issue/${encodeURIComponent(key)}?fields=summary,description`, {
            headers: { Accept: 'application/json' }
        });
        if (!response.ok) throw new Error(`Ошибка загрузки задачи Jira: ${response.status}`);

        const { fields } = await response.json();
        if (!fields?.summary || (fields.description !== null && typeof fields.description !== 'string')) return null;

        return `Задача: ${fields.summary}\nОписание: ${fields.description ?? ''}`;
    }

    function getIssueData(detailEl) {
        const key = detailEl.dataset.issuekey;
        const summary = detailEl.querySelector('#summary-val')?.textContent.trim();
        if (!key || !summary) return null;
        return `${key} ${summary}`;
    }

    function getIssueLink(detailEl) {
        const key = detailEl.dataset.issuekey;
        if (!key) return null;
        return `[${key}](${location.origin}/browse/${key})`;
    }

    function createCopyButton(className, title, icon, getText) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = className;
        btn.title = title;
        btn.setAttribute('aria-label', title);
        btn.innerHTML = icon;
        btn.style.cssText = 'margin-right:6px;padding:2px 4px;background:none;border:none;border-radius:4px;cursor:pointer;color:#737278;vertical-align:middle;';
        btn.onmouseenter = () => { btn.style.background = 'rgba(0,0,0,.08)'; };
        btn.onmouseleave = () => { btn.style.background = 'none'; };
        let resetTimer;
        btn.onclick = async (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (btn.disabled) return;
            clearTimeout(resetTimer);
            btn.disabled = true;
            try {
                const text = await getText();
                if (!text) throw new Error('Данные задачи недоступны');
                await copyText(text);
                btn.innerHTML = '✓';
                btn.style.color = '#108548';
            } catch {
                btn.innerHTML = '✗';
                btn.style.color = '#dd2b0e';
            } finally {
                btn.disabled = false;
                resetTimer = setTimeout(() => { btn.innerHTML = icon; btn.style.color = '#737278'; }, 2000);
            }
        };
        return btn;
    }

    function createFullIssueButton(getKey) {
        return createCopyButton(
            'jira-issue-full-copy-btn',
            'Скопировать название и полное описание задачи',
            FULL_COPY_ICON,
            () => getFullIssueText(getKey())
        );
    }

    function addButton() {
        const detailEl = document.getElementById('ghx-detail-issue');
        if (!detailEl) return;
        const keyGroup = detailEl.querySelector('.ghx-key-group');
        if (!keyGroup || detailEl.querySelector('.jira-issue-copy-buttons')) return;

        const buttons = document.createElement('span');
        buttons.className = 'jira-issue-copy-buttons';
        buttons.style.cssText = 'display:inline-flex;align-items:center;flex-shrink:0;margin-left:6px;margin-right:auto;';

        const copyBtn = createCopyButton(
            'jira-issue-copy-btn',
            'Скопировать номер и название задачи',
            COPY_ICON,
            () => getIssueData(detailEl)
        );
        const linkBtn = createCopyButton(
            'jira-issue-link-btn',
            'Скопировать ссылку на задачу в формате Markdown',
            LINK_ICON,
            () => getIssueLink(detailEl)
        );
        buttons.append(copyBtn, linkBtn, createFullIssueButton(() => detailEl.dataset.issuekey), createReviewButton(() => detailEl.dataset.issuekey));
        keyGroup.insertAdjacentElement('afterend', buttons);
    }

    function addCardButtons() {
        document.querySelectorAll('.ghx-issue[data-issue-key]').forEach(card => {
            const keyEl = card.querySelector('.ghx-key');
            const key = card.dataset.issueKey;
            if (!keyEl || !key || keyEl.querySelector('.jira-card-link-btn')) return;

            keyEl.style.display = 'flex';
            keyEl.style.alignItems = 'center';

            const btn = createCopyButton(
                'jira-card-link-btn',
                'Скопировать ссылку на задачу',
                LINK_ICON,
                () => `${location.origin}/browse/${key}`
            );
            btn.style.marginRight = '0';
            btn.style.marginLeft = '4px';
            btn.addEventListener('mousedown', e => e.stopPropagation());

            const fullCopyBtn = createFullIssueButton(() => card.dataset.issueKey);
            fullCopyBtn.style.marginRight = '0';
            fullCopyBtn.addEventListener('mousedown', e => e.stopPropagation());
            const reviewBtn = createReviewButton(() => card.dataset.issueKey);
            reviewBtn.style.marginRight = '0';
            keyEl.append(btn, fullCopyBtn, reviewBtn);
        });
    }

    function addIssuePageButton() {
        if (!/^\/browse\/[^/]+\/?$/.test(location.pathname)) return;

        const keyEl = document.getElementById('key-val');
        if (!keyEl) return;

        if (!keyEl.parentElement.querySelector('.jira-issue-full-copy-btn')) {
            keyEl.insertAdjacentElement('afterend', createFullIssueButton(() => keyEl.textContent.trim()));
        }
        if (!keyEl.parentElement.querySelector('.jira-issue-review-btn')) {
            keyEl.insertAdjacentElement('afterend', createReviewButton(() => keyEl.textContent.trim()));
        }
    }

    function addButtons() {
        addButton();
        addCardButtons();
        addIssuePageButton();
        syncReviewButtons();
    }

    const observer = new MutationObserver(addButtons);
    observer.observe(document.body, { childList: true, subtree: true });
    addButtons();
})();
