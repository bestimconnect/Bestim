import { router } from 'expo-router';

// The website hosts the pages the stores require (the same text the app shows) and the page a shared link opens.
export const SITE = 'https://bestim-eg.com';
export const SUPPORT_EMAIL = 'info@bestim-eg.com'; // same as the website's contact (bestim-landing/src/lib/site.ts)

/** Opens the page inside the app (text from the dashboard's Pages editor, cached for offline). */
export const openPage = (page: 'privacy' | 'terms' | 'refund' | 'delete-account' | 'support' | 'about') => router.push({ pathname: '/page/[slug]', params: { slug: page } });
