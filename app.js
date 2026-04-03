/**
 * EconoWiki 2026 - Refined UX Edition
 */

class EconoApp {
    constructor() {
        this.rawData = [];
        this.initials = [];

        this.state = {
            filteredTerms: [],
            visibleTerms: [],
            pageSize: 30,
            currentPage: 1,
            query: '',
            currentIndex: 'all',
        };

        this.els = {
            searchInput: document.getElementById('search-input'),
            indexContainer: document.getElementById('index-scroll'),
            grid: document.getElementById('terms-grid'),
            sentinel: document.getElementById('scroll-sentinel'),
            loader: document.querySelector('.loader'),
            noResults: document.getElementById('no-results'),
            resultCount: document.getElementById('result-count')
        };

        this.observer = null;
        this.searchDebounceTimer = null;
        this.init();
    }

    async init() {
        await this.loadData();
        this.initObservers();
        this.renderIndex();
        this.renderDailyHints();
        this.addEventListeners();
        this.injectFab();
        this.showWelcomeModal();
    }

    /* ================= DATA LOADING ================= */
    async loadData() {
        try {
            const res = await fetch('terms_data.json?v=' + Date.now());
            if (!res.ok) throw new Error('Data fetch failed');
            const json = await res.json();

            const terms = json.data || json.terms || [];
            this.rawData = terms;

            this.initials = [...new Set(terms.map(t => this.getInitial(t.term)).filter(i => i))].sort(this.sortInitials);

            this.handleFilter();
        } catch (e) {
            console.error(e);
            this.els.grid.innerHTML = '<p style="text-align:center;padding:40px;color:#64748b;">데이터를 불러오지 못했습니다.</p>';
        }
    }

    getInitial(term) {
        if (!term) return '';
        if (term.includes('4차 산업혁명')) return 'ㅅ';

        const char = term[0];
        const code = char.charCodeAt(0);
        const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

        if (code >= 0xAC00 && code <= 0xD7A3) {
            return CHO[Math.floor((code - 0xAC00) / 588)];
        }
        if (/[a-zA-Z]/.test(char)) return 'ABC';
        return '';
    }

    sortInitials(a, b) {
        if (a === 'ABC') return 1;
        if (b === 'ABC') return -1;
        const isHA = /[ㄱ-ㅎ]/.test(a), isHB = /[ㄱ-ㅎ]/.test(b);
        if (isHA && !isHB) return -1;
        if (!isHA && isHB) return 1;
        return a.localeCompare(b);
    }

    /* ================= LOGIC & STATE ================= */
    handleFilter() {
        let results = this.rawData;

        if (this.state.currentIndex !== 'all') {
            results = results.filter(t => this.getInitial(t.term) === this.state.currentIndex);
        }

        if (this.state.query) {
            const q = this.state.query.toLowerCase();
            const isChosung = /^[ㄱ-ㅎ]+$/.test(q);

            results = results.filter(t => {
                if (isChosung) return this.matchChosung(t.term, q);
                const termLower = t.term.toLowerCase();
                const engLower = (t.english || '').toLowerCase();
                const descLower = t.description.toLowerCase();
                return termLower.includes(q) || engLower.includes(q) || descLower.includes(q);
            });
        }

        this.state.filteredTerms = results;
        this.state.currentPage = 1;
        this.state.visibleTerms = results.slice(0, this.state.pageSize);

        this.renderGrid(true);
        this.updateUI();
    }

    loadMore() {
        const { currentPage, pageSize, filteredTerms } = this.state;
        if (currentPage * pageSize >= filteredTerms.length) return;

        const nextTerms = filteredTerms.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
        this.state.visibleTerms = [...this.state.visibleTerms, ...nextTerms];
        this.state.currentPage++;
        this.renderGrid(false);
    }

    /* ================= RENDERING ================= */
    renderGrid(isReset) {
        if (isReset) {
            this.els.grid.innerHTML = '';
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }

        const fragment = document.createDocumentFragment();
        const termsToRender = isReset
            ? this.state.visibleTerms
            : this.state.visibleTerms.slice((this.state.currentPage - 1) * this.state.pageSize);

        if (this.state.filteredTerms.length === 0) {
            this.els.noResults.classList.remove('hidden');
        } else {
            this.els.noResults.classList.add('hidden');
            termsToRender.forEach((term, index) => {
                const card = this.createCard(term, index);
                fragment.appendChild(card);
            });
            this.els.grid.appendChild(fragment);
        }
    }

    createCard(term, index = 0) {
        const el = document.createElement('article');
        el.className = 'term-card fade-in';
        el.style.animationDelay = `${Math.min(index * 0.04, 0.4)}s`;
        el.dataset.id = term.id;

        let displayTerm = term.term;
        let displayDesc = this.getContextSnippet(term.description, this.state.query);

        if (this.state.query && !/^[ㄱ-ㅎ]+$/.test(this.state.query)) {
            const regex = new RegExp(`(${this.escapeRegExp(this.state.query)})`, 'gi');
            displayTerm = displayTerm.replace(regex, '<span class="highlight">$1</span>');
            displayDesc = displayDesc.replace(regex, '<span class="highlight">$1</span>');
        } else {
            displayDesc = term.description;
        }

        el.innerHTML = `
            <div class="card-header">
                <span class="term-cat">${this.getInitial(term.term)}</span>
                <h3 class="term-title">${displayTerm}</h3>
                <p class="term-eng">${term.english || ''}</p>
            </div>
            <div class="card-divider"></div>
            <div class="card-body">
                <p class="term-desc">${displayDesc}</p>
            </div>
            <div class="card-footer">
                <button class="expand-toggle" aria-label="펼치기">
                    <span class="toggle-label">더 보기</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                </button>
            </div>
        `;

        el.addEventListener('click', (e) => {
            if (e.target.closest('.copy-btn') || e.target.closest('.related-term-link')) return;
            this.toggleCard(el, term, displayDesc);
        });

        return el;
    }

    toggleCard(el, term, displayDesc) {
        // Close other expanded cards
        if (!el.classList.contains('expanded')) {
            document.querySelectorAll('.term-card.expanded').forEach(card => {
                if (card !== el) this.collapseCard(card);
            });
        }

        const isExpanded = el.classList.contains('expanded');

        if (!isExpanded) {
            this.expandCard(el, term);
        } else {
            this.collapseCard(el, displayDesc);
        }
    }

    expandCard(el, term) {
        el.classList.add('expanded');

        const p = el.querySelector('.term-desc');
        const body = el.querySelector('.card-body');
        const toggleLabel = el.querySelector('.toggle-label');

        // Full text with highlight
        let fullText = term.description;
        if (this.state.query && !/^[ㄱ-ㅎ]+$/.test(this.state.query)) {
            const regex = new RegExp(`(${this.escapeRegExp(this.state.query)})`, 'gi');
            fullText = fullText.replace(regex, '<span class="highlight">$1</span>');
        }
        p.innerHTML = fullText;
        if (toggleLabel) toggleLabel.textContent = '접기';

        // Copy button
        if (!body.querySelector('.copy-btn')) {
            const btnRow = document.createElement('div');
            btnRow.className = 'card-actions';
            btnRow.innerHTML = `
                <button class="copy-btn">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                    복사
                </button>`;
            body.appendChild(btnRow);

            btnRow.querySelector('.copy-btn').onclick = (ev) => {
                ev.stopPropagation();
                navigator.clipboard.writeText(`${term.term}\n\n${term.description}`).then(() => {
                    const btn = btnRow.querySelector('.copy-btn');
                    btn.classList.add('copied');
                    btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg> 복사됨`;
                    setTimeout(() => {
                        btn.classList.remove('copied');
                        btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg> 복사`;
                    }, 2000);
                });
            };
        }

        // Related terms
        if (term.related_terms && term.related_terms.length > 0 && !body.querySelector('.related-area')) {
            const relatedArea = document.createElement('div');
            relatedArea.className = 'related-area';

            const label = document.createElement('span');
            label.className = 'related-header';
            label.textContent = '연관 용어';
            relatedArea.appendChild(label);

            const tagsDiv = document.createElement('div');
            tagsDiv.className = 'related-tags';

            term.related_terms.forEach(rt => {
                const link = document.createElement('span');
                link.className = 'related-term-link';
                link.textContent = rt;
                link.onclick = (ev) => {
                    ev.stopPropagation();
                    this.state.currentIndex = 'all';
                    this.state.query = rt;
                    this.els.searchInput.value = rt;
                    this.handleFilter();
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                };
                tagsDiv.appendChild(link);
            });

            relatedArea.appendChild(tagsDiv);

            const actions = body.querySelector('.card-actions');
            if (actions) body.insertBefore(relatedArea, actions);
            else body.appendChild(relatedArea);
        }
    }

    collapseCard(el, displayDesc) {
        el.classList.remove('expanded');

        const p = el.querySelector('.term-desc');
        const body = el.querySelector('.card-body');
        const toggleLabel = el.querySelector('.toggle-label');

        if (displayDesc !== undefined) p.innerHTML = displayDesc;
        if (toggleLabel) toggleLabel.textContent = '더 보기';

        body.querySelector('.card-actions')?.remove();
        body.querySelector('.related-area')?.remove();
    }

    renderIndex() {
        const container = this.els.indexContainer;
        container.innerHTML = '';

        const allBtn = document.createElement('button');
        allBtn.className = 'idx-btn all active';
        allBtn.textContent = '전체';
        allBtn.dataset.val = 'all';
        container.appendChild(allBtn);

        this.initials.forEach(char => {
            const btn = document.createElement('button');
            btn.className = 'idx-btn';
            btn.textContent = char;
            btn.dataset.val = char;
            container.appendChild(btn);
        });
    }

    updateUI() {
        this.els.resultCount.textContent = `총 ${this.state.filteredTerms.length.toLocaleString()}개 용어`;

        const btns = this.els.indexContainer.querySelectorAll('.idx-btn');
        btns.forEach(b => {
            b.classList.toggle('active', b.dataset.val === this.state.currentIndex);
        });
    }

    /* ================= DAILY HINTS ================= */
    renderDailyHints() {
        const container = document.querySelector('.search-hints');
        if (!container || this.rawData.length === 0) return;

        // 오늘 날짜를 시드(seed)로 사용 — 하루 동안 같은 결과 유지
        const today = new Date();
        const seed = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();

        // 간단한 seeded 랜덤 (mulberry32)
        const rand = (() => {
            let s = seed;
            return () => {
                s |= 0; s = s + 0x6D2B79F5 | 0;
                let t = Math.imul(s ^ s >>> 15, 1 | s);
                t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
                return ((t ^ t >>> 14) >>> 0) / 4294967296;
            };
        })();

        // 전체 용어에서 4개 무작위 선택
        const pool = [...this.rawData];
        const picks = [];
        while (picks.length < 4 && pool.length > 0) {
            const idx = Math.floor(rand() * pool.length);
            picks.push(pool.splice(idx, 1)[0]);
        }

        // 라벨 + 칩 렌더링
        container.innerHTML = picks.map(t =>
            `<span class="hint-chip" data-query="${t.term}">${t.term}</span>`
        ).join('');
    }

    /* ================= HELPERS ================= */
    initObservers() {
        this.observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) this.loadMore();
            });
        }, { root: null, rootMargin: '120px', threshold: 0.1 });

        this.observer.observe(this.els.sentinel);
    }

    getContextSnippet(text, query) {
        if (!query || this.state.currentIndex !== 'all') return text;

        const lower = text.toLowerCase();
        const q = query.toLowerCase();
        const idx = lower.indexOf(q);

        if (idx === -1) return text.length > 120 ? text.substring(0, 120) + '...' : text;

        const start = Math.max(0, idx - 30);
        const end = Math.min(text.length, idx + q.length + 90);
        return (start > 0 ? '...' : '') + text.substring(start, end) + (end < text.length ? '...' : '');
    }

    matchChosung(text, query) {
        const getCho = (s) => {
            const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
            let res = '';
            for (let i = 0; i < s.length; i++) {
                const c = s.charCodeAt(i);
                if (c >= 0xAC00 && c <= 0xD7A3) res += CHO[Math.floor((c - 0xAC00) / 588)];
                else res += s[i];
            }
            return res;
        };
        return getCho(text).includes(query);
    }

    escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

    /* ================= FAB ================= */
    injectFab() {
        const fab = document.createElement('button');
        fab.className = 'fab-top';
        fab.setAttribute('aria-label', '맨 위로');
        fab.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>`;
        fab.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
        document.body.appendChild(fab);

        window.addEventListener('scroll', () => {
            fab.classList.toggle('visible', window.scrollY > 400);
        }, { passive: true });
    }

    /* ================= WELCOME MODAL ================= */
    showWelcomeModal() {
        const STORAGE_KEY = 'econowiki_welcomed';
        if (localStorage.getItem(STORAGE_KEY)) return;

        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';
        overlay.innerHTML = `
            <div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="modal-title">
                <div class="modal-header">
                    <div>
                        <p class="modal-eyebrow">한국은행 발간</p>
                        <h2 class="modal-title" id="modal-title">경제금융용어 800선에<br>오신 것을 환영합니다</h2>
                    </div>
                    <button class="modal-close" aria-label="닫기">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                    </button>
                </div>
                <div class="modal-divider"></div>
                <div class="modal-body">
                    <p>한국은행은 국민들이 경제와 금융에 대해 보다 깊이 이해하여 급변하는 경제 환경 속에서 합리적인 의사결정을 내릴 수 있도록 다양한 대국민 경제교육을 꾸준히 수행해 왔습니다.</p>
                    <p>이의 일환으로 2018년 『경제금융용어 700선』을 처음 발간하여 학생, 교수, 연구원 등 다양한 독자층으로부터 큰 관심을 받아왔으며, 2025년까지 총 15회에 걸쳐 꾸준히 추가 발간하였습니다.</p>
                    <p>이번 개정판에서는 통화정책, 실물경제, 금융안정, 지급결제 등 핵심정책 분야의 필수 용어를 가다듬고, 중앙은행디지털화폐(CBDC), 인공지능(AI), 탄소중립경제 등 새롭게 부상한 경제·금융 용어들을 대폭 추가 수록하였습니다.</p>
                    <p>아무쪼록 이 책자가 독자들의 경제·금융 이해도를 높여 합리적 선택을 하는 데 좋은 길잡이가 되기를 바랍니다.</p>
                </div>
                <div class="modal-footer">
                    <div class="modal-footer-row">
                        <label class="modal-check-label">
                            <input type="checkbox" id="modal-no-show">
                            다시 보지 않기
                        </label>
                        <button class="modal-btn-close">시작하기</button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        // Animate in
        requestAnimationFrame(() => {
            requestAnimationFrame(() => overlay.classList.add('visible'));
        });

        const close = () => {
            const noShow = overlay.querySelector('#modal-no-show').checked;
            if (noShow) localStorage.setItem(STORAGE_KEY, '1');

            overlay.classList.add('hiding');
            overlay.classList.remove('visible');
            setTimeout(() => overlay.remove(), 300);
        };

        overlay.querySelector('.modal-btn-close').addEventListener('click', close);
        overlay.querySelector('.modal-close').addEventListener('click', close);

        // ESC 키
        const onKeyDown = (e) => {
            if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKeyDown); }
        };
        document.addEventListener('keydown', onKeyDown);

        // 배경 클릭
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });
    }

    /* ================= LISTENERS ================= */
    addEventListeners() {
        // Search with debounce
        this.els.searchInput.addEventListener('input', (e) => {
            clearTimeout(this.searchDebounceTimer);
            this.searchDebounceTimer = setTimeout(() => {
                if (this.state.currentIndex !== 'all') this.state.currentIndex = 'all';
                this.state.query = e.target.value.trim();
                this.handleFilter();
            }, 180);
        });

        // Clear on Escape
        this.els.searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.els.searchInput.value = '';
                this.state.query = '';
                this.handleFilter();
            }
        });

        // Index Click
        this.els.indexContainer.addEventListener('click', (e) => {
            const btn = e.target.closest('.idx-btn');
            if (btn) {
                this.state.currentIndex = btn.dataset.val;
                this.state.query = '';
                this.els.searchInput.value = '';
                this.handleFilter();
            }
        });

        // Horizontal wheel scroll on index
        this.els.indexContainer.addEventListener('wheel', (e) => {
            if (e.deltaY !== 0) {
                e.preventDefault();
                this.els.indexContainer.scrollLeft += e.deltaY;
            }
        }, { passive: false });

        // Search hint chips
        document.addEventListener('click', (e) => {
            const chip = e.target.closest('.hint-chip');
            if (chip) {
                const query = chip.dataset.query;
                this.els.searchInput.value = query;
                this.state.query = query;
                this.state.currentIndex = 'all';
                this.handleFilter();
                this.els.searchInput.focus();
            }
        });
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.app = new EconoApp();
});
