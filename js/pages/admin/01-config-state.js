/* Admin panel, part 1 of 16: Config, dev mode and shared app state.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */
/* Admin panel app. Extracted verbatim from admin.html's inline <script>
   (classic script on purpose: inline onclick handlers rely on its top-level
   declarations being global). */

        function print(msg) {
            console.log(`[Admin Panel] ${msg}`);
        }
        const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
        // ============================
        // Configuration & Constants
        // ============================
        const CONFIG = {
            WS_URLS: {
                ADMIN_TRACKER: 'wss://admin-tracker.xnite7.workers.dev',
                NOTES_BOARD: 'wss://notes-board.xnite7.workers.dev'
            },
            API_URLS: {
                LATEST_VERSION: '/api/latest-version',
                ITEMS_API: '/api/items',
                HISTORY: '/api/history'
            },
            UI: {
                SNAP_MARGIN: 12,
                WIDTH_THRESHOLD: 1300,
                RECENT_ADMIN_DURATION: 5000,
                ITEM_MIN_WIDTH: 132,
                GRID_GAP: 12
            },
            ICONS: {
                download: 'data:image/svg+xml,%3C%3Fxml%20version%3D%221.0%22%20encoding%3D%22utf-8%22%3F%3E%3Csvg%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M12%202a1%201%200%200%201%201%201v10.586l2.293-2.293a1%201%200%200%201%201.414%201.414l-4%204a1%201%200%200%201-1.414%200l-4-4a1%201%200%201%201%201.414-1.414L11%2013.586V3a1%201%200%200%201%201-1zM5%2017a1%201%200%200%201%201%201v2h12v-2a1%201%200%201%201%202%200v2a2%202%200%200%201-2%202H6a2%202%200%200%201-2-2v-2a1%201%200%200%201%201-1z%22%2F%3E%3C%2Fsvg%3E',
                logout: 'data:image/svg+xml,%3C%3Fxml%20version%3D%221.0%22%20encoding%3D%22utf-8%22%3F%3E%3Csvg%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M2%206a2%202%200%200%201%202-2h9a2%202%200%200%201%202%202v2a1%201%200%201%201-2%200V6H4v12h9v-2a1%201%200%201%201%202%200v2a2%202%200%200%201-2%202H4a2%202%200%200%201-2-2V6zm15.293%202.293a1%201%200%200%201%201.414%200l3%203a1%201%200%200%201%200%201.414l-3%203a1%201%200%200%201-1.414-1.414L18.586%2013H9a1%201%200%201%201%200-2h9.586l-1.293-1.293a1%201%200%200%201%200-1.414z%22%2F%3E%3C%2Fsvg%3E',
                send: 'data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M12%202a1%201%200%200%201%20.894.553l9%2018a1%201%200%200%201-1.11%201.423L12%2020.024l-8.783%201.952a1%201%200%200%201-1.111-1.423l9-18A1%201%200%200%201%2012%202zm1%2016.198l6.166%201.37L13%207.236v10.962zM11%207.236L4.834%2019.568%2011%2018.198V7.236z%22%2F%3E%3C%2Fsvg%3E',
                edit: 'data:image/svg+xml,%3C%3Fxml%20version%3D%221.0%22%20encoding%3D%22utf-8%22%3F%3E%3Csvg%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M16.293%203.293a1%201%200%200%201%201.414%200l3%203a1%201%200%200%201%200%201.414l-9%209A1%201%200%200%201%2011%2017H8a1%201%200%200%201-1-1v-3a1%201%200%200%201%20.293-.707l9-9zM9%2013.414V15h1.586l8-8L17%205.414l-8%208zM3%207a2%202%200%200%201%202-2h5a1%201%200%201%201%200%202H5v12h12v-5a1%201%200%201%201%202%200v5a2%202%200%200%201-2%202H5a2%202%200%200%201-2-2V7z%22%20%2F%3E%3C%2Fsvg%3E',
                delete: 'data:image/svg+xml,%3C%3Fxml%20version%3D%221.0%22%20encoding%3D%22utf-8%22%3F%3E%3Csvg%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M7%204a2%202%200%200%201%202-2h6a2%202%200%200%201%202%202v2h4a1%201%200%201%201%200%202h-1.069l-.867%2012.142A2%202%200%200%201%2017.069%2022H6.93a2%202%200%200%201-1.995-1.858L4.07%208H3a1%201%200%200%201%200-2h4V4zm2%202h6V4H9v2zM6.074%208l.857%2012H17.07l.857-12H6.074zM10%2010a1%201%200%200%201%201%201v6a1%201%200%201%201-2%200v-6a1%201%200%200%201%201-1zm4%200a1%201%200%200%201%201%201v6a1%201%200%201%201-2%200v-6a1%201%200%200%201%201-1z%22%20%2F%3E%3C%2Fsvg%3E',
                check: 'data:image/svg+xml,%3C%3Fxml%20version%3D%221.0%22%20encoding%3D%22utf-8%22%3F%3E%3Csvg%20viewBox%3D%220%20-8%2072%2072%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M61.07%2C12.9%2C57%2C8.84a2.93%2C2.93%2C0%2C0%2C0-4.21%2C0L28.91%2C32.73%2C19.2%2C23A3%2C3%2C0%2C0%2C0%2C15%2C23l-4.06%2C4.07a2.93%2C2.93%2C0%2C0%2C0%2C0%2C4.21L26.81%2C47.16a2.84%2C2.84%2C0%2C0%2C0%2C2.1.89A2.87%2C2.87%2C0%2C0%2C0%2C31%2C47.16l30.05-30a2.93%2C2.93%2C0%2C0%2C0%2C0-4.21Z%22%2F%3E%3C%2Fsvg%3E',
                gamenight: 'data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20class%3D%22icon%20flat-color%22%3E%3Cpath%20id%3D%22primary%22%20d%3D%22M22%2C9.81a1%2C1%2C0%2C0%2C0-.83-.69l-5.7-.78L12.88%2C3.53a1%2C1%2C0%2C0%2C0-1.76%2C0L8.57%2C8.34l-5.7.78a1%2C1%2C0%2C0%2C0-.82.69%2C1%2C1%2C0%2C0%2C0%2C.28%2C1l4.09%2C3.73-1%2C5.24A1%2C1%2C0%2C0%2C0%2C6.88%2C20.9L12%2C18.38l5.12%2C2.52a1%2C1%2C0%2C0%2C0%2C.44.1%2C1%2C1%2C0%2C0%2C0%2C1-1.18l-1-5.24%2C4.09-3.73A1%2C1%2C0%2C0%2C0%2C22%2C9.81Z%22%3E%3C%2Fpath%3E%3C%2Fsvg%3E',
                prices: 'data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M20%2C2H14a1%2C1%2C0%2C0%2C0-.71.29L3%2C12.55a2%2C2%2C0%2C0%2C0%2C0%2C2.83L8.62%2C21a2%2C2%2C0%2C0%2C0%2C1.41.59h0A2%2C2%2C0%2C0%2C0%2C11.45%2C21L21.71%2C10.7A1%2C1%2C0%2C0%2C0%2C22%2C10V4A2%2C2%2C0%2C0%2C0%2C20%2C2Z%22%3E%3C%2Fpath%3E%3C%2Fsvg%3E',
                newest: 'data:image/svg+xml,%3Csvg%20viewBox%3D%2215%2015%2046%2046%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22m44.483%2015.815-6.458%2017.179h-.223l-6.125-17.18-9.91%205.764%2011.692%2014.076v.221L16.087%2032.33v11.194L33.57%2040.42l.111.221-11.915%2013.855%209.577%205.652L37.69%2043.08h.223l6.459%2017.068%209.8-5.653-12.027-13.743v-.221l17.926%202.992V32.329l-17.815%203.547v-.222l11.915-14.187z%22%2F%3E%3C%2Fsvg%3E',
                upload: 'data:image/svg+xml,%3C%3Fxml%20version%3D%221.0%22%20encoding%3D%22utf-8%22%3F%3E%3Csvg%20viewBox%3D%220%200%2024%2024%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M12%2022a1%201%200%200%201-1-1V10.414L8.707%2012.707a1%201%200%200%201-1.414-1.414l4-4a1%201%200%200%201%201.414%200l4%204a1%201%200%201%201-1.414%201.414L13%2010.414V21a1%201%200%200%201-1%201zM5%207a1%201%200%200%201-1-1V4a2%202%200%200%201%202-2h12a2%202%200%200%201%202%202v2a1%201%200%201%201-2%200V4H6v2a1%201%200%200%201-1%201z%22%2F%3E%3C%2Fsvg%3E'
            }
        };

        // ============================
        // Development Mode Configuration
        // ============================

        const DEV_MODE = {
            enabled: window.location.href.startsWith('file:///C:/Users/ADMIN/Desktop/EpicCatalogue/emwiki/'),
            adminName: 'dev_admin'
        };

        // ============================
        // State Management
        // ============================
        class AppState {
            constructor() {
                this.jsData = {};
                this.allItems = [];
                this.filteredItems = [];
                this.currentPage = 1;
                this.resizeTimer = 0;
                this.itemsPerPage = 0;
                this.currentEditingItem = null;
                this.adminName = '';
                this.currentVersion = 0;
                this.notes = [];
                this.recentAdmins = new Map();

                this.originalItems = new Map(); // Store original states
                this.changedItems = new Set(); // Track which items have changes

                this.filters = {
                    search: '',
                    category: 'all',
                    gamenightOnly: false,
                    sort: 'default',
                    showPrices: false,
                    newestOnly: false,
                    searchDescriptions: false
                };
                this.ws = {
                    admin: null,
                    notes: null
                };
            }
        }

        const state = new AppState();
