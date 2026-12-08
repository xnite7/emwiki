/* The site's own yes/no (and type-something) dialog, used instead of the
   browser's confirm() / prompt(), which look out of place.
     await ask({ title, message, ok: 'Delete', danger: true })  → true / false
     await ask({ title, input: { placeholder, value } })        → text / null
     ask({ title, message, cancel: false })                     → just a notice
   Also on window.emAsk, for the classic scripts (admin page, trading…). */
export function ask({ title = '', message = '', ok = 'OK', cancel = 'Cancel', danger = false, input = null } = {}) {
    if (!document.getElementById('em-ask-css')) {
        const css = document.createElement('style');
        css.id = 'em-ask-css';
        css.textContent = `
.em-ask{position:fixed;inset:0;z-index:5000;display:grid;place-items:center;padding:16px;background:rgb(0 0 0/.5);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);animation:em-ask-fade .18s ease-out}
.em-ask-box{width:min(400px,100%);padding:20px;border-radius:20px;background:light-dark(#fff,#17181e);border:1px solid light-dark(rgb(0 0 0/.08),#262833);color:inherit;font-family:var(--font-body,inherit);display:flex;flex-direction:column;gap:12px;animation:em-ask-pop .22s cubic-bezier(.2,.9,.3,1.2)}
.em-ask-box h2{margin:0;font:800 19px var(--font-body,inherit);letter-spacing:0}
.em-ask-box p{margin:0;font-size:14.5px;line-height:1.45;color:light-dark(#555b68,#a3a7b3);white-space:pre-line}
.em-ask-box input{all:unset;box-sizing:border-box;width:100%;padding:11px 12px;border-radius:10px;background:light-dark(#eef0f4,#22242d);font:600 15px var(--font-body,inherit);cursor:text}
.em-ask-box input:focus-visible{outline:2px solid #ffd21f}
.em-ask-row{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}
.em-ask-row button{all:unset;cursor:pointer;padding:9px 16px;border-radius:999px;font-weight:800;font-size:14px;background:light-dark(#eef0f4,#262833)}
.em-ask-row .em-ask-ok{background:#ffd21f;color:#1a1400}
.em-ask-row .em-ask-ok.danger{background:#ff465a;color:#fff}
.em-ask-row button:focus-visible{outline:2px solid #ffd21f;outline-offset:2px}
.em-ask.closing{animation:em-ask-fade .15s ease-in reverse forwards}
.em-ask.closing .em-ask-box{animation:em-ask-pop .15s ease-in reverse forwards}
@keyframes em-ask-fade{from{opacity:0}}
@keyframes em-ask-pop{from{opacity:0;transform:translateY(10px) scale(.95)}}`;
        document.head.appendChild(css);
    }
    return new Promise((resolve) => {
        const wrap = document.createElement('div');
        wrap.className = 'em-ask';
        wrap.innerHTML = `<form class="em-ask-box" role="dialog" aria-modal="true"><h2></h2><p></p>${input ? '<input type="text" maxlength="500">' : ''}
            <div class="em-ask-row">${cancel !== false ? '<button type="button" class="em-ask-cancel"></button>' : ''}<button type="submit" class="em-ask-ok"></button></div></form>`;
        const form = wrap.querySelector('form');
        form.querySelector('h2').textContent = title;
        const p = form.querySelector('p');
        if (message) p.textContent = message; else p.remove();
        const okBtn = form.querySelector('.em-ask-ok');
        okBtn.textContent = ok;
        okBtn.classList.toggle('danger', !!danger);
        const cancelBtn = form.querySelector('.em-ask-cancel');
        if (cancelBtn) cancelBtn.textContent = cancel;
        const field = form.querySelector('input');
        if (field) { field.placeholder = input.placeholder || ''; field.value = input.value || ''; }
        const no = field ? null : false;
        let settled = false;
        const done = (value) => {
            if (settled) return;
            settled = true;
            document.removeEventListener('keydown', onKey, true);
            wrap.classList.add('closing');
            setTimeout(() => wrap.remove(), 150);
            resolve(value);
        };
        const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(no); } };
        document.addEventListener('keydown', onKey, true);
        wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) done(no); });
        cancelBtn?.addEventListener('click', () => done(no));
        form.addEventListener('submit', (e) => { e.preventDefault(); done(field ? field.value : true); });
        document.body.appendChild(wrap);
        (field || okBtn).focus();
    });
}

window.emAsk = ask;
