'use strict';

// Every login or key the wizard can ask for, with the honest cost. Shown under
// each question and in the shopping list. Sources are listed in the README.
//   cost: 'paid' | 'free' | 'free tier'
const ACCOUNTS = {
  claude: {
    name: 'Claude Code access',
    cost: 'paid',
    costNote: 'Claude Code needs a Claude plan (Pro, Max or Ultra) or Console API credits. It is not on the free Claude plan.',
    url: 'https://support.claude.com/en/articles/11145838-using-claude-code-with-your-claude-subscription',
    how: 'Browser sign in. The wizard runs `claude auth login` for you.',
  },
  github: {
    name: 'GitHub account',
    cost: 'free',
    costNote: 'A free account is enough.',
    url: 'https://github.com/signup',
    how: 'Browser device code. The wizard runs `gh auth login --web` for you.',
  },
  apple: {
    name: 'Apple ID',
    cost: 'free',
    costNote: 'Xcode and the iOS Simulator are free. The paid Apple Developer Program is only needed to publish to the App Store.',
    url: 'https://appleid.apple.com',
    how: 'Sign in to the App Store to install Xcode.',
  },
  context7: {
    name: 'Context7 API key (optional)',
    cost: 'free tier',
    costNote: 'Works without a key at default limits. A free key raises the limits. The monthly quota changes, so check the plans page.',
    url: 'https://context7.com/dashboard',
    how: 'Create a free account, copy the key (starts with ctx7sk), paste it when asked.',
  },
  alpaca: {
    name: 'Alpaca paper trading keys',
    cost: 'free',
    costNote: 'A paper only account is free, needs only an email address, and starts with simulated money. Paper accounts get IEX market data only.',
    url: 'https://app.alpaca.markets/signup',
    how: 'Sign up, switch to the Paper Trading account, generate keys in the API section. The secret is shown once, so copy it straight away.',
  },
  gemini: {
    name: 'Gemini API key (optional)',
    cost: 'free tier',
    costNote: 'Only for cloud audio transcription. The free tier has per project rate limits. The default local backend needs no key.',
    url: 'https://ai.google.dev/gemini-api/docs/api-key',
    how: 'Create a key in Google AI Studio and paste it when asked.',
  },
};

function accountLine(id) {
  const a = ACCOUNTS[id];
  const cost = a.cost === 'paid' ? 'PAID' : a.cost === 'free tier' ? 'free tier' : 'free';
  return `${a.name} [${cost}]: ${a.url}`;
}

module.exports = { ACCOUNTS, accountLine };
