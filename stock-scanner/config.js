/*
 * Potato Scan settings.
 * Edit on GitHub: open this file, click the pencil icon, fill in the values, Commit changes.
 * Phones pick up the change the next time Potato Scan is opened.
 *
 * This repo is public, so anyone can read this file. That's fine for the values below:
 * the Supabase publishable (anon) key can only call the potato_scan function, and the
 * access code is checked inside it. Never put the service_role / secret key here.
 */
window.POTATO_CONFIG = {
  // Supabase → Project Settings → API (or Connect): Project URL, e.g. 'https://abcd1234.supabase.co'
  SUPABASE_URL: '',

  // Supabase → Project Settings → API Keys: the publishable key (sb_publishable_…) or the anon public key
  SUPABASE_KEY: '',

  // Must match the access code you set in supabase/setup.sql
  ACCESS_CODE: '',

  // FDA Lisence Key - better US grocery names. Blank = shared demo key
  USDA_API_KEY: '',

  // App name, logo, color, theme, beep and features are set on the admin page:
  // open the scanner link and add /admin at the end. These are used until the admin page is saved once.
  READ_EAN8: false,
  BEEP: true,
  ACCENT_COLOR: '#ff8f8a',
  LOGO_URL: ''
};
