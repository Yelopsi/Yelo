const axios = require('axios');

class MetaAdsService {
    constructor() {
        this.graphApiUrl = 'https://graph.facebook.com/v19.0';
        this.cache = new Map();
        this.cacheTTL = 30 * 60 * 1000; // 30 minutos
    }

    // Lê sempre em tempo real do ambiente (Render em produção, .env apenas se não estiver definido no ambiente)
    get accessToken() { return process.env.META_ACCESS_TOKEN || 'MOCK_META_TOKEN'; }
    get adAccountId() { return process.env.META_AD_ACCOUNT_ID || 'MOCK_ACCOUNT_ID'; }

    _getCache(key) {
        const item = this.cache.get(key);
        if (item && item.expiry > Date.now()) return item.value;
        return null;
    }

    _setCache(key, value) {
        this.cache.set(key, { value, expiry: Date.now() + this.cacheTTL });
    }

    /**
     * Retorna os gastos gerais da conta por período.
     */
    async getAccountSpend(dateStart, dateEnd) {
        try {
            if (this.accessToken === 'MOCK_META_TOKEN') {
                return this.mockAccountSpend();
            }

            const cacheKey = `accountSpend_${dateStart}_${dateEnd}`;
            const cached = this._getCache(cacheKey);
            if (cached) return cached;

            const response = await axios.get(`${this.graphApiUrl}/act_${this.adAccountId}/insights`, {
                params: {
                    access_token: this.accessToken,
                    time_range: JSON.stringify({ since: dateStart, until: dateEnd }),
                    fields: 'spend,impressions,clicks,cpc,cpm,ctr,reach,frequency'
                }
            });

            if (response.data && response.data.data && response.data.data.length > 0) {
                const data = response.data.data[0];
                const result = {
                    spend: parseFloat(data.spend) || 0,
                    impressions: parseInt(data.impressions, 10) || 0,
                    clicks: parseInt(data.clicks, 10) || 0,
                    cpc: parseFloat(data.cpc) || 0,
                    cpm: parseFloat(data.cpm) || 0,
                    ctr: parseFloat(data.ctr) || 0,
                    reach: parseInt(data.reach, 10) || 0,
                    frequency: parseFloat(data.frequency) || 0
                };
                this._setCache(cacheKey, result);
                return result;
            }
            const emptySpend = { spend: 0, impressions: 0, clicks: 0, cpc: 0, cpm: 0, ctr: 0, reach: 0, frequency: 0 };
            this._setCache(cacheKey, emptySpend);
            return emptySpend;
        } catch (error) {
            const errorMsg = error.response?.data?.error?.message || error.message;
            console.error('[MetaAdsService] Erro ao buscar gastos:', errorMsg);
            return { spend: 0, impressions: 0, clicks: 0, cpc: 0, cpm: 0, ctr: 0, reach: 0, frequency: 0, error: errorMsg };
        }
    }

    /**
     * Retorna gastos segmentados por campanha.
     */
    async getCampaignInsights(dateStart, dateEnd, options = {}) {
        try {
            if (this.accessToken === 'MOCK_META_TOKEN') {
                return this.mockCampaignInsights();
            }

            if (options?.forceRefresh) {
                this.cache.clear();
            }
            const cacheKey = `campaignInsights_${dateStart}_${dateEnd}`;
            const cached = this._getCache(cacheKey);
            if (cached) return cached;

            const [insightsRes, inventoryRes] = await Promise.all([
                axios.get(`${this.graphApiUrl}/act_${this.adAccountId}/insights`, {
                    params: {
                        access_token: this.accessToken,
                        level: 'campaign',
                        time_range: JSON.stringify({ since: dateStart, until: dateEnd }),
                        fields: 'campaign_name,campaign_id,spend,impressions,clicks,cpc,cpm,ctr,reach,frequency,actions'
                    }
                }),
                axios.get(`${this.graphApiUrl}/act_${this.adAccountId}/campaigns`, {
                    params: {
                        access_token: this.accessToken,
                        fields: 'id,name,status,effective_status,daily_budget',
                        effective_status: JSON.stringify(['ACTIVE', 'PAUSED', 'IN_PROCESS', 'WITH_ISSUES'])
                    }
                }).catch(() => ({ data: { data: [] } }))
            ]);

            const inventoryById = new Map();
            for (const c of (inventoryRes.data?.data || [])) {
                inventoryById.set(String(c.id), c);
            }

            const campaignMap = new Map();
            for (const c of (insightsRes.data?.data || [])) {
                let conversions = 0;
                if (c.actions) {
                    const conversionActions = c.actions.filter(a =>
                        a.action_type === 'lead' ||
                        a.action_type === 'complete_registration' ||
                        a.action_type === 'contact' ||
                        a.action_type === 'purchase'
                    );
                    conversions = conversionActions.reduce((sum, a) => sum + parseInt(a.value || 0, 10), 0);
                }
                const metaInfo = inventoryById.get(String(c.campaign_id)) || {};
                campaignMap.set(String(c.campaign_id), {
                    ...c,
                    status: metaInfo.effective_status || metaInfo.status || null,
                    daily_budget: metaInfo.daily_budget ? parseInt(metaInfo.daily_budget, 10) / 100 : 0,
                    spend: parseFloat(c.spend) || 0,
                    impressions: parseInt(c.impressions, 10) || 0,
                    clicks: parseInt(c.clicks, 10) || 0,
                    cpc: parseFloat(c.cpc) || 0,
                    cpm: parseFloat(c.cpm) || 0,
                    ctr: parseFloat(c.ctr) || 0,
                    reach: parseInt(c.reach, 10) || 0,
                    frequency: parseFloat(c.frequency) || 0,
                    conversions
                });
            }

            for (const c of (inventoryRes.data?.data || [])) {
                const cid = String(c.id);
                if (!campaignMap.has(cid)) {
                    campaignMap.set(cid, {
                        campaign_id: cid,
                        campaign_name: c.name || '',
                        status: c.effective_status || c.status || null,
                        daily_budget: c.daily_budget ? parseInt(c.daily_budget, 10) / 100 : 0,
                        spend: 0,
                        impressions: 0,
                        clicks: 0,
                        cpc: 0,
                        cpm: 0,
                        ctr: 0,
                        reach: 0,
                        frequency: 0,
                        conversions: 0
                    });
                }
            }

            const result = Array.from(campaignMap.values()).sort((a, b) => (b.spend || 0) - (a.spend || 0));
            this._setCache(cacheKey, result);
            return result;
        } catch (error) {
            const errorMsg = error.response?.data?.error?.message || error.message;
            console.error('[MetaAdsService] Erro ao buscar campanhas:', errorMsg);
            return [{ id: 'ERRO', campaign_name: `[ERRO META] ${errorMsg.substring(0, 100)}`, spend: 0 }];
        }
    }

    async getAdInsights(dateStart, dateEnd, options = {}) {
        try {
            if (this.accessToken === 'MOCK_META_TOKEN') {
                return [];
            }
            if (options?.forceRefresh) {
                this.cache.clear();
            }
            const cacheKey = `adInsights_${dateStart}_${dateEnd}`;
            const cached = this._getCache(cacheKey);
            if (cached) return cached;

            const [insightsRes, adsRes] = await Promise.all([
                axios.get(`${this.graphApiUrl}/act_${this.adAccountId}/insights`, {
                    params: {
                        access_token: this.accessToken,
                        level: 'ad',
                        time_range: JSON.stringify({ since: dateStart, until: dateEnd }),
                        fields: 'campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,clicks,actions'
                    }
                }).catch(() => ({ data: { data: [] } })),
                axios.get(`${this.graphApiUrl}/act_${this.adAccountId}/ads`, {
                    params: {
                        access_token: this.accessToken,
                        fields: 'id,name,campaign_id,adset_id,effective_status',
                        effective_status: JSON.stringify(['ACTIVE', 'PAUSED', 'PENDING_REVIEW', 'IN_PROCESS'])
                    }
                }).catch(() => ({ data: { data: [] } }))
            ]);

            const adInfoMap = new Map();
            for (const ad of (adsRes.data?.data || [])) {
                adInfoMap.set(String(ad.id), ad);
            }

            const adMap = new Map();
            for (const row of (insightsRes.data?.data || [])) {
                let conversions = 0;
                if (row.actions) {
                    const convActions = row.actions.filter(a =>
                        a.action_type === 'lead' ||
                        a.action_type === 'complete_registration' ||
                        a.action_type === 'contact' ||
                        a.action_type === 'purchase'
                    );
                    conversions = convActions.reduce((sum, a) => sum + parseInt(a.value || 0, 10), 0);
                }
                const info = adInfoMap.get(String(row.ad_id)) || {};
                adMap.set(String(row.ad_id), {
                    id: String(row.ad_id || ''),
                    campaign_id: String(row.campaign_id || ''),
                    campaign_name: row.campaign_name || '',
                    ad_group_id: String(row.adset_id || ''),
                    ad_group_name: row.adset_name || '',
                    ad_name: row.ad_name || info.name || '',
                    status: info.effective_status || null,
                    spend: parseFloat(row.spend) || 0,
                    impressions: parseInt(row.impressions, 10) || 0,
                    clicks: parseInt(row.clicks, 10) || 0,
                    conversions
                });
            }

            for (const ad of (adsRes.data?.data || [])) {
                const adId = String(ad.id);
                if (!adMap.has(adId)) {
                    adMap.set(adId, {
                        id: adId,
                        campaign_id: String(ad.campaign_id || ''),
                        campaign_name: '',
                        ad_group_id: String(ad.adset_id || ''),
                        ad_group_name: '',
                        ad_name: ad.name || '',
                        status: ad.effective_status || null,
                        spend: 0,
                        impressions: 0,
                        clicks: 0,
                        conversions: 0
                    });
                }
            }

            const result = Array.from(adMap.values()).sort((a, b) => (b.spend || 0) - (a.spend || 0));
            this._setCache(cacheKey, result);
            return result;
        } catch (error) {
            console.error('[MetaAdsService] Falha ao buscar anúncios (level=ad):', error.message);
            return [];
        }
    }

    async getCampaignBudgets(options = {}) {
        try {
            if (this.accessToken === 'MOCK_META_TOKEN') {
                return [{ campaign_id: '120251213168140531', daily_budget: 35.00 }];
            }

            if (options?.forceRefresh) {
                this.cache.delete('campaignBudgets');
            }
            const cacheKey = `campaignBudgets`;
            const cached = this._getCache(cacheKey);
            if (cached) return cached;

            const [campRes, adsetRes] = await Promise.all([
                axios.get(`${this.graphApiUrl}/act_${this.adAccountId}/campaigns`, {
                    params: { access_token: this.accessToken, fields: 'id,name,daily_budget,status,effective_status' }
                }),
                axios.get(`${this.graphApiUrl}/act_${this.adAccountId}/adsets`, {
                    params: { access_token: this.accessToken, fields: 'campaign_id,daily_budget,status', effective_status: "['ACTIVE']" }
                })
            ]);

            const campaigns = campRes.data?.data || [];
            const adsets = adsetRes.data?.data || [];

            const result = campaigns.map(c => {
                let daily_budget = 0;
                if (c.daily_budget) {
                    daily_budget = parseInt(c.daily_budget) / 100;
                } else {
                    const cAdsets = adsets.filter(a => a.campaign_id === c.id && a.daily_budget);
                    daily_budget = cAdsets.reduce((sum, a) => sum + (parseInt(a.daily_budget) / 100), 0);
                }
                return {
                    campaign_id: c.id,
                    campaign_name: c.name || '',
                    status: c.effective_status || c.status || null,
                    daily_budget
                };
            });
            this._setCache(cacheKey, result);
            return result;
        } catch (error) {
            console.error('[MetaAdsService] Erro ao buscar budgets:', error.message);
            return [];
        }
    }

    /**
     * Atualiza o orçamento diário da campanha ou conjuntos de anúncio Meta Ads.
     * @param {number} newBudgetReais - Novo orçamento diário em Reais (ex: 29.00 ou 35.00)
     */
    async updateCampaignDailyBudget(newBudgetReais) {
        try {
            if (!this.accessToken || this.accessToken === 'MOCK_META_TOKEN') {
                return { success: false, reason: 'MOCK_TOKEN', message: 'Token Meta Ads mock ou não configurado.' };
            }

            const budgetCents = Math.round(newBudgetReais * 100);
            const campaignId = process.env.META_CAMPAIGN_ID || '120251213168140531';

            // 1. Tentar atualizar a campanha diretamente (caso utilize CBO)
            try {
                const response = await axios.post(`${this.graphApiUrl}/${campaignId}`, {
                    daily_budget: budgetCents
                }, {
                    params: { access_token: this.accessToken }
                });

                if (response.data && response.data.success) {
                    this.cache.delete('campaignBudgets');
                    console.log(`[MetaAdsService] Orçamento da campanha ${campaignId} atualizado para R$ ${newBudgetReais}/dia.`);
                    return { success: true, target: 'campaign', budgetReais: newBudgetReais };
                }
            } catch (campErr) {
                console.log(`[MetaAdsService] Atualização CBO no nível de campanha não aplicável ou falhou: ${campErr.message}. Tentando adsets...`);
            }

            // 2. Tentar atualizar no nível dos conjuntos de anúncio (AdSets) ativos
            const adsetsRes = await axios.get(`${this.graphApiUrl}/act_${this.adAccountId}/adsets`, {
                params: {
                    access_token: this.accessToken,
                    fields: 'id,campaign_id,status,daily_budget',
                    effective_status: "['ACTIVE']"
                }
            });

            const activeAdsets = (adsetsRes.data?.data || []).filter(a => a.campaign_id === campaignId || !campaignId);
            if (activeAdsets.length > 0) {
                const budgetPerAdset = Math.round(budgetCents / activeAdsets.length);
                for (const adset of activeAdsets) {
                    await axios.post(`${this.graphApiUrl}/${adset.id}`, {
                        daily_budget: budgetPerAdset
                    }, {
                        params: { access_token: this.accessToken }
                    });
                }
                this.cache.delete('campaignBudgets');
                console.log(`[MetaAdsService] Orçamento de ${activeAdsets.length} adsets atualizado para R$ ${newBudgetReais}/dia.`);
                return { success: true, target: 'adsets', budgetReais: newBudgetReais };
            }

            return { success: false, reason: 'NO_ACTIVE_ADSETS', message: 'Nenhum conjunto de anúncios ativo encontrado.' };
        } catch (error) {
            const errorMsg = error.response?.data?.error?.message || error.message;
            console.error('[MetaAdsService] Falha ao atualizar orçamento Meta Ads:', errorMsg);
            return { success: false, error: errorMsg };
        }
    }

    async getCampaignStatus(campaignId = null) {
        const targetId = campaignId || process.env.META_CAMPAIGN_ID || '120251213168140531';
        if (!this.accessToken || this.accessToken === 'MOCK_META_TOKEN') {
            return { success: false, reason: 'MOCK_TOKEN', campaignId: targetId };
        }
        try {
            const response = await axios.get(`${this.graphApiUrl}/${targetId}`, {
                params: {
                    access_token: this.accessToken,
                    fields: 'id,name,status,effective_status,daily_budget'
                }
            });
            return {
                success: true,
                campaignId: response.data?.id || targetId,
                name: response.data?.name || '',
                status: response.data?.status || null,
                effectiveStatus: response.data?.effective_status || null,
                dailyBudgetReais: response.data?.daily_budget ? parseInt(response.data.daily_budget, 10) / 100 : null
            };
        } catch (error) {
            return {
                success: false,
                campaignId: targetId,
                error: error.response?.data?.error?.message || error.message
            };
        }
    }

    async pauseCampaign(campaignId = null, options = {}) {
        const targetId = campaignId || process.env.META_CAMPAIGN_ID || '120251213168140531';
        if (options.dryRun) {
            return { success: true, dryRun: true, campaignId: targetId, targetStatus: 'PAUSED' };
        }
        if (!this.accessToken || this.accessToken === 'MOCK_META_TOKEN') {
            return { success: false, reason: 'MOCK_TOKEN', campaignId: targetId, message: 'Token Meta Ads não configurado.' };
        }
        try {
            const response = await axios.post(`${this.graphApiUrl}/${targetId}`, {
                status: 'PAUSED'
            }, {
                params: { access_token: this.accessToken }
            });
            this.cache.delete('campaignBudgets');
            return {
                success: Boolean(response.data?.success),
                campaignId: targetId,
                status: 'PAUSED'
            };
        } catch (error) {
            const errorMsg = error.response?.data?.error?.message || error.message;
            console.error('[MetaAdsService] Falha ao pausar campanha Meta Ads:', errorMsg);
            return { success: false, campaignId: targetId, error: errorMsg };
        }
    }

    mockAccountSpend() {
        return {
            spend: 1450.50,
            impressions: 250000,
            clicks: 4500,
            cpc: 0.32
        };
    }

    mockCampaignInsights() {
        return [
            { campaign_name: '[B2B] Captacao Psicologos - Nacional', campaign_id: '123456789', spend: 800.00, impressions: 120000, clicks: 2100 },
            { campaign_name: '[B2C] Terapia Ansiedade - SP', campaign_id: '987654321', spend: 650.50, impressions: 130000, clicks: 2400 }
        ];
    }
}

module.exports = new MetaAdsService();
