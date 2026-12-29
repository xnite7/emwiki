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
						div.querySelector('.item-price').textContent = (priceCodeRarity || '').toLowerCase().split('<br>').map(l => l.trim()).filter(l => l && l !== '^' && l !== '-').pop()?.replace(' stars', '') || '';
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

		// Snow (December) and hearts (Valentine's) run on every page: js/core/seasonal.js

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
