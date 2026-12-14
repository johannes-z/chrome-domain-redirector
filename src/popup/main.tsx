import { render } from 'preact';
import { loadSettings } from '../redirects';
import { App } from './App';
import './popup.css';

const root = document.querySelector('#app');
if (!root) throw new Error('Missing #app element in popup.html');

// Settings load before the first render so the switch never shows a stale state.
render(<App initialSettings={await loadSettings()} />, root);
