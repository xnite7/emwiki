/* Small round role icons (the ones beside your name in the profile menu),
   shared with classic page scripts as window.RoleIcons. Same art as auth.js. */
export const ROLE_ICONS = {
    admin: { name: 'Admin', icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/></svg>' },
    moderator: { name: 'Moderator', icon: '<svg viewBox="1 1 22 22" fill="currentColor"><path d="M21.21 6.417H22V4.083h-7.48l-2.486 9.167h-.068L9.503 4.083H2v2.334h.768a.9.9 0 0 1 .732.694v9.83a.84.84 0 0 1-.732.642H2v2.334h6v-2.334H6.5V7.25h.088l3.457 12.667h2.712L16.26 7.25h.073v10.333h-1.5v2.334H22v-2.334h-.791a.84.84 0 0 1-.709-.641v-9.83a.9.9 0 0 1 .71-.695"/></svg>' },
    donator: { name: 'Donator', icon: '<svg viewBox="1 3 22 18" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 10L6 4H18L22 10M2 10L12 20M2 10H22M12 20L22 10M12 20L16 10L12 4L8 10L12 20Z" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
    vip: { name: 'VIP', icon: '<svg viewBox="0 0 36 36" fill="currentColor"><path d="M34 16.78a2.22 2.22 0 0 0-1.29-4l-9-.34a.23.23 0 0 1-.2-.15l-3.11-8.4a2.22 2.22 0 0 0-4.17 0l-3.1 8.43a.23.23 0 0 1-.2.15l-9 .34a2.22 2.22 0 0 0-1.29 4l7.06 5.55a.23.23 0 0 1 .08.24l-2.43 8.61a2.22 2.22 0 0 0 3.38 2.45l7.46-5a.22.22 0 0 1 .25 0l7.46 5a2.2 2.2 0 0 0 2.55 0 2.2 2.2 0 0 0 .83-2.4l-2.45-8.64a.22.22 0 0 1 .08-.24Z"/><path fill="none" d="M0 0h36v36H0z"/></svg>' },
};

const ORDER = ['admin', 'moderator', 'mod', 'vip', 'donator'];

/** The member's best role as a small round icon, or '' for plain users. */
export function roleIconHTML(role) {
    let roles = role;
    if (typeof roles === 'string') { try { roles = JSON.parse(roles); } catch { roles = [roles]; } }
    if (!Array.isArray(roles)) roles = roles ? [roles] : [];
    const best = ORDER.find(r => roles.includes(r));
    if (!best) return '';
    const key = best === 'mod' ? 'moderator' : best;
    const r = ROLE_ICONS[key];
    return `<span class="role-icon ${key} role-icon--sm" title="${r.name}" role="img" aria-label="${r.name}">${r.icon}</span>`;
}

window.RoleIcons = { ROLE_ICONS, html: roleIconHTML };
