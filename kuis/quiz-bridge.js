(function (window) {
  'use strict';

  const ALLOWED_PARENTS = new Set([
    'https://www.neopedia.my.id',
    'https://neopedia.my.id'
  ]);
  const DEFAULT_API = 'https://neopedia-gm-upload.neokusa.workers.dev';
  const params = new URLSearchParams(window.location.search);
  const quizId = (params.get('id') || '').trim();
  const apiBase = (params.get('api') || DEFAULT_API).replace(/\/+$/, '');
  const isPreview = params.get('preview') === '1';
  const urlTheme = (params.get('theme') || '').trim();
  const inIframe = window.self !== window.top;

  let startTime = Date.now();
  let timerEl = null;
  let timerInterval = null;
  let currentQuiz = null;
  let currentPlayer = null;
  let renderFn = null;
  let activeParentOrigin = '';

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
    }
    return copy;
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function isTwoPlayerMode() {
    if (currentQuiz && Number(currentQuiz.playerMode) === 2) return true;
    return params.get('mode') === '2';
  }

  function getRaceTheme() {
    const valid = ['balap_roket', 'balap_mobil', 'balap_lari'];
    const raw = (currentQuiz && currentQuiz.raceTheme) || urlTheme || 'balap_roket';
    return valid.includes(raw) ? raw : 'balap_roket';
  }

  function startTimer() {
    startTime = Date.now();
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(function () {
      const sec = Math.floor((Date.now() - startTime) / 1000);
      if (timerEl) timerEl.textContent = formatTime(sec);
    }, 500);
  }

  function notifyParent(type, payload) {
    if (!inIframe) return;
    const msg = { source: 'neopedia-quiz', type, payload };
    if (activeParentOrigin && ALLOWED_PARENTS.has(activeParentOrigin)) {
      window.parent.postMessage(msg, activeParentOrigin);
      return;
    }
    ALLOWED_PARENTS.forEach(function (targetOrigin) {
      window.parent.postMessage(msg, targetOrigin);
    });
  }

  function bootQuiz(quizObj, playerObj) {
    currentQuiz = quizObj;
    currentPlayer = playerObj || currentPlayer;
    startTimer();
    if (typeof renderFn === 'function') renderFn(quizObj, currentPlayer);
  }

  function handleStandaloneComplete(result) {
    const waktuDetik = Math.floor((Date.now() - startTime) / 1000);
    if (timerInterval) clearInterval(timerInterval);
    const skor = Number((result && result.score) || 0);
    const isTwoP = isTwoPlayerMode() || Number(result && result.modePemain) === 2;
    const canSaveLeaderboard = Boolean(quizId && !isTwoP && !isPreview);

    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.65);display:flex;align-items:center;justify-content:center;padding:16px;z-index:9999;';
    overlay.innerHTML = `
      <div style="background:#fff;border-radius:20px;padding:24px;max-width:380px;width:100%;text-align:center;font-family:system-ui,sans-serif;box-shadow:0 20px 45px rgba(0,0,0,.2);">
        <div style="font-size:48px;">${escapeHtml((result && result.icon) || '🎉')}</div>
        <h2 style="margin:6px 0 4px;color:#f7630c;">${escapeHtml((result && result.title) || 'Selesai!')}</h2>
        <p style="margin:0 0 14px;color:#475569;font-size:14px;">Skor: <b>${skor}</b> • Waktu: <b>${formatTime(waktuDetik)}</b></p>
        ${isTwoP ? `
          <p style="margin:0 0 12px;color:#64748b;font-size:12px;">Mode 2 Pemain selesai • Papan peringkat tidak disimpan.</p>
        ` : ''}
        ${canSaveLeaderboard ? `
          <input id="np-lb-name" placeholder="Nama lengkap untuk papan peringkat" maxlength="60" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1.5px solid #cbd5e1;border-radius:10px;margin-bottom:8px;font-size:14px;" />
          <button id="np-lb-save" style="width:100%;padding:10px;border:0;border-radius:10px;background:#f7630c;color:#fff;font-weight:700;cursor:pointer;margin-bottom:8px;">Simpan Skor</button>
        ` : ''}
        <button id="np-replay" style="width:100%;padding:10px;border:1.5px solid #cbd5e1;border-radius:10px;background:#fff;color:#1e293b;font-weight:700;cursor:pointer;">Main Lagi</button>
      </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('#np-replay').onclick = function () {
      overlay.remove();
      bootQuiz(currentQuiz, currentPlayer);
    };
    const saveBtn = overlay.querySelector('#np-lb-save');
    if (saveBtn) {
      saveBtn.onclick = async function () {
        const nama = (overlay.querySelector('#np-lb-name').value || '').trim();
        if (!nama) return alert('Isi nama terlebih dahulu.');
        saveBtn.disabled = true;
        saveBtn.textContent = 'Menyimpan...';
        try {
          const res = await fetch(`${apiBase}/api/quizzes/${encodeURIComponent(quizId)}/leaderboard`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              nama,
              skor,
              waktuDetik,
              modePemain: 1
            })
          });
          saveBtn.textContent = res.ok ? 'Skor Tersimpan!' : 'Gagal menyimpan';
          if (!res.ok) saveBtn.disabled = false;
        } catch (e) {
          saveBtn.textContent = 'Gagal menyimpan';
          saveBtn.disabled = false;
        }
      };
    }
  }

  window.NeopediaQuizBridge = {
    escapeHtml,
    shuffleArray,
    formatTime,
    isTwoPlayer: isTwoPlayerMode,
    getRaceTheme,

    // Kirim progres balapan 2 pemain ke parent (mendukung 2 format argumen):
    // 1) progress(p1Skor, p2Skor, totalSoal)
    // 2) progress({ p1, p2, total }) atau progress({ player: 1|2, delta: 1 })
    progress: function (arg1, p2, total) {
      if (!inIframe) return;
      let payload;
      if (arg1 && typeof arg1 === 'object') {
        payload = Object.assign({}, arg1);
      } else {
        payload = {
          p1: Number(arg1) || 0,
          p2: Number(p2) || 0,
          total: Math.max(1, Number(total) || 1)
        };
      }
      notifyParent('PROGRESS', payload);
    },

    // Shortcut khusus kirim pemenang mode 2 pemain (tanpa simpan nama/peringkat)
    completeRace: function (winner, p1Score, p2Score, extra) {
      const waktuDetik = Math.floor((Date.now() - startTime) / 1000);
      if (timerInterval) clearInterval(timerInterval);
      const w = Number(winner);
      const resolvedWinner = (w === 1 || w === 2 || w === 0)
        ? w
        : (Number(p1Score) > Number(p2Score) ? 1 : (Number(p2Score) > Number(p1Score) ? 2 : 0));

      if (inIframe) {
        notifyParent('COMPLETE', {
          quizId: currentQuiz ? currentQuiz.id : quizId,
          jenis: currentQuiz ? currentQuiz.jenis : '',
          modePemain: 2,
          winner: resolvedWinner,
          p1: Number(p1Score) || 0,
          p2: Number(p2Score) || 0,
          waktuDetik,
          waktuTeks: formatTime(waktuDetik),
          title: (extra && extra.title) || (resolvedWinner === 1 ? 'Kucing Oranye Menang!' : (resolvedWinner === 2 ? 'Kucing Putih Menang!' : 'Balapan Seri!')),
          icon: (extra && extra.icon) || '🏆',
          stats: (extra && extra.stats) || null
        });
      } else {
        handleStandaloneComplete({
          score: Math.max(Number(p1Score) || 0, Number(p2Score) || 0),
          modePemain: 2,
          winner: resolvedWinner,
          icon: (extra && extra.icon) || '🏆',
          title: (extra && extra.title) || (resolvedWinner === 1 ? 'Pemain 1 Menang!' : (resolvedWinner === 2 ? 'Pemain 2 Menang!' : 'Balapan Seri!'))
        });
      }
    },

    complete: function (result) {
      const res = result || {};
      const waktuDetik = Math.floor((Date.now() - startTime) / 1000);
      if (timerInterval) clearInterval(timerInterval);
      const isTwoP = isTwoPlayerMode() || Number(res.modePemain) === 2;

      if (inIframe) {
        const payload = {
          quizId: currentQuiz ? currentQuiz.id : quizId,
          jenis: currentQuiz ? currentQuiz.jenis : '',
          skor: Number(res.score || 0),
          waktuDetik,
          waktuTeks: formatTime(waktuDetik),
          modePemain: isTwoP ? 2 : 1,
          title: res.title || 'Selamat! Kuis Selesai!',
          icon: res.icon || '🎉',
          stats: res.stats || null
        };
        if (res.winner !== undefined) payload.winner = Number(res.winner);
        if (res.p1 !== undefined) payload.p1 = Number(res.p1);
        if (res.p2 !== undefined) payload.p2 = Number(res.p2);
        // Parent yang menyimpan ke D1 (hanya untuk mode 1 pemain)
        notifyParent('COMPLETE', payload);
      } else {
        handleStandaloneComplete({ ...res, modePemain: isTwoP ? 2 : 1 });
      }
    },

    init: function (opts) {
      renderFn = opts.render;
      timerEl = opts.timerEl || null;

      window.addEventListener('message', function (ev) {
        if (!ALLOWED_PARENTS.has(ev.origin)) return;
        const msg = ev.data || {};
        if (msg.source !== 'neopedia-quiz') return;
        activeParentOrigin = ev.origin;
        if (msg.type === 'INIT_DATA' && msg.quiz) {
          bootQuiz(msg.quiz, msg.player || null);
        } else if (msg.type === 'REPLAY' && currentQuiz) {
          bootQuiz(currentQuiz, currentPlayer);
        }
      });

      if (inIframe) {
        notifyParent('READY', { quizId, isPreview });
      }
      if (!isPreview && quizId) {
        fetch(`${apiBase}/api/quizzes/${encodeURIComponent(quizId)}`)
          .then((r) => r.json())
          .then((d) => {
            if (!d.ok || !d.quiz) throw new Error(d.error || 'Kuis tidak ditemukan');
            // Hanya render otomatis jika tidak berada di iframe yang sudah mengirim INIT_DATA
            if (!currentQuiz) bootQuiz(d.quiz, null);
          })
          .catch((err) => {
            if (opts.stageEl) {
              opts.stageEl.innerHTML = `<p style="text-align:center;color:#dc2626;padding:24px;">Gagal memuat kuis: ${escapeHtml(err.message)}</p>`;
            }
          });
      }
    }
  };
})(window);
