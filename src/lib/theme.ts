export const THEME_STORAGE_KEY = "tms-theme";

/**
 * Runs before first paint (inlined in the root layout <head>) so the saved or
 * system theme applies without a flash. Plain string: no React imports here.
 */
export const themeInitScript = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;
