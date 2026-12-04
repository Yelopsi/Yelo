const assert = require('assert');
const path = require('path');
const Module = require('module');
const { Op } = require('sequelize');

console.log('🧪 INICIANDO SUÍTE DE TESTES: MAPEAMENTO DE TEMAS DO QUESTIONÁRIO');
console.log('==================================================================');

let passed = 0;
let failed = 0;

async function test(name, fn) {
    try {
        await fn();
        console.log(`  ✅ PASS: ${name}`);
        passed++;
    } catch (err) {
        console.log(`  ❌ FAIL: ${name} -> ${err.message}`);
        failed++;
    }
}

function loadMatchServiceWithMock() {
    const servicePath = path.resolve(__dirname, '../../backend/services/matchService.js');
    delete require.cache[servicePath];

    const mockDb = {
        Psychologist: {},
        Sequelize: { Op },
        sequelize: {
            QueryTypes: { SELECT: 'SELECT', INSERT: 'INSERT', UPDATE: 'UPDATE' },
            query: async () => []
        }
    };

    const originalLoad = Module._load;
    Module._load = function (reqPath, parent, isMain) {
        if (reqPath === '../models') return mockDb;
        if (reqPath === './seoService') return { async generateMatchCopy() { return {}; } };
        return originalLoad.call(this, reqPath, parent, isMain);
    };

    try {
        return require(servicePath);
    } finally {
        Module._load = originalLoad;
    }
}

(async () => {
    const ms = loadMatchServiceWithMock();
    const basePsy = {
        id: 3654,
        nome: 'Psi Teste',
        is_exempt: true,
        fotoUrl: 'https://example.com/foto.jpg',
        bio: 'Psicanalista clínica com atendimento online.',
        valor_sessao_numero: 90,
        modalidade: ['Online'],
        abordagens_tecnicas: ['Psicanálise'],
        praticas_inclusivas: [],
        praticas_vivencias: []
    };

    await test('01. Opções compostas do questionário dão match com tags individuais do perfil', async () => {
        const cases = [
            ['Ansiedade, Estresse ou Tristeza', ['Ansiedade'], 'Especialista em Ansiedade'],
            ['Ansiedade, Estresse ou Tristeza', ['Depressão'], 'Especialista em Depressão'],
            ['Ansiedade, Estresse ou Tristeza', ['Estresse'], 'Especialista em Estresse'],
            ['Ansiedade, Estresse ou Tristeza', ['Tristeza'], 'Especialista em Tristeza'],
            ['Amor, Relacionamentos e Sexualidade', ['Relacionamentos'], 'Especialista em Relacionamentos'],
            ['Amor, Relacionamentos e Sexualidade', ['Sexualidade'], 'Especialista em Sexualidade'],
            ['Autoconhecimento e Autoestima', ['Autoestima'], 'Especialista em Autoestima'],
            ['Autoconhecimento e Autoestima', ['Autoconhecimento'], 'Especialista em Autoconhecimento'],
            ['Carreira e Trabalho', ['Carreira'], 'Especialista em Carreira'],
            ['Carreira e Trabalho', ['Trabalho'], 'Especialista em Trabalho'],
            ['Luto ou Traumas', ['Luto'], 'Especialista em Luto'],
            ['Luto ou Traumas', ['Traumas'], 'Especialista em Traumas']
        ];

        const range = ms.parsePriceRange('R$ 51 - R$ 90');
        for (const [quizTheme, psiThemes, expectedTag] of cases) {
            const res = ms.calculateSimilarity(
                { ...basePsy, temas_atuacao: psiThemes },
                { temas: [quizTheme], modalidade_atendimento: 'Online' },
                range,
                80
            );
            assert.ok(
                res.explainability.positives.includes(expectedTag),
                `Esperado "${expectedTag}" para busca "${quizTheme}" com perfil ${JSON.stringify(psiThemes)}`
            );
        }
    });

    await test('02. Mapeamento tolera variações de acentuação/maiúsculas e formatos legados', async () => {
        const range = ms.parsePriceRange('R$ 51 - R$ 90');
        const resLower = ms.calculateSimilarity(
            { ...basePsy, temas_atuacao: ['Depressão'] },
            { temas: ['ansiedade, estresse ou tristeza'], modalidade_atendimento: 'Online' },
            range,
            80
        );
        assert.ok(resLower.explainability.positives.includes('Especialista em Depressão'));

        const resLegacy = ms.calculateSimilarity(
            { ...basePsy, temas_atuacao: ['Tristeza'] },
            { temas: ['Depressão ou Tristeza'], modalidade_atendimento: 'Online' },
            range,
            80
        );
        assert.ok(resLegacy.explainability.positives.includes('Especialista em Tristeza'));
    });

    await test('03. Opção "Outro" não gera falso match e perfil com múltiplos acertos no mesmo bloco recebe bônus limitado', async () => {
        const range = ms.parsePriceRange('R$ 91 - R$ 150');
        const resOutro = ms.calculateSimilarity(
            { ...basePsy, temas_atuacao: ['Ansiedade', 'Depressão'] },
            { temas: ['Outro'], modalidade_atendimento: 'Online' },
            range,
            80
        );
        assert.ok(!resOutro.explainability.positives.some(p => p.startsWith('Especialista em')));

        const psiOneHit = { ...basePsy, valor_sessao_numero: 150, temas_atuacao: ['Ansiedade', 'Relacionamentos', 'Autoestima', 'Luto'] };
        const psiTwoHits = { ...basePsy, valor_sessao_numero: 150, temas_atuacao: ['Ansiedade', 'Depressão', 'Autoestima', 'Luto'] };
        const prefs = { temas: ['Ansiedade, Estresse ou Tristeza'], modalidade_atendimento: 'Online' };

        const r1 = ms.calculateSimilarity(psiOneHit, prefs, range, 80);
        const r2 = ms.calculateSimilarity(psiTwoHits, prefs, range, 80);
        assert.ok(r2.rawMatchScore > r1.rawMatchScore, 'Dois acertos no grupo devem pontuar acima de um acerto');
        assert.ok(r2.rawMatchScore >= 50, `Perfil compatível deve atingir corte >= 50 (obtido ${r2.rawMatchScore})`);
        assert.ok(r2.explainability.positives.includes('Especialista em Ansiedade'));
    });

    console.log('\n==================================================================');
    console.log(`Resultado: ${passed} PASS | ${failed} FAIL`);
    process.exit(failed > 0 ? 1 : 0);
})();
