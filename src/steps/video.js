'use strict';

const path = require('path');
const { mcpStep } = require('./helpers');
const { readJson, writeJson, ensureDir } = require('../util');

const TOOLS = [
  { formula: 'ffmpeg', bin: 'ffmpeg', why: 'frames and audio' },
  { formula: 'whisper-cpp', bin: 'whisper-cli', why: 'local speech to text' },
  { formula: 'yt-dlp', bin: 'yt-dlp', why: 'YouTube and other links' },
];

const missingTools = (ctx) => TOOLS.filter((t) => !ctx.have(t.bin));

const videoDeps = {
  id: 'video-deps',
  title: 'Video tools: ffmpeg, whisper.cpp, yt-dlp',
  profiles: ['video'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: ['homebrew'],
  needs: ['No account.'],
  sizeMB: 350,
  detect: (ctx) => missingTools(ctx).length === 0,
  async install(ctx) {
    const failed = [];
    for (const t of missingTools(ctx)) if (!ctx.brew(t.formula)) failed.push(t.formula);
    return { ok: failed.length === 0, note: failed.length ? `failed: ${failed.join(', ')}` : '' };
  },
  async verify(ctx) {
    const miss = ctx.dryRun ? [] : missingTools(ctx);
    return { ok: miss.length === 0, detail: miss.length ? `missing: ${miss.map((m) => m.bin).join(', ')}` : 'all three present', fix: `brew install ${miss.map((m) => m.formula).join(' ') || 'ffmpeg whisper-cpp yt-dlp'}` };
  },
};

const configPath = (ctx) => path.join(ctx.home, '.claude-video-vision', 'config.json');

// Written only when no config exists. The MCP's own video_setup tool downloads
// the speech model the first time you use it.
const videoConfig = {
  id: 'video-config',
  title: 'Video settings (speech model and backend)',
  profiles: ['video'],
  os: ['macos', 'linux'],
  phase: 'auto',
  requires: [],
  needs: ['No account for the local backend.'],
  sizeMB: 0,
  detect: (ctx) => ctx.exists(configPath(ctx)),
  async install(ctx) {
    const a = ctx.answers || {};
    const cfg = { backend: a.videoBackend || 'local', whisper_engine: 'cpp', whisper_model: a.whisperModel || 'auto', default_fps: 'auto' };
    if (!ctx.dryRun) {
      ensureDir(path.dirname(configPath(ctx)));
      writeJson(configPath(ctx), cfg);
    }
    return { ok: true, note: `backend ${cfg.backend}, model ${cfg.whisper_model}` };
  },
  async verify(ctx) {
    const ok = ctx.dryRun || Boolean(readJson(configPath(ctx), null));
    return { ok, detail: ok ? 'config present' : 'config missing', fix: 'npx @antonior/claude-code-setup --only=video-config' };
  },
};

const mcpVideo = mcpStep({
  id: 'mcp-video',
  name: 'claude-video-vision',
  title: 'claude-video-vision MCP (Claude can watch and transcribe video)',
  profiles: ['video'],
  phase: 'auto',
  requires: ['claude-cli', 'video-deps'],
  accounts: ['gemini'],
  needs: ['No account for the local backend. A Gemini key only if you chose cloud audio.'],
  async build(ctx) {
    const env = {};
    if ((ctx.answers || {}).videoBackend === 'gemini-api' && !ctx.flags.yes && !ctx.dryRun) {
      const key = await ctx.ui.secret('Gemini API key (https://ai.google.dev/gemini-api/docs/api-key)');
      if (key) env.GEMINI_API_KEY = key;
    }
    return { type: 'stdio', command: 'npx', args: ['-y', 'claude-video-vision@1.4.0'], env };
  },
});

module.exports = [videoDeps, videoConfig, mcpVideo];
