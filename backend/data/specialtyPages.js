/**
 * Configuração das Landing Pages de Especialidades e Abordagens (Onda 1 - Match-First).
 * Cada entrada alimenta views/especialidade.ejs, rotas, sitemap.xml e links internos.
 */

const SPECIALTY_PAGES = [
    {
        slug: 'psicologo-ansiedade',
        navLabel: 'Psicólogo para Ansiedade',
        seoTitle: 'Psicólogo Online para Ansiedade (Match CRP) | Yelo',
        metaDescription: 'Encontre psicólogo online para ansiedade com CRP ativo pelo Match Inteligente da Yelo. 3 especialistas compatíveis em 1 minuto, sem lista infinita.',
        schemaServiceName: 'Psicólogo Online para Ansiedade via Match Inteligente',
        pillLabel: 'Match Inteligente em Ansiedade • Psicólogos CRP',
        h1: 'Psicólogo online para ansiedade escolhido para o seu momento',
        heroSub: 'Em vez de escolher no escuro entre dezenas de perfis, responda ao nosso match em 1 minuto e receba 3 psicólogos experientes em ansiedade, com CRP ativo e faixa de valor compatível.',
        quizStepTitle: 'Como a ansiedade mais aparece para você hoje?',
        quizOptions: [
            { label: 'Mente acelerada e preocupação constante', focus: 'mente-acelerada' },
            { label: 'Crises de angústia, aperto no peito ou pânico', focus: 'crises' },
            { label: 'Insônia ou cansaço por pensar demais', focus: 'insonia' },
            { label: 'Medo social, timidez ou cobrança excessiva', focus: 'social' }
        ],
        quizBaseQuery: 'tema=ansiedade',
        defaultFocus: 'mente-acelerada',
        whyHeading: 'Por que usar o Match Inteligente em vez de um catálogo comum',
        whySubheading: 'Quando você já está ansioso, escolher sozinho entre centenas de perfis costuma gerar ainda mais sobrecarga.',
        whySteps: [
            {
                title: 'Filtrado pela sua dor e bolso',
                desc: 'O algoritmo cruza seus sintomas de ansiedade, preferência de horário, atendimento online ou presencial e faixa de valor antes de sugerir alguém.'
            },
            {
                title: 'Apenas 3 finalistas compatíveis',
                desc: 'Nada de rolagem infinita. Você recebe 3 psicólogos alinhados ao seu momento, com justificativa clara, CRP visível e avaliações reais.'
            },
            {
                title: 'Vínculo direto, sem comissão',
                desc: 'Você chama o profissional direto no WhatsApp, combina horários e sessões sem intermediário e pode refazer o match se não houver sintonia.'
            }
        ],
        sampleHeading: 'Quem atende pelo nosso Match em Ansiedade',
        sampleSubheading: 'Amostra de 3 especialistas verificados no CRP que fazem parte da rede. Responda ao match para descobrir quais profissionais combinam com o seu caso e orçamento.',
        sampleCtaLabel: 'Descobrir meus 3 psicólogos compatíveis →',
        signalsHeading: 'Quando a terapia online faz diferença na ansiedade',
        signalsSubheading: 'A ansiedade costuma dar sinais no corpo e no sono antes mesmo de virar crise.',
        signals: [
            {
                title: 'Mente acelerada e preocupação sem fim',
                desc: 'Sensação constante de que algo ruim vai acontecer, dificuldade para desligar antes de dormir e pensamentos repetitivos sobre o futuro.'
            },
            {
                title: 'Sintomas físicos no dia a dia',
                desc: 'Aperto no peito, falta de ar, maxilar travado, taquicardia à noite ou cansaço extremo mesmo sem esforço físico pesado.'
            },
            {
                title: 'Senso de urgência e paralisia',
                desc: 'Sentir que tudo precisa ser resolvido para ontem, alternando entre hiperatividade ansiosa e bloqueio na hora de agir.'
            },
            {
                title: 'Crises e medo de perder o controle',
                desc: 'Episódios intensos de angústia ou pânico que levam a evitar lugares, compromissos ou conversas difíceis.'
            }
        ],
        eeatHeading: 'Conteúdos e respostas dos nossos psicólogos sobre Ansiedade',
        faqHeading: 'Dúvidas frequentes sobre o Match e terapia para ansiedade',
        faqs: [
            {
                q: 'Por que passar pelo Match em vez de escolher em uma lista aberta?',
                a: 'Quem enfrenta ansiedade costuma ficar sobrecarregado escolhendo entre dezenas de perfis e abordagens técnicas desconhecidas. O Match filtra automaticamente faixa de valor, horários, experiência no tema e perfil para entregar apenas 3 finalistas realmente compatíveis.'
            },
            {
                q: 'A terapia online funciona para crises de ansiedade e pânico?',
                a: 'Sim. O atendimento psicológico online é regulamentado pelo Conselho Federal de Psicologia (CFP) e permite trabalhar tanto estratégias de regulação no momento das crises quanto as causas emocionais por trás delas.'
            },
            {
                q: 'Não sei se preciso de TCC ou Psicanálise. O Match escolhe por mim?',
                a: 'Sim. Se você já tem preferência, pode marcar no questionário; se escolher indiferente, nossa equipe considera sua queixa principal para recomendar os profissionais mais adequados ao seu perfil.'
            },
            {
                q: 'A Yelo cobra taxa ou comissão em cima das sessões?',
                a: 'Não. O questionário e a recomendação são 100% gratuitos para pacientes. Você visualiza o valor definido por cada psicólogo no resultado do match e combina pagamento e horários diretamente no WhatsApp.'
            }
        ],
        ctaHeading: 'Receba seus 3 matches para ansiedade em 1 minuto',
        ctaSubheading: 'Sem lista interminável, sem taxas escondidas e com registro ativo verificado no CRP.',
        filterType: 'tema',
        filterValues: ['Ansiedade'],
        contentKeywords: ['ansiedad', 'pânico', 'panico', 'insônia', 'insonia', 'dormir', 'preocupa', 'crise', 'fobia', 'tricotilomania', 'urgente']
    },
    {
        slug: 'terapia-de-casal',
        navLabel: 'Terapia de Casal e Relacionamentos',
        seoTitle: 'Terapia de Casal e Relacionamentos Online | Yelo',
        metaDescription: 'Encontre psicólogo para terapia de casal e relacionamentos com CRP verificado pelo Match Yelo. Receba 3 finalistas compatíveis em 1 minuto.',
        schemaServiceName: 'Terapia de Casal e Relacionamentos Online via Match Inteligente',
        pillLabel: 'Match em Relacionamentos e Casal • Psicólogos CRP',
        h1: 'Terapia de casal e relacionamentos escolhida para sua história',
        heroSub: 'Desgaste na comunicação, ciúmes ou decisões difíceis não precisam virar escolha no escuro. Responda em 1 minuto e receba 3 psicólogos experientes em vínculos e casal.',
        quizStepTitle: 'O que mais pesa nos seus relacionamentos hoje?',
        quizOptions: [
            { label: 'Discussões frequentes e dificuldade de diálogo', focus: 'comunicacao' },
            { label: 'Ciúmes, insegurança ou quebra de confiança', focus: 'confianca' },
            { label: 'Distanciamento afetivo, rotina ou crise no casal', focus: 'distanciamento' },
            { label: 'Padrões que se repetem ou término difícil', focus: 'padroes' }
        ],
        quizBaseQuery: 'tema=relacionamentos',
        defaultFocus: 'comunicacao',
        whyHeading: 'Por que escolher terapia afetiva pelo Match Inteligente',
        whySubheading: 'Encontrar um profissional que saiba mediar conflitos ou trabalhar padrões afetivos exige mais do que olhar foto e preço.',
        whySteps: [
            {
                title: 'Alinhado ao momento da relação',
                desc: 'O Match considera se você busca terapia individual sobre relações ou acompanhamento de casal, além de faixa de investimento e formato.'
            },
            {
                title: 'Apenas 3 finalistas compatíveis',
                desc: 'Evite perder semanas comparando perfis genéricos. Receba 3 psicólogos experientes em relacionamentos, com CRP ativo e avaliações reais.'
            },
            {
                title: 'Combinado direto com o psicólogo',
                desc: 'Você fala diretamente pelo WhatsApp para alinhar agenda conjunta ou individual, valores e frequência, sem comissão para a plataforma.'
            }
        ],
        sampleHeading: 'Quem atende Relacionamentos e Casal na Yelo',
        sampleSubheading: 'Amostra de 3 especialistas verificados no CRP que atuam com vínculos e vida afetiva. Faça o match para ver os mais compatíveis com seu momento.',
        sampleCtaLabel: 'Encontrar meus 3 psicólogos compatíveis →',
        signalsHeading: 'Sinais de que vale buscar terapia para o relacionamento',
        signalsSubheading: 'Você não precisa esperar uma ruptura para cuidar de como se comunica e se vincula.',
        signals: [
            {
                title: 'Conversas que sempre viram briga ou silêncio',
                desc: 'Quando os mesmos assuntos voltam sem solução e cada lado sente que não está sendo ouvido ou compreendido.'
            },
            {
                title: 'Quebra de confiança e ciúme desgastante',
                desc: 'Desconfiança constante, controle ou feridas antigas que impedem o casal de seguir em frente com tranquilidade.'
            },
            {
                title: 'Distanciamento e rotina no piloto automático',
                desc: 'Sensação de virarem apenas colegas de casa, com perda de intimidade emocional, planos comuns ou desejo.'
            },
            {
                title: 'Dependência emocional e repetição de padrões',
                desc: 'Medo intenso de abandono, dificuldade de impor limites ou sensação de sempre repetir as mesmas dinâmicas dolorosas.'
            }
        ],
        eeatHeading: 'Artigos e perguntas sobre Relacionamentos e Casal',
        faqHeading: 'Dúvidas frequentes sobre terapia de casal e relacionamentos',
        faqs: [
            {
                q: 'Preciso estar em um relacionamento para fazer terapia sobre relacionamentos?',
                a: 'Não. Muitas pessoas procuram psicólogos de relacionamentos individualmente para elaborar términos, reduzir dependência emocional ou entender padrões afetivos antes de um novo vínculo.'
            },
            {
                q: 'Na terapia de casal online, o casal pode participar de lugares diferentes?',
                a: 'Sim. No formato online cada pessoa pode entrar pela mesma sala de vídeo ou de dispositivos separados, o que facilita conciliar trabalho, viagens e horários.'
            },
            {
                q: 'Como funciona o valor da sessão para casal ou individual?',
                a: 'Cada psicólogo define seus honorários com transparência. No resultado do Match você confere o valor por sessão e confirma diretamente no WhatsApp se há diferença para atendimento conjunto.'
            },
            {
                q: 'Qual abordagem é melhor para relacionamento: Sistêmica, TCC ou Psicanálise?',
                a: 'Todas podem ajudar por ângulos diferentes. Se você não souber qual prefere, basta responder no questionário como prefere ser conduzido que o Match traduz isso para a abordagem mais próxima.'
            }
        ],
        ctaHeading: 'Descubra seus 3 matches em relacionamentos em 1 minuto',
        ctaSubheading: 'Sem cadastro prévio para ver os resultados e conversar diretamente com o profissional.',
        filterType: 'tema',
        filterValues: ['Relacionamentos'],
        contentKeywords: ['casal', 'relacionamento', 'namor', 'casamento', 'ciúme', 'ciume', 'traição', 'traicao', 'separação', 'separacao', 'dependência', 'dependencia', 'amor', 'afeto', 'marido', 'esposa']
    },
    {
        slug: 'psicologo-depressao',
        navLabel: 'Psicólogo para Depressão',
        seoTitle: 'Psicólogo Online para Depressão (Match CRP) | Yelo',
        metaDescription: 'Acolhimento com psicólogo online para depressão pelo Match Inteligente Yelo. Receba 3 especialistas verificados no CRP em 1 minuto, sem comissão.',
        schemaServiceName: 'Psicólogo Online para Depressão via Match Inteligente',
        pillLabel: 'Match em Depressão e Humor • Psicólogos CRP',
        h1: 'Psicólogo online para depressão com acolhimento real',
        heroSub: 'Quando até tarefas simples pesam, procurar um perfil após o outro esgota ainda mais. Faça o match em 1 minuto e receba 3 psicólogos experientes em depressão.',
        quizStepTitle: 'Como o desânimo tem aparecido na sua rotina?',
        quizOptions: [
            { label: 'Falta de energia e cansaço constante para começar o dia', focus: 'energia' },
            { label: 'Tristeza persistente ou sensação de vazio sem motivo claro', focus: 'tristeza' },
            { label: 'Perda de interesse em coisas de que eu gostava', focus: 'anedonia' },
            { label: 'Isolamento, culpa intensa ou alteração no sono', focus: 'isolamento' }
        ],
        quizBaseQuery: 'tema=depressao',
        defaultFocus: 'energia',
        whyHeading: 'Por que começar pelo Match quando falta energia',
        whySubheading: 'Quem enfrenta um episódio depressivo precisa de menos atrito para dar o primeiro passo.',
        whySteps: [
            {
                title: 'Menos decisão, mais acolhimento',
                desc: 'Em poucos cliques você indica sua faixa de valor, modalidade e estilo de escuta que te deixa confortável, sem precisar ler dezenas de currículos.'
            },
            {
                title: '3 psicólogos com CRP verificado',
                desc: 'Apresentamos apenas 3 finalistas experientes no tema, com transparência no preço e avaliações reais de pacientes.'
            },
            {
                title: 'Primeiro contato simples no WhatsApp',
                desc: 'Sem formulários longos de cadastro para desbloquear resultados. Você vê seus matches e fala direto com o profissional.'
            }
        ],
        sampleHeading: 'Especialistas que atendem Depressão pelo Match Yelo',
        sampleSubheading: 'Amostra de 3 psicólogos com registro ativo no CRP. Responda ao questionário para receber recomendações alinhadas ao seu orçamento e preferência.',
        sampleCtaLabel: 'Ver meus 3 psicólogos compatíveis →',
        signalsHeading: 'Sinais frequentes que merecem atenção clínica',
        signalsSubheading: 'Depressão não é preguiça nem fraqueza: é uma condição tratável que responde melhor quando acompanhada de perto.',
        signals: [
            {
                title: 'Perda de prazer e interesse no cotidiano',
                desc: 'Atividades que antes traziam alívio ou alegria passam a parecer pesadas, distantes ou sem sentido.'
            },
            {
                title: 'Fadiga intensa e lentidão no dia a dia',
                desc: 'Cansaço que não melhora com descanso, dificuldade de concentração e esforço dobrado para cumprir obrigações básicas.'
            },
            {
                title: 'Autocrítica severa e culpa excessiva',
                desc: 'Pensamentos recorrentes de inutilidade, fracasso ou sensação de estar atrapalhando as pessoas próximas.'
            },
            {
                title: 'Alterações no sono, apetite e isolamento',
                desc: 'Dormir demais ou acordar de madrugada sem voltar a dormir, mudanças bruscas no apetite e vontade de se afastar de todos.'
            }
        ],
        eeatHeading: 'Conteúdos e respostas sobre Depressão e Saúde Emocional',
        faqHeading: 'Dúvidas frequentes sobre terapia para depressão',
        faqs: [
            {
                q: 'Psicoterapia online ajuda mesmo em casos de depressão?',
                a: 'Sim. Estudos clínicos mostram eficácia comparável ao atendimento presencial em grande parte dos quadros depressivos, com a vantagem de reduzir barreiras de deslocamento nos dias de menor energia.'
            },
            {
                q: 'Preciso passar por psiquiatra antes de procurar um psicólogo?',
                a: 'Não é obrigatório esperar uma consulta médica para iniciar a psicoterapia. Caso seja necessário tratamento combinado com medicação, o próprio psicólogo orienta a avaliação psiquiátrica.'
            },
            {
                q: 'E se eu começar com um psicólogo e não sentir conexão?',
                a: 'O vínculo terapêutico faz parte do tratamento. Na Yelo você não fica preso a pacote fechado pela plataforma e pode refazer o Match gratuitamente para testar outro especialista.'
            },
            {
                q: 'Consigo encontrar valores acessíveis no Match?',
                a: 'Sim. Logo no questionário você seleciona sua faixa de investimento por sessão e priorizamos psicólogos compatíveis com essa realidade.'
            }
        ],
        ctaHeading: 'Dê o primeiro passo com leveza em 1 minuto',
        ctaSubheading: 'Sem cadastro obrigatório, sem taxa da plataforma e com profissionais verificados no CRP.',
        filterType: 'tema',
        filterValues: ['Depressão', 'Tristeza'],
        contentKeywords: ['depress', 'tristeza', 'vazio', 'desânimo', 'desanimo', 'apatia', 'choro', 'fadiga', 'vontade', 'sofrimento', 'melancol']
    },
    {
        slug: 'terapia-autoestima',
        navLabel: 'Terapia para Autoestima',
        seoTitle: 'Terapia para Autoestima e Autoconhecimento | Yelo',
        metaDescription: 'Psicólogo online para autoestima, insegurança e autoconhecimento pelo Match Inteligente Yelo. Veja 3 profissionais CRP alinhados ao seu perfil.',
        schemaServiceName: 'Terapia Online para Autoestima e Autoconhecimento',
        pillLabel: 'Match em Autoestima e Autoconhecimento • CRP',
        h1: 'Terapia para autoestima e autoconhecimento sob medida',
        heroSub: 'Autocrítica dura, medo de desagradar e dificuldade para dizer não pedem escuta qualificada. Descubra 3 psicólogos compatíveis com você em 1 minuto.',
        quizStepTitle: 'O que você mais gostaria de fortalecer hoje?',
        quizOptions: [
            { label: 'Diminuir autocrítica, culpa e comparação constante', focus: 'autocritica' },
            { label: 'Aprender a colocar limites e dizer não sem culpa', focus: 'limites' },
            { label: 'Superar insegurança e sensação de nunca ser suficiente', focus: 'inseguranca' },
            { label: 'Me conhecer melhor para tomar decisões com firmeza', focus: 'clareza' }
        ],
        quizBaseQuery: 'tema=autoestima',
        defaultFocus: 'autocritica',
        whyHeading: 'Por que o Match acelera seu processo de autoconhecimento',
        whySubheading: 'Sentir-se seguro para falar das próprias vulnerabilidades depende da sintonia certa desde o primeiro encontro.',
        whySteps: [
            {
                title: 'Compatível com seu jeito de pensar',
                desc: 'Cruzamos sua demanda de autoestima, estilo de condução preferido (mais prático ou reflexivo) e vivências inclusivas que importam para você.'
            },
            {
                title: 'Seleção enxuta de 3 finalistas',
                desc: 'Nada de comparar dezenas de biografias parecidas. Você vê 3 psicólogos experientes com registro CRP visível e foco real.'
            },
            {
                title: 'Sem vínculo forçado nem intermediação',
                desc: 'Converse direto no WhatsApp com o profissional escolhido, tire dúvidas iniciais e comece no seu ritmo.'
            }
        ],
        sampleHeading: 'Psicólogos que atuam com Autoestima e Autoconhecimento',
        sampleSubheading: 'Amostra rotativa de 3 especialistas com CRP verificado na Yelo. Faça o match para descobrir quem mais combina com seu perfil.',
        sampleCtaLabel: 'Descobrir meus 3 psicólogos compatíveis →',
        signalsHeading: 'Quando trabalhar autoestima e limites na terapia',
        signalsSubheading: 'Baixa autoestima raramente aparece só na aparência: ela costuma guiar trabalho, afetos e escolhas diárias.',
        signals: [
            {
                title: 'Autocrítica implacável e síndrome do impostor',
                desc: 'Minimizar suas conquistas, temer ser descoberto como incapaz e cobrar perfeição em tudo o que faz.'
            },
            {
                title: 'Dificuldade crônica para dizer não',
                desc: 'Aceitar demandas além do limite por medo de rejeição, conflito ou culpa por priorizar suas necessidades.'
            },
            {
                title: 'Comparação constante nas redes e no trabalho',
                desc: 'Medir o próprio valor pelo ritmo dos outros e sentir que está sempre atrasado na vida pessoal ou profissional.'
            },
            {
                title: 'Dúvida sobre quem você é fora das expectativas alheias',
                desc: 'Perceber que toma decisões para agradar família ou parceiros e querer construir escolhas mais autênticas.'
            }
        ],
        eeatHeading: 'Leituras e respostas sobre Autoestima e Autoconhecimento',
        faqHeading: 'Dúvidas frequentes sobre terapia para autoestima',
        faqs: [
            {
                q: 'Autoestima é só "gostar mais de si" ou envolve história emocional?',
                a: 'Envolve história, vínculos, crenças aprendidas e limites práticos. Na terapia você compreende de onde vem a autocrítica e constrói novas formas concretas de se posicionar.'
            },
            {
                q: 'Posso filtrar psicólogos por práticas inclusivas no Match?',
                a: 'Sim. O questionário permite marcar se você valoriza vivência LGBTQIAPN+ friendly, prática antirracista, perspectiva feminista ou atendimento em neurodiversidade.'
            },
            {
                q: 'Em quanto tempo percebo mudança trabalhando autoconfiança?',
                a: 'Cada pessoa tem seu tempo, mas muitos pacientes já relatam mais clareza sobre seus limites e gatilhos de comparação logo nas primeiras semanas.'
            },
            {
                q: 'Preciso pagar para fazer o questionário da Yelo?',
                a: 'Não. O Match Inteligente é totalmente gratuito para pacientes, sem cadastro prévio obrigatório para ver os resultados.'
            }
        ],
        ctaHeading: 'Encontre 3 psicólogos alinhados ao seu momento',
        ctaSubheading: 'Responda em menos de 1 minuto e fale direto com profissionais verificados pelo CRP.',
        filterType: 'tema',
        filterValues: ['Autoestima', 'Autoconhecimento'],
        contentKeywords: ['autoestima', 'autoconhecimento', 'inseguran', 'culpa', 'limite', 'identidade', 'autocrítica', 'autocritica', 'aprovação', 'aprovacao', 'amor próprio', 'amor proprio']
    },
    {
        slug: 'psicologo-estresse-burnout',
        navLabel: 'Psicólogo para Estresse e Burnout',
        seoTitle: 'Psicólogo para Estresse e Burnout Online | Yelo',
        metaDescription: 'Psicólogo online para esgotamento profissional, burnout e estresse pelo Match Yelo. Receba 3 especialistas com CRP ativo em menos de 1 minuto.',
        schemaServiceName: 'Psicólogo Online para Estresse e Burnout via Match Inteligente',
        pillLabel: 'Match em Estresse, Carreira e Burnout • CRP',
        h1: 'Psicólogo online para estresse, esgotamento e burnout',
        heroSub: 'Cansaço mental que não melhora no fim de semana e pressão contínua no trabalho exigem cuidado sério. Receba 3 psicólogos compatíveis em 1 minuto.',
        quizStepTitle: 'Como a sobrecarga tem afetado sua rotina?',
        quizOptions: [
            { label: 'Exaustão extrema com trabalho, metas ou estudos', focus: 'exaustao' },
            { label: 'Irritabilidade, tensão física e dificuldade para desligar', focus: 'tensao' },
            { label: 'Sensação de esgotamento ou queda de sentido na carreira', focus: 'carreira' },
            { label: 'Medo de errar, perfeccionismo e insônia por pendências', focus: 'cobranca' }
        ],
        quizBaseQuery: 'tema=estresse',
        defaultFocus: 'exaustao',
        whyHeading: 'Por que o Match resolve sem tomar mais do seu tempo',
        whySubheading: 'Quando a rotina já está no limite, pesquisar dezenas de horários e perfis vira só mais uma tarefa na lista.',
        whySteps: [
            {
                title: 'Feito em menos de 1 minuto',
                desc: 'Responda poucas perguntas objetivas sobre o que você enfrenta, quanto quer investir e se prefere atendimento online ou presencial.'
            },
            {
                title: '3 especialistas em estresse e carreira',
                desc: 'Indicamos 3 psicólogos verificados no CRP experientes em sobrecarga emocional, estresse crônico e transição de carreira.'
            },
            {
                title: 'Agendamento ágil pelo WhatsApp',
                desc: 'Chame diretamente o profissional no WhatsApp para ver horários que encaixam antes ou depois do expediente.'
            }
        ],
        sampleHeading: 'Psicólogos que atendem Estresse e Burnout na Yelo',
        sampleSubheading: 'Amostra de 3 especialistas com registro ativo no CRP. Faça o match para ver os profissionais com maior aderência à sua rotina e faixa de valor.',
        sampleCtaLabel: 'Receber meus 3 psicólogos compatíveis →',
        signalsHeading: 'Sinais de alerta para estresse crônico e burnout',
        signalsSubheading: 'Normalizar o esgotamento como "parte do trabalho" costuma atrasar o cuidado até o corpo travar.',
        signals: [
            {
                title: 'Exaustão que não passa nem nas folgas',
                desc: 'Acordar já esgotado na segunda-feira, com sensação constante de estar operando no limite da bateria.'
            },
            {
                title: 'Cinismo, irritabilidade e distanciamento no trabalho',
                desc: 'Perder a paciência com colegas ou clientes e sentir indiferença para tarefas que antes faziam sentido.'
            },
            {
                title: 'Queda cognitiva e lapsos de memória',
                desc: 'Esquecimentos frequentes, dificuldade para ler um e-mail inteiro e sensação de mente nublada.'
            },
            {
                title: 'Corpo cobrando a conta da sobrecarga',
                desc: 'Dores musculares persistentes, gastrite, dores de cabeça tensionais, queda de imunidade e sono fragmentado.'
            }
        ],
        eeatHeading: 'Conteúdos sobre Estresse, Fadiga Emocional e Carreira',
        faqHeading: 'Dúvidas frequentes sobre terapia para estresse e burnout',
        faqs: [
            {
                q: 'Como diferenciar estresse pontual de síndrome de burnout?',
                a: 'Estresse pontual tende a aliviar quando a demanda passa. No burnout há exaustão emocional prolongada ligada ao trabalho, distanciamento afetivo e sensação de ineficácia mesmo descansando.'
            },
            {
                q: 'Psicólogo ajuda mesmo quando o problema está no ambiente da empresa?',
                a: 'Sim. A terapia fortalece limites práticos, ajuda a reduzir a autossabotagem por excesso de responsabilidade e dá clareza para decisões saudáveis de carreira ou afastamento quando necessário.'
            },
            {
                q: 'Existem horários flexíveis para quem trabalha o dia todo?',
                a: 'Grande parte da rede atende online no início da manhã, horário de almoço, noite ou sábados, o que pode ser alinhado diretamente no WhatsApp após o match.'
            },
            {
                q: 'A plataforma cobra mensalidade do paciente?',
                a: 'Não. Você não paga assinatura nem taxa para a Yelo: combina o valor de sessão diretamente com o psicólogo escolhido.'
            }
        ],
        ctaHeading: 'Encontre seu psicólogo para estresse ou burnout em 1 minuto',
        ctaSubheading: 'Atendimento direto com profissionais verificados no CRP, sem burocracia.',
        filterType: 'tema',
        filterValues: ['Estresse', 'Trabalho', 'Carreira'],
        contentKeywords: ['estresse', 'stress', 'burnout', 'trabalho', 'carreira', 'esgotamento', 'fadiga', 'sobrecarga', 'produtividade', 'cobrança', 'cobranca', 'cansaço']
    },
    {
        slug: 'psicanalise-online',
        navLabel: 'Psicanálise Online',
        seoTitle: 'Psicanálise Online com Psicólogos CRP (Match) | Yelo',
        metaDescription: 'Faça psicanálise online com psicólogos verificados pelo CRP usando o Match Inteligente Yelo. Receba 3 analistas alinhados ao seu perfil.',
        schemaServiceName: 'Psicanálise Online com Psicólogos Verificados via Match',
        pillLabel: 'Match em Psicanálise Online • Psicólogos CRP',
        h1: 'Psicanálise online com o analista certo para o seu momento',
        heroSub: 'Em vez de buscar apenas alívio imediato, quer compreender o que se repete nas suas escolhas e emoções? Receba 3 psicólogos de orientação psicanalítica compatíveis.',
        quizStepTitle: 'O que faz você procurar análise neste momento?',
        quizOptions: [
            { label: 'Entender padrões emocionais e escolhas que se repetem', focus: 'repeticoes' },
            { label: 'Elaborar angústias profundas, perdas ou conflitos internos', focus: 'angustia' },
            { label: 'Ter um espaço de escuta livre, sem receitas prontas', focus: 'escuta' },
            { label: 'Investigar sonhos, sintomas e minha história pessoal', focus: 'inconsciente' }
        ],
        quizBaseQuery: 'abordagem=psicanalise',
        defaultFocus: 'repeticoes',
        whyHeading: 'Por que encontrar seu analista pelo Match Inteligente',
        whySubheading: 'Na psicanálise, transferência e confiança na escuta importam tanto quanto experiência clínica e viabilidade financeira.',
        whySteps: [
            {
                title: 'Abordagem garantida + contexto pessoal',
                desc: 'Selecionamos apenas psicólogos com formação e atuação em Psicanálise, já filtrados pelo seu tema e faixa de valor.'
            },
            {
                title: 'Todos com registro ativo no CRP',
                desc: 'Na Yelo, você conversa com psicólogos formados que trabalham sob orientação psicanalítica e ética regulamentada pelo CFP.'
            },
            {
                title: 'Contato direto, sem intermediário',
                desc: 'Você recebe 3 finalistas compatíveis e chama direto no WhatsApp para marcar a primeira entrevista clínica.'
            }
        ],
        sampleHeading: 'Psicólogos de orientação Psicanalítica na Yelo',
        sampleSubheading: 'Amostra de 3 psicólogos verificados no CRP que atendem pela abordagem psicanalítica. Faça o match para cruzar sua demanda e orçamento.',
        sampleCtaLabel: 'Ver meus 3 analistas compatíveis →',
        signalsHeading: 'Para quem a psicanálise online costuma fazer mais sentido',
        signalsSubheading: 'Mais do que controlar um sintoma isolado, a análise abre espaço para escutar o que está por trás dele.',
        signals: [
            {
                title: 'Sensação de repetir sempre as mesmas histórias',
                desc: 'Perceber que muda de emprego ou de relacionamento, mas o mesmo tipo de conflito ou frustração continua voltando.'
            },
            {
                title: 'Angústia que não tem explicação óbvia',
                desc: 'Sentimentos difusos, vazio ou aperto interno mesmo quando a vida prática parece "em ordem".'
            },
            {
                title: 'Vontade de uma escuta aberta, sem fórmulas prontas',
                desc: 'Preferência por falar livremente sobre sua história, sem lições de casa padronizadas ou roteiros rígidos.'
            },
            {
                title: 'Momentos de luto, transição ou crise de identidade',
                desc: 'Quando mudanças importantes pedem tempo de elaboração simbólica e compreensão mais profunda de si.'
            }
        ],
        eeatHeading: 'Textos e respostas de psicólogos sobre Psicanálise e Subjetividade',
        faqHeading: 'Dúvidas frequentes sobre psicanálise online na Yelo',
        faqs: [
            {
                q: 'Os psicanalistas da Yelo têm formação em Psicologia e CRP?',
                a: 'Sim. Todos os profissionais listados na Yelo são psicólogos graduados com registro ativo verificado no Conselho Regional de Psicologia (CRP) e atuação em psicanálise.'
            },
            {
                q: 'Psicanálise online tem a mesma profundidade do consultório?',
                a: 'Sim. A palavra e a escuta analítica acontecem em sigilo por videochamada, mantendo a continuidade das sessões onde quer que você esteja.'
            },
            {
                q: 'Com que frequência acontecem as sessões na psicanálise?',
                a: 'Em geral, uma ou mais vezes por semana, sempre combinado diretamente entre paciente e analista conforme disponibilidade e necessidade clínica.'
            },
            {
                q: 'Qual a diferença entre Psicanálise e TCC no atendimento?',
                a: 'De forma simples, a psicanálise foca na escuta aberta do inconsciente, desejos e repetições históricas, enquanto a TCC atua de maneira mais diretiva sobre pensamentos e comportamentos no presente.'
            }
        ],
        ctaHeading: 'Encontre seu psicólogo de psicanálise em 1 minuto',
        ctaSubheading: 'Sem cadastro prévio para visualizar o match e conversar pelo WhatsApp.',
        filterType: 'abordagem',
        filterValues: ['Psicanálise'],
        contentKeywords: ['psicanálise', 'psicanalise', 'inconsciente', 'escuta', 'angústia', 'angustia', 'repetição', 'repeticao', 'sonho', 'análise', 'analise', 'freud', 'lacan']
    },
    {
        slug: 'psicologo-tcc-online',
        navLabel: 'Psicólogo TCC Online',
        seoTitle: 'Psicólogo TCC Online com CRP Verificado | Yelo',
        metaDescription: 'Encontre psicólogo de Terapia Cognitivo-Comportamental (TCC) online pelo Match Inteligente Yelo. 3 especialistas com CRP em 1 minuto.',
        schemaServiceName: 'Psicólogo de Terapia Cognitivo-Comportamental (TCC) Online',
        pillLabel: 'Match em Terapia TCC Online • Psicólogos CRP',
        h1: 'Psicólogo de TCC online escolhido para o seu objetivo',
        heroSub: 'Prefere uma terapia estruturada, colaborativa e baseada em evidências para mudar pensamentos e hábitos práticos? Receba 3 especialistas em TCC em 1 minuto.',
        quizStepTitle: 'Qual objetivo você quer trabalhar com a TCC?',
        quizOptions: [
            { label: 'Reduzir pensamentos catastróficos, fobias ou crises de ansiedade', focus: 'reestruturacao' },
            { label: 'Mudar hábitos, procrastinação e bloqueios na rotina', focus: 'habitos' },
            { label: 'Aprender técnicas práticas de regulação emocional e foco', focus: 'regulacao' },
            { label: 'Acompanhamento estruturado com metas claras entre sessões', focus: 'metas' }
        ],
        quizBaseQuery: 'abordagem=tcc',
        defaultFocus: 'reestruturacao',
        whyHeading: 'Por que buscar um psicólogo de TCC pelo Match Yelo',
        whySubheading: 'Dentro da própria TCC existem estilos diferentes: o Match garante quem tem experiência no seu tema específico.',
        whySteps: [
            {
                title: 'TCC aplicada à sua demanda real',
                desc: 'Cruzamos especialistas em Terapia Cognitivo-Comportamental com o seu foco principal, seja ansiedade, procrastinação, humor ou hábitos.'
            },
            {
                title: '3 finalistas com CRP e valores claros',
                desc: 'Veja abordagem, temas de atuação, modalidade online ou presencial e investimento por sessão antes mesmo de enviar mensagem.'
            },
            {
                title: 'Conexão direta no WhatsApp',
                desc: 'Nada de espera em fila ou comissão em cima das consultas. Você combina diretamente com o psicólogo.'
            }
        ],
        sampleHeading: 'Psicólogos de TCC que fazem parte da rede Yelo',
        sampleSubheading: 'Amostra de 3 especialistas em Terapia Cognitivo-Comportamental com CRP verificado. Responda ao match para encontrar compatibilidade total com seu bolso e horário.',
        sampleCtaLabel: 'Descobrir meus 3 psicólogos de TCC →',
        signalsHeading: 'Quando a Terapia Cognitivo-Comportamental (TCC) se destaca',
        signalsSubheading: 'A TCC é uma das abordagens com maior respaldo científico para lidar com sintomas atuais e mudança de rotina.',
        signals: [
            {
                title: 'Pensamentos intrusivos ou catastróficos no automático',
                desc: 'Aprender a identificar distorções cognitivas que disparam alarme, culpa ou ansiedade desproporcional no dia a dia.'
            },
            {
                title: 'Procrastinação, evitação e paralisia na rotina',
                desc: 'Substituir ciclos de fuga por planos comportamentais graduais e sustentáveis entre uma sessão e outra.'
            },
            {
                title: 'Pânico, fobias, TOC e ansiedade social',
                desc: 'Protocolos claros de enfrentamento gradual, psicoeducação e manejo dos sintomas físicos e cognitivos.'
            },
            {
                title: 'Organização de rotina e regulação emocional',
                desc: 'Ferramentas concretas para lidar com TDAH adulto, estresse no trabalho, hábitos noturnos e sono.'
            }
        ],
        eeatHeading: 'Artigos e respostas sobre TCC, Pensamentos e Hábitos',
        faqHeading: 'Dúvidas frequentes sobre TCC online',
        faqs: [
            {
                q: 'Como funciona na prática uma sessão de TCC online?',
                a: 'Você e o psicólogo definem objetivos juntos, revisam situações recentes da sua semana, identificam padrões de pensamento e comportamento e alinham exercícios práticos entre sessões.'
            },
            {
                q: 'A TCC tem tarefas para fazer entre as consultas?',
                a: 'Frequentemente sim, de forma combinada e adaptada ao seu momento, justamente para transformar insights da sessão em mudanças reais durante a semana.'
            },
            {
                q: 'A TCC funciona apenas para ansiedade?',
                a: 'Não. Embora seja muito procurada para ansiedade e fobias, também possui forte evidência para depressão, insônia, burnout, gerenciamento de estresse, TDAH e relacionamentos.'
            },
            {
                q: 'Quanto custa e como marco minha primeira sessão?',
                a: 'Os valores são definidos pelos próprios psicólogos no perfil e aparecem no resultado do Match. Ao escolher um finalista, você fala direto com ele pelo WhatsApp sem taxa adicional.'
            }
        ],
        ctaHeading: 'Encontre seus 3 matches em TCC online em 1 minuto',
        ctaSubheading: 'Rápido, gratuito para buscar e com registro ativo verificado no CRP.',
        filterType: 'abordagem',
        filterValues: ['Terapia Cognitivo-Comportamental (TCC)', 'TCC'],
        contentKeywords: ['tcc', 'cognitivo', 'comportamental', 'pensamento', 'hábito', 'habito', 'procrastina', 'fobia', 'evidência', 'evidencia', 'técnica', 'tecnica', 'comportamento']
    },
    {
        slug: 'psicologo-lgbtqiapn-online',
        navLabel: 'Psicólogo LGBTQIAPN+',
        seoTitle: 'Psicólogo LGBTQIAPN+ Friendly Online (CRP) | Yelo',
        metaDescription: 'Encontre psicólogo LGBTQIAPN+ friendly e afirmativo com CRP ativo pelo Match Inteligente Yelo. 3 profissionais compatíveis em 1 minuto.',
        schemaServiceName: 'Psicoterapia Afirmativa e LGBTQIAPN+ Online via Match',
        pillLabel: 'Match Afirmativo LGBTQIAPN+ • Psicólogos CRP',
        h1: 'Psicólogo LGBTQIAPN+ friendly para escuta segura e sem julgamentos',
        heroSub: 'Não precisa perder tempo explicando sua vivência do zero. Em 1 minuto o Match cruza sua demanda com psicólogos preparados para terapia afirmativa, com CRP ativo e preço transparente.',
        quizStepTitle: 'O que mais importa para você no atendimento hoje?',
        quizOptions: [
            { label: 'Espaço acolhedor para identidade, sexualidade ou transição', focus: 'identidade' },
            { label: 'Lidar com ansiedade, aceitação familiar ou pressões sociais', focus: 'aceitacao' },
            { label: 'Prefiro profissional que faça parte da comunidade LGBTQIAPN+', focus: 'comunidade' },
            { label: 'Relacionamentos, autoestima e segurança para ser quem sou', focus: 'vinculos' }
        ],
        quizBaseQuery: 'caracteristica=lgbtqiapn',
        defaultFocus: 'identidade',
        whyHeading: 'Por que escolher terapia afirmativa pelo Match Inteligente',
        whySubheading: 'Acolhimento real começa quando você não precisa testar se o profissional respeita sua história.',
        whySteps: [
            {
                title: 'Filtro de vivência e acolhimento real',
                desc: 'O Match considera sua preferência por profissionais LGBTQIAPN+ friendly ou que façam parte da comunidade, além de tema e faixa de valor.'
            },
            {
                title: '3 finalistas com registro ativo no CRP',
                desc: 'Nada de listas frias e genéricas. Receba 3 psicólogos alinhados à sua vivência, com transparência de preço e avaliações.'
            },
            {
                title: 'Contato direto, sigiloso e sem comissão',
                desc: 'Converse pelo WhatsApp diretamente com o psicólogo escolhido para alinhar horários e iniciar no seu ritmo.'
            }
        ],
        sampleHeading: 'Psicólogos com prática LGBTQIAPN+ Friendly na Yelo',
        sampleSubheading: 'Amostra de 3 especialistas verificados no CRP que declaram acolhimento afirmativo em seus perfis. Faça o match para ver os mais compatíveis com seu bolso.',
        sampleCtaLabel: 'Encontrar meus 3 psicólogos compatíveis →',
        signalsHeading: 'Quando a terapia afirmativa faz diferença no cuidado',
        signalsSubheading: 'Cuidar da saúde mental em ambiente validante reduz o peso de precisar justificar quem você é.',
        signals: [
            {
                title: 'Dúvidas sobre sexualidade, gênero e identidade',
                desc: 'Explorar sua identidade com respeito ético, longe de patologização ou leituras enviesadas.'
            },
            {
                title: 'Impactos de preconceito, rejeição ou estresse de minoria',
                desc: 'Trabalhar ansiedade, hipervigilância e feridas ligadas à família, trabalho ou exposição cotidiana.'
            },
            {
                title: 'Decisões de revelação e construção de autonomia',
                desc: 'Fortalecer limites saudáveis para falar sobre si no seu tempo e escolher vínculos seguros.'
            },
            {
                title: 'Autoestima, relacionamentos e pertencimento',
                desc: 'Cuidar de ciúme, solidão, não-monogamia, afetos e projetos de vida sem rótulos prontos.'
            }
        ],
        eeatHeading: 'Artigos e perguntas sobre Identidade, Afetos e Saúde Mental',
        faqHeading: 'Dúvidas frequentes sobre psicólogo LGBTQIAPN+ online',
        faqs: [
            {
                q: 'Como a Yelo identifica psicólogos preparados para o público LGBTQIAPN+?',
                a: 'Os profissionais informam no cadastro suas práticas afirmativas e vivências, além de seguirem as resoluções éticas do CFP contra qualquer forma de discriminação.'
            },
            {
                q: 'Posso pedir especificamente um profissional que faça parte da comunidade?',
                a: 'Sim. Na etapa de características do questionário você pode marcar tanto "LGBTQIAPN+ Friendly" quanto "Faz parte da comunidade LGBTQIAPN+".'
            },
            {
                q: 'As sessões são sigilosas mesmo morando com familiares?',
                a: 'Sim. O sigilo profissional é garantido pelo Código de Ética e você combina com o psicólogo horários reservados em que consiga falar com privacidade.'
            },
            {
                q: 'Quanto custa usar o Match Inteligente?',
                a: 'Nada. A busca e o direcionamento para os 3 finalistas são 100% gratuitos para pacientes e você não precisa criar cadastro prévio para falar no WhatsApp.'
            }
        ],
        ctaHeading: 'Receba 3 psicólogos LGBTQIAPN+ compatíveis em 1 minuto',
        ctaSubheading: 'Escuta ética, sem julgamento e com registro ativo no CRP.',
        filterType: 'pratica',
        filterValues: ['lgbtqiapn', 'afirmativ'],
        contentKeywords: ['lgbt', 'sexualidade', 'identidade', 'gênero', 'genero', 'preconceito', 'autoestima', 'relacionamento', 'família', 'familia']
    },
    {
        slug: 'terapia-feminista-online',
        navLabel: 'Terapia com Perspectiva Feminista',
        seoTitle: 'Psicóloga com Perspectiva Feminista Online | Yelo',
        metaDescription: 'Encontre psicóloga com perspectiva feminista pelo Match Inteligente Yelo. Escuta qualificada para sobrecarga, limites, maternidade e autonomia.',
        schemaServiceName: 'Psicoterapia com Perspectiva Feminista Online',
        pillLabel: 'Match em Escuta Feminista • Psicólogos CRP',
        h1: 'Terapia com perspectiva feminista escolhida para sua vivência',
        heroSub: 'Sobrecarga invisível, culpa materna, relações desiguais ou exigência profissional pedem uma escuta atenta ao contexto de gênero. Receba 3 matches alinhados em 1 minuto.',
        quizStepTitle: 'O que mais traz você para a terapia hoje?',
        quizOptions: [
            { label: 'Sobrecarga mental, culpa e dificuldade de impor limites', focus: 'sobrecarga' },
            { label: 'Relações afetivas, autonomia e independência emocional', focus: 'relacoes' },
            { label: 'Carreira, síndrome da impostora e autocobrança', focus: 'carreira' },
            { label: 'Maternidade, transições de vida ou luto de expectativas', focus: 'transicoes' }
        ],
        quizBaseQuery: 'caracteristica=feminista',
        defaultFocus: 'sobrecarga',
        whyHeading: 'Por que escolher escuta feminista pelo Match Yelo',
        whySubheading: 'Entender seu sofrimento inclui olhar também para os papéis sociais que pesam sobre você.',
        whySteps: [
            {
                title: 'Filtro real por perspectiva feminista e gênero',
                desc: 'No questionário você escolhe preferência por gênero da profissional, temas centrais, orçamento e perspectiva feminista.'
            },
            {
                title: 'Apenas 3 finalistas compatíveis',
                desc: 'Receba 3 recomendações verificadas no CRP com foco claro, evitando perder horas filtrando biografias.'
            },
            {
                title: 'Vínculo direto no WhatsApp',
                desc: 'Combine horário e valor diretamente com a psicóloga escolhida, sem assinatura ou comissão da plataforma.'
            }
        ],
        sampleHeading: 'Profissionais com Perspectiva Feminista na Yelo',
        sampleSubheading: 'Amostra rotativa de 3 especialistas com CRP ativo que atuam com leitura crítica de gênero. Faça o match para ver compatibilidade com sua demanda.',
        sampleCtaLabel: 'Encontrar meus 3 matches compatíveis →',
        signalsHeading: 'Temas em que a perspectiva feminista amplia o cuidado',
        signalsSubheading: 'Nem toda exaustão é individual: contextualizar pressões ajuda a diminuir a autoculpa.',
        signals: [
            {
                title: 'Carga mental invisível e culpa por descansar',
                desc: 'Sensação constante de precisar dar conta da casa, do trabalho e do bem-estar emocional de todos ao redor.'
            },
            {
                title: 'Violência psicológica, gaslighting e limites difíceis',
                desc: 'Reconhecer dinâmicas controladoras, recuperar confiança na própria percepção e reconstruir autonomia.'
            },
            {
                title: 'Pressões estéticas, etarismo e autoestima',
                desc: 'Desconstruir exigências irreais sobre corpo, idade e maternidade para viver escolhas mais livres.'
            },
            {
                title: 'Desigualdade no trabalho e síndrome da impostora',
                desc: 'Elaborar exaustão em ambientes hostis e tomar decisões profissionais com menos culpa e medo.'
            }
        ],
        eeatHeading: 'Textos e respostas sobre Saúde Emocional e Autonomia',
        faqHeading: 'Dúvidas frequentes sobre terapia com perspectiva feminista',
        faqs: [
            {
                q: 'O que significa psicoterapia com perspectiva feminista?',
                a: 'É uma escuta clínica ética que considera como desigualdades de gênero, papéis sociais e cobranças culturais impactam emoções, vínculos e sofrimento psíquico.'
            },
            {
                q: 'Posso escolher ser atendida exclusivamente por psicóloga mulher?',
                a: 'Sim. Logo no início do Match há uma pergunta dedicada à sua preferência pelo gênero do(a) profissional.'
            },
            {
                q: 'Essa abordagem funciona junto com TCC, Psicanálise ou Humanista?',
                a: 'Sim. Perspectiva feminista é um posicionamento ético e teórico que dialoga com diferentes abordagens psicológicas.'
            },
            {
                q: 'Preciso fazer cadastro para ver minhas recomendações?',
                a: 'Não. Você responde ao Match gratuitamente e já pode abrir conversa no WhatsApp com os profissionais indicados.'
            }
        ],
        ctaHeading: 'Descubra seus 3 matches em menos de 1 minuto',
        ctaSubheading: 'Sem cadastro obrigatório, com CRP verificado e transparência no valor da sessão.',
        filterType: 'pratica',
        filterValues: ['feminista'],
        contentKeywords: ['mulher', 'feminist', 'sobrecarga', 'culpa', 'autoestima', 'relacionamento', 'maternidade', 'limite', 'violência', 'violencia']
    },
    {
        slug: 'psicologo-antirracista',
        navLabel: 'Psicólogo Antirracista',
        seoTitle: 'Psicólogo Antirracista Online (Match CRP) | Yelo',
        metaDescription: 'Conecte-se a psicólogos não-brancos e com prática antirracista pelo Match Yelo. Escuta sensível às vivências raciais, com CRP ativo.',
        schemaServiceName: 'Psicoterapia com Prática Antirracista Online via Match',
        pillLabel: 'Match em Prática Antirracista • Psicólogos CRP',
        h1: 'Psicólogo antirracista para acolher sua história por inteiro',
        heroSub: 'Sofrimento ligado ao racismo cotidiano, solidão ou pressões raciais não deve ser minimizado em sessão. Receba 3 psicólogos alinhados a uma prática antirracista em 1 minuto.',
        quizStepTitle: 'O que mais motiva sua busca por terapia neste momento?',
        quizOptions: [
            { label: 'Impactos emocionais de racismo e microagressões diárias', focus: 'racial' },
            { label: 'Ansiedade, hipervigilância e desgaste no ambiente de trabalho', focus: 'desgaste' },
            { label: 'Autoestima, identidade negra e reconstrução de autoimagem', focus: 'identidade' },
            { label: 'Relações familiares, afetivas e pertencimento', focus: 'vinculos' }
        ],
        quizBaseQuery: 'caracteristica=antirracista',
        defaultFocus: 'racial',
        whyHeading: 'Por que encontrar escuta antirracista pelo Match Inteligente',
        whySubheading: 'A confiança terapêutica cresce quando você não precisa convencer quem te escuta de que o racismo adoece.',
        whySteps: [
            {
                title: 'Filtro dedicado para prática antirracista',
                desc: 'Cruza psicólogos não-brancos ou com atuação antirracista declarada com o seu tema, orçamento e formato preferido.'
            },
            {
                title: '3 finalistas verificados no CRP',
                desc: 'Apresentamos apenas 3 profissionais alinhados ao que você busca, com abordagem técnica e valores transparentes.'
            },
            {
                title: 'Contato direto pelo WhatsApp',
                desc: 'Você fala diretamente com o profissional sem precisar preencher cadastro extenso antes de ver seus resultados.'
            }
        ],
        sampleHeading: 'Psicólogos com Prática Antirracista na rede Yelo',
        sampleSubheading: 'Amostra rotativa de 3 especialistas com CRP ativo que atuam com letramento racial. Faça o match para descobrir quem melhor se adapta ao seu orçamento.',
        sampleCtaLabel: 'Encontrar meus 3 psicólogos compatíveis →',
        signalsHeading: 'Quando uma escuta com letramento racial faz diferença',
        signalsSubheading: 'Validar o peso histórico e cotidiano da racialização muda a qualidade do vínculo clínico.',
        signals: [
            {
                title: 'Desgaste constante em espaços corporativos ou acadêmicos',
                desc: 'Sensação de precisar provar capacidade o dobro das vezes, hipervigilância e exaustão por ambientes pouco diversos.'
            },
            {
                title: 'Minimização da sua dor em terapias anteriores',
                desc: 'Frustração por já ter ouvido que vivências raciais "eram exagero" ou desconhecimento sobre saúde mental da população negra e indígena.'
            },
            {
                title: 'Conflitos de autoimagem, embranquecimento e autoestima',
                desc: 'Elaborar marcas precoces ligadas a estética, voz, território e reconhecimento de si.'
            },
            {
                title: 'Relações inter-raciais, família e solidão afetiva',
                desc: 'Cuidar de afetos, vínculos e limites com segurança psicológica e profundidade.'
            }
        ],
        eeatHeading: 'Leituras e respostas sobre Saúde Mental, Identidade e Vínculos',
        faqHeading: 'Dúvidas frequentes sobre psicólogo antirracista na Yelo',
        faqs: [
            {
                q: 'O que garante o alinhamento antirracista na seleção da Yelo?',
                a: 'Os psicólogos marcam explicitamente em seus perfis a vivência como pessoa não-branca e/ou atuação com prática antirracista, usada como critério forte pelo algoritmo de Match.'
            },
            {
                q: 'Consigo encontrar valores acessíveis nessa especialidade?',
                a: 'Sim. No questionário você define a faixa de valor por sessão que cabe no seu momento e priorizamos especialistas dentro desse orçamento.'
            },
            {
                q: 'O atendimento é online para todo o Brasil?',
                a: 'Sim. Pelo atendimento online regulamentado pelo CFP você pode escolher psicólogos experientes de qualquer região, sem depender da oferta da sua cidade.'
            },
            {
                q: 'Como funciona após responder ao questionário?',
                a: 'Na mesma hora você visualiza seus 3 finalistas compatíveis, confere perfil e CRP e chama quem preferir diretamente no WhatsApp.'
            }
        ],
        ctaHeading: 'Receba 3 psicólogos compatíveis em 1 minuto',
        ctaSubheading: 'Escuta preparada, sigilosa e com registro ativo verificado no CRP.',
        filterType: 'pratica',
        filterValues: ['antirracista', 'nao-branca', 'negritude'],
        contentKeywords: ['racismo', 'antirracista', 'negra', 'identidade', 'autoestima', 'trabalho', 'ansiedade', 'vinculo', 'pertencimento']
    },
    {
        slug: 'psicologo-neurodiversidade-tdah-autismo',
        navLabel: 'Psicólogo em TDAH e Autismo',
        seoTitle: 'Psicólogo para TDAH, Autismo e Neurodiversidade | Yelo',
        metaDescription: 'Encontre psicólogo especialista em neurodiversidade (TDAH e Autismo) com CRP ativo pelo Match Yelo. 3 profissionais alinhados ao seu perfil em 1 minuto.',
        schemaServiceName: 'Psicoterapia em Neurodiversidade, TDAH e Autismo Online',
        pillLabel: 'Match em Neurodiversidade (TDAH e TEA) • CRP',
        h1: 'Psicólogo para TDAH, autismo e neurodiversidade sob medida',
        heroSub: 'Cansado de receber conselhos genéricos de produtividade ou ser mal compreendido em sessão? Encontre 3 psicólogos preparados para neurodiversidade em 1 minuto.',
        quizStepTitle: 'Qual desafio ligado à neurodiversidade mais pesa hoje?',
        quizOptions: [
            { label: 'Desorganização, procrastinação, hiperfoco e exaustão (TDAH)', focus: 'tdah' },
            { label: 'Sobrecarga sensorial, masking e cansaço social (Autismo/TEA)', focus: 'autismo' },
            { label: 'Suspeita de diagnóstico tardio na vida adulta e autoconhecimento', focus: 'diagnostico' },
            { label: 'Ansiedade, rejeição e adaptações na rotina e carreira', focus: 'rotina' }
        ],
        quizBaseQuery: 'caracteristica=neurodiversidade',
        defaultFocus: 'tdah',
        whyHeading: 'Por que buscar especialista em neurodiversidade pelo Match',
        whySubheading: 'Neurodivergência não se resolve com força de vontade: exige estratégias adaptadas ao seu funcionamento cerebral.',
        whySteps: [
            {
                title: 'Especialistas em TDAH, TEA e neurodiversidade',
                desc: 'Filtramos profissionais que declaram atuação com neurodiversidade, cruzando com sua faixa de valor e estilo de sessão preferido.'
            },
            {
                title: 'Sem listas gigantes que travam a decisão',
                desc: 'Receba apenas 3 recomendações claras e verificadas no CRP para comparar sem sobrecarga cognitiva.'
            },
            {
                title: 'Acolhimento e praticidade direto no WhatsApp',
                desc: 'Converse direto com o profissional pelo WhatsApp para tirar dúvidas sobre manejo, avaliação ou acompanhamento contínuo.'
            }
        ],
        sampleHeading: 'Psicólogos preparados para Neurodiversidade na Yelo',
        sampleSubheading: 'Amostra rotativa de 3 psicólogos verificados no CRP que atendem neurodiversidade, TDAH e autismo. Responda ao match para cruzar horário e investimento.',
        sampleCtaLabel: 'Descobrir meus 3 psicólogos compatíveis →',
        signalsHeading: 'Quando procurar terapia neuroafirmativa',
        signalsSubheading: 'Compreender seu funcionamento evita décadas de autocrítica e burnout por tentar viver no ritmo neurotípico.',
        signals: [
            {
                title: 'Paralisia executiva e ciclos de culpa na rotina',
                desc: 'Saber exatamente o que precisa fazer, mas travar para iniciar tarefas simples e se punir em seguida.'
            },
            {
                title: 'Esgotamento por mascaramento social (masking)',
                desc: 'Sentir drenagem extrema após reuniões ou eventos por passar o tempo todo tentando parecer "natural".'
            },
            {
                title: 'Sensibilidade a estímulos e desregulação emocional',
                desc: 'Sobrecarga com barulhos, mudanças bruscas de planos ou rejeição percebida no dia a dia.'
            },
            {
                title: 'Suspeita de TDAH ou autismo na fase adulta',
                desc: 'Espaço ético para investigar sinais históricos, reduzir ansiedade associada e organizar suporte prático.'
            }
        ],
        eeatHeading: 'Conteúdos sobre TDAH, Autismo, Foco e Fadiga Mental',
        faqHeading: 'Dúvidas frequentes sobre terapia para TDAH e autismo',
        faqs: [
            {
                q: 'Psicólogo pode dar laudo ou fazer diagnóstico de TDAH e autismo?',
                a: 'A psicoterapia auxilia na investigação clínica e no manejo diário; para laudo neuropsicológico completo ou prescrição medicamentosa, pode haver trabalho conjunto com neuropsicólogo e psiquiatra/neurologista.'
            },
            {
                q: 'A TCC é a única abordagem que funciona para TDAH e TEA?',
                a: 'A TCC costuma ajudar bastante na organização prática de hábitos e cognição, mas muitos pacientes também se beneficiam de Análise do Comportamento, ACT ou abordagens neuroafirmativas flexíveis.'
            },
            {
                q: 'Como funciona o atendimento para adultos que acabaram de descobrir o TDAH ou TEA?',
                a: 'O foco envolve reorganizar rotina com ferramentas acessíveis, elaborar o histórico de autocrítica e prevenir episódios de burnout.'
            },
            {
                q: 'O questionário do Match é rápido para quem tem dificuldade de concentração?',
                a: 'Sim. São perguntas curtas e visuais que levam menos de 1 minuto e já entregam 3 profissionais compatíveis sem precisar criar conta.'
            }
        ],
        ctaHeading: 'Receba 3 psicólogos para neurodiversidade em 1 minuto',
        ctaSubheading: 'Rápido, objetivo e com profissionais verificados no CRP.',
        filterType: 'pratica_ou_tema',
        filterValues: ['neurodiversidade', 'tdah', 'autismo', 'tea'],
        contentKeywords: ['tdah', 'autism', 'tea', 'neurodivers', 'foco', 'procrastina', 'atenção', 'atencao', 'hábito', 'habito', 'fadiga', 'rotina']
    },
    {
        slug: 'terapia-para-traumas',
        navLabel: 'Terapia para Traumas',
        seoTitle: 'Psicólogo para Traumas Online (Match CRP) | Yelo',
        metaDescription: 'Encontre psicólogo experiente em traumas emocionais e abuso pelo Match Inteligente Yelo. Escuta segura, sem pressa e com CRP verificado.',
        schemaServiceName: 'Psicoterapia Online para Traumas Emocionais',
        pillLabel: 'Match para Elaboração de Traumas • CRP',
        h1: 'Psicólogo para traumas com escuta segura e no seu ritmo',
        heroSub: 'Experiências marcantes continuam disparando alerta, medo ou bloqueios no presente? O Match encontra 3 psicólogos experientes em trauma, com CRP ativo e sigilo total.',
        quizStepTitle: 'Como você sente que o passado ainda pesa hoje?',
        quizOptions: [
            { label: 'Lembranças intrusivas, pesadelos ou sensação constante de alerta', focus: 'alerta' },
            { label: 'Traumas em relações, infância ou histórico de abuso', focus: 'relacional' },
            { label: 'Dificuldade de confiar, dissociação ou bloqueios afetivos', focus: 'confianca' },
            { label: 'Quero um espaço seguro para falar sem ser apressado', focus: 'ritmo' }
        ],
        quizBaseQuery: 'tema=traumas',
        defaultFocus: 'alerta',
        whyHeading: 'Por que escolher apoio em trauma pelo Match Inteligente',
        whySubheading: 'Trabalhar feridas profundas exige preparo técnico do profissional e confiança genuína para não forçar reexposições.',
        whySteps: [
            {
                title: 'Especialistas que declaram atuação em Traumas',
                desc: 'Selecionamos psicólogos ativos com experiência no tema, alinhados também ao gênero de preferência e orçamento.'
            },
            {
                title: 'Escolha tranquila entre 3 finalistas',
                desc: 'Nada de rolar dezenas de perfis frios quando o assunto já mobiliza emoções difíceis.'
            },
            {
                title: 'Primeiro contato direto no WhatsApp',
                desc: 'Combine seu ritmo de início, formato de sessão e horários direto com o psicólogo escolhido.'
            }
        ],
        sampleHeading: 'Especialistas que atuam com Traumas na Yelo',
        sampleSubheading: 'Amostra rotativa de 3 psicólogos verificados no CRP experientes no cuidado a traumas. Faça o match para personalizar por preferência e valor.',
        sampleCtaLabel: 'Encontrar meus 3 psicólogos compatíveis →',
        signalsHeading: 'Sinais de que marcas traumáticas pedem acompanhamento',
        signalsSubheading: 'Mesmo quando você tenta "virar a página", o sistema nervoso muitas vezes continua reagindo como se o perigo estivesse ativo.',
        signals: [
            {
                title: 'Hipervigilância e corpo sempre em defesa',
                desc: 'Sustos intensos, tensão muscular crônica, sono agitado ou sensação de nunca poder baixar a guarda.'
            },
            {
                title: 'Gatilhos que trazem reações desproporcionais',
                desc: 'Cheiros, tons de voz ou conflitos cotidianos que disparam pânico, choro súbito ou congelamento.'
            },
            {
                title: 'Desconexão emocional e sensação de anestesia',
                desc: 'Sentir que observa a própria vida de fora ou evitar qualquer vínculo por medo de reviver dor parecida.'
            },
            {
                title: 'Culpa carregada por situações que você não escolheu',
                desc: 'Autoacusação persistente ligada a eventos da infância, acidentes ou relações abusivas.'
            }
        ],
        eeatHeading: 'Artigos e respostas de psicólogos sobre Trauma e Regulação Emocional',
        faqHeading: 'Dúvidas frequentes sobre terapia para traumas',
        faqs: [
            {
                q: 'Na primeira sessão já preciso contar detalhes do que aconteceu?',
                a: 'Não. Uma condução ética respeita os seus limites e começa construindo segurança emocional e recursos de regulação no presente antes de tocar em memórias difíceis.'
            },
            {
                q: 'Terapia online funciona para traumas e estresse pós-traumático?',
                a: 'Sim. Atender do próprio ambiente seguro muitas vezes ajuda o paciente a se sentir mais protegido durante sessões delicadas, com sigilo total regulamentado pelo CFP.'
            },
            {
                q: 'Qual abordagem trabalha melhor traumas?',
                a: 'TCC focada no trauma, Análise do Comportamento, Psicanálise e abordagens humanistas ajudam de formas diferentes. Se não souber escolher, o Match recomenda pelo seu estilo de preferência.'
            },
            {
                q: 'A Yelo cobra alguma taxa além do valor da sessão?',
                a: 'Não. O Match é gratuito para pacientes e todo acerto financeiro acontece diretamente com o psicólogo escolhido.'
            }
        ],
        ctaHeading: 'Encontre acolhimento seguro em menos de 1 minuto',
        ctaSubheading: 'Sem cadastro obrigatório, com sigilo e psicólogos verificados no CRP.',
        filterType: 'tema',
        filterValues: ['Traumas', 'Trauma'],
        contentKeywords: ['trauma', 'abuso', 'infância', 'infancia', 'medo', 'pânico', 'panico', 'culpa', 'bloqueio', 'ansiedade']
    },
    {
        slug: 'terapia-para-luto',
        navLabel: 'Terapia para Luto',
        seoTitle: 'Psicólogo para Luto Online com CRP Verificado | Yelo',
        metaDescription: 'Apoio psicológico online para elaboração do luto pelo Match Inteligente Yelo. Conecte-se a 3 psicólogos acolhedores em 1 minuto, sem lista fria.',
        schemaServiceName: 'Psicoterapia Online para Luto e Perdas',
        pillLabel: 'Match em Luto e Perdas • Psicólogos CRP',
        h1: 'Psicólogo para luto com escuta humana e respeito ao seu tempo',
        heroSub: 'Atravessar uma perda não segue prazos prontos nem exige pressa para "seguir em frente". Em 1 minuto conectamos você a 3 psicólogos preparados para acolher o luto.',
        quizStepTitle: 'Qual momento de perda você está atravessando hoje?',
        quizOptions: [
            { label: 'Falecimento de pessoa querida ou perda recente na família', focus: 'perda' },
            { label: 'Luto prolongado ou sentimento de que o tempo parou', focus: 'prolongado' },
            { label: 'Perda gestacional, ruptura de fase de vida ou separação', focus: 'transicao' },
            { label: 'Preciso falar abertamente sem medo de pesar nos outros', focus: 'escuta' }
        ],
        quizBaseQuery: 'tema=luto',
        defaultFocus: 'perda',
        whyHeading: 'Por que buscar apoio no luto pelo Match Inteligente',
        whySubheading: 'Durante a dor da perda, procurar profissional por conta própria costuma parecer uma tarefa impossível.',
        whySteps: [
            {
                title: 'Caminho leve em menos de 1 minuto',
                desc: 'Com poucas perguntas objetivas filtramos especialistas que atendem luto na sua faixa de valor e horário.'
            },
            {
                title: '3 psicólogos com CRP verificado',
                desc: 'Nada de catálogo frio e interminável. Você recebe 3 indicações preparadas para uma escuta respeitosa.'
            },
            {
                title: 'Conversa inicial simples no WhatsApp',
                desc: 'Sem cadastros longos nem intermediação financeira: você fala direto com o profissional escolhido.'
            }
        ],
        sampleHeading: 'Psicólogos que acompanham processos de Luto na Yelo',
        sampleSubheading: 'Amostra rotativa de 3 especialistas com CRP ativo que declaram atuação em luto. Faça o match para receber opções alinhadas ao seu orçamento.',
        sampleCtaLabel: 'Ver meus 3 psicólogos compatíveis →',
        signalsHeading: 'Quando a terapia acolhe melhor o processo de luto',
        signalsSubheading: 'Fazer terapia no luto não serve para apagar quem se foi, mas para aprender a sustentar a ausência sem adoecer sozinho.',
        signals: [
            {
                title: 'Sensação de precisar "ser forte" o tempo todo',
                desc: 'Quando amigos e parentes já voltaram à rotina, mas você sente que ainda precisa de espaço honesto para chorar e falar.'
            },
            {
                title: 'Culpa, raiva ou perguntas sem resposta',
                desc: 'Reviver últimos momentos, arrependimentos ou mudanças bruscas de sentido após a perda.'
            },
            {
                title: 'Isolamento, insônia e exaustão física',
                desc: 'Quando a saudade começa a impedir sono, trabalho ou vínculos de forma prolongada.'
            },
            {
                title: 'Lutos menos falados pela sociedade',
                desc: 'Perda gestacional, diagnóstico grave, separação longa ou perda de animal companheiro que também doem profundamente.'
            }
        ],
        eeatHeading: 'Conteúdos e respostas sobre Luto, Saudade e Elaboração Emocional',
        faqHeading: 'Dúvidas frequentes sobre terapia para luto',
        faqs: [
            {
                q: 'Existe um momento "certo" depois da perda para começar terapia?',
                a: 'Não há regra fixa. Algumas pessoas buscam apoio logo nas primeiras semanas; outras meses ou anos depois, quando percebem que a dor continuou travada.'
            },
            {
                q: 'O objetivo da terapia é fazer esquecer a pessoa que morreu?',
                a: 'De forma alguma. A psicoterapia ajuda a elaborar a dor e transformar a relação com a memória e com a própria continuidade da vida sem apagar histórias.'
            },
            {
                q: 'Posso fazer sessões apenas quando sentir conforto para falar por vídeo?',
                a: 'Sim. A frequência (semanal ou combinada conforme o caso) e horários são acertados diretamente entre você e o psicólogo.'
            },
            {
                q: 'Preciso pagar taxa para usar o Match da Yelo?',
                a: 'Não. O questionário é gratuito e sem cadastro obrigatório para ver resultados e conversar no WhatsApp.'
            }
        ],
        ctaHeading: 'Receba acolhimento em 1 minuto, sem pressa',
        ctaSubheading: 'Profissionais verificados no CRP e atendimento direto no WhatsApp.',
        filterType: 'tema',
        filterValues: ['Luto'],
        contentKeywords: ['luto', 'perda', 'saudade', 'morte', 'tristeza', 'vazio', 'dor', 'despedida', 'depress']
    }
];

const SPECIALTY_BY_SLUG = Object.fromEntries(SPECIALTY_PAGES.map((page) => [page.slug, page]));

module.exports = {
    SPECIALTY_PAGES,
    SPECIALTY_BY_SLUG
};
