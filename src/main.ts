import { getLang, t } from './i18n';

// The loading line and the failure line in the player's language, set before the large part of the game downloads.
// index.html keeps the English for a browser that never gets this far.
document.documentElement.lang = getLang();
const line = document.querySelector('#boot p');
if (line) line.textContent = t('boot.loading');
(window as Window & { whFailed?: string }).whFailed = t('boot.failed');

const { startGame } = await import('./game');
startGame(document.getElementById('app')!, document.getElementById('ui')!);
