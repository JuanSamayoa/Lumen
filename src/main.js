import { mount } from 'svelte';
import App from './App.svelte';
import './styles/global.css';
import { ensureI18nReady } from './lib/stores/i18n.svelte.js';

// Wait for the i18n dictionaries so the first paint is already translated.
await ensureI18nReady();

mount(App, { target: document.getElementById('app') });
