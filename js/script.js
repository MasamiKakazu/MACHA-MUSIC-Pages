'use strict';

async function loadData(name) {
    const response = await fetch('data/' + name + '.json');
    if (!response.ok) throw new Error(name);
    return response.json();
}

function videoURL(song) {
    if (!/^[\w-]{11}$/.test(song.videoId)) throw new Error('動画IDが不正です');
    return 'https://www.youtube.com/embed/' + song.videoId;
}

function createRow(selector) {
    return document.querySelector(selector).content.firstElementChild.cloneNode(true);
}

function renderNewSongs(songs) {
    const list = document.querySelector('main.container');
    for (const song of songs) {
        const card = createRow('#new-card');
        const video = card.querySelector('iframe');
        video.loading = 'lazy';
        video.title = song.title;
        video.src = videoURL(song);
        if (!song.recommended) card.querySelector('.badge').remove();
        card.querySelector('.song-title').textContent = song.title;
        card.querySelector('.artist-name').textContent = song.artist;
        card.querySelector('.description').textContent = song.description || '';
        list.append(card);
    }
}

function renderRanking(songs, home = false) {
    const list = document.querySelector(home ? '.chart-list' : '.ranking-container');
    songs.forEach((song, i) => {
        const row = createRow(home ? '#chart-row' : '#ranking-row');
        const link = row.querySelector('.song-link');
        link.href = videoURL(song);
        link.dataset.title = song.title;
        link.dataset.artist = song.artist;
        link.dataset.description = song.description || '';
        row.querySelector('.chart-rank, .rank-circle').textContent = String(i + 1).padStart(home ? 2 : 1, '0');
        row.querySelector('.chart-track strong, .song-name').textContent = song.title;
        row.querySelector('.chart-track span, .artist-name').textContent = song.artist;
        if (home) row.querySelector('img').src = 'https://i.ytimg.com/vi/' + song.videoId + '/mqdefault.jpg';
        list.append(row);
    });
    if (!home) setupRankingThumbnails();
    setupVideoModal();
}

function setupRequestForm({ requestUrl }) {
    const form = document.getElementById('requestForm');
    const button = document.getElementById('requestButton');
    const status = document.getElementById('thanks-message');
    const label = button.textContent.trim();
    function notify(message) {
        status.textContent = message;
        status.classList.add('show');
    }
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(requestUrl)) {
        notify('現在リクエストの受付を休止しています。');
        return;
    }
    button.disabled = false;
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (button.disabled || !form.reportValidity()) return;
        const data = Object.fromEntries(new FormData(form));
        for (const key of Object.keys(data)) data[key] = data[key].trim();
        if (!data.songName || !data.artistName) {
            notify('曲名とアーティスト名を入力してください。');
            return;
        }
        button.disabled = true;
        button.textContent = '送信中…';
        notify('');
        try {
            // Apps Script の doPost(e) で e.postData.contents をJSONとして読み取る。
            const response = await fetch(requestUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
                body: JSON.stringify(data),
                credentials: 'omit',
                signal: AbortSignal.timeout(20000)
            });
            const text = (await response.text()).trim();
            let result;
            try { result = JSON.parse(text); } catch { result = text; }
            const ok = /^(ok|success)$/i.test(String(result)) ||
                result?.success === true || result?.ok === true ||
                /^(ok|success)$/i.test(result?.status || result?.result || '');
            if (!response.ok || !ok || result?.error || result?.success === false || result?.ok === false) {
                throw new Error('受付未確認');
            }
            form.reset();
            notify('リクエストありがとうございます！');
        } catch {
            notify('受付結果を確認できませんでした。送信済みの可能性があるため、続けての送信はお控えください。');
        } finally {
            button.disabled = false;
            button.textContent = label;
        }
    });
}

function setupMobileMenu() {
    const button = document.getElementById('menu-btn');
    const menu = document.getElementById('nav-menu');
    function setOpen(open) {
        menu.classList.toggle('is-open', open);
        button.setAttribute('aria-expanded', String(open));
    }
    button.addEventListener('click', () => setOpen(!menu.classList.contains('is-open')));
    document.addEventListener('click', event => {
        if (!event.target.closest('.mast')) setOpen(false);
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && menu.classList.contains('is-open')) {
            setOpen(false);
            button.focus();
        }
    });
}

async function startPage() {
    setupMobileMenu();
    switch (document.body.dataset.page) {
        case 'index': {
            const settings = loadData('settings').then(data => {
                setupRequestForm(data);
                return data;
            });
            await Promise.all([
                loadData('featured').then(setupFeaturedSlider),
                loadData('home-ranking').then(songs => renderRanking(songs, true)),
                Promise.all([loadData('songs'), settings]).then(([songs, config]) =>
                    setupNewGallery(songs, config.galleryStart))
            ]);
            break;
        }
        case 'new': renderNewSongs(await loadData('songs')); break;
        case 'ranking': renderRanking(await loadData('ranking')); break;
    }
}
startPage().catch(() => {
    const notice = document.createElement('p');
    notice.setAttribute('role', 'alert');
    notice.textContent = location.protocol === 'file:'
        ? '楽曲の表示にはLive ServerなどのHTTPサーバーが必要です。'
        : '一部の情報を読み込めませんでした。再読み込みしてください。';
    document.querySelector('header').after(notice);
});

// ランキング専用ページの再生リンクからサムネイルを生成する。
function setupRankingThumbnails() {
    document.querySelectorAll('.ranking-container .ranking-item .song-link').forEach(link => {
        const id = new URL(link.href).pathname.match(/^\/embed\/([\w-]+)$/)?.[1];
        const content = link.querySelector('.song-content');
        if (!id || !content) return;

        const image = new Image(320, 180);
        image.className = 'ranking-thumbnail';
        image.alt = '';
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        image.addEventListener('error', () => image.remove());
        image.src = 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
        content.before(image);
    });
}

function setupVideoModal() {
    const modal = document.getElementById('video-modal');
    const modalIframe = document.getElementById('modal-iframe');
    const modalTitle = document.getElementById('modal-title');
    const modalDescription = document.getElementById('modal-description');
    const closeButton = document.querySelector('.close-button');
    const songLinks = document.querySelectorAll('.song-link');

    if (!modal || !modalIframe) return;

    songLinks.forEach(link => {
        link.addEventListener('click', (e) => {

            e.preventDefault();

            const videoSrc = link.getAttribute('href');
            const title = link.getAttribute('data-title');
            const artist = link.getAttribute('data-artist');
            const description = link.getAttribute('data-description');

            const connector = videoSrc.includes('?') ? '&' : '?';
            modalIframe.src = `${videoSrc}${connector}autoplay=1&mute=1`;

            modalTitle.innerText = `${title} / ${artist}`;
            modalDescription.innerText = description || "解説は準備中です。";

            modal.style.display = 'flex';
        });
    });

    const closeModal = () => {
        modal.style.display = 'none';
        modalIframe.src = "";
    };

    if (closeButton) {
        closeButton.addEventListener('click', closeModal);
    }

    window.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
    });
}

function setupFeaturedSlider(songs) {
    const hero = document.querySelector('.discovery');
    const track = hero.querySelector('.pick-track');
    const controls = hero.querySelector('.pick-controls');
    const pages = controls.querySelector('.pick-pages');
    const counter = controls.querySelector('output');
    const [prev, next] = controls.querySelectorAll('button');
    const first = track.firstElementChild;
    const player = first.querySelector('iframe');
    player.remove();
    const sources = songs.map(videoURL);
    const slides = songs.map(song => {
        const slide = first.cloneNode(true);
        slide.querySelector('h1').textContent = song.title;
        slide.querySelector('.pick-artist').textContent = song.artist;
        const comment = slide.querySelector('.pick-comment');
        if (song.description) comment.textContent = song.description;
        else comment.remove();
        return slide;
    });
    if (!slides.length) {
        hero.hidden = true;
        return;
    }
    track.replaceChildren(...slides);
    player.src = sources[0];
    slides[0].querySelector('.pick-video').append(player);
    if (slides.length === 1) return;
    let current = -1;
    slides.forEach((slide, index) => {
        const id = sources[index]?.split('/').pop();
        if (id) slide.querySelector('.pick-video').style.backgroundImage =
            'url(https://i.ytimg.com/vi/' + id + '/mqdefault.jpg)';
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.setAttribute('aria-label', (index + 1) + '番目の動画');
        dot.addEventListener('click', () => show(index));
        pages.append(dot);
    });

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let paused = false;
    let timer;

    function schedule() {
        clearTimeout(timer);
        counter.setAttribute('aria-live', paused || motion.matches ? 'polite' : 'off');
        if (paused || motion.matches || document.hidden) return;
        timer = setTimeout(() => {
            if (document.activeElement === player) {
                stopRotation();
                return;
            }
            show(current + 1);
        }, 5000);
    }

    function stopRotation() {
        paused = true;
        schedule();
    }

    // 動画を操作したら別のスライドに移るまで自動送りを止める。
    player.addEventListener('focus', stopRotation);
    window.addEventListener('blur', () => {
        setTimeout(() => {
            if (document.activeElement === player) stopRotation();
        }, 0);
    });
    document.addEventListener('visibilitychange', schedule);
    motion.addEventListener('change', schedule);

    function show(index) {
        const target = (index + slides.length) % slides.length;
        if (target === current) return;
        paused = false;
        schedule();
        slides[slides.length - 1].style.transform = '';
        // 枠の移動時に前の動画の再生を終了する。
        if (current !== -1) {
            player.remove();
            if (sources[target]) player.src = sources[target];
            else player.removeAttribute('src');
            slides[target].querySelector('.pick-video').append(player);
        }
        player.title = slides[target].querySelector('h1').textContent.trim() + ' / ' +
            slides[target].querySelector('.pick-artist').textContent.trim();
        // 最後から先頭へ進むときも、右隣から1枚だけ送る。
        if (current === slides.length - 1 && index === slides.length && !motion.matches) {
            const last = slides[current];
            track.style.transition = 'none';
            last.style.transform = 'translateX(-' + slides.length * 100 + '%)';
            track.style.transform = 'translateX(100%)';
            void track.offsetWidth;
            track.style.transition = '';
            track.addEventListener('transitionend', () => { last.style.transform = ''; }, { once: true });
        }
        current = target;
        track.style.transform = 'translateX(' + (-100 * current) + '%)';
        counter.textContent = (current + 1) + ' / ' + slides.length;
        slides.forEach((slide, i) => {
            slide.inert = i !== current;
            pages.children[i].setAttribute('aria-current', String(i === current));
        });
    }

    controls.hidden = false;
    show(0);
    prev.addEventListener('click', () => show(current - 1));
    next.addEventListener('click', () => show(current + 1));
    hero.addEventListener('keydown', event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        show(current + (event.key === 'ArrowRight' ? 1 : -1));
        pages.children[current].focus();
    });

    let startX;
    hero.addEventListener('pointerdown', event => {
        if (event.isPrimary && event.pointerType !== 'mouse') startX = event.clientX;
    });
    hero.addEventListener('pointercancel', () => { startX = undefined; });
    hero.addEventListener('pointerup', event => {
        if (startX === undefined) return;
        const distance = event.clientX - startX;
        startX = undefined;
        if (Math.abs(distance) < 36) return;
        show(current + (distance < 0 ? 1 : -1));
        // スワイプ直後のタップで二重に切り替わるのを防ぐ。
        const cancel = e => { if (e.detail) e.stopPropagation(); };
        hero.addEventListener('click', cancel, true);
        setTimeout(() => hero.removeEventListener('click', cancel, true), 250);
    });
}


function setupNewGallery(list, galleryStart) {
    const section = document.querySelector('#new-songs');
    const original = section.querySelector('.youtube-container');
    const player = original.querySelector('iframe');
    if (!list.length) {
        original.hidden = true;
        return;
    }
    const initial = list.find(song => song.videoId === galleryStart) || list[0];
    if (list.length < 3) {
        player.src = videoURL(initial);
        return;
    }
    let songs = list.map(song => ({ ...song, id: song.videoId }));
    const gallery = document.createElement('div');
    gallery.className = 'new-gallery';
    gallery.setAttribute('role', 'group');
    gallery.setAttribute('aria-label', '新着曲ギャラリー');
    gallery.innerHTML = `
        <div class="new-stage">
            <button type="button" class="new-arrow new-prev" aria-label="前の曲">←</button>
            <button type="button" class="new-arrow new-next" aria-label="次の曲">→</button>
        </div>
        <div class="new-caption" aria-live="polite" aria-atomic="true">
            <strong></strong><span></span>
        </div>
        <div class="new-dots"></div>`;
    const stage = gallery.querySelector('.new-stage');
    const dots = gallery.querySelector('.new-dots');
    const start = Math.max(0, songs.findIndex(song => song.id === initial.videoId));
    songs = songs.slice(start).concat(songs.slice(0, start));
    let current = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer;

    function scheduleNextSong() {
        clearTimeout(timer);
        if (document.hidden || reducedMotion.matches || gallery.contains(player)) return;
        timer = setTimeout(() => select(current + 1), 6000);
    }

    document.addEventListener('visibilitychange', scheduleNextSong);
    reducedMotion.addEventListener('change', scheduleNextSong);

    const cards = songs.map((song, i) => {
        const card = document.createElement('div');
        card.className = 'new-slide';
        const button = document.createElement('button');
        button.type = 'button';
        const image = new Image(320, 180);
        image.alt = '';
        image.referrerPolicy = 'no-referrer';
        image.src = 'https://i.ytimg.com/vi/' + song.id + '/mqdefault.jpg';
        image.onerror = () => { image.replaceWith(song.title); };
        button.append(image);
        card.append(button);
        stage.append(card);

        const dot = document.createElement('button');
        dot.type = 'button';
        dot.setAttribute('aria-label', song.title + 'を選択');
        dot.addEventListener('click', () => select(i));
        dots.append(dot);
        button.addEventListener('click', () => {
            if (current !== i) {
                select(i);
                return;
            }
            clearTimeout(timer);
            player.title = song.title + ' / ' + song.artist;
            player.src = 'https://www.youtube.com/embed/' + song.id + '?autoplay=1&playsinline=1';
            button.hidden = true;
            card.append(player);
            player.focus();
        });
        return { card, button, dot };
    });

    function select(index) {
        const total = songs.length;
        const target = (index + total) % total;
        if (target !== current) {
            player.remove();
            cards[current].button.hidden = false;
        }
        current = target;
        cards.forEach(({ card, button, dot }, i) => {
            let offset = (i - current + total) % total;
            if (offset > total / 2) offset -= total;
            card.dataset.offset = String(offset);
            card.inert = Math.abs(offset) > 1;
            button.setAttribute('aria-label', songs[i].title + (offset ? 'を選択' : 'を再生'));
            dot.setAttribute('aria-current', String(offset === 0));
        });
        gallery.querySelector('.new-caption strong').textContent = songs[current].title;
        gallery.querySelector('.new-caption span').textContent = songs[current].artist;
        scheduleNextSong();
    }

    gallery.querySelector('.new-prev').addEventListener('click', () => select(current - 1));
    gallery.querySelector('.new-next').addEventListener('click', () => select(current + 1));
    gallery.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        select(current + (event.key === 'ArrowRight' ? 1 : -1));
        cards[current].dot.focus({ preventScroll: true });
    });

    let startX;
    let swiped = false;
    stage.addEventListener('pointerdown', event => {
        if (!event.isPrimary) return;
        startX = event.clientX;
        swiped = false;
    });
    stage.addEventListener('pointercancel', () => { startX = undefined; });
    stage.addEventListener('pointerup', event => {
        if (!event.isPrimary || startX === undefined) return;
        const distance = event.clientX - startX;
        startX = undefined;
        if (Math.abs(distance) < 36) return;
        swiped = true;
        select(current + (distance < 0 ? 1 : -1));
    });
    stage.addEventListener('click', event => {
        if (swiped && event.detail) event.stopPropagation();
    }, true);

    select(0);
    original.replaceWith(gallery);
}
