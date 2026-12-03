/* Pull down at the top of a page to refresh its feed (touch only).
   Classic script: setupPullToRefresh({ onRefresh }) where onRefresh returns a
   promise. The browser's own pull-to-refresh is off site-wide (css/base.css),
   so this is the only one. */
(function () {
    const THRESHOLD = 72;   // px of pull (after resistance) that triggers a refresh
    const MAX = 120;

    window.setupPullToRefresh = function ({ onRefresh }) {
        if (!('ontouchstart' in window) || typeof onRefresh !== 'function') return;

        const indicator = document.createElement('div');
        indicator.className = 'pull-refresh';
        indicator.setAttribute('aria-hidden', 'true');
        indicator.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>';
        document.body.appendChild(indicator);
        const icon = indicator.firstElementChild;

        let startY = 0, startX = 0, pull = 0, tracking = false, pulling = false, busy = false, armed = false;

        const blocked = (target) => {
            if (busy || window.scrollY > 0) return true;
            // Not while something is open on top of the page.
            if (document.querySelector('dialog[open], .item-modal.active, .modal.active, .modal.show, .modal-overlay.active')) return true;
            if (document.body.style.overflow === 'hidden') return true;
            // Not when the finger is inside something that has its own scroll.
            for (let el = target; el && el !== document.body; el = el.parentElement) {
                if (el.scrollTop > 0) return true;
            }
            return false;
        };

        const show = (distance) => {
            indicator.style.transform = `translate(-50%, ${distance}px)`;
            indicator.style.opacity = String(Math.min(1, distance / 40));
            icon.style.transform = `rotate(${distance * 3}deg)`;
        };

        const rest = () => {
            indicator.classList.remove('pulling', 'armed', 'refreshing');
            indicator.style.transform = '';
            indicator.style.opacity = '';
            icon.style.transform = '';
        };

        document.addEventListener('touchstart', (e) => {
            // A second finger interrupts a pull: put the indicator away (a refresh
            // that's already running keeps its spinner).
            if (pulling && !busy) rest();
            tracking = e.touches.length === 1 && !blocked(e.target);
            pulling = false;
            armed = false;
            if (!tracking) return;
            startY = e.touches[0].clientY;
            startX = e.touches[0].clientX;
        }, { passive: true });

        document.addEventListener('touchmove', (e) => {
            if (!tracking) return;
            const dy = e.touches[0].clientY - startY;
            const dx = e.touches[0].clientX - startX;
            if (!pulling) {
                if (dy < 10) { if (dy < -4) tracking = false; return; }
                if (Math.abs(dx) > dy || window.scrollY > 0) { tracking = false; return; }
                pulling = true;
                indicator.classList.add('pulling');
            }
            if (e.cancelable) e.preventDefault();
            pull = Math.min(MAX, dy * 0.5);
            const nowArmed = pull >= THRESHOLD;
            if (nowArmed !== armed) {
                armed = nowArmed;
                indicator.classList.toggle('armed', armed);
                if (armed && navigator.vibrate) navigator.vibrate(8);
            }
            show(pull);
        }, { passive: false });

        const release = async () => {
            if (!pulling) { tracking = false; return; }
            tracking = pulling = false;
            indicator.classList.remove('pulling');
            if (!armed) { rest(); return; }
            busy = true;
            indicator.classList.add('refreshing');
            indicator.style.transform = 'translate(-50%, 56px)';
            icon.style.transform = '';
            const started = performance.now();
            try { await onRefresh(); } catch (err) { console.error('Refresh failed:', err); }
            // Keep the spinner up long enough to register as "it did something".
            const left = 450 - (performance.now() - started);
            if (left > 0) await new Promise(resolve => setTimeout(resolve, left));
            busy = false;
            rest();
        };
        document.addEventListener('touchend', release);
        document.addEventListener('touchcancel', release);
    };
})();
