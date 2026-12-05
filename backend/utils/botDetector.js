/**
 * Detects automated crawlers, bots, headless browsers, and speculative prefetches
 * so they do not pollute B2C funnel metrics (SiteVisits, DemandSearches, TrackingLogs).
 */

const BOT_USER_AGENT_REGEX = new RegExp(
    [
        // Search, AI, SEO, and social link-preview crawlers
        'googlebot',
        'google-inspectiontool',
        'googleother',
        'adsbot-google',
        'mediapartners-google',
        'apis-google',
        'storebot-google',
        'bingbot',
        'bingpreview',
        'msnbot',
        'slurp',
        'duckduckbot',
        'baiduspider',
        'yandex(?:bot|images|media)?',
        'applebot',
        'facebookexternalhit',
        'facebot',
        'meta-externalagent',
        'twitterbot',
        'linkedinbot',
        'pinterest(?:bot)?',
        'whatsapp',
        'telegrambot',
        'discordbot',
        'slackbot',
        'semrushbot',
        'ahrefsbot',
        'mj12bot',
        'dotbot',
        'petalbot',
        'bytespider',
        'gptbot',
        'oai-searchbot',
        'chatgpt-user',
        'claudebot',
        'claude-web',
        'anthropic-ai',
        'perplexitybot',
        'ccbot',
        'ia_archiver',
        'screaming frog',
        // Headless browsers, perf auditors, and uptime monitors
        'headlesschrome',
        'phantomjs',
        'puppeteer',
        'playwright',
        'selenium',
        'lighthouse',
        'chrome-lighthouse',
        'pagespeed',
        'gtmetrix',
        'pingdom',
        'uptimerobot',
        'statuscake',
        'render-health',
        // Generic CLI/HTTP libraries and crawler tokens (bounded to avoid matching brands like Cubot)
        'curl\\/',
        'wget\\/',
        'python-requests',
        'python-urllib',
        'httpx',
        'aiohttp',
        'scrapy',
        'go-http-client',
        'node-fetch',
        'undici',
        '(?:^|[\\s/;(\\-_])(?:bot|crawler|spider)(?:$|[\\s/;):\\-_])'
    ].join('|'),
    'i'
);

function isBotUserAgent(userAgent) {
    if (!userAgent || typeof userAgent !== 'string') return false;
    return BOT_USER_AGENT_REGEX.test(userAgent);
}

function isPrefetchRequest(req) {
    if (!req || !req.headers) return false;
    const purpose = String(req.headers['purpose'] || '').toLowerCase();
    const secPurpose = String(req.headers['sec-purpose'] || '').toLowerCase();
    const xMoz = String(req.headers['x-moz'] || '').toLowerCase();
    return (
        purpose.includes('prefetch') ||
        purpose.includes('preview') ||
        secPurpose.includes('prefetch') ||
        secPurpose.includes('prerender') ||
        xMoz === 'prefetch'
    );
}

function isBotRequest(req) {
    if (!req || !req.headers) return false;
    if (isPrefetchRequest(req)) return true;
    return isBotUserAgent(req.headers['user-agent']);
}

module.exports = {
    isBotUserAgent,
    isPrefetchRequest,
    isBotRequest
};
