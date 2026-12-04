/* Homepage app: hero stats, item rows, donators — plus the seasonal
   snow/hearts particles and the footer pet. Extracted from index.html. */
		class Catalog extends BaseApp {
			constructor() {
				super();
				this.currentCategory = 'all';
				this.countdownManager = new CountdownManager();
				// Homepage-specific item arrays (pre-filtered from API)
				this.newItems = [];
				this.weeklyItems = [];
				this.weeklystarItems = [];
				this.randomItem = null;
				this.init();
			}

			async init() {

				await this.loadHomepageData();
				await this.loadPreferences();
				this.setupEventListeners();
				this.countdownManager.add('countdown-shop');
				this.countdownManager.add('countdown-rotation');
				//this.countdownManager.start();
				// TODO: wire `.patch-link` to a real changelog destination
				// (e.g. <a href="changelog.html"> or a GitHub commits URL once the repo has a public remote).
				// Until then the link is non-interactive rather than showing a placeholder toast.

				this.loadDonators();
				this.loadBulletin();
				this.loadActivity();
				this.populateGrids();
				this.initializeSearch();
				await this.modal.handleURLParams();
			}

			async loadHomepageData() {
				try {
					const res = await fetch('/api/items/homepage');
					if (!res.ok) throw new Error('Failed to fetch homepage items');
					
					const data = await res.json();
					
					// Store pre-filtered items
					this.newItems = data.newItems || [];
					this.weeklyItems = data.weeklyItems || [];
					this.weeklystarItems = data.weeklystarItems || [];
					this.randomItem = data.randomItem || null;
					
					// Update stats display
					document.getElementById('total-items').textContent = data.stats?.totalItems || 0;
					document.getElementById('new-items').textContent = data.stats?.newItemsCount || 0;
					
					// Also populate allItems for search functionality (combined from all categories)
					this.allItems = [...this.newItems, ...this.weeklyItems, ...this.weeklystarItems];
					
				} catch (error) {
					console.error('Failed to load homepage data:', error);
					Utils.showToast('Error', 'Failed to load items', 'error');
				}
			}

			async loadBulletin() {
				const board = document.getElementById('bulletin-board');
				if (!board) return;
				try {
					const res = await fetch('/api/bulletin');
					if (!res.ok) throw new Error('Failed to fetch bulletin');
					const data = await res.json();
					board.innerHTML = (data.notes || []).map(note => `
						<div class="bulletin-note">
							<div class="pin"></div>
							<div class="note-content">${this.formatBulletinText(note.content)}</div>
						</div>`).join('');
				} catch (error) {
					// Board stays empty and the section hides itself via CSS
					console.error('Failed to load bulletin:', error);
				}
			}

			// Homepage activity strip: one line that rotates through the latest
			// real events from /api/activity. Stays hidden when there are none.
			async loadActivity() {
				const strip = document.getElementById('activity-strip');
				const line = document.getElementById('activity-line');
				if (!strip || !line) return;
				let events = [];
				try {
					const res = await fetch('/api/activity');
					if (!res.ok) throw new Error('Failed to fetch activity');
					events = (await res.json()).events || [];
				} catch (error) {
					console.error('Failed to load activity:', error);
				}
				if (!events.length) return;

				const ago = (at) => {
					const m = Math.max(0, Math.floor((Date.now() - at) / 60000));
					if (m < 1) return 'just now';
					if (m < 60) return `${m}m ago`;
					if (m < 1440) return `${Math.floor(m / 60)}h ago`;
					return `${Math.floor(m / 1440)}d ago`;
				};
				const esc = Utils.escapeHtml;
				const render = (e) => {
					const avatar = e.avatar
						? `<img class="activity-avatar" src="${esc(e.avatar)}" alt="" loading="lazy">`
						: '';
					const who = e.user ? `<b>${esc(e.user)}</b> ` : '';
					const subject = e.subject ? ` <b>${esc(e.subject)}</b>` : '';
					return `${avatar}<span class="activity-text">${who}${esc(e.action)}${subject}</span>` +
						`<span class="activity-time">${ago(e.at)}</span>`;
				};

				let index = 0;
				const show = () => {
					const e = events[index];
					strip.href = e.url;
					line.innerHTML = render(e);
					line.querySelector('.activity-avatar')?.addEventListener('error', (ev) => ev.target.remove());
				};
				show();
				strip.hidden = false;
				if (events.length < 2) return;

				const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
				let paused = false;
				strip.addEventListener('pointerenter', () => { paused = true; });
				strip.addEventListener('pointerleave', () => { paused = false; });
				strip.addEventListener('focus', () => { paused = true; });
				strip.addEventListener('blur', () => { paused = false; });

				setInterval(() => {
					if (paused || document.hidden) return;
					index = (index + 1) % events.length;
					if (reduced) return show();
					line.classList.add('is-leaving');
					setTimeout(() => {
						show();
						line.classList.remove('is-leaving');
						line.classList.add('is-entering');
						// Force a frame so the enter transition runs
						void line.offsetWidth;
						line.classList.remove('is-entering');
					}, 220);
				}, 4500);
			}

			// Escape, then allow **bold** and [text](url) markdown only
			formatBulletinText(text) {
				return Utils.escapeHtml(text)
					.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
						'<a href="$2" target="_blank" rel="noopener">$1</a>')
					.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
			}

			setupEventListeners() {
				document.querySelectorAll('.category-btn').forEach(btn => {
					btn.addEventListener('click', () => {
						document.querySelectorAll('.category-btn').forEach(b => b.classList.remove('active'));
						btn.classList.add('active');
						this.currentCategory = btn.dataset.category;
						this.populateGrids();
					});
				});

				// Add dev shortcut
				document.getElementById('search-bar').addEventListener('keypress', (e) => {
					if (e.key === 'Enter') {
						if (e.target.value.toLowerCase().trim() === 'dev') {
							window.location.href = '/admin';
						}
					}
				});
				
				// Setup refresh button animation (only once)
				const myButton = document.querySelector('.refresh-btn');
				if (myButton) {
					myButton.addEventListener('click', () => {
						myButton.classList.add('active');
						setTimeout(() => myButton.classList.remove('active'), 300);
					});
				}
			}

			populateGrids() {
				// Use pre-filtered items from the API
				this.renderItems('new-items-grid', this.newItems);
				this.renderItems('weekly-shop-grid', this.weeklyItems);
				this.renderItems('weekly-rotation-grid', this.weeklystarItems);
				
				// Render initial random item
				if (this.randomItem) {
					this.renderItems('random-items-grid', [this.randomItem]);
					this.describeRandom();
				}
			}

			renderItems(gridId, items) {
				const grid = document.getElementById(gridId);
				if (!grid) return;

				grid.innerHTML = '';

				items.forEach(item => {
					const div = this.createItemElement(item)
					const priceCodeRarity = item['price/code/rarity'];
					if (item.weeklystar) {
						div.querySelector('.item-price').textContent = priceCodeRarity?.toLowerCase().split('<br>').pop().replace(' stars', '');
						div.querySelector('.item-price').classList.replace('item-price', 'star-price');
						const outlineColors = {
							'60': '#b31aff',
							'30': '#ff2a00',
							'15': '#fae351',
							'5': '#e0e6df'
						};
						Object.entries(outlineColors).forEach(([num, color]) => {
							if (priceCodeRarity.toLowerCase().includes(num)) {
								div.style.outline = `4px solid ${color}`;
								// In the "New Items" section, keep the item's category
								// background instead of clearing it — star-shop items that
								// are also new shouldn't read as transparent tiles there.
								if (gridId !== 'new-items-grid') {
									div.style.background = 'unset';
								}
							}
						});

					} else if (item.weekly) {
						if (priceCodeRarity) {
							const coinValue = priceCodeRarity?.toLowerCase().split('<br>').pop().replace(' coins', '').trim();
							if (coinValue) {
								div.querySelector('.item-price').textContent = coinValue;
								div.querySelector('.item-price').classList.add('coin-price');
								div.querySelector('.item-price').classList.replace('item-price', 'star-price');
							}
						}

					} else if (item.new) {
						if (priceCodeRarity?.toLowerCase().includes('unobtainable')) {
							div.style.order = 1;
						}
					}

					grid.appendChild(div);
				});
			}

			// Name, category and value beside the random tile.
			describeRandom() {
				const item = this.randomItem;
				const name = document.getElementById('random-name');
				const meta = document.getElementById('random-meta');
				if (!item || !name || !meta) return;
				name.textContent = item.name;
				const parts = [];
				if (item.category) parts.push(String(item.category).replace(/s$/, '').replace(/^./, (c) => c.toUpperCase()));
				const priced = Number(item.price) > 0 || (typeof item.price === 'string' && /[1-9]/.test(item.price));
				if (priced) parts.push(`${this.convertPrice(Utils.formatPrice(item.price))} Robux`);
				meta.textContent = parts.join(' · ');
			}

			async refreshRandom() {
				try {
					const res = await fetch('/api/items/random');
					if (!res.ok) throw new Error('Failed to fetch random item');
					
					const data = await res.json();
					if (data.item) {
						this.randomItem = data.item;
						this.renderItems('random-items-grid', [this.randomItem]);
					this.describeRandom();
					}
				} catch (error) {
					console.error('Failed to refresh random item:', error);
				}
			}

			async loadDonators() {
				try {
					const res = await fetch('/api/donations');
					const data = await res.json();

					const donatorsList = document.getElementById('donators-list');
					donatorsList.innerHTML = '';

					// Biggest first.
					const allDonators = data.sort((a, b) => (b.totalSpent || 0) - (a.totalSpent || 0));

					// Create the scrolling track
					const track = document.createElement('div');
					track.className = 'donators-track';

					// One chip per donator: picture, then name over amount.
					// Roblox sometimes has no name or picture for an account
					// (deleted or banned): those still get a chip, with a
					// stand-in name and the default picture, never "null".
					const createDonatorItem = (donator, rank) => {
						const name = donator.displayName || donator.name || 'Roblox User';
						const div = document.createElement('div');
						div.className = 'donator-item';
						if (rank < 3) div.dataset.rank = String(rank + 1);

						const img = document.createElement('img');
						img.className = 'donator-avatar';
						img.alt = '';
						img.loading = 'lazy';
						img.src = donator.avatar || '/imgs/plr.jpg';
						img.onerror = () => { img.onerror = null; img.src = '/imgs/plr.jpg'; };

						const text = document.createElement('div');
						text.className = 'donator-text';
						const nameEl = document.createElement('div');
						nameEl.className = 'donator-name';
						nameEl.textContent = name;
						const amount = document.createElement('div');
						amount.className = 'donator-amount';
						amount.textContent = Utils.formatPrice(donator.totalSpent);
						text.append(nameEl, amount);

						div.append(img, text);
						div.addEventListener('click', () => {
							window.open(`https://www.roblox.com/users/${donator.userId}/profile`, '_blank');
						});
						return div;
					};

					// The top three stand on a podium (2nd, 1st, 3rd); everyone else
					// scrolls past underneath.
					const podium = document.createElement('div');
					podium.className = 'donators-podium';
					[1, 0, 2].forEach((i) => {
						if (!allDonators[i]) return;
						const step = createDonatorItem(allDonators[i], i);
						step.classList.add('podium-step');
						const medal = document.createElement('span');
						medal.className = 'podium-medal';
						medal.setAttribute('aria-hidden', 'true');
						medal.textContent = ['🥇', '🥈', '🥉'][i];
						step.prepend(medal);
						podium.appendChild(step);
					});
					if (podium.children.length) donatorsList.appendChild(podium);

					const rest = allDonators.slice(3);
					// Add the rest twice for seamless infinite scroll
					rest.forEach((donator, i) => track.appendChild(createDonatorItem(donator, i + 3)));
					rest.forEach((donator, i) => track.appendChild(createDonatorItem(donator, i + 3)));

					// The fade at both ends sits on a fixed frame around the track.
					// (It used to be on the moving track itself, so the visible
					// window slid off to one side.)
					if (rest.length) {
						const frame = document.createElement('div');
						frame.className = 'donators-marquee';
						frame.appendChild(track);
						donatorsList.appendChild(frame);
					}

					// The row drifts on its own. With the mouse over it, it glides to
					// a stop in the middle, and runs toward whichever side the mouse
					// is near, faster the closer it gets to that edge. Speed always
					// eases, it never snaps.
					const itemCount = allDonators.length;
					const duration = Math.max(15, itemCount * 2.5); // seconds per loop
					const frame = track.parentElement;
					if (frame && frame.classList.contains('donators-marquee')) {
						track.classList.add('is-driven');
						let pos = 0, speed = 0, aim = null, last = performance.now();
						const loop = () => track.scrollWidth / 2;       // the chips are listed twice
						const drift = () => -loop() / duration;         // px per second, leftward
						frame.addEventListener('pointermove', (e) => {
							if (e.pointerType !== 'mouse') return;
							const box = frame.getBoundingClientRect();
							const side = ((e.clientX - box.left) / box.width) * 2 - 1;   // -1 left … 1 right
							const pull = Math.max(0, Math.abs(side) - 0.2) / 0.8;       // calm zone in the middle
							aim = -Math.sign(side) * pull * pull * Math.abs(drift()) * 7;
						});
						frame.addEventListener('pointerleave', () => { aim = null; });
						const step = (now) => {
							const dt = Math.min(0.05, (now - last) / 1000);
							last = now;
							const half = loop();
							if (half > 0 && !document.hidden) {
								const target = aim === null ? drift() : aim;
								speed += (target - speed) * (1 - Math.exp(-dt * 4));
								pos += speed * dt;
								if (pos <= -half) pos += half;
								if (pos > 0) pos -= half;
								track.style.transform = `translate3d(${pos.toFixed(2)}px, 0, 0)`;
							}
							requestAnimationFrame(step);
						};
						requestAnimationFrame(step);
					}
				} catch (error) {
					console.error('Failed to load donators:', error);
				}
			}
		}

		/* Donate: pick an amount. Each button is that donation's own Roblox
		   page (roblox.com links open in the Roblox app when it is installed). */
		const DONATE_PLACE = '122649225404413';
		const DONATE_UNIVERSE = '7469027374';
		const DONATE_AMOUNTS = [
			[50, 3306385370], [100, 3306385516], [200, 3306385668], [500, 3306391272],
			[2500, 3306391406], [10000, 3306391883], [25000, 3441224488], [50000, 3441225215]
		];
		window.openDonate = () => {
			let box = document.getElementById('donate-dialog');
			if (!box) {
				box = document.createElement('dialog');
				box.id = 'donate-dialog';
				box.className = 'donate-dialog';
				// Installed to the iPhone home screen, links open in a built-in
				// browser that is not signed in to Roblox. There, product pages
				// are handed to Safari and the game link to the Roblox app.
				const standaloneIOS = (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches)
					&& /iPhone|iPad|iPod/.test(navigator.userAgent);
				const product = (id) => `${standaloneIOS ? 'x-safari-https' : 'https'}://www.roblox.com/developer-product/${DONATE_UNIVERSE}/product/${id}`;
				const game = standaloneIOS
					? `roblox://experiences/start?placeId=${DONATE_PLACE}`
					: `https://www.roblox.com/games/start?placeId=${DONATE_PLACE}`;
				box.innerHTML = `
					<form method="dialog"><button class="donate-close" aria-label="Close">✕</button></form>
					<img class="donate-cat" src="/imgs/cats/peak.png" alt="" draggable="false">
					<h3>Support EM Wiki 💛</h3>
					<p>Pick an amount. It opens that donation on Roblox.</p>
					<div class="donate-amounts">
						${DONATE_AMOUNTS.map(([robux, id]) =>
							`<a class="donate-amount" target="_blank" rel="noopener" href="${product(id)}"><i aria-hidden="true"></i>${robux.toLocaleString()}</a>`
						).join('')}
					</div>
					<a class="donate-other" target="_blank" rel="noopener" href="${game}">Or open the game</a>`;
				box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
				document.body.appendChild(box);
			}
			box.showModal();
		};

		document.addEventListener('DOMContentLoaded', () => {
			window.catalog = new Catalog();
		});

		// ==================== SNOW (DECEMBER) ====================
		/* Snow that lives in the page:
		   · three depths of flakes; far ones are small, dim and slow and pass
		     BEHIND the cards, near ones are bigger and fall in front of them
		   · near flakes settle on the top edge of the cards and the board, and
		     build a little drift there that slowly melts
		   · the mouse pushes falling flakes aside, and sweeping it along a
		     drift knocks the snow off
		   · scrolling carries the flakes with the page, near ones the most
		   Each flake is a soft dot drawn once and stamped. */
		class SnowParticleSystem {
			static SURFACES = '.info-card, .bulletin-board, .activity-strip, .hero-stats, .dock';
			static COLUMN = 4;      // width of one drift column, px
			static DEEPEST = 10;    // tallest a drift gets, px

			constructor() {
				if (new Date().getMonth() !== 11) return; // December only

				const lights = document.getElementById('christmaslights');
				if (lights) lights.style.display = 'block';
				this.addHotChocolate();

				this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
				this.canvas = document.createElement('canvas');
				this.canvas.id = 'snow-canvas';
				Object.assign(this.canvas.style, {
					position: 'fixed', top: '0', left: '0', width: '100%', height: '100%',
					pointerEvents: 'none', zIndex: '1'
				});
				document.body.appendChild(this.canvas);
				this.ctx = this.canvas.getContext('2d');

				// One soft white dot, stamped for every flake.
				this.dot = document.createElement('canvas');
				this.dot.width = this.dot.height = 64;
				const d = this.dot.getContext('2d');
				const glow = d.createRadialGradient(32, 32, 0, 32, 32, 32);
				glow.addColorStop(0, 'rgba(255,255,255,1)');
				glow.addColorStop(0.35, 'rgba(255,255,255,.85)');
				glow.addColorStop(0.7, 'rgba(255,255,255,.25)');
				glow.addColorStop(1, 'rgba(255,255,255,0)');
				d.fillStyle = glow;
				d.fillRect(0, 0, 64, 64);

				this.flakes = [];
				this.drifts = new Map();          // element → Float32Array of column heights
				this.surfaces = [];               // [{ el, left, right, top, bottom }] this frame
				this.mouse = { x: -999, y: -999, vx: 0, on: false };
				this.lastScroll = window.scrollY;
				this.lastTime = performance.now();
				this.frame = 0;
				this.resize();
				window.addEventListener('resize', () => this.resize());
				document.addEventListener('visibilitychange', () => { this.lastTime = performance.now(); });
				window.addEventListener('pointermove', (e) => {
					this.mouse.vx = e.clientX - this.mouse.x;
					this.mouse.x = e.clientX;
					this.mouse.y = e.clientY;
					this.mouse.on = e.pointerType === 'mouse';
				}, { passive: true });
				document.addEventListener('pointerleave', () => { this.mouse.on = false; });
				this.animationFrame = requestAnimationFrame((t) => this.animate(t));
			}

			resize() {
				const ratio = Math.min(window.devicePixelRatio || 1, 2);
				this.w = window.innerWidth;
				this.h = window.innerHeight;
				this.canvas.width = Math.round(this.w * ratio);
				this.canvas.height = Math.round(this.h * ratio);
				this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
				// About one flake per 15,000 px² of screen, between 30 and 110.
				const want = Math.max(30, Math.min(110, Math.round(this.w * this.h / 15000)));
				while (this.flakes.length < want) this.flakes.push(this.makeFlake(true));
				this.flakes.length = want;
				this.drifts.clear();              // widths changed: drifts start over
			}

			makeFlake(anywhere) {
				const depth = Math.random();                       // 0 far … 1 near
				return {
					x: Math.random() * this.w,
					y: anywhere ? Math.random() * this.h : -12,
					px: 0, py: 0,                                    // pushed-aside offset speed
					depth,
					size: 1.6 + depth * depth * 5.5,                 // far 1.6px … near 7px
					fall: 14 + depth * 46 + Math.random() * 10,      // px per second
					alpha: 0.28 + depth * 0.6,
					sway: Math.random() * Math.PI * 2,
					swaySpeed: 0.5 + Math.random() * 1.1,
					swayWidth: 6 + depth * 16
				};
			}

			/* Where the cards are right now (they move when the page scrolls). */
			readSurfaces() {
				this.surfaces = [];
				for (const el of document.querySelectorAll(SnowParticleSystem.SURFACES)) {
					const r = el.getBoundingClientRect();
					if (r.width < 80 || r.bottom < -20 || r.top > this.h + 20) continue;
					this.surfaces.push({ el, left: r.left, right: r.right, top: r.top, bottom: r.bottom });
				}
			}

			driftFor(surface) {
				const columns = Math.max(1, Math.floor((surface.right - surface.left) / SnowParticleSystem.COLUMN));
				let heights = this.drifts.get(surface.el);
				if (!heights || heights.length !== columns) {
					heights = new Float32Array(columns);
					this.drifts.set(surface.el, heights);
				}
				return heights;
			}

			/* A flake lands: a small mound, spread over its neighbours. */
			land(surface, x, size) {
				const heights = this.driftFor(surface);
				const at = Math.floor((x - surface.left) / SnowParticleSystem.COLUMN);
				const rim = 4;                                     // keep clear of the rounded corners
				for (let k = -3; k <= 3; k++) {
					const c = at + k;
					if (c < rim || c >= heights.length - rim) continue;
					const add = size * 0.45 * (1 - Math.abs(k) / 4);
					heights[c] = Math.min(SnowParticleSystem.DEEPEST, heights[c] + add);
				}
			}

			animate(now) {
				const dt = Math.min(0.05, (now - this.lastTime) / 1000);
				this.lastTime = now;
				const scrolled = window.scrollY - this.lastScroll;
				this.lastScroll = window.scrollY;
				// A slow breeze that drifts between left and right.
				const breeze = Math.sin(now / 9000) * 14 + Math.sin(now / 2300) * 5;
				// Card positions: every frame while scrolling, else a few times a second.
				if (scrolled || this.frame++ % 20 === 0) this.readSurfaces();

				const { ctx, w, h, mouse, surfaces } = this;
				const COLUMN = SnowParticleSystem.COLUMN;
				ctx.clearRect(0, 0, w, h);

				for (const f of this.flakes) {
					const before = f.y;
					if (!this.calm) {
						f.sway += f.swaySpeed * dt;
						// The mouse shoves nearby flakes aside; the shove fades out.
						if (mouse.on) {
							const dx = f.x - mouse.x, dy = f.y - mouse.y;
							const far = Math.hypot(dx, dy);
							const reach = 70 + f.depth * 50;
							if (far < reach && far > 0.5) {
								const push = (1 - far / reach) * (500 + f.depth * 700) * dt;
								f.px += (dx / far) * push;
								f.py += (dy / far) * push;
							}
						}
						f.px *= Math.exp(-dt * 2.4);
						f.py *= Math.exp(-dt * 2.4);
						f.y += (f.fall + f.py) * dt;
						f.x += (breeze * (0.4 + f.depth) + f.px) * dt;
					}
					// Scrolling carries the flakes along, near ones the most.
					f.y -= scrolled * (0.25 + f.depth * 0.6);

					const x = f.x + Math.sin(f.sway) * f.swayWidth;

					// Near flakes can settle on the top edge of a card.
					let landed = false;
					if (!this.calm && f.depth > 0.5 && !scrolled && f.py > -20) {
						for (const s of surfaces) {
							if (before <= s.top && f.y > s.top && x > s.left + 18 && x < s.right - 18) {
								if (Math.random() < 0.7) { this.land(s, x, f.size); landed = true; }
								break;
							}
						}
					}
					if (landed || f.y > h + 12) { f.y = -12; f.x = Math.random() * w; f.px = f.py = 0; continue; }
					if (f.y < -14) { f.y = h + 10; f.x = Math.random() * w; }
					if (f.x < -12) f.x = w + 10; else if (f.x > w + 12) f.x = -10;

					// Far flakes fall behind the cards: not drawn while inside one.
					if (f.depth < 0.42) {
						let hidden = false;
						for (const s of surfaces) {
							if (x > s.left && x < s.right && f.y > s.top && f.y < s.bottom) { hidden = true; break; }
						}
						if (hidden) continue;
					}
					ctx.globalAlpha = f.alpha;
					ctx.drawImage(this.dot, x - f.size, f.y - f.size, f.size * 2, f.size * 2);
				}

				// The drifts on top of the cards.
				ctx.globalAlpha = 1;
				for (const s of surfaces) {
					const heights = this.drifts.get(s.el);
					if (!heights) continue;
					const usable = heights.length === Math.max(1, Math.floor((s.right - s.left) / COLUMN));
					if (!usable) continue;
					let any = false;
					for (let c = 0; c < heights.length; c++) {
						let v = heights[c];
						if (v <= 0) continue;
						// Sweeping the mouse along a drift knocks the snow off.
						if (mouse.on && Math.abs(mouse.y - s.top) < 18) {
							const cx = s.left + (c + 0.5) * COLUMN;
							const near = Math.abs(cx - mouse.x);
							if (near < 26) v -= v * Math.min(1, dt * (6 + Math.abs(mouse.vx)) * (1 - near / 26));
						}
						v -= dt * 0.012;                               // slow melt
						// Snow slumps toward lower neighbours so mounds round off.
						const left = heights[c - 1] ?? v, right = heights[c + 1] ?? v;
						v += ((left + right) / 2 - v) * Math.min(1, dt * 1.5);
						heights[c] = v > 0.02 ? v : 0;
						if (heights[c]) any = true;
					}
					if (!any) continue;
					ctx.beginPath();
					ctx.moveTo(s.left, s.top + 1.5);
					for (let c = 0; c < heights.length; c++) {
						ctx.lineTo(s.left + (c + 0.5) * COLUMN, s.top + 1.5 - heights[c]);
					}
					ctx.lineTo(s.right, s.top + 1.5);
					ctx.closePath();
					ctx.fillStyle = 'rgba(255,255,255,.95)';
					ctx.shadowColor = 'rgba(180,205,255,.55)';
					ctx.shadowBlur = 5;
					ctx.fill();
					ctx.shadowBlur = 0;
				}
				mouse.vx *= 0.8;
				this.animationFrame = requestAnimationFrame((t) => this.animate(t));
			}

			/* A mug of hot chocolate resting on the Donations card. */
			addHotChocolate() {
				const card = document.querySelector('.donators-card');
				if (!card || card.querySelector('.hot-choc')) return;
				const mug = document.createElement('div');
				mug.className = 'hot-choc';
				mug.setAttribute('aria-hidden', 'true');
				mug.innerHTML = `
					<svg viewBox="0 0 120 140" width="84" height="98">
						<defs>
							<linearGradient id="hcBody" x1="0" x2="1">
								<stop offset="0" stop-color="#7d0f1c"/><stop offset=".12" stop-color="#c41e30"/>
								<stop offset=".3" stop-color="#ef4a55"/><stop offset=".42" stop-color="#d92a3a"/>
								<stop offset=".8" stop-color="#b01a2a"/><stop offset="1" stop-color="#6d0c18"/>
							</linearGradient>
							<linearGradient id="hcBand" x1="0" x2="1">
								<stop offset="0" stop-color="#b9b3b0"/><stop offset=".14" stop-color="#f1eeea"/>
								<stop offset=".32" stop-color="#ffffff"/><stop offset=".8" stop-color="#e3deda"/><stop offset="1" stop-color="#a7a09c"/>
							</linearGradient>
							<linearGradient id="hcRim" x1="0" x2="1">
								<stop offset="0" stop-color="#8f1322"/><stop offset=".3" stop-color="#ff7d86"/>
								<stop offset=".6" stop-color="#e03544"/><stop offset="1" stop-color="#7d0f1c"/>
							</linearGradient>
							<radialGradient id="hcCocoa" cx=".4" cy=".35" r=".8">
								<stop offset="0" stop-color="#8a5a3c"/><stop offset=".55" stop-color="#5b3420"/><stop offset="1" stop-color="#2e170c"/>
							</radialGradient>
							<linearGradient id="hcHandle" x1="0" x2="1">
								<stop offset="0" stop-color="#b01a2a"/><stop offset=".45" stop-color="#f05560"/><stop offset="1" stop-color="#7d0f1c"/>
							</linearGradient>
							<radialGradient id="hcMallow" cx=".35" cy=".3" r=".9">
								<stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#f3ece4"/><stop offset="1" stop-color="#cfc3b6"/>
							</radialGradient>
							<filter id="hcSoft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>
							<filter id="hcShadow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.5"/></filter>
						</defs>
						<ellipse cx="58" cy="128" rx="40" ry="7" fill="#000" opacity=".45" filter="url(#hcShadow)"/>
						<g filter="url(#hcSoft)">
							<path class="steam s1" d="M42 40c-8-9 8-14 0-25"/>
							<path class="steam s2" d="M58 38c-8-10 8-15 0-27"/>
							<path class="steam s3" d="M74 40c-8-9 8-14 0-25"/>
						</g>
						<path d="M90 70h9a15 15 0 0 1 0 30h-11" fill="none" stroke="#6d0c18" stroke-width="12" stroke-linecap="round"/>
						<path d="M90 70h9a15 15 0 0 1 0 30h-11" fill="none" stroke="url(#hcHandle)" stroke-width="9" stroke-linecap="round"/>
						<path d="M93 68.5h6a13 13 0 0 1 9 5" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>
						<path d="M22 56c0 6 0 46 0 50a20 20 0 0 0 20 20h32a20 20 0 0 0 20-20c0-4 0-44 0-50z" fill="url(#hcBody)"/>
						<path d="M22 78h72v15H22z" fill="url(#hcBand)"/>
						<path d="M22 78h72v2.5H22z" fill="#000" opacity=".12"/>
						<path d="M22 90.5h72V93H22z" fill="#000" opacity=".1"/>
						<path d="M30 82l5 3.5-5 3.5M40 82l5 3.5-5 3.5M50 82l5 3.5-5 3.5M60 82l5 3.5-5 3.5M70 82l5 3.5-5 3.5M80 82l5 3.5-5 3.5" fill="none" stroke="#d7263d" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>
						<path d="M33 62c-1 14-1 40 2 52" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="5" stroke-linecap="round" filter="url(#hcSoft)"/>
						<path d="M31.5 64c-.6 9-.6 20 .4 30" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.8" stroke-linecap="round"/>
						<path d="M22 106a20 20 0 0 0 20 20h32a20 20 0 0 0 20-20" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="5" filter="url(#hcSoft)"/>
						<ellipse cx="58" cy="56" rx="36" ry="10.5" fill="url(#hcRim)"/>
						<ellipse cx="58" cy="56.6" rx="31.5" ry="7.6" fill="#4a0a12"/>
						<ellipse cx="58" cy="57.6" rx="30.5" ry="6.6" fill="url(#hcCocoa)"/>
						<path d="M34 57c8-4 20-5 30-3" fill="none" stroke="#c99a78" stroke-opacity=".5" stroke-width="1.6" stroke-linecap="round"/>
						<g>
							<ellipse cx="47" cy="58.5" rx="8.5" ry="2.6" fill="#000" opacity=".3"/>
							<rect x="39" y="48" width="15" height="10.5" rx="4" fill="url(#hcMallow)"/>
							<ellipse cx="46.5" cy="49.6" rx="6" ry="1.8" fill="#fff"/>
							<ellipse cx="67" cy="60" rx="8" ry="2.4" fill="#000" opacity=".3"/>
							<rect x="59" y="50.5" width="14" height="10" rx="4" fill="url(#hcMallow)" transform="rotate(8 66 55)"/>
							<ellipse cx="66.5" cy="52" rx="5.5" ry="1.6" fill="#fff" transform="rotate(8 66 55)"/>
							<rect x="50" y="42.5" width="13" height="9.5" rx="3.8" fill="url(#hcMallow)" transform="rotate(-16 56 47)"/>
							<ellipse cx="56.5" cy="44" rx="5" ry="1.5" fill="#fff" transform="rotate(-16 56 47)"/>
						</g>
						<path d="M26 53.5a36 10.5 0 0 1 30-8" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.4" stroke-linecap="round"/>
					</svg>`;
				card.appendChild(mug);

				// Click the mug to take a sip. Plays /imgs/roblox-drink.mp3 when that file
				// exists (drop the real sound there); until then a slurp is made
				// on the spot from filtered noise.
				mug.setAttribute('role', 'button');
				mug.setAttribute('aria-label', 'Sip the hot chocolate');
				mug.removeAttribute('aria-hidden');
				mug.tabIndex = 0;
				let clip = null, clipMissing = false, audio = null;
				const madeSlurp = () => {
					const Ctx = window.AudioContext || window.webkitAudioContext;
					if (!Ctx) return;
					audio ??= new Ctx();
					audio.resume?.();
					const t = audio.currentTime, len = 0.62;
					const buf = audio.createBuffer(1, Math.ceil(audio.sampleRate * len), audio.sampleRate);
					const data = buf.getChannelData(0);
					for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
					const noise = audio.createBufferSource();
					noise.buffer = buf;
					const band = audio.createBiquadFilter();
					band.type = 'bandpass';
					band.Q.value = 5;
					band.frequency.setValueAtTime(420, t);
					band.frequency.exponentialRampToValueAtTime(2600, t + len * 0.85);
					// The wet, bubbly flutter of a slurp.
					const flutter = audio.createOscillator();
					flutter.frequency.setValueAtTime(34, t);
					flutter.frequency.linearRampToValueAtTime(58, t + len);
					const depth = audio.createGain();
					depth.gain.value = 0.45;
					const out = audio.createGain();
					out.gain.setValueAtTime(0.0001, t);
					out.gain.exponentialRampToValueAtTime(0.55, t + 0.06);
					out.gain.setValueAtTime(0.55, t + len * 0.7);
					out.gain.exponentialRampToValueAtTime(0.0001, t + len);
					flutter.connect(depth).connect(out.gain);
					noise.connect(band).connect(out).connect(audio.destination);
					noise.start(t); flutter.start(t);
					noise.stop(t + len); flutter.stop(t + len);
				};
				const sip = () => {
					mug.classList.remove('sipping');
					void mug.offsetWidth;                 // restart the tilt
					mug.classList.add('sipping');
					if (clipMissing) return madeSlurp();
					clip ??= Object.assign(new Audio('/imgs/roblox-drink.mp3'), { preload: 'auto' });
					clip.currentTime = 0;
					clip.play().catch(() => { clipMissing = true; madeSlurp(); });
				};
				mug.addEventListener('click', sip);
				mug.addEventListener('keydown', (e) => {
					if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sip(); }
				});
			}

			stop() {
				if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
				this.canvas?.remove();
			}
		}

		// Initialize snow particles if it's December
		const snowSystem = new SnowParticleSystem();

		// ==================== HEART PARTICLES (VALENTINES) ====================
		class HeartParticleSystem {
			constructor() {
				const now = new Date();
				const month = now.getMonth(); // 0-11, where 1 is February
				if (month !== 1) return;

				this.canvas = document.createElement('canvas');
				this.canvas.id = 'hearts-canvas';
				this.canvas.style.position = 'fixed';
				this.canvas.style.top = '0';
				this.canvas.style.left = '0';
				this.canvas.style.width = '100%';
				this.canvas.style.height = '100%';
				this.canvas.style.pointerEvents = 'none';
				this.canvas.style.zIndex = '1';
				this.canvas.style.opacity = '0.5';
				document.body.appendChild(this.canvas);

				this.ctx = this.canvas.getContext('2d');
				this.particles = [];
				this.maxParticles = 20;
				this.animationFrame = null;

				this.resize();
				window.addEventListener('resize', () => this.resize());
				this.init();
			}

			resize() {
				this.canvas.width = window.innerWidth;
				this.canvas.height = window.innerHeight;
			}

			createParticle() {
				const hues = ['#ff4d6d', '#ff758f', '#ff8fab', '#c9184a', '#e05780', '#ff006e'];
				return {
					x: Math.random() * this.canvas.width,
					y: Math.random() * -200 - 50,
					vx: (Math.random() - 0.5) * 0.4,
					vy: Math.random() * 0.4 + 0.2,
					size: Math.random() * 10 + 8,
					opacity: Math.random() * 0.4 + 0.2,
					color: hues[Math.floor(Math.random() * hues.length)],
					swing: Math.random() * Math.PI * 2,
					swingSpeed: Math.random() * 0.015 + 0.008,
					rotation: (Math.random() - 0.5) * 0.6,
					rotSpeed: (Math.random() - 0.5) * 0.01
				};
			}

			drawHeart(x, y, size, rotation, color, opacity) {
				this.ctx.save();
				this.ctx.globalAlpha = opacity;
				this.ctx.translate(x, y);
				this.ctx.rotate(rotation);

				const w = size;
				const h = size;
				const topCurveHeight = h * 0.3;

				this.ctx.beginPath();
				this.ctx.moveTo(0, topCurveHeight);
				// Left bump
				this.ctx.bezierCurveTo(0, 0, -w / 2, 0, -w / 2, topCurveHeight);
				// Left side down to tip
				this.ctx.bezierCurveTo(-w / 2, (h + topCurveHeight) / 2, 0, (h + topCurveHeight) / 2, 0, h);
				// Right side up from tip
				this.ctx.bezierCurveTo(0, (h + topCurveHeight) / 2, w / 2, (h + topCurveHeight) / 2, w / 2, topCurveHeight);
				// Right bump
				this.ctx.bezierCurveTo(w / 2, 0, 0, 0, 0, topCurveHeight);
				this.ctx.closePath();

				this.ctx.fillStyle = color;
				this.ctx.shadowColor = color;
				this.ctx.shadowBlur = size * 0.6;
				this.ctx.fill();
				this.ctx.restore();
			}

			init() {
				for (let i = 0; i < this.maxParticles; i++) {
					this.particles.push(this.createParticle());
				}

				setInterval(() => {
					if (this.particles.length < this.maxParticles) {
						this.particles.push(this.createParticle());
					}
				}, 5000);

				this.animate();
			}

			animate() {
				this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

				for (let i = this.particles.length - 1; i >= 0; i--) {
					const p = this.particles[i];

					p.swing += p.swingSpeed;
					p.x += Math.sin(p.swing) * 0.4 + p.vx;
					p.y += p.vy;
					p.rotation += p.rotSpeed;

					if (p.y > this.canvas.height + 20) {
						p.x = Math.random() * this.canvas.width;
						p.y = -20;
						p.vx = (Math.random() - 0.5) * 0.4;
					}

					if (p.x < -10) p.x = this.canvas.width + 10;
					if (p.x > this.canvas.width + 10) p.x = -10;

					this.drawHeart(p.x, p.y, p.size, p.rotation, p.color, p.opacity);
				}

				this.animationFrame = requestAnimationFrame(() => this.animate());
			}

			stop() {
				if (this.animationFrame) {
					cancelAnimationFrame(this.animationFrame);
				}
				if (this.canvas && this.canvas.parentNode) {
					this.canvas.parentNode.removeChild(this.canvas);
				}
			}
		}

		const heartSystem = new HeartParticleSystem();

		// ==================== PET SYSTEM ====================
		const pet = document.getElementById('petContainer');
		const pet2 = document.getElementById('pet');
		const xniteLink = document.getElementById('xnite-link');
		const footer = document.querySelector('footer');
		if (pet && pet2 && xniteLink && footer) {

		let petState = {
			x: 50,
			direction: 1,
			speed: 1.5,
			isWalking: true,
			isIdle: false,
			isPlaying: false,
			destination: null
		};

		function movePet() {
			if (petState.isIdle || petState.isPlaying) return;

			const footerRect = footer.getBoundingClientRect();
			const maxX = footerRect.width - 32;

			// Check if pet has a destination (xnite link)
			if (petState.destination !== null) {
				const xniteRect = xniteLink.getBoundingClientRect();
				// Calculate position relative to footer
				const targetX = xniteRect.left - footerRect.left + (xniteRect.width / 2) - 16;
				const currentLeft = parseInt(pet.style.left) || 50;
				const currentBottom = parseInt(pet.style.bottom) || 20;
				const targetBottom = footerRect.height - (xniteRect.top - footerRect.top) + 10;
				const distanceX = targetX - currentLeft;
				const distanceY = targetBottom - currentBottom;

				if (Math.abs(distanceX) < 15 && Math.abs(distanceY) < 15) {
					// Reached xnite - position exactly above it
					petState.x = targetX;
					pet.style.left = petState.x + 'px';
					pet.style.bottom = targetBottom + 'px';
					petState.destination = null;
					petState.isWalking = false;
					petState.isPlaying = true;
					pet.classList.remove('walking');
					pet.classList.add('idle');
					playWithXnite();
					setTimeout(() => {
						petState.isPlaying = false;
						petState.isWalking = true;
						pet.classList.remove('idle');
						pet.classList.add('walking');
						randomDirection();
					}, 3000);
				} else {
					// Move towards xnite
					petState.direction = distanceX > 0 ? 1 : -1;
					petState.x += petState.speed * petState.direction * 2;
					if (Math.abs(distanceY) > 5) {
						const newBottom = currentBottom + (distanceY > 0 ? 1 : -1) * petState.speed * 1.5;
						pet.style.bottom = Math.max(20, Math.min(footerRect.height - 20, newBottom)) + 'px';
					}
				}
			} else {
				// Random walking within footer bounds
				petState.x += petState.speed * petState.direction;

				// Bounce off edges of footer
				if (petState.x <= 0 || petState.x >= maxX) {
					petState.direction *= -1;
				}

				// Random direction change
				if (Math.random() < 0.008) {
					randomDirection();
				}

				// Random idle
				if (Math.random() < 0.005) {
					idle();
				}
			}

			// Update pet position (keep within footer bounds)
			petState.x = Math.max(0, Math.min(maxX, petState.x));
			pet.style.left = petState.x + 'px';

			// Flip sprite based on direction
			if (petState.direction > 0) {
				pet2.classList.add('flipped');
			} else {
				pet2.classList.remove('flipped');
			}
		}

		function randomDirection() {
			petState.direction = Math.random() > 0.5 ? 1 : -1;
		}

		function idle() {
			petState.isWalking = false;
			petState.isIdle = true;
			pet.classList.remove('walking');
			pet.classList.add('idle');

			setTimeout(() => {
				petState.isIdle = false;
				petState.isWalking = true;
				pet.classList.remove('idle');
				pet.classList.add('walking');
			}, 2000 + Math.random() * 2000);
		}

		function playWithXnite() {
			// Pet plays with xnite
		}

		// Click interaction on pet
		pet.addEventListener('click', () => {
			const heart = document.createElement('div');
			heart.className = 'heart';
			heart.textContent = '❤️';
			pet.appendChild(heart);

			setTimeout(() => {
				heart.remove();
			}, 1000);
		});

		// Xnite link click - pet goes to footer
		xniteLink.addEventListener('click', () => {
			if (!petState.isPlaying) {
				petState.destination = true; // Set destination flag
			}
		});

		// Main game loop
		setInterval(movePet, 50);
		} // end pet system guard

		// Sometimes go to footer randomly
		setInterval(() => {
			if (Math.random() < 0.2 && !petState.isPlaying && petState.destination === null) {
				petState.destination = true; // Set destination flag
			}
		}, 8000);
