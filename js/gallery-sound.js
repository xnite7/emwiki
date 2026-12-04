/* Built-in soundtracks for gallery posts.
   Every track is generated in the browser with Web Audio from the small
   pattern tables below — there are no audio files, so nothing to host,
   license or moderate. A post stores only the track id.

   window.GallerySound: { tracks, name(id), play(id), stop(), unlock(), playing }
   Browsers only allow sound after a tap, so call unlock() from a click/touch
   handler before the first play(). */
(function () {
    // Patterns are 16 steps (one bar of 16th notes): 'x' hits, '.' rests.
    // `chords` is one [root MIDI note, quality] per bar, four bars looping.
    // `lead` is one 16-step string per bar: digits index the key's pentatonic
    // scale (0 = key note, 5 = an octave up), '.' rests.
    const TRACKS = {
        lobby: {
            name: 'Lobby Bounce', bpm: 122, key: 60, mode: 'major',
            chords: [[48, 'maj'], [45, 'min'], [41, 'maj'], [43, 'maj']],
            kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.',
            bass: 'x..x..x.x..x..x.', bassWave: 'triangle',
            lead: ['0.2.4.2.5...4.2.', '4.2.0.2.4.......', '5.4.2.4.5...7...', '4.2.4.5.4...2...'], leadWave: 'square'
        },
        chill: {
            name: 'Cloud Nap', bpm: 76, key: 65, mode: 'major',
            chords: [[41, 'maj'], [40, 'min'], [38, 'min'], [36, 'maj']],
            kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', soft: true,
            bass: 'x.......x.......', bassWave: 'sine', pad: true,
            lead: ['4.......2...1...', '2.......0.......', '1...2...4.......', '2.......1...0...'], leadWave: 'triangle'
        },
        boss: {
            name: 'Boss Round', bpm: 148, key: 64, mode: 'minor',
            chords: [[40, 'min'], [36, 'maj'], [38, 'maj'], [35, 'maj']],
            kick: 'x..x..x.x..x..x.', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.',
            bass: 'xxxxxxxxxxxxxxxx', bassWave: 'sawtooth',
            arp: 'x.x.x.x.x.x.x.x.', leadWave: 'square'
        },
        victory: {
            name: 'Victory Lap', bpm: 136, key: 67, mode: 'major',
            chords: [[43, 'maj'], [38, 'maj'], [40, 'min'], [36, 'maj']],
            kick: 'x...x...x...x...', snare: '....x.......x.x.', hat: 'x.x.x.x.x.x.x.x.',
            bass: 'x.x.x.x.x.x.x.x.', bassWave: 'triangle',
            lead: ['0.0.2.4.5...4...', '4.4.5.7.5...4...', '2.2.4.5.7...5...', '5.4.2.4.5.......'], leadWave: 'square'
        },
        spooky: {
            name: 'Midnight Lobby', bpm: 90, key: 62, mode: 'minor',
            chords: [[38, 'min'], [34, 'maj'], [31, 'min'], [33, 'maj']],
            kick: 'x.........x.....', snare: '........x.......', hat: '....x.......x...', soft: true,
            bass: 'x.....x.........', bassWave: 'sine', pad: true,
            lead: ['5.....4...2.....', '3.........2.....', '1.....2...3.....', '2.........0.....'], leadWave: 'sine'
        },
        arcade: {
            name: '8-Bit Party', bpm: 158, key: 69, mode: 'minor',
            chords: [[45, 'min'], [41, 'maj'], [36, 'maj'], [43, 'maj']],
            kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx',
            bass: 'x.x.x.x.x.x.x.x.', bassWave: 'square',
            arp: 'xxxxxxxxxxxxxxxx', leadWave: 'square'
        }
    };
    const PENTATONIC = { major: [0, 2, 4, 7, 9], minor: [0, 3, 5, 7, 10] };
    const TRIAD = { maj: [0, 4, 7], min: [0, 3, 7] };
    const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

    let ctx = null, master = null, noise = null;
    // Each play() gets its own bus. Stopping mutes and drops that bus, so notes
    // already scheduled on it (a held pad, say) can't bleed into the next track.
    let bus = null;
    let requests = 0;   // bumped by stop(), so a play that was waiting on unlock() is dropped
    let timer = null, current = null, currentId = null, step = 0, nextTime = 0;

    function ensure() {
        if (ctx) return true;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 1;
        // A limiter so stacked voices never clip on phone speakers.
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -14;
        limiter.ratio.value = 8;
        master.connect(limiter).connect(ctx.destination);
        const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        noise = buffer;
        return true;
    }

    function tone(time, freq, wave, peak, length, cutoff) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, time);
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(peak, time + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
        let out = osc;
        if (cutoff) {
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = cutoff;
            osc.connect(filter);
            out = filter;
        }
        out.connect(gain).connect(bus);
        osc.start(time);
        osc.stop(time + length + 0.02);
    }

    function hit(time, type, frequency, peak, length) {
        const source = ctx.createBufferSource();
        source.buffer = noise;
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = frequency;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(peak, time);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
        source.connect(filter).connect(gain).connect(bus);
        source.start(time);
        source.stop(time + length + 0.02);
    }

    function kick(time, peak) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(150, time);
        osc.frequency.exponentialRampToValueAtTime(45, time + 0.12);
        gain.gain.setValueAtTime(peak, time);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
        osc.connect(gain).connect(bus);
        osc.start(time);
        osc.stop(time + 0.22);
    }

    function tick(track, index, time) {
        const sixteenth = 60 / track.bpm / 4;
        const bar = Math.floor(index / 16) % 4;
        const i = index % 16;
        const [root, quality] = track.chords[bar];
        const triad = TRIAD[quality];
        const quiet = track.soft ? 0.55 : 1;

        if (track.kick[i] === 'x') kick(time, 0.8 * quiet);
        if (track.snare[i] === 'x') hit(time, 'bandpass', 1800, 0.34 * quiet, 0.14);
        if (track.hat[i] === 'x') hit(time, 'highpass', 7000, 0.1 * quiet, 0.04);
        if (track.bass[i] === 'x') {
            // Octave jump on the off-beats keeps a held root from droning.
            const note = root + (i % 8 === 6 ? 12 : 0);
            tone(time, hz(note), track.bassWave, 0.24, sixteenth * 1.8, 700);
        }
        if (track.pad && i === 0) {
            for (const interval of triad) tone(time, hz(root + 12 + interval), 'triangle', 0.05, sixteenth * 16, 1400);
        }
        if (track.arp && track.arp[i] === 'x') {
            const order = [0, 1, 2, 1];
            const note = root + 24 + triad[order[i % 4]] + (i % 8 >= 4 ? 12 : 0);
            tone(time, hz(note), track.leadWave, 0.07, sixteenth * 0.9, 3200);
        }
        if (track.lead) {
            const symbol = track.lead[bar][i];
            if (symbol !== '.') {
                const n = Number(symbol);
                const scale = PENTATONIC[track.mode];
                const note = track.key + scale[n % 5] + 12 * Math.floor(n / 5);
                tone(time, hz(note), track.leadWave, track.leadWave === 'square' ? 0.07 : 0.13, sixteenth * 2.4, 3600);
            }
        }
    }

    function schedule() {
        if (!current || !bus) return;
        const sixteenth = 60 / current.bpm / 4;
        // If the tab was in the background the clock has run ahead: catch up
        // instead of firing a burst of late notes.
        if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05;
        while (nextTime < ctx.currentTime + 0.15) {
            tick(current, step, nextTime);
            nextTime += sixteenth;
            step = (step + 1) % 64;
        }
    }

    /* Real songs. A post stores "song|<catalogue id>|<Name · Artist>"; the
       30-second preview clip is fetched when it is first played and loops. */
    const SONG = /^song\|(d?\d{1,14})\|?(.*)$/;
    const songClips = new Map();          // catalogue id → preview clip address
    let songEl = null;                    // one <audio> for whichever song is on
    let songUnlocked = false;
    const songAudio = () => {
        if (!songEl) {
            songEl = new Audio();
            songEl.loop = true;
            songEl.preload = 'none';
            songEl.volume = 0.8;
        }
        return songEl;
    };
    /* Deezer answers browsers through a script tag (JSONP) rather than fetch. */
    const deezerJsonp = (path) => new Promise((resolve, reject) => {
        const name = '__dz' + Math.random().toString(36).slice(2);
        const tag = document.createElement('script');
        const done = (fn, value) => { delete window[name]; tag.remove(); clearTimeout(timer); fn(value); };
        const timer = setTimeout(() => done(reject, new Error('timeout')), 7000);
        window[name] = (data) => done(resolve, data);
        tag.onerror = () => done(reject, new Error('blocked'));
        tag.src = `https://api.deezer.com/${path}${path.includes('?') ? '&' : '?'}output=jsonp&callback=${name}`;
        document.head.appendChild(tag);
    });

    const songClip = async (songId) => {
        if (songClips.has(songId)) return songClips.get(songId);
        // The site's own endpoint first; the catalogue itself as a second try.
        let clip = null;
        try {
            const res = await fetch('/api/music?id=' + songId);
            clip = res.ok ? (await res.json()).song?.preview || null : null;
        } catch { /* fall through */ }
        if (!clip && songId[0] === 'd') {
            const t = await deezerJsonp('track/' + songId.slice(1)).catch(() => null);
            clip = t && t.preview ? t.preview : null;
        }
        if (!clip && songId[0] !== 'd') {
            try {
                const res = await fetch(`https://itunes.apple.com/lookup?id=${songId}&entity=song`);
                const hit = res.ok ? ((await res.json()).results || []).find(r => r.previewUrl) : null;
                clip = hit ? hit.previewUrl : null;
            } catch { /* no clip */ }
        }
        if (clip) songClips.set(songId, clip);
        return clip || null;
    };

    const api = {
        tracks: Object.entries(TRACKS).map(([id, track]) => ({ id, name: track.name })),
        name(id) {
            const song = SONG.exec(id || '');
            if (song) return song[2] || 'Song';
            return TRACKS[id]?.name || null;
        },
        isSong(id) { return SONG.test(id || ''); },
        deezerJsonp,
        /* Lets the song picker hand over a clip it already has. */
        rememberClip(songId, clip) { if (clip) songClips.set(String(songId), clip); },
        get playing() { return currentId; },

        /* Call from a tap handler: browsers keep audio suspended until one. */
        unlock() {
            // The <audio> used for songs needs its own first play() inside a tap.
            if (!songUnlocked) {
                const el = songAudio();
                if (!el.src) {
                    el.muted = true;
                    el.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
                    el.play().then(() => { el.pause(); el.muted = false; songUnlocked = true; }).catch(() => { el.muted = false; });
                }
            }
            if (!ensure()) return Promise.resolve(songUnlocked);
            return ctx.resume().then(() => ctx.state === 'running').catch(() => false);
        },

        /* Unlock, then play — unless something stopped playback in the meantime
           (the sheet closed, sound was switched off, another track was asked for). */
        request(id) {
            api.stop();
            const mine = ++requests;
            return api.unlock().then((ok) => (ok && mine === requests && !document.hidden ? api.play(id) : false));
        },

        /* Starts the track if audio is already unlocked; returns false if not. */
        play(id) {
            const song = SONG.exec(id || '');
            if (song) {
                if (currentId === id) return true;
                api.stop();
                currentId = id;
                const mine = requests;
                songClip(song[1]).then((clip) => {
                    if (!clip || mine !== requests || currentId !== id) return;
                    const el = songAudio();
                    el.muted = false;
                    el.src = clip;
                    el.currentTime = 0;
                    el.play().catch(() => { if (currentId === id) currentId = null; });
                }).catch(() => { if (currentId === id) currentId = null; });
                return true;
            }
            const track = TRACKS[id];
            if (!track || !ensure()) return false;
            if (currentId === id && timer) return true;
            if (ctx.state !== 'running') return false;
            api.stop();
            current = track;
            currentId = id;
            step = 0;
            nextTime = ctx.currentTime + 0.06;
            bus = ctx.createGain();
            bus.gain.setValueAtTime(0.0001, ctx.currentTime);
            bus.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.15);
            bus.connect(master);
            schedule();
            timer = setInterval(schedule, 40);
            return true;
        },

        stop() {
            requests++;
            api._resume = null;
            if (songEl && !songEl.paused) songEl.pause();
            clearInterval(timer);
            timer = null;
            current = null;
            currentId = null;
            if (!bus) return;
            const old = bus;
            bus = null;
            old.gain.cancelScheduledValues(ctx.currentTime);
            old.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
            setTimeout(() => old.disconnect(), 400);
        }
    };

    // Don't keep playing in a hidden tab.
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && (timer || (songEl && !songEl.paused))) {
            const id = currentId;
            api.stop();
            api._resume = id;
        } else if (!document.hidden && api._resume) {
            const id = api._resume;
            api._resume = null;
            api.play(id);
        }
    });

    window.GallerySound = api;
})();
