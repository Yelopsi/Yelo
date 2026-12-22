import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  useWindowDimensions,
  View,
  LayoutAnimation,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRouter } from 'expo-router';
import YeloScrollView from '../../components/YeloScrollView';
import NativeSelectMenu, { type NativeSelectOption } from '../../components/NativeSelectMenu';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { fetchPublicNewPricingStatus, isMobileNewPricingActive } from '../../utils/pricingLaunch';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface FaqAction {
  label: string;
  route?: string;
  externalAction?: 'public_profile' | 'whatsapp_support';
}

interface FaqItem {
  id: string;
  q: string;
  keywords?: string;
  paragraphs: string[];
  bullets?: string[];
  tip?: string;
  actions?: FaqAction[];
}

interface FaqCategory {
  id: string;
  title: string;
  icon: string;
  subtitle: string;
  items: FaqItem[];
}

const QUICK_CHIPS = [
  { label: 'Preço', query: 'preço' },
  { label: 'Cancelar', query: 'cancelar' },
  { label: 'Pix', query: 'Pix' },
  { label: 'Avaliações', query: 'avaliações' },
  { label: 'Vídeo', query: 'vídeo' },
  { label: 'Matching', query: 'matching' },
  { label: 'Força do Perfil', query: 'Força do Perfil' },
  { label: 'XP e Medalhas', query: 'XP' },
  { label: 'Agenda', query: 'agenda' },
  { label: 'Fórum', query: 'fórum' },
];

function normalizeText(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function buildFaqCategories(isNewPricing: boolean): FaqCategory[] {
  const commissionItem: FaqItem = isNewPricing
    ? {
      id: 'comissao-por-sessao',
      q: 'Preciso pagar alguma comissão por paciente fechado?',
      keywords: 'comissao porcentagem repasse taxa sessao ganho intermediacao valor liquido',
      paragraphs: [
        'Não. A Yelo não cobra nenhum percentual nem taxa sobre as sessões que você realiza. Você pode usar o Plano Comunidade gratuitamente (para ferramentas internas de consultório e Fórum) ou assinar o Plano Essencial por valor fixo (para aparecer nos matches e receber pacientes).',
        'Todo o valor combinado com o paciente fica 100% com você, pago diretamente na forma que você preferir.',
      ],
      bullets: [
        'Sem intermediação financeira: o paciente paga direto para você (Pix, cartão, transferência ou recibo), fora da plataforma.',
        'Investimento previsível: como o valor da assinatura é fixo, quanto mais pacientes você fecha no mês, menor fica o custo proporcional por paciente.',
        'Autonomia na sua prática: você define livremente pacotes mensais, frequência semanal, condições sociais e política de faltas ou cancelamentos.',
      ],
      tip: 'Em muitos casos, apenas um paciente recorrente fechado já cobre o investimento da assinatura por vários meses seguidos.',
      actions: [
        { label: 'Ver Assinatura & Planos', route: 'assinatura' },
      ],
    }
    : {
      id: 'comissao-por-sessao',
      q: 'Preciso pagar alguma comissão por paciente fechado?',
      keywords: 'comissao porcentagem repasse taxa sessao ganho intermediacao valor liquido',
      paragraphs: [
        'Não. A Yelo cobra apenas a assinatura mensal fixa da plataforma, sem nenhuma comissão por paciente fechado ou taxa por sessão.',
        'Todo o valor combinado com o paciente fica 100% com você, pago diretamente na forma que você preferir.',
      ],
      bullets: [
        'Sem intermediação financeira: o paciente paga direto para você (Pix, cartão, transferência ou recibo), fora da plataforma.',
        'Investimento previsível: como o valor da assinatura é fixo, quanto mais pacientes você fecha no mês, menor fica o custo proporcional por paciente.',
        'Autonomia na sua prática: você define livremente pacotes mensais, frequência semanal, condições sociais e política de faltas ou cancelamentos.',
      ],
      tip: 'Em muitos casos, apenas um paciente recorrente fechado já cobre o investimento da assinatura por vários meses seguidos.',
      actions: [
        { label: 'Ver Assinatura & Planos', route: 'assinatura' },
      ],
    };

  const trialItem: FaqItem = isNewPricing
    ? {
      id: 'teste-gratis-7-dias',
      q: 'Como funciona o período de testes gratuito de 7 dias?',
      keywords: 'trial teste gratis 7 dias cartao credito gratuito experiencia liberacao',
      paragraphs: [
        'Na estrutura atual da Yelo, você escolhe entre o Plano Comunidade (gratuito e sem cartão, com agenda, financeiro, calculadora e Fórum) e o Plano Essencial (que libera sua página pública nas recomendações do Matching, métricas avançadas e Blog).',
        'Ao ativar o teste de 7 dias do Plano Essencial com cartão de crédito, seu perfil fica 100% ativo nos matches desde o primeiro dia, sem nenhuma cobrança durante a semana de experiência.',
      ],
      bullets: [
        'Acesso imediato ao Matching: seu perfil já é exibido para pacientes compatíveis enquanto o algoritmo calibra sua entrega.',
        'Sem limite de cliques: você pode receber quantos contatos no WhatsApp forem gerados durante o teste, sem cobrança extra.',
        'Liberdade antes da primeira fatura: a cobrança só ocorre após o término do 7º dia caso você mantenha a assinatura ativa.',
      ],
      tip: 'Para aproveitar melhor os 7 dias, complete foto, bio, valor da sessão e tags logo no primeiro dia. Assim o algoritmo já começa a recomendar seu perfil com máxima força.',
      actions: [
        { label: 'Ir para Assinatura & Planos', route: 'assinatura' },
        { label: 'Completar Meu Perfil', route: 'meu_perfil' },
      ],
    }
    : {
      id: 'teste-gratis-7-dias',
      q: 'Como funciona o período de testes gratuito de 7 dias?',
      keywords: 'trial teste gratis 7 dias cartao credito gratuito experiencia liberacao',
      paragraphs: [
        'Você tem 7 dias grátis para experimentar todas as funcionalidades da Yelo sem precisar cadastrar cartão de crédito e sem compromisso financeiro.',
        'Durante toda a semana de teste, seu perfil participa normalmente das recomendações do Matching e sua página pública fica acessível para receber cliques diretos no WhatsApp.',
      ],
      bullets: [
        'Sem cartão de crédito: basta completar o cadastro para liberar o período de avaliação gratuita.',
        'Acesso completo: além do Matching, você testa agenda pública, financeiro, calculadora de honorários, Blog, Fórum e métricas.',
        'Sem limite de contatos: todos os cliques no WhatsApp durante os 7 dias chegam normalmente para você.',
      ],
      tip: 'Para aproveitar melhor os 7 dias, complete foto, bio, valor da sessão e tags logo no primeiro dia. Assim o algoritmo já começa a recomendar seu perfil com máxima força.',
      actions: [
        { label: 'Ir para Assinatura & Planos', route: 'assinatura' },
        { label: 'Completar Meu Perfil', route: 'meu_perfil' },
      ],
    };

  const cancelAfterTrialItem: FaqItem = isNewPricing
    ? {
      id: 'cancelar-apos-teste',
      q: 'Tenho que fazer algo para cancelar se não quiser continuar após os 7 dias grátis?',
      keywords: 'cancelar trial vencimento cobranca automatica expiracao renovar encerrar',
      paragraphs: [
        'No Plano Comunidade gratuito você nunca precisa cancelar nada, pois não existe cobrança alguma.',
        'Se você ativou o teste de 7 dias do Plano Essencial com cartão de crédito e decidir não continuar, basta cancelar a renovação antes do 7º dia em Ajustes > Assinatura & Planos.',
      ],
      bullets: [
        'Cancelamento direto no painel: feito em poucos cliques em Ajustes > Assinatura & Planos, sem precisar ligar ou enviar e-mail.',
        'Dados preservados: mesmo após encerrar o teste do Plano Essencial, sua conta retorna ao Plano Comunidade gratuito com agenda, financeiro, Fórum e avaliações salvos.',
        'Sem multa ou taxa: não existe nenhuma penalidade ao cancelar antes do término da experiência.',
      ],
      tip: 'Se quiser testar com tranquilidade, anote a data de término que aparece em Ajustes > Assinatura & Planos para decidir no melhor momento.',
      actions: [
        { label: 'Conferir Status em Assinatura', route: 'assinatura' },
      ],
    }
    : {
      id: 'cancelar-apos-teste',
      q: 'Tenho que fazer algo para cancelar se não quiser continuar após os 7 dias grátis?',
      keywords: 'cancelar trial vencimento cobranca automatica expiracao renovar encerrar',
      paragraphs: [
        'Não precisa fazer absolutamente nada. Se você decidir não continuar após o período gratuito de 7 dias, seu acesso ao teste expira sozinho sem nenhuma cobrança automática.',
        'Não geramos boleto, fatura em aberto, pendência financeira nem necessidade de entrar em contato com o suporte para encerrar o teste.',
      ],
      bullets: [
        'Expiração automática: ao final do 7º dia, sua página pública apenas deixa de aparecer nas recomendações de match.',
        'Sem cobrança surpresa: como nenhum cartão é exigido no teste, nada será debitado.',
        'Cadastro preservado: suas informações, bio e avaliações continuam salvas caso decida ativar a assinatura mais tarde.',
      ],
      tip: 'Se quiser testar com tranquilidade, anote a data de término que aparece em Ajustes > Assinatura & Planos para decidir no melhor momento.',
      actions: [
        { label: 'Conferir Status em Assinatura', route: 'assinatura' },
      ],
    };

  const paymentItem: FaqItem = isNewPricing
    ? {
      id: 'formas-pagamento-assinatura',
      q: 'Como realizo o pagamento da assinatura e quais são as formas aceitas?',
      keywords: 'pix cartao credito pagar assinatura boleto valor mensalidade ciclo trimestral semestral',
      paragraphs: [
        'Acesse Ajustes > Assinatura & Planos para ativar ou gerenciar o Plano Essencial. Você pode escolher o ciclo que faz mais sentido para o momento do seu consultório, sempre sem comissão por sessão fechada.',
        'Os pagamentos são processados em ambiente seguro, com confirmação rápida e liberação imediata do seu perfil nas recomendações do Matching.',
      ],
      bullets: [
        'Ciclo Mensal (R$ 159/mês): renovação mês a mês para quem prefere flexibilidade máxima.',
        'Ciclo Trimestral (R$ 129/mês): economia mensal mantendo compromisso curto de 3 meses.',
        'Ciclo Semestral (R$ 99/mês): melhor custo mensal para quem busca fluxo contínuo de pacientes.',
        'Formas aceitas: Pix ou Cartão de Crédito recorrente (assinantes ativos antes de 01/01/2027 mantêm a condição original garantida enquanto a assinatura permanecer ativa).',
      ],
      tip: 'No cartão recorrente você evita que sua página pública fique pausada por esquecimento de renovação, mantendo o ritmo de recomendações do algoritmo.',
      actions: [
        { label: 'Abrir Assinatura & Planos', route: 'assinatura' },
      ],
    }
    : {
      id: 'formas-pagamento-assinatura',
      q: 'Como realizo o pagamento da assinatura e quais são as formas aceitas?',
      keywords: 'pix cartao credito pagar assinatura boleto valor mensalidade ciclo trimestral semestral',
      paragraphs: [
        'Acesse Ajustes > Assinatura & Planos para ativar ou gerenciar sua assinatura (atualmente R$ 99/mês, valor de lançamento sem comissão por sessão).',
        'O pagamento é processado em ambiente seguro e a liberação do seu perfil nas recomendações do Matching acontece assim que a confirmação é concluída.',
      ],
      bullets: [
        'Pix mensal: confirmação rápida, ideal para quem prefere controlar manualmente cada renovação.',
        'Cartão de Crédito recorrente: renovação automática para não interromper sua exibição nos matches.',
        'Nota fiscal e comprovantes: todo o histórico da assinatura fica organizado diretamente no seu painel.',
      ],
      tip: 'No cartão recorrente você evita que sua página pública fique pausada por esquecimento de renovação, mantendo o ritmo de recomendações do algoritmo.',
      actions: [
        { label: 'Abrir Assinatura & Planos', route: 'assinatura' },
      ],
    };

  const subscribeBeforeTrialEndItem: FaqItem = isNewPricing
    ? {
      id: 'assinar-antes-do-fim-trial',
      q: 'Posso assinar antes do fim dos 7 dias grátis ou devo esperar acabar?',
      keywords: 'assinar antes trial renovar antecipado dias restantes vigencia',
      paragraphs: [
        'Você pode fazer a escolha que for mais confortável. Durante os 7 dias grátis do Plano Essencial com cartão de crédito, sua página pública já aparece normalmente nos matches e a primeira cobrança só ocorre automaticamente ao final do 7º dia.',
        'Se quiser mudar o ciclo de cobrança (Mensal, Trimestral ou Semestral) ou optar pelo pagamento via Pix antes do término, basta ajustar diretamente em Ajustes > Assinatura & Planos.',
      ],
      bullets: [
        'Continuidade sem pausas: ativar antes do vencimento evita que seu perfil fique fora das recomendações mesmo por algumas horas.',
        'Dias restantes aproveitados: antecipar a ativação não desperdiça o período gratuito que ainda estava disponível.',
        'Liberdade para aguardar: se preferir observar o desempenho até o último dia, também é perfeitamente tranquilo esperar mais perto do vencimento.',
      ],
      tip: 'Acompanhe os números de visitas e aparições em Clínica > Métricas & Mercado durante o teste para decidir com base em dados reais do seu perfil.',
      actions: [
        { label: 'Ver Meu Plano Atual', route: 'assinatura' },
        { label: 'Acompanhar Métricas', route: 'analytics' },
      ],
    }
    : {
      id: 'assinar-antes-do-fim-trial',
      q: 'Posso assinar antes do fim dos 7 dias grátis ou devo esperar acabar?',
      keywords: 'assinar antes trial renovar antecipado dias restantes vigencia',
      paragraphs: [
        'Você escolhe o momento que preferir. Enquanto o teste gratuito estiver ativo, sua página pública já aparece normalmente para pacientes compatíveis.',
        'Se você já validou a plataforma e decidiu continuar, pode assinar antes do vencimento sem perder os dias restantes, pois eles são considerados no cálculo da vigência.',
      ],
      bullets: [
        'Continuidade sem pausas: ativar antes do vencimento evita que seu perfil fique fora das recomendações mesmo por algumas horas.',
        'Dias restantes aproveitados: antecipar a ativação não desperdiça o período gratuito que ainda estava disponível.',
        'Liberdade para aguardar: se preferir observar o desempenho até o último dia, também é perfeitamente tranquilo esperar mais perto do vencimento.',
      ],
      tip: 'Acompanhe os números de visitas e aparições em Clínica > Métricas & Mercado durante o teste para decidir com base em dados reais do seu perfil.',
      actions: [
        { label: 'Ver Meu Plano Atual', route: 'assinatura' },
        { label: 'Acompanhar Métricas', route: 'analytics' },
      ],
    };

  const fidelityItem: FaqItem = isNewPricing
    ? {
      id: 'fidelidade-multa',
      q: 'Existe fidelidade, carência ou multa de cancelamento?',
      keywords: 'fidelidade carencia multa contrato cancelamento burocracia sair',
      paragraphs: [
        'Não existe multa de cancelamento, carência nem burocracia. Você tem autonomia total para cancelar a renovação diretamente pelo painel em Ajustes > Assinatura & Planos, sem precisar ligar, justificar ou falar com atendente.',
        'Ao cancelar a renovação do Plano Essencial (seja mensal, trimestral ou semestral), seu perfil público continua visível nos matches até o último dia do período já pago.',
      ],
      bullets: [
        'Sem multa rescisória: o cancelamento apenas interrompe a próxima renovação automática.',
        'Exibição garantida até o fim do ciclo: você usa tudo o que já pagou normalmente até o vencimento.',
        'Transição automática para o gratuito: após o período pago, sua conta retorna ao Plano Comunidade (gratuito), mantendo agenda, financeiro, calculadora e Fórum.',
      ],
      tip: 'Se você vai apenas viajar ou reduzir atendimentos por um período, cancelar a renovação e retornar depois é simples e mantém todo o seu histórico intacto.',
      actions: [
        { label: 'Gerenciar Assinatura', route: 'assinatura' },
      ],
    }
    : {
      id: 'fidelidade-multa',
      q: 'Existe fidelidade, carência ou multa de cancelamento?',
      keywords: 'fidelidade carencia multa contrato cancelamento burocracia sair',
      paragraphs: [
        'Não existe fidelidade, carência nem multa de cancelamento. A assinatura é mensal e você tem liberdade total para cancelar a renovação diretamente pelo painel em Ajustes > Assinatura & Planos.',
        'Ao cancelar, não há nenhuma cobrança adicional e seu perfil continua visível até o último dia do período já pago.',
      ],
      bullets: [
        'Zero burocracia: o cancelamento é feito diretamente na tela de Assinatura & Planos.',
        'Vigência respeitada: você aproveita todos os dias restantes do mês já pago normalmente.',
        'Sem letras miúdas: não exigimos aviso prévio de 30 dias nem taxa de saída.',
      ],
      tip: 'Se você vai apenas viajar ou reduzir atendimentos por um período, cancelar a renovação e retornar depois é simples e mantém todo o seu histórico intacto.',
      actions: [
        { label: 'Gerenciar Assinatura', route: 'assinatura' },
      ],
    };

  const returnAfterCancelItem: FaqItem = isNewPricing
    ? {
      id: 'voltar-depois-de-cancelar',
      q: 'Se eu cancelar e decidir voltar meses depois, perco meu perfil e minhas avaliações?',
      keywords: 'reativar voltar historico avaliacoes perdidos conta inativa dados salvos',
      paragraphs: [
        'Não perde nada. Ao encerrar o Plano Essencial, sua conta passa automaticamente para o Plano Comunidade (gratuito). Você continua entrando normalmente com o mesmo login e mantendo todo o seu histórico organizado.',
        'Apenas a exibição pública do seu perfil nas recomendações do Matching fica pausada até você decidir reativar.',
      ],
      bullets: [
        'O que permanece salvo: foto, biografia, tags, vídeo de apresentação, artigos publicados no Blog, avaliações recebidas, XP, nível e medalhas.',
        'Ferramentas que seguem liberadas: agenda clínica, gestão de pacientes, controle financeiro, calculadora de honorários e participação no Fórum.',
        'Reativação imediata: assim que você reativa o plano, sua vitrine volta a participar das recomendações com toda a autoridade já construída.',
      ],
      tip: 'Atenção: para quem era assinante antes de 01/01/2027, cancelar e reativar meses depois aplica os valores vigentes do Plano Essencial na data do retorno.',
      actions: [
        { label: 'Ver Assinatura & Planos', route: 'assinatura' },
      ],
    }
    : {
      id: 'voltar-depois-de-cancelar',
      q: 'Se eu cancelar e decidir voltar meses depois, perco meu perfil e minhas avaliações?',
      keywords: 'reativar voltar historico avaliacoes perdidos conta inativa dados salvos',
      paragraphs: [
        'Não perde nada. Todo o seu histórico construído na plataforma fica salvo com segurança na sua conta para quando fizer sentido retomar a captação de pacientes.',
        'Enquanto estiver sem assinatura ativa, apenas a exibição da sua página pública nas recomendações do Matching fica pausada.',
      ],
      bullets: [
        'O que permanece salvo: foto, biografia, tags, vídeo de apresentação, artigos publicados no Blog, avaliações recebidas, XP, nível e medalhas.',
        'Retorno rápido: basta fazer login com o mesmo e-mail e senha e reativar em Ajustes > Assinatura & Planos.',
        'Reativação imediata: assim que você reativa o plano, sua vitrine volta a participar das recomendações com toda a autoridade já construída.',
      ],
      tip: 'Mesmo se precisar pausar por agenda cheia, suas avaliações e artigos continuam preservados, evitando ter que recomeçar do zero.',
      actions: [
        { label: 'Ver Assinatura & Planos', route: 'assinatura' },
      ],
    };

  const extra2027Items: FaqItem[] = isNewPricing
    ? [
      {
        id: 'diferenca-comunidade-essencial',
        q: 'Qual a diferença entre o Plano Comunidade (Gratuito) e o Plano Essencial?',
        keywords: 'plano comunidade gratuito essencial diferenca comparacao recursos freemium',
        paragraphs: [
          'A Yelo oferece dois planos pensados para momentos diferentes do consultório, e em ambos não existe nenhuma comissão por sessão fechada.',
          'Você pode começar organizando sua rotina clínica gratuitamente e ativar a captação de pacientes quando quiser expandir sua agenda:',
        ],
        bullets: [
          'Plano Comunidade (Gratuito): inclui agenda clínica, gestão de pacientes, controle financeiro, calculadora de honorários e participação no Fórum de Discussão sem custo mensal e sem cartão. O perfil público não é exibido nos matches.',
          'Plano Essencial: inclui tudo do Plano Comunidade mais exibição no algoritmo de Matching Inteligente, página pública personalizada com botão direto de WhatsApp, métricas de mercado, análise de favoritos e publicação no Blog.',
          'Ciclos do Plano Essencial: Mensal (R$ 159/mês), Trimestral (R$ 129/mês) ou Semestral (R$ 99/mês), com liberdade para trocar ou cancelar a renovação pelo painel.',
        ],
        tip: 'Mesmo no Plano Comunidade, você já pode deixar seu perfil completo e pronto. Assim, quando ativar o Plano Essencial, sua página entra nos matches imediatamente.',
        actions: [
          { label: 'Comparar em Assinatura & Planos', route: 'assinatura' },
        ],
      },
      {
        id: 'assinante-antigo-valor-legado',
        q: 'Sou assinante anterior a 2027. O valor da minha assinatura vai mudar?',
        keywords: 'assinante antigo legado 2027 reajuste aumento preco garantido 99 fundador',
        paragraphs: [
          'Não. Quem já estava com a assinatura ativa antes de 01/01/2027 mantém automaticamente a condição original garantida, sem reajuste surpresa pela mudança de tabela.',
          'Esse benefício é uma forma de reconhecer os profissionais que acreditaram e construíram a Yelo desde o início.',
        ],
        bullets: [
          'Manutenção automática: não é necessário preencher nenhum pedido ou ativar cupom para manter o valor antigo.',
          'Requisito único: basta manter a assinatura ativa e com o pagamento em dia.',
          'Em caso de cancelamento e retorno futuro: se a assinatura for encerrada e reativada meses depois, valem os ciclos vigentes do Plano Essencial no momento da reativação.',
        ],
        tip: 'Se você utiliza Pix mensal, fique atento à data de vencimento em Ajustes > Assinatura & Planos para não interromper acidentalmente sua condição garantida.',
        actions: [
          { label: 'Conferir Meu Plano', route: 'assinatura' },
        ],
      },
      ]
    : [];

  return [
    {
      id: 'primeiros-passos',
      title: 'Primeiros Passos',
      icon: '🧭',
      subtitle: 'Acesso ao painel, fluxo de pacientes e visão geral',
      items: [
        {
          id: 'como-funciona-encaminhamento',
          q: 'Como funciona o encaminhamento de pacientes na Yelo?',
          keywords: 'match questionario whatsapp encaminhamento fluxo pacientes google seo blog perguntas link instagram favoritos busca organica',
          paragraphs: [
            'Na Yelo, o caminho principal é o Matching Inteligente, mas o paciente pode encontrar você e clicar no seu WhatsApp por vários canais integrados:',
          ],
          bullets: [
            'Questionário de Matching: o paciente responde a um breve questionário (temas, abordagem, modalidade e faixa de valor) e o algoritmo recomenda os psicólogos mais compatíveis.',
            'Buscas no Google e em IAs (SEO orgânico): sua página pública e nossas páginas de especialidades (como terapia online, ansiedade, casal e abordagens) são indexadas para atrair pacientes que pesquisam por ajuda fora da plataforma.',
            'Artigos no Blog da Yelo: cada texto publicado leva sua assinatura com link direto para o seu perfil, permitindo que leitores que se identifiquem com sua escrita chamem você no WhatsApp.',
            'Perguntas da Comunidade: ao responder dúvidas reais enviadas por pacientes, seu perfil aparece vinculado à resposta tanto na página de Perguntas quanto nas buscas do Google.',
            'Favoritos e Conta do Paciente: pacientes cadastrados podem salvar seu perfil nos favoritos para comparar com calma e retomar o contato depois pelo site ou aplicativo.',
            'Link direto da sua Página Pública: você pode usar o link do seu perfil na bio do Instagram, no cartão de visita ou em indicações como sua vitrine profissional completa (com foto, bio, vídeo, avaliações e próximo horário).',
          ],
          tip: 'Sem intermediários e sem comissão: em qualquer um desses canais, toda a conversa, agendamento e pagamento das sessões acontecem diretamente entre você e o paciente.',
          actions: [
            { label: 'Revisar Meu Perfil', route: 'meu_perfil' },
            { label: 'Ver Visão Geral', route: 'index' },
          ],
        },
        {
          id: 'nao-encontro-menus',
          q: 'Não encontro os menus "Clínica", "Evolução" ou "Ajustes". O que fazer?',
          keywords: 'menu login site oficial entrar dashboard navegacao app celular',
          paragraphs: [
            'Confira primeiro se você acessou pelo endereço oficial https://www.yelopsi.com.br (ou pelo app oficial Yelo) e entrou usando o mesmo e-mail e senha do cadastro, pois alguns profissionais acabam entrando em plataformas com nomes parecidos.',
            'No computador, os hubs aparecem na barra lateral esquerda. No celular e no aplicativo, a navegação fica concentrada nos ícones da barra inferior, e ao tocar em um hub você vê todos os atalhos daquela área:',
          ],
          bullets: [
            'Início: visão geral de métricas, comparativo com colegas e tarefas rápidas do dia.',
            'Clínica: Meus Pacientes (Agenda), Financeiro, Manual de Conversão, Segurança na Clínica, Análise de Favoritos, Métricas & Mercado e Calculadora de Honorários.',
            'Evolução: Histórico de Contatos, Fórum de Discussão, Meus Posts (Blog), Perguntas da Comunidade, Comunidade Yelo e Minha Jornada (XP).',
            'Ajustes: Meu Perfil, Meu Perfil Público, Assinatura & Planos, Central de Ajuda, Fale com a Yelo e Melhorias da Plataforma.',
          ],
          tip: 'Se ainda assim algum menu parecer diferente ou travado, faça logout e entre novamente. Persistindo a dúvida, envie um print pela aba Ajustes > Fale com a Yelo.',
          actions: [
            { label: 'Ir para Visão Geral', route: 'index' },
            { label: 'Falar com o Suporte', route: 'fale_com_a_yelo' },
          ],
        },
        {
          id: 'ver-pagina-como-paciente',
          q: 'Como posso ver minha página exatamente como o paciente enxerga?',
          keywords: 'perfil publico pagina publica link visualizar visitante vitrine',
          paragraphs: [
            'Vá em Ajustes > Meu Perfil Público para abrir sua vitrine exatamente do mesmo jeito que um paciente vê quando chega pelo Matching, pelo Google ou por um link compartilhado.',
            'Antes de divulgar seu link, vale fazer uma leitura crítica se colocando no lugar de quem está buscando ajuda pela primeira vez:',
          ],
          bullets: [
            'Foto e primeira impressão: verifique se o rosto está nítido, bem iluminado e com expressão acolhedora.',
            'As 2 primeiras linhas da bio: avalie se o texto começa falando da demanda do paciente ou apenas do seu currículo.',
            'Valor e clareza: confira se o valor de referência está visível e se a primeira conversa gratuita aparece destacada (caso ofereça).',
            'Prova social e disponibilidade: observe suas avaliações, vídeo de apresentação e o selo de "Próximo horário" da Agenda Pública.',
          ],
          tip: 'Sempre que atualizar sua bio, foto ou tags em Ajustes > Meu Perfil, abra novamente o Perfil Público no celular, pois a maioria dos pacientes acessa pelo smartphone.',
          actions: [
            { label: 'Abrir Meu Perfil Público', externalAction: 'public_profile' },
            { label: 'Editar em Meu Perfil', route: 'meu_perfil' },
          ],
        },
        commissionItem,
      ],
    },
    {
      id: 'assinatura',
      title: 'Assinatura e Cancelamento',
      icon: '⭐',
      subtitle: 'Teste grátis, pagamentos no Pix ou Cartão, fidelidade e retorno',
      items: [
        trialItem,
        cancelAfterTrialItem,
        paymentItem,
        subscribeBeforeTrialEndItem,
        fidelityItem,
        returnAfterCancelItem,
        ...extra2027Items,
      ],
    },
    {
      id: 'avaliacoes',
      title: 'Avaliações e Depoimentos',
      icon: '🌟',
      subtitle: 'Como pedir, importar do Google e aumentar sua conversão',
      items: [
        {
          id: 'avaliacoes-obrigatorias',
          q: 'Ter avaliações no perfil é obrigatório para aparecer nos matches?',
          keywords: 'estrelas avaliacao obrigatorio aparecer match conversao prova social',
          paragraphs: [
            'Não é obrigatório. Você já aparece normalmente nas recomendações do Matching e pode receber contatos no WhatsApp mesmo com zero avaliações.',
            'No entanto, na hora de decidir para qual psicólogo mandar mensagem, as avaliações funcionam como prova social poderosa e ajudam o paciente a dar o primeiro passo com mais segurança:',
          ],
          bullets: [
            'Mais confiança imediata: quem busca terapia pela primeira vez costuma priorizar perfis com pelo menos 1 ou 2 relatos visíveis.',
            'Impacto na conversão: avaliações aumentam a taxa de clique no botão do WhatsApp entre as pessoas que abrem sua página.',
            'Pontuação na Força do Perfil: o pilar Avaliações soma até 10 pontos e evolui progressivamente até 5 avaliações reais.',
          ],
          tip: 'Comece com uma meta simples: conseguir suas primeiras 2 avaliações nesta semana. Esse primeiro passo já muda bastante a percepção da sua página pública.',
          actions: [
            { label: 'Gerenciar Avaliações em Meu Perfil', route: 'meu_perfil' },
            { label: 'Ver Força do Perfil', route: 'analytics' },
          ],
        },
        {
          id: 'link-pedir-avaliacoes',
          q: 'Onde encontro o link para pedir avaliações se atendo apenas online (sem consultório físico)?',
          keywords: 'link avaliacao pedir depoimento online google meu negocio endereco copiar',
          paragraphs: [
            'Você não precisa ter consultório físico, endereço público nem ficha no Google Meu Negócio. A Yelo possui um sistema próprio de avaliações integrado diretamente à sua página pública.',
            'Para compartilhar com quem você deseja convidar a avaliar seu trabalho, siga este passo a passo:',
          ],
          bullets: [
            '1. Acesse Ajustes > Meu Perfil no painel.',
            '2. Toque no botão Copiar Link no topo da página.',
            '3. Envie o link pelo WhatsApp com uma mensagem breve e sem pressão, explicando que basta entrar com a conta Google para deixar a avaliação.',
          ],
          tip: 'Se quiser facilitar ainda mais, mande algo simples como: "Se você se sentir confortável em deixar uma breve avaliação sobre como tem sido nosso trabalho, isso ajuda outras pessoas a encontrarem meu atendimento com mais segurança."',
          actions: [
            { label: 'Abrir Meu Perfil e Copiar Link', route: 'meu_perfil' },
          ],
        },
        {
          id: 'avaliacoes-fora-da-yelo',
          q: 'As avaliações precisam ser apenas de pacientes que vieram pela Yelo?',
          keywords: 'pacientes antigos fora da plataforma depoimentos externos particular',
          paragraphs: [
            'Não. Qualquer paciente atual ou antigo que você atende ou já atendeu fora da plataforma pode deixar um relato normalmente pelo link da sua página pública.',
            'Isso permite trazer para a Yelo a reputação clínica que você já construiu ao longo da sua trajetória, sem depender apenas dos primeiros atendimentos vindos da plataforma.',
          ],
          bullets: [
            'Pacientes particulares atuais ou antigos: podem avaliar normalmente, desde que façam login com a conta Google.',
            'Respeito à voluntariedade: o pedido deve ser sempre opcional, preservando o vínculo terapêutico e a ética profissional.',
            'Sigilo clínico garantido: o paciente pode comentar apenas sobre acolhimento, pontualidade e clareza do atendimento, sem expor detalhes pessoais ou diagnósticos.',
          ],
          tip: 'Uma boa prática é lembrar que o avaliador não precisa relatar o motivo da terapia; um comentário curto sobre a experiência já gera muita confiança.',
          actions: [
            { label: 'Copiar Link em Meu Perfil', route: 'meu_perfil' },
          ],
        },
        {
          id: 'recem-formado-primeiras-avaliacoes',
          q: 'Sou recém-formado e só atendi na clínica-escola. Como consigo minhas primeiras avaliações?',
          keywords: 'recem formado clinica escola iniciante primeiras avaliacoes colegas supervisor',
          paragraphs: [
            'Se você está começando agora na clínica particular e ainda não quer pedir relatos a pacientes da clínica-escola, é possível construir suas primeiras referências de forma ética usando sua rede acadêmica e profissional.',
            'Convidar 1 ou 2 pessoas que conhecem de perto sua postura e dedicação ajuda a eliminar a barreira do perfil em branco até chegarem os primeiros pacientes da Yelo:',
          ],
          bullets: [
            'Supervisores clínicos: podem relatar sua responsabilidade ética, escuta qualificada e compromisso com os casos acompanhados.',
            'Colegas de profissão ou formação: podem compartilhar percepções sobre sua dedicação, estudo contínuo e condução profissional.',
            'Parceiros de estágio ou projetos: trazem credibilidade inicial sobre sua organização, acolhimento e seriedade.',
          ],
          tip: 'Mantenha sempre o sigilo profissional previsto no Código de Ética do CFP: toda avaliação deve ser voluntária e livre de qualquer exposição de casos clínicos ou dados sensíveis.',
          actions: [
            { label: 'Ir para Meu Perfil', route: 'meu_perfil' },
          ],
        },
        {
          id: 'importar-google-meu-negocio',
          q: 'Consigo importar as avaliações que já tenho no Google Meu Negócio?',
          keywords: 'google meu negocio gmb importar sincronizar reviews nota estrelas',
          paragraphs: [
            'Sim. Se você já possui uma ficha no Google Meu Negócio (Perfil da Empresa no Google) com avaliações de pacientes, não precisa pedir tudo de novo do zero.',
            'A Yelo permite sincronizar essas avaliações diretamente para sua página pública e somá-las ao desempenho do seu perfil:',
          ],
          bullets: [
            'Como ativar: acesse Ajustes > Meu Perfil e procure a seção de integração com o Google Meu Negócio.',
            'Exibição unificada: as avaliações importadas reforçam a credibilidade da sua vitrine logo abaixo da sua apresentação.',
            'Peso na Força do Perfil: tanto as avaliações nativas da Yelo quanto as sincronizadas do Google contam pontos no pilar Avaliações (até 10 pontos).',
          ],
          tip: 'Mesmo com a integração do Google ativa, vale continuar compartilhando seu link nativo da Yelo para acumular avaliações nos dois canais.',
          actions: [
            { label: 'Sincronizar em Meu Perfil', route: 'meu_perfil' },
          ],
        },
        {
          id: 'seguranca-controle-avaliacoes',
          q: 'Como funciona o controle, edição e segurança das avaliações na página?',
          keywords: 'google login spam editar avaliacao autenticidade seguranca denuncia',
          paragraphs: [
            'Qualquer pessoa com o link da sua página pública pode registrar uma avaliação, mas a Yelo aplica camadas de autenticação para proteger sua reputação contra spam, relatos automatizados ou perfis falsos.',
            'Veja como o processo funciona tanto para quem avalia quanto para você:',
          ],
          bullets: [
            'Autenticação obrigatória com Google: só quem está conectado a uma conta Google real consegue publicar uma avaliação.',
            'Edição pelo próprio avaliador: se a pessoa quiser complementar ou atualizar o depoimento depois, pode editar a própria avaliação sem criar comentários duplicados.',
            'Proteção contra abusos: se identificar qualquer relato ofensivo, falso ou que viole o respeito profissional, acione nossa equipe com os prints para análise imediata.',
          ],
          tip: 'Você também pode usar a Central de Ajuda ou o WhatsApp do suporte sempre que precisar tirar dúvidas sobre uma avaliação recebida.',
          actions: [
            { label: 'Falar com a Equipe Yelo', route: 'fale_com_a_yelo' },
          ],
        },
      ],
    },
    {
      id: 'matching-metricas',
      title: 'Matching, Métricas e Algoritmo',
      icon: '📊',
      subtitle: 'Como o algoritmo escolhe os perfis, Força do Perfil e indicadores',
      items: [
        {
          id: 'como-funciona-algoritmo-match',
          q: 'Como funciona o algoritmo de Matching da Yelo?',
          keywords: 'algoritmo match pontuacao tags sinonimos densidade rotatividade evolucao feedback fechamento sinais relevancia trafego pago anuncios captacao qualificacao investimento',
          paragraphs: [
            'O algoritmo de Matching da Yelo não é um filtro estático: ele está em constante evolução. A cada novo paciente que chega e a cada feedback que os psicólogos registram sobre os contatos recebidos (se a mensagem chegou, se o paciente iniciou a terapia ou por que não fechou), o sistema aprende o que gera conexões reais e calibra continuamente tanto as recomendações quanto as campanhas de captação.',
            'O trabalho de encontrar um bom paciente começa antes mesmo do questionário e cruza diversos sinais ao longo de toda a jornada para aumentar a chance de sugerir o psicólogo certo para cada pessoa:',
          ],
          bullets: [
            'Qualificação desde a captação (tráfego pago e buscas): já nos anúncios e canais de aquisição utilizamos critérios de segmentação, intenção de busca e perfil de investimento para atrair pessoas mais preparadas para iniciar terapia e com maior aderência financeira às faixas de valor praticadas na plataforma.',
            'Temas de atuação e sinônimos: cruzamos o que o paciente relata no questionário com suas tags e termos relacionados. Marcar temas em excesso dilui a densidade de especialidade; por isso, priorize as demandas em que você realmente mais atua.',
            'Compatibilidade clínica, logística e financeira: analisamos abordagem terapêutica, modalidade (online ou presencial por cidade e bairro), faixa de valor compatível com a capacidade de investimento do paciente, preferências de gênero e práticas afirmativas.',
            'Qualidade e sinais do perfil: informações complementares como preenchimento completo do cadastro, clareza da biografia, avaliações visíveis, vídeo de apresentação, horários cadastrados na Agenda Pública e participação ativa na plataforma (Blog, Fórum e Perguntas da Comunidade) fortalecem a relevância do seu perfil nas sugestões.',
            'Aprendizado com feedbacks reais: quanto mais os psicólogos informam o retorno dos contatos recebidos, mais inteligente o motor fica para direcionar pacientes com maior probabilidade de aderência e fechamento e para refinar o público alcançado pelos anúncios.',
            'Equilíbrio de exposição: aplicamos regras de distribuição justa para evitar que apenas os mesmos perfis concentrem todas as recomendações e para dar tração também a profissionais recém-chegados ou com perfil bem estruturado.',
          ],
          tip: 'Responder aos links de feedback e manter seu perfil atualizado ajuda diretamente o algoritmo a entender qual é o seu paciente ideal e a recomendar você nos momentos certos.',
          actions: [
            { label: 'Ajustar Tags e Abordagem', route: 'meu_perfil' },
            { label: 'Ver Métricas & Mercado', route: 'analytics' },
          ],
        },
        {
          id: 'diferenca-aparicoes-visitas-cliques',
          q: 'Qual a diferença entre "Aparições em Matches", "Visitas na Página" e "Cliques no WhatsApp"?',
          keywords: 'metricas aparicoes matches visibilidade busca visitas acesso direto cliques taxa conversao analytics',
          paragraphs: [
            'Na Yelo não existe uma busca aberta genérica de catálogo: os pacientes chegam até você pelas recomendações do Matching Inteligente ou por acesso direto à sua página pública (via Google, Blog, Perguntas da Comunidade, favoritos ou link compartilhado). Os três indicadores mostram essa jornada até o contato:',
          ],
          bullets: [
            'Aparições em Matches (exibido como "Visibilidade na Busca" em Métricas & Mercado): quantas vezes o algoritmo selecionou e apresentou o seu perfil entre as recomendações para pacientes que concluíram o questionário de match.',
            'Visitas na Página: quantas vezes sua página pública foi aberta para leitura da biografia completa, valores, vídeo de apresentação e avaliações. Esse número soma tanto pacientes vindos do match quanto acessos diretos (Google, artigos no Blog, Perguntas da Comunidade, favoritos ou seu link compartilhado).',
            'Cliques no WhatsApp: intenção direta de contato, mostrando quantas pessoas clicaram no botão do WhatsApp na sua página para iniciar conversa com você.',
          ],
          tip: 'Como as visitas também contabilizam acessos diretos além dos matches, é perfeitamente normal ter mais visitas na página do que aparições em matches quando você divulga seu link, publica no Blog ou responde em Perguntas da Comunidade.',
          actions: [
            { label: 'Abrir Métricas & Mercado', route: 'analytics' },
          ],
        },
        {
          id: 'forca-do-perfil-formula',
          q: 'O que é a "Força do Perfil" (0% a 100%) e como atingir nota máxima?',
          keywords: 'forca do perfil radar porcentagem comparativo pilares nota pontuacao',
          paragraphs: [
            'A Força do Perfil é um indicador prático de competitividade da sua vitrine. Ela aparece no gráfico radar em Clínica > Métricas & Mercado e também no comparativo com colegas na Visão Geral.',
            'A nota vai de 0% a 100% somando 5 pilares independentes (até 10 pontos em cada um, totalizando 50 pontos):',
          ],
          bullets: [
            '1. Perfil Completo (0 a 10 pts): preenchimento dos 14 dados essenciais (foto, nome, CRP, telefone, CEP/cidade/UF, gênero, bio, valor, temas, abordagens, modalidade e turnos).',
            '2. Avaliações (0 a 10 pts): média e volume das avaliações nativas da Yelo e sincronizadas do Google Meu Negócio (atinge força progressiva até 5 avaliações).',
            '3. Engajamento / Comunidade (0 a 10 pts): combina seu XP acumulado na plataforma e suas respostas em Perguntas da Comunidade.',
            '4. Artigos no Blog (0 a 10 pts): evolui conforme você publica textos no Blog da Yelo (pontuação máxima a partir de 5 artigos).',
            '5. Recursos de Atração (0 a 10 pts): Vídeo de Apresentação (+4 pts), Agenda Pública com horários futuros (+4 pts), Redes Sociais (+1 pt) e 1ª Conversa Gratuita ativa (+1 pt).',
          ],
          tip: 'Não tente melhorar os 5 pilares de uma só vez. Olhe o gráfico radar, escolha o pilar com a menor nota hoje e faça um ajuste focado nele.',
          actions: [
            { label: 'Ver Meu Radar em Métricas', route: 'analytics' },
            { label: 'Completar Meu Perfil', route: 'meu_perfil' },
          ],
        },
        {
          id: 'sem-mensagens-primeira-semana',
          q: 'Não recebi mensagens na primeira semana. A plataforma não funcionou para mim?',
          keywords: 'primeira semana sem contato paciencia aprendizado algoritmo 30 dias diagnostico',
          paragraphs: [
            'Não necessariamente. Os primeiros 7 dias correspondem à fase inicial de aprendizado do algoritmo e de coleta das primeiras impressões do seu perfil frente às demandas que chegam.',
            'Para fazer um diagnóstico justo, vale separar duas etapas bem diferentes da jornada do paciente:',
          ],
          bullets: [
            'Alcance (aparições em matches e visitas): se ainda está baixo, revise suas tags, faixa de valor, modalidade e horários atendidos para verificar se não estão restritivos demais.',
            'Conversão (visitas sem clique no WhatsApp): se as pessoas já abrem seu perfil mas não chamam, o ajuste costuma estar na foto, nas 2 primeiras linhas da bio, no valor "A combinar", na falta de avaliações ou na ausência de vídeo e agenda.',
            'Janela ideal de leitura: um ciclo completo de 30 dias com o perfil bem estruturado oferece uma base muito mais real do potencial da sua região, abordagem e valor de sessão.',
          ],
          tip: 'Se quiser ajuda para diagnosticar seus primeiros números, envie uma mensagem em Ajustes > Fale com a Yelo que nossa equipe revisa seu perfil com você.',
          actions: [
            { label: 'Checar Visitas vs. Cliques', route: 'analytics' },
            { label: 'Revisar Meu Perfil', route: 'meu_perfil' },
          ],
        },
        {
          id: 'muitas-visitas-poucos-cliques',
          q: 'Meu perfil tem bastante visita, mas poucos cliques no WhatsApp. O que pode estar travando?',
          keywords: 'visitas sem clique conversao trava bio foto preco avaliacao ajustar melhorar destravar o que fazer',
          paragraphs: [
            'Quando o paciente abre sua página e sai sem clicar no WhatsApp, o bloqueio quase sempre acontece na etapa de confiança ou de clareza. Veja os 6 principais travamentos e o que ajustar na prática em cada um:',
          ],
          bullets: [
            'Foto de perfil distante, escura ou muito formal: troque por uma foto bem iluminada, enquadrada do peito para cima, olhando para a câmera com expressão acolhedora e fundo limpo.',
            'As 2 primeiras linhas da bio focam em currículo e diplomas: reescreva a abertura acolhendo diretamente a dor ou o alívio que o paciente busca (e cite a primeira conversa gratuita, se oferecer). Deixe títulos, pós-graduações e instituições para o final do texto.',
            'Valor configurado como "A combinar": defina um valor de referência visível em Ajustes > Meu Perfil. O preço transparente reduz o constrangimento de perguntar e aumenta a taxa de clique qualificado (você continua livre para negociar pacotes ou descontos no WhatsApp).',
            'Nenhuma avaliação visível na página: copie o link do seu perfil em Ajustes > Meu Perfil e peça 1 ou 2 relatos breves para pacientes atuais, ex-pacientes ou colegas que conhecem sua ética, ou sincronize suas avaliações do Google Meu Negócio.',
            'Ausência de Vídeo de Apresentação: grave um vídeo curto de 30 a 60 segundos com o próprio celular, em boa luz, explicando com naturalidade como você conduz a primeira sessão. Ver e ouvir você reduz muito o receio de mandar a primeira mensagem.',
            'Agenda Pública sem horários futuros: cadastre seus próximos horários disponíveis em Clínica > Meus Pacientes (Agenda) para ativar a pílula de "Próximo horário" na sua página pública, passando senso imediato de disponibilidade.',
          ],
          tip: 'Faça os ajustes na ordem acima e acompanhe a evolução em Clínica > Métricas & Mercado nas semanas seguintes. Pequenas melhorias na foto, nas 2 primeiras linhas da bio e na transparência do valor costumam destravar a conversão rapidamente.',
          actions: [
            { label: 'Otimizar em Meu Perfil', route: 'meu_perfil' },
            { label: 'Adicionar Horários na Agenda', route: 'pacientes' },
          ],
        },
        {
          id: 'links-feedback-historico-contatos',
          q: 'O que são os links de feedback (confirmação de contato) e o Histórico de Contatos?',
          keywords: 'feedback modal confirmacao contato historico pacientes fechados mensagens reais taxa fechamento status pendente negociando nao iniciou preco horario fantasma colega',
          paragraphs: [
            'Como a conversa acontece diretamente no seu WhatsApp e sem intermediação da plataforma, a Yelo não tem acesso às suas mensagens. Por isso, sempre que alguém clica no botão do seu WhatsApp, o sistema registra o clique automaticamente em Evolução > Histórico de Contatos e solicita um retorno rápido por meio do modal de feedback no painel (além dos links e avisos de confirmação).',
            'Entenda em detalhes como funciona cada etapa e por que esse registro ajuda diretamente a sua captação:',
          ],
          bullets: [
            'Modal de feedback no painel: ao entrar na sua conta (Web ou App) com cliques pendentes, um modal de confirmação aparece automaticamente listando cada contato com data e identificação. Em poucos toques, você escolhe entre "Sim, conversamos", "Ainda não" ou "Outro psicólogo (dúvida sobre a Yelo)". No aplicativo, você também pode receber notificações de lembrete quando houver confirmações pendentes.',
            'Opções de desfecho e motivos: quando houve conversa, você pode indicar no próprio modal se o paciente já iniciou a terapia, se vocês ainda estão negociando, se ele parou de responder, se decidiu não iniciar (informando o motivo principal, como preço incompatível, horário incompatível ou outro) ou selecionar "Era outro psicólogo (dúvida sobre a Yelo)", inclusive nas atualizações de negociações em andamento.',
            'Links e avisos de confirmação: além do modal no dashboard, a Yelo também pode enviar lembretes com link direto para você registrar o retorno em segundos, sem precisar procurar o contato manualmente.',
            'Painel completo no Histórico de Contatos: em Evolução > Histórico de Contatos, você acompanha 4 indicadores reais da sua jornada de contatos (Cliques Totais, Mensagens Reais, Negócios Fechados e Taxa de Fechamento). Se um contato ficou "Em negociação" ou sem retorno e a pessoa fechar terapia dias depois, basta clicar sobre o status na lista para atualizar para fechado.',
            'Evolução do Matching e das campanhas de tráfego pago: cada feedback informado ensina o algoritmo qual perfil de paciente realmente fecha com você e ajuda a Yelo a calibrar os anúncios de captação para atrair pessoas mais alinhadas ao seu valor, horário e especialidade.',
            'Proteção das suas métricas: diferenciar cliques em que a pessoa não chegou a mandar mensagem ("Paciente Fantasma") ou cliques de colegas psicólogos impede distorções na sua taxa real de conversão.',
          ],
          tip: 'Sempre que o modal de feedback aparecer ou quando receber um aviso de confirmação, responda em poucos segundos. Esse hábito dá clareza real sobre quantos pacientes você está fechando na Yelo e melhora continuamente a qualidade dos próximos encaminhamentos.',
          actions: [
            { label: 'Abrir Histórico de Contatos', route: 'historico_contatos' },
          ],
        },
        {
          id: 'cliques-outros-psicologos',
          q: 'Outros psicólogos clicaram no meu WhatsApp para perguntar sobre a Yelo. Isso prejudica minha taxa de conversão?',
          keywords: 'outros psicologos cliques curiosos taxa conversao feedback colega',
          paragraphs: [
            'Não precisa se preocupar. Sabemos que eventualmente outros psicólogos chegam ao seu perfil para conhecer como a Yelo funciona e mandam uma mensagem pelo WhatsApp.',
            'A plataforma já trabalha para não deixar esses acessos distorcerem a leitura real da sua performance:',
          ],
          bullets: [
            'Tratamento nas análises internas: a Yelo busca desconsiderar cliques identificados como sendo de colegas psicólogos para manter sua taxa de conversão fiel.',
            'Como sinalizar quando acontecer: selecione a opção "Outro psicólogo (dúvida sobre a Yelo)" diretamente no modal de feedback (Web ou App), no link de confirmação ou clicando no status em Evolução > Histórico de Contatos. Esse registro é automaticamente desconsiderado dos seus indicadores de conversão.',
            'Atendimento tranquilo: você pode responder com cordialidade ou apenas indicar o site oficial https://www.yelopsi.com.br caso o colega queira saber mais.',
          ],
          tip: 'Registrar corretamente esses casos no feedback ajuda tanto a proteger suas métricas quanto a melhorar o filtro de contatos reais da plataforma.',
          actions: [
            { label: 'Abrir Histórico de Contatos', route: 'historico_contatos' },
          ],
        },
        {
          id: 'destacar-perfil-mais-rapido',
          q: 'Como faço para o algoritmo destacar meu perfil mais rápido?',
          keywords: 'rankear topo destaque visibilidade dicas melhorar forca do perfil tags avaliacoes video agenda blog forum feedback acelerar',
          paragraphs: [
            'O algoritmo da Yelo dá mais visibilidade a perfis que transmitem confiança para o paciente e geram sinais claros de compatibilidade e atividade. Em vez de tentar fazer tudo de uma vez, siga este plano de ação em ordem de maior impacto:',
          ],
          bullets: [
            '1. Deixe o cadastro 100% completo e com tags bem escolhidas: preencha todos os 14 campos essenciais em Ajustes > Meu Perfil e marque apenas os temas em que você realmente mais atua. Selecionar dezenas de tags genéricas dilui sua relevância nas demandas prioritárias.',
            '2. Exiba o valor da sessão com transparência (e avalie a 1ª conversa gratuita): colocar o valor de referência permite que o algoritmo cruze seu perfil com precisão nas faixas de investimento dos pacientes e aumenta a taxa de clique no WhatsApp. Ativar a primeira conversa gratuita também pontua em Recursos de Atração e reduz a barreira de quem busca terapia pela primeira vez.',
            '3. Conquiste de 2 a 5 avaliações reais rapidamente: o pilar Avaliações cresce progressivamente até 5 depoimentos e é um dos maiores aceleradores de clique. Copie o link do seu perfil em Ajustes > Meu Perfil para pedir relatos breves a pacientes atuais, ex-pacientes ou colegas, ou sincronize suas avaliações do Google Meu Negócio.',
            '4. Grave um Vídeo de Apresentação (30 a 60s) e preencha a Agenda Pública: juntos, esses dois recursos somam 8 dos 10 pontos do pilar Recursos de Atração. O vídeo humaniza o primeiro contato e a agenda ativa o selo de "Próximo horário" na sua vitrine.',
            '5. Responda sempre ao modal de feedback dos contatos: confirmar se a mensagem chegou e se o atendimento avançou ensina o algoritmo qual é o seu perfil ideal de paciente e acelera a calibragem das próximas recomendações.',
            '6. Mantenha constância no Blog, em Perguntas da Comunidade e no Fórum: publicar artigos (até 5 textos para nota máxima no pilar Blog), responder dúvidas reais de pacientes e trocar experiências no Fórum eleva seu XP, reforça sua Força do Perfil e gera acessos diretos vindos do Google.',
            '7. Acompanhe o gráfico radar da Força do Perfil: acesse Clínica > Métricas & Mercado para ver exatamente qual dos 5 pilares ainda está abaixo de 10 pontos e focar no ajuste que traz o maior salto imediato.',
          ],
          tip: 'Os passos 1 a 4 podem ser concluídos em menos de 30 minutos e já costumam elevar sua Força do Perfil acima de 80%, acelerando tanto o volume de aparições em matches quanto a conversão de visitas em mensagens no WhatsApp.',
          actions: [
            { label: 'Otimizar em Meu Perfil', route: 'meu_perfil' },
            { label: 'Ver Força do Perfil (Métricas)', route: 'analytics' },
          ],
        },
      ],
    },
    {
      id: 'valores',
      title: 'Valores e Honorários',
      icon: '💰',
      subtitle: 'Preço visível vs. a combinar, faixas procuradas e calculadora',
      items: [
        {
          id: 'valor-visivel-ou-a-combinar',
          q: 'É melhor colocar o valor da sessão visível ou deixar como "A combinar"?',
          keywords: 'preco visivel a combinar valor sessao transparencia qualificacao',
          paragraphs: [
            'Em quase todos os casos, colocar o valor da sessão visível gera mais contatos qualificados e muito menos desgaste no WhatsApp do que deixar como "A combinar".',
            'Entenda os 3 motivos práticos que explicam essa diferença:',
          ],
          bullets: [
            'Reduz a desistência silenciosa: muitos pacientes têm receio ou constrangimento de perguntar o preço e acabam saindo da página sem clicar.',
            'Melhora a precisão do Matching: o valor visível permite que o algoritmo recomende seu perfil exatamente para pessoas cuja capacidade de investimento está alinhada à sua sessão.',
            'Evita desalinhamento de expectativa: você economiza tempo no WhatsApp evitando conversas com quem procura uma faixa muito distante da sua.',
          ],
          tip: 'Se você ainda tem dúvidas sobre qual valor exibir, use primeiro a Calculadora de Honorários para definir seu preço com segurança financeira.',
          actions: [
            { label: 'Configurar Valor em Meu Perfil', route: 'meu_perfil' },
            { label: 'Abrir Calculadora', route: 'calculadora' },
          ],
        },
        {
          id: 'preso-ao-preco-fixo',
          q: 'Se eu colocar um preço fixo no perfil, fico preso a ele?',
          keywords: 'negociar pacote desconto valor social referencia autonomia',
          paragraphs: [
            'Não. O valor exibido na sua página pública funciona como uma referência inicial de sessão avulsa para orientar o algoritmo e dar previsibilidade ao paciente.',
            'Depois que o paciente entra em contato no WhatsApp, você tem 100% de autonomia clínica e financeira para combinar as condições:',
          ],
          bullets: [
            'Pacotes mensais: você pode oferecer um valor diferenciado para quem fecha 4 sessões por mês ou acompanhamento contínuo.',
            'Frequência personalizada: ajustes para sessões quinzenais, de casal ou com maior duração ficam totalmente a seu critério.',
            'Valor social: se reservar algumas vagas para valor social, pode aplicar livremente conforme sua disponibilidade.',
          ],
          tip: 'Colocar o valor de referência transparente e citar no WhatsApp a possibilidade de pacote mensal costuma aumentar bastante a taxa de fechamento.',
          actions: [
            { label: 'Ajustar Valor em Meu Perfil', route: 'meu_perfil' },
          ],
        },
        {
          id: 'faixas-mais-buscadas',
          q: 'Qual a faixa de valor mais procurada na Yelo?',
          keywords: 'faixa preco media mercado ticket pacientes demanda',
          paragraphs: [
            'O volume de pacientes varia conforme especialidade, abordagem e região, mas na média da plataforma observamos dois comportamentos bem claros de procura:',
            'Conhecer essas faixas ajuda você a posicionar seu perfil com realismo e estratégia:',
          ],
          bullets: [
            'R$ 70 a R$ 100 por sessão: concentra o maior volume de demanda e costuma gerar respostas mais rápidas logo nas primeiras semanas.',
            'R$ 100 a R$ 130 por sessão: apresenta ótima conversão quando o perfil reforça prova social (avaliações reais, vídeo de apresentação e foco clínico claro).',
            'Acima de R$ 150 por sessão: exige menor volume de contatos para gerar alto retorno financeiro, beneficiando-se ainda mais de bio forte, avaliações, vídeo e artigos no Blog.',
          ],
          tip: 'Não escolha um valor abaixo do que sustenta seu consultório apenas para atrair volume. Equilibre procura de mercado com sustentabilidade da sua agenda.',
          actions: [
            { label: 'Ver Calculadora de Honorários', route: 'calculadora' },
            { label: 'Ver Métricas & Mercado', route: 'analytics' },
          ],
        },
        {
          id: 'atendo-valor-mais-alto',
          q: 'Atendo com valor mais alto (ex: R$ 200 ou R$ 250+). Vale a pena estar na plataforma?',
          keywords: 'valor alto 200 250 ticket alto vale a pena retorno roi autoridade',
          paragraphs: [
            'Sim, desde que o posicionamento do perfil acompanhe o nível do investimento. A maior parte do volume está abaixo de R$ 250, mas em valores de sessão mais altos a conta fecha com muito menos pacientes.',
            'Na prática, 1 único paciente recorrente de R$ 200 ou R$ 250 por sessão já paga vários meses de assinatura com folga. Para converter melhor nesse perfil, siga estas recomendações:',
          ],
          bullets: [
            'Nunca use "A combinar": exibir o valor real logo na vitrine filtra automaticamente quem já está disposto a investir nessa faixa.',
            'Reforce autoridade visual: combine avaliações reais (nativas ou do Google), Vídeo de Apresentação bem gravado e artigos publicados no Blog.',
            'Reduza o atrito inicial: se fizer sentido para sua abordagem, ative a primeira conversa gratuita de 15 a 30 minutos para gerar confiança antes da contratação.',
            'Defina foco clínico específico: quanto mais claro for o público e a demanda que você resolve, mais fácil fica sustentar um honorário mais elevado.',
          ],
          tip: 'Em valores mais altos, avalie o retorno em horizonte trimestral: poucos fechamentos de alta qualidade já entregam excelente retorno financeiro.',
          actions: [
            { label: 'Reforçar Autoridade no Perfil', route: 'meu_perfil' },
            { label: 'Publicar no Blog', route: 'blog' },
          ],
        },
        {
          id: 'primeira-conversa-gratuita',
          q: 'Devo ativar a "Primeira conversa gratuita"? Como configuro?',
          keywords: 'primeira sessao conversa gratuita acolhimento 15 minutos 30 minutos selo',
          paragraphs: [
            'Oferecer uma conversa inicial gratuita e breve (geralmente de 15 a 30 minutos) é uma estratégia opcional que costuma aumentar bastante o número de pessoas dispostas a chamar no WhatsApp.',
            'Ela é especialmente eficaz para quem faz terapia online pela primeira vez ou para profissionais com valor de sessão acima da média.',
          ],
          bullets: [
            'Como configurar: acesse Ajustes > Meu Perfil e ative a opção de Primeira Conversa Gratuita.',
            'Destaque visual na vitrine: um selo específico passa a aparecer na sua página pública comunicando a facilidade com clareza.',
            'Bônus na Força do Perfil: ativar esse recurso também soma +1 ponto no pilar Recursos de Atração.',
            'Como conduzir: use esse momento apenas para acolher a demanda, alinhar expectativas, horários e formato de trabalho, sem transformar em sessão completa.',
          ],
          tip: 'Mencione a conversa inicial gratuita já nas 2 primeiras linhas da sua bio para maximizar o efeito de quebra de gelo.',
          actions: [
            { label: 'Ativar em Meu Perfil', route: 'meu_perfil' },
          ],
        },
        {
          id: 'calculadora-honorarios',
          q: 'Para que serve a Calculadora de Honorários?',
          keywords: 'calculadora honorarios custo consultorio meta hora clinica precificacao',
          paragraphs: [
            'Muitos psicólogos definem o valor da sessão apenas olhando o que colegas cobram, sem saber se aquele preço cobre os custos reais do consultório e garante uma renda sustentável.',
            'Em Clínica > Calculadora de Honorários, você faz essa conta em poucos minutos com base na sua realidade:',
          ],
          bullets: [
            'Custos fixos mensais: considera aluguel ou sublocação, internet, anuidade do CRP, impostos, supervisão, terapia pessoal e plataformas.',
            'Tempo e descanso: leva em conta quantas horas clínicas você deseja atender por semana e quantas semanas de férias ou recesso pretende tirar no ano.',
            'Meta de renda líquida: mostra exatamente qual valor médio de sessão você precisa cobrar para atingir sua meta sem sobrecarga.',
          ],
          tip: 'Refaça esse cálculo a cada 6 ou 12 meses ou sempre que seus custos fixos ou sua meta de agenda mudarem.',
          actions: [
            { label: 'Abrir Calculadora de Honorários', route: 'calculadora' },
          ],
        },
      ],
    },
    {
      id: 'perfil-servicos',
      title: 'Perfil e Serviços',
      icon: '✨',
      subtitle: 'Bio que converte, vídeo, agenda pública e outros formatos',
      items: [
        {
          id: 'estruturar-bio-converte',
          q: 'Como estruturar uma biografia que realmente converte pacientes?',
          keywords: 'biografia bio sobre mim escrever texto primeiras linhas copy acolhimento',
          paragraphs: [
            'A abertura da sua biografia é o trecho mais lido da sua página. Quando um paciente chega até você, ele quer sentir primeiro que foi compreendido antes de ler sua lista de certificados.',
            'Use a estrutura em 4 blocos simples para escrever uma bio clara, acolhedora e conectada com quem lê:',
          ],
          bullets: [
            '1. Abertura (2 primeiras linhas): fale diretamente com a dor, dúvida ou alívio que o paciente busca. Se oferecer primeira conversa gratuita, cite logo aqui.',
            '2. Como você trabalha: explique em linguagem simples e sem jargão técnico como são as sessões e o que a pessoa pode esperar do processo.',
            '3. Para quem é indicado: destaque demandas ou fases de vida em que você tem mais experiência (ex: ansiedade, esgotamento no trabalho, relacionamentos, luto).',
            '4. Formação e credenciais (final do texto): deixe graduação, pós-graduações, cursos e instituições para encerrar transmitindo autoridade sem afastar quem está sensível.',
          ],
          tip: 'Exemplo de abertura: "Se a ansiedade ou o excesso de cobrança têm tirado seu sono, podemos construir juntos um espaço seguro para retomar sua clareza no dia a dia."',
          actions: [
            { label: 'Editar Minha Bio', route: 'meu_perfil' },
          ],
        },
        {
          id: 'gravar-subir-video',
          q: 'Como gravar e subir o Vídeo de Apresentação?',
          keywords: 'video apresentacao youtube vimeo gravar perfil camera audio pontos',
          paragraphs: [
            'O Vídeo de Apresentação é um dos maiores diferenciais para transformar visitantes em mensagens reais no WhatsApp. Quando o paciente vê seu rosto e ouve sua voz antes do contato, a barreira do desconhecido cai imediatamente.',
            'Você não precisa de equipamento caro nem de edição profissional para gravar um ótimo vídeo:',
          ],
          bullets: [
            'Duração ideal: entre 30 e 60 segundos, direto ao ponto e com linguagem natural.',
            'Gravação simples: posicione o celular na altura dos olhos, de frente para uma janela ou boa luz frontal, em um ambiente silencioso e com fundo organizado.',
            'Roteiro sugerido: diga seu nome, conte brevemente quem você costuma acolher, explique como funciona a primeira sessão e convide a pessoa a mandar uma mensagem.',
            'Como adicionar: acesse Ajustes > Meu Perfil, vá até Vídeo de Apresentação e envie ou vincule seu vídeo.',
          ],
          tip: 'Além de aumentar muito a confiança de quem visita sua página, o Vídeo de Apresentação soma +4 pontos no pilar Recursos de Atração da Força do Perfil.',
          actions: [
            { label: 'Adicionar Vídeo em Meu Perfil', route: 'meu_perfil' },
          ],
        },
        {
          id: 'agenda-publica-proximo-horario',
          q: 'Para que serve a Agenda Pública e o selo de "Próximo horário"?',
          keywords: 'agenda publica proximo horario disponibilidade sessoes pacientes conversao',
          paragraphs: [
            'Quem busca psicoterapia online geralmente está em um momento em que deseja começar logo. Mostrar quando você tem disponibilidade real reduz a ansiedade do paciente e acelera o clique no WhatsApp.',
            'Funciona de forma integrada com o controle que você já faz no painel:',
          ],
          bullets: [
            'Onde configurar: acesse Clínica > Meus Pacientes (aba Agenda) e cadastre seus próximos horários disponíveis.',
            'Selo automático na vitrine: enquanto houver horários futuros cadastrados, sua página pública exibe a pílula de "Próximo horário disponível".',
            'Menos vai e volta no WhatsApp: o paciente já chega sabendo que existe abertura próxima na sua rotina.',
            'Peso no algoritmo: manter horários futuros ativos soma +4 pontos no pilar Recursos de Atração da Força do Perfil.',
          ],
          tip: 'Reserve 5 minutos toda semana para manter pelo menos 2 ou 3 horários futuros atualizados na agenda e garantir que o selo continue aparecendo.',
          actions: [
            { label: 'Abrir Minha Agenda', route: 'pacientes' },
          ],
        },
        {
          id: 'divulgar-outros-servicos',
          q: 'Como divulgar serviços além da sessão individual (ex: grupos terapêuticos, oficinas, manejo do estresse)?',
          keywords: 'grupos terapeuticos oficinas casal adolescente servicos extras formatos',
          paragraphs: [
            'Se você também oferece grupos terapêuticos, oficinas temáticas, orientação parental, atendimento de casal ou programas de manejo do estresse, pode usar os próprios recursos da Yelo para dar visibilidade a esses formatos.',
            'Combine estes 3 canais dentro da plataforma:',
          ],
          bullets: [
            'Bio estratégica: adicione um parágrafo curto e claro na sua biografia explicando como o formato complementar funciona, frequência e para quem é indicado.',
            'Tags específicas: marque em Ajustes > Meu Perfil as demandas relacionadas (ex: Estresse, Relacionamentos, Adolescente, Burnout) sem exagerar em tags que você não atende.',
            'Artigos no Blog: publique textos educativos sobre o tema específico em Evolução > Meus Posts para atrair leitores diretamente do Google e apresentar seu trabalho com profundidade.',
          ],
          tip: 'Um artigo focado no problema que o seu grupo ou oficina resolve continua trazendo leitores qualificados por meses pelo Google.',
          actions: [
            { label: 'Ajustar Bio e Tags', route: 'meu_perfil' },
            { label: 'Escrever no Blog', route: 'blog' },
          ],
        },
      ],
    },
    {
      id: 'clinica-seguranca',
      title: 'Clínica e Segurança',
      icon: '🛡️',
      subtitle: 'Atendimento no WhatsApp, recusa ética, segurança e gestão',
      items: [
        {
          id: 'paciente-perguntou-valor-sumiu',
          q: 'O paciente me chamou no WhatsApp, perguntou o valor e sumiu. O que fazer?',
          keywords: 'whatsapp sumiu nao respondeu preco script mensagem conversao follow up',
          paragraphs: [
            'Essa é uma das situações mais comuns na clínica online. Enviar apenas o número seco na primeira resposta aumenta muito a chance de abandono, pois o paciente ainda não percebeu acolhimento nem valor no seu trabalho.',
            'Aplique esta sequência simples para melhorar sua conversão no WhatsApp:',
          ],
          bullets: [
            '1. Acolha antes de precificar: valide brevemente a mensagem da pessoa e mostre que você entendeu o que ela procura.',
            '2. Explique o formato rapidamente: diga a duração da sessão, como funciona o encontro online (ou presencial) e se você oferece conversa inicial gratuita.',
            '3. Apresente o valor com clareza: informe o honorário de referência e, se fizer sentido, mencione a opção de pacote mensal.',
            '4. Faça uma retomada leve: se não houver resposta em 24 a 48 horas, envie uma mensagem educada deixando a porta aberta, sem insistência.',
          ],
          tip: 'Em Clínica > Manual de Conversão você encontra roteiros prontos e humanizados para adaptar ao seu estilo na hora de responder o primeiro contato.',
          actions: [
            { label: 'Abrir Manual de Conversão', route: 'manual-conversao' },
          ],
        },
        {
          id: 'recusar-contato-fora-perfil',
          q: 'Recebi um contato que não é para o meu perfil de atendimento. Posso recusar?',
          keywords: 'recusar paciente encaminhar demanda fora especialidade cfp etica autonomia',
          paragraphs: [
            'Com certeza. Você tem total autonomia clínica e ética para declinar casos que não se encaixam na sua área de atuação, na sua disponibilidade de horários ou no formato do seu consultório.',
            'Recusar com transparência e cuidado protege tanto o paciente quanto a qualidade do seu trabalho:',
          ],
          bullets: [
            'Quando recusar: demandas fora da sua especialidade, situações de urgência ou crise que exijam suporte presencial imediato, ou faixas fora da sua disponibilidade.',
            'Como responder: agradeça o contato com acolhimento, explique de forma gentil que não é a sua área de atuação e evite deixar a pessoa sem retorno.',
            'Orientação ética: sempre que possível, sugira que a pessoa refaça o questionário na Yelo ou busque um profissional especializado naquela demanda.',
          ],
          tip: 'Lembre-se de registrar o desfecho no modal de feedback para que o algoritmo continue entendendo melhor qual perfil de paciente mais combina com você.',
          actions: [
            { label: 'Revisar Tags do Meu Perfil', route: 'meu_perfil' },
            { label: 'Ver Segurança na Clínica', route: 'seguranca-clinica' },
          ],
        },
        {
          id: 'contatos-suspeitos-assedio-seguranca',
          q: 'O que fazer em casos de contatos suspeitos, assédio ou comportamentos inadequados?',
          keywords: 'assedio golpe suspeito seguranca denuncia ebook guia cfp protecao',
          paragraphs: [
            'Sua segurança e sua integridade vêm sempre em primeiro lugar. Nunca se sinta obrigado(a) a manter conversa ou atendimento diante de desrespeito, tentativa de golpe, pedido estranho ou conduta inadequada.',
            'Em qualquer situação desconfortável, siga este protocolo imediato:',
          ],
          bullets: [
            '1. Interrompa o contato: não estenda a conversa nem tente argumentar diante de desrespeito ou comportamento invasivo.',
            '2. Registre evidências: salve prints das mensagens, número de telefone e horário antes de apagar qualquer coisa.',
            '3. Bloqueie e proteja seus dados: bloqueie o número no WhatsApp e evite compartilhar informações pessoais ou endereço sem confirmação prévia.',
            '4. Consulte o guia e avise a Yelo: em Clínica > Segurança na Clínica você encontra orientações de proteção, respaldo ético do CFP e o nosso e-book completo de segurança.',
          ],
          tip: 'Se o contato veio pela Yelo, avise nossa equipe em Ajustes > Fale com a Yelo enviando o máximo de detalhes para analisarmos o episódio rapidamente.',
          actions: [
            { label: 'Abrir Segurança na Clínica', route: 'seguranca-clinica' },
            { label: 'Avisar Equipe Yelo', route: 'fale_com_a_yelo' },
          ],
        },
        {
          id: 'ferramentas-gestao-clinica',
          q: 'Quais ferramentas de gestão da clínica estão disponíveis no painel?',
          keywords: 'pacientes financeiro favoritos analytics ferramentas gestao consultorio prontuario',
          paragraphs: [
            'Além de conectar você a novos pacientes, a Yelo reúne dentro do hub Clínica um conjunto de ferramentas pensadas para simplificar a rotina do seu consultório sem depender de várias planilhas soltas.',
            'Conheça o que você já pode usar no dia a dia:',
          ],
          bullets: [
            'Meus Pacientes & Agenda: organize sua carteira de pacientes, sessões e horários públicos disponíveis.',
            'Financeiro: acompanhe entradas, despesas e a saúde financeira do consultório em um único lugar.',
            'Análise de Favoritos: entenda o perfil e os temas de quem salvou sua página nos favoritos para comparar com calma.',
            'Métricas & Mercado: acompanhe toda a jornada do paciente (aparições em matches, visitas na página e cliques no WhatsApp), motivos dos seus matches e o gráfico radar da Força do Perfil.',
            'Manual de Conversão, Segurança na Clínica e Calculadora de Honorários: materiais práticos para acolher melhor, se proteger e precificar suas sessões.',
          ],
          tip: 'Centralizar agenda, financeiro e métricas no mesmo painel ajuda você a enxergar claramente quais ações estão trazendo mais retorno.',
          actions: [
            { label: 'Ir para Financeiro', route: 'financeiro' },
            { label: 'Ver Análise de Favoritos', route: 'favoritos-analytics' },
          ],
        },
      ],
    },
    {
      id: 'gamificacao',
      title: 'Gamificação e XP',
      icon: '🏆',
      subtitle: 'Como ganhar XP, subir de nível e conquistar medalhas',
      items: [
        {
          id: 'como-funciona-xp',
          q: 'Como funciona o sistema de XP (Pontos de Experiência) da Yelo?',
          keywords: 'xp pontos experiencia gamificacao jornada pontuacao limite diario',
          paragraphs: [
            'O sistema de XP (Pontos de Experiência) reconhece sua consistência e suas contribuições dentro da Yelo. Todos os pontos são somados automaticamente e podem ser acompanhados em Evolução > Minha Jornada.',
            'Para manter a disputa justa, algumas ações têm limite diário de pontuação:',
          ],
          bullets: [
            'Completar 100% do perfil: +500 XP (bônus único de boas-vindas).',
            'Publicar artigo no Blog: +50 XP por publicação (até 1x por dia).',
            'Criar tópico no Fórum: +25 XP por tópico (até 2x por dia).',
            'Responder colegas no Fórum: +20 XP por resposta (até 5x por dia).',
            'Responder dúvida em Perguntas da Comunidade: +15 XP por resposta (até 5x por dia).',
            'Receber clique de paciente no WhatsApp: +10 XP (sem limite diário).',
            'Receber curtida no Blog ou Fórum: +5 XP (sem limite diário).',
            'Acesso diário ao painel: +1 XP (1x por dia).',
          ],
          tip: 'Uma rotina leve (1 artigo por semana e algumas respostas no Fórum ou em Perguntas da Comunidade) já faz seu XP crescer de forma constante e natural.',
          actions: [
            { label: 'Abrir Minha Jornada', route: 'jornada' },
          ],
        },
        {
          id: 'niveis-de-autoridade',
          q: 'Quais são os 5 níveis de autoridade da jornada?',
          keywords: 'niveis membro iniciante verificado ativo especialista mentor top voice xp',
          paragraphs: [
            'Conforme seu XP acumulado aumenta em Evolução > Minha Jornada, seu selo de autoridade avança automaticamente por 5 níveis que refletem sua presença na plataforma.',
            'Confira a pontuação necessária para alcançar cada patamar:',
          ],
          bullets: [
            'Membro Iniciante: a partir de 0 XP (ponto de partida ao criar sua conta).',
            'Psicólogo Verificado: 500 XP (pode ser atingido rapidamente completando 100% do perfil).',
            'Perfil Ativo: 1.500 XP (para quem já participa da comunidade e publica com regularidade).',
            'Especialista Yelo: 5.000 XP (autoridade consolidada no Blog, Fórum e Perguntas).',
            'Mentor // Top Voice: 15.000 XP (patamar máximo de destaque e referência na rede).',
          ],
          tip: 'Completar todos os 14 campos essenciais do perfil já libera +500 XP e leva você diretamente ao nível Psicólogo Verificado.',
          actions: [
            { label: 'Ver Meu Nível Atual', route: 'jornada' },
            { label: 'Completar Meu Perfil', route: 'meu_perfil' },
          ],
        },
        {
          id: 'desbloquear-medalhas',
          q: 'Como desbloquear as medalhas (Autêntico, Semeador, Voz Ativa, Conselheiro e Pioneiro)?',
          keywords: 'medalhas badges autentico semeador voz ativa conselheiro pioneiro bronze prata ouro',
          paragraphs: [
            'Existem 5 medalhas oficiais na Yelo que celebram diferentes formas de contribuição. Duas delas são únicas e três evoluem nos níveis Bronze, Prata e Ouro:',
            'Veja exatamente o que desbloqueia cada uma:',
          ],
          bullets: [
            'Autêntico (única): completar todos os 14 campos essenciais do seu perfil.',
            'Semeador (Blog): publicar 1 artigo (Bronze), 5 artigos (Prata) e 15 artigos no Blog (Ouro).',
            'Voz Ativa (Fórum): somar 10 interações (Bronze), 50 interações (Prata) e 200 interações entre tópicos e respostas no Fórum (Ouro).',
            'Conselheiro (Perguntas da Comunidade): enviar 10 respostas (Bronze), 50 respostas (Prata) e 150 respostas a dúvidas de pacientes (Ouro).',
            'Pioneiro (única): concedida aos primeiros profissionais que ingressaram e ajudaram a construir a Yelo desde o início.',
          ],
          tip: 'As medalhas mais rápidas de conquistar logo no começo são Autêntico (preenchendo o perfil) e Semeador Bronze (publicando seu primeiro artigo no Blog).',
          actions: [
            { label: 'Conferir Minhas Medalhas', route: 'jornada' },
          ],
        },
        {
          id: 'xp-medalhas-influenciam-visibilidade',
          q: 'O XP e as medalhas realmente influenciam na visibilidade do meu perfil?',
          keywords: 'xp ajuda no match ranking visibilidade medalha badge autoridade',
          paragraphs: [
            'Sim, de duas maneiras complementares e transparentes: tanto na pontuação real da sua Força do Perfil quanto na confiança percebida por quem lê seus conteúdos.',
            'Veja onde esse efeito aparece na prática:',
          ],
          bullets: [
            'Peso direto na Força do Perfil: seu XP acumulado e suas respostas em Perguntas da Comunidade alimentam o pilar Engajamento / Comunidade (0 a 10 pts), que compõe seu índice comparativo no painel.',
            'Mais pontos de entrada orgânicos: para ganhar XP com Blog e Perguntas, você cria páginas indexadas no Google que trazem visitas diretas para sua vitrine.',
            'Autoridade percebida: medalhas como Semeador, Voz Ativa e Conselheiro reforçam sua credibilidade diante de colegas no Fórum e de pacientes que acompanham suas publicações.',
          ],
          tip: 'Trate XP e medalhas como consequência de boas práticas que já atraem pacientes: perfil completo, presença no Blog e participação genuína na comunidade.',
          actions: [
            { label: 'Ver Força do Perfil', route: 'analytics' },
            { label: 'Abrir Minha Jornada', route: 'jornada' },
          ],
        },
      ],
    },
    {
      id: 'blog-forum-comunidade',
      title: 'Blog, Fórum e Comunidade',
      icon: '✍️',
      subtitle: 'Artigos, intervisão entre colegas, perguntas de pacientes e suporte',
      items: [
        {
          id: 'vantagem-publicar-blog',
          q: 'Qual a vantagem de publicar no Blog e como funciona o agendamento de artigos?',
          keywords: 'blog artigos seo google escrever posts agendamento constancia',
          paragraphs: [
            'Publicar em Evolução > Meus Posts é uma das formas mais eficientes de atrair pacientes fora do questionário de match. Cada artigo vai ao ar assinado com sua foto, bio resumida e botão direto para o seu perfil e WhatsApp.',
            'Além de fortalecer sua autoridade, o Blog oferece recursos pensados para facilitar a rotina corrida de consultório:',
          ],
          bullets: [
            'Captação contínua pelo Google e por IAs: seus textos ficam indexados e podem trazer leitores interessados justamente no tema que você atende por vários meses.',
            'Agendamento de publicações: você pode escrever mais de um texto em um dia tranquilo e agendar datas futuras para manter constância automática.',
            'Impacto duplo no painel: cada publicação rende +50 XP (até 1x por dia) e eleva o pilar Artigos no Blog na sua Força do Perfil (nota máxima a partir de 5 artigos).',
            'Reaproveitamento no WhatsApp e Instagram: você pode compartilhar o link dos seus próprios artigos para educar pacientes e reforçar confiança.',
          ],
          tip: 'Escreva respondendo dúvidas reais que seus pacientes já trazem na primeira sessão. Textos simples, claros e acolhedores costumam performar melhor do que artigos acadêmicos.',
          actions: [
            { label: 'Ir para Meus Posts (Blog)', route: 'blog' },
          ],
        },
        {
          id: 'como-funciona-forum',
          q: 'Como funciona o Fórum de Discussão entre psicólogos?',
          keywords: 'forum colegas intervisao moderacao lembrete 48h topicos comunidade',
          paragraphs: [
            'Em Evolução > Fórum de Discussão você encontra um espaço exclusivo para psicólogos cadastrados na Yelo (totalmente invisível para pacientes), criado para diminuir o isolamento da clínica e fortalecer trocas reais.',
            'Veja como tirar o máximo proveito desse espaço:',
          ],
          bullets: [
            'O que compartilhar: dúvidas de manejo clínico (sempre preservando o sigilo), gestão de consultório, ferramentas digitais, indicações e sugestões para a plataforma.',
            'Lembrete inteligente de 48 horas: para evitar excesso de e-mails durante os atendimentos, quando colegas comentam no seu tópico e você ainda não respondeu de volta, enviamos um único lembrete após 48 horas convidando você a continuar a conversa.',
            'XP e medalha Voz Ativa: criar tópicos rende +25 XP (até 2x/dia) e responder colegas rende +20 XP (até 5x/dia), evoluindo sua medalha Voz Ativa.',
          ],
          tip: 'Sempre que postar uma dúvida, volte para responder quem dedicou tempo para comentar. A troca genuína é o que torna a comunidade valiosa para todos.',
          actions: [
            { label: 'Acessar o Fórum', route: 'forum' },
          ],
        },
        {
          id: 'perguntas-comunidade-vs-hub',
          q: 'Qual a diferença entre "Perguntas da Comunidade" e "Comunidade Yelo"?',
          keywords: 'perguntas comunidade qna pacientes workshops biblioteca eventos hub',
          paragraphs: [
            'Os nomes são parecidos, mas os dois espaços dentro da aba Evolução cumprem papéis bem diferentes e complementares na sua jornada.',
          ],
          bullets: [
            'Perguntas da Comunidade: reúne dúvidas reais enviadas por pacientes e publicadas na área pública (/perguntas). Responder com cuidado gera vínculo com leitores que procuram ajuda, atrai visitas pelo Google, rende +15 XP por resposta (até 5x/dia) e conta pontos em Engajamento e na medalha Conselheiro.',
            'Comunidade Yelo: é o hub interno voltado exclusivamente aos psicólogos, onde ficam workshops, eventos ao vivo, materiais de apoio e biblioteca compartilhada.',
          ],
          tip: 'Se o seu foco agora é atrair mais pacientes orgânicos, comece por Perguntas da Comunidade. Se busca atualização clínica e troca entre pares, explore a Comunidade Yelo.',
          actions: [
            { label: 'Responder Perguntas de Pacientes', route: 'comunidade' },
            { label: 'Abrir Comunidade Yelo', route: 'comunidade_yelo' },
          ],
        },
        {
          id: 'atualizacoes-e-avisos',
          q: 'Onde acompanho as atualizações e avisos da Yelo?',
          keywords: 'melhorias plataforma novidades segunda feira avisos sino notificacoes changelog',
          paragraphs: [
            'A Yelo evolui toda semana com melhorias de desempenho, novas ferramentas para o consultório e ajustes sugeridos pelos próprios psicólogos.',
            'Você pode acompanhar tudo em dois lugares simples dentro do painel:',
          ],
          bullets: [
            'Ajustes > Melhorias da Plataforma: toda segunda-feira publicamos um compilado claro com os recursos novos, otimizações e correções colocadas no ar.',
            'Ícone de sino (Avisos): mostra alertas importantes da sua conta, interações, lembretes e comunicados diretos para você não perder nada.',
          ],
          tip: 'Sentiu falta de algum recurso ou teve uma ideia de melhoria? Compartilhe no Fórum ou em Ajustes > Fale com a Yelo; muitas novidades nascem diretamente de sugestões de psicólogos.',
          actions: [
            { label: 'Ver Melhorias da Plataforma', route: 'novidades' },
            { label: 'Abrir Avisos', route: 'avisos' },
          ],
        },
        {
          id: 'como-yelo-divulga-plataforma',
          q: 'Como a Yelo divulga a plataforma para trazer mais pacientes e colegas psicólogos?',
          keywords: 'marketing trafego pago seo ia google divulgacao pacientes crescimento',
          paragraphs: [
            'O crescimento de demanda na Yelo não depende de um único canal. Trabalhamos continuamente em três frentes integradas para aumentar tanto o volume quanto a qualidade dos pacientes que chegam até você:',
          ],
          bullets: [
            'Tráfego pago segmentado: campanhas contínuas direcionadas a pessoas que demonstram demandas emocionais reais e aderência às faixas de investimento da plataforma.',
            'SEO e recomendações orgânicas de IA: páginas de especialidades, perfis públicos, artigos do Blog e respostas de Perguntas otimizados para aparecer no Google e em respostas de ferramentas de IA.',
            'Fortalecimento orgânico da rede: à medida que mais psicólogos publicam conteúdos, respondem dúvidas públicas e indicam colegas éticos, toda a plataforma ganha mais autoridade e alcance.',
          ],
          tip: 'Publicar no Blog e responder em Perguntas da Comunidade multiplica a visibilidade do seu próprio perfil dentro dessas mesmas frentes de crescimento.',
          actions: [
            { label: 'Publicar no Blog', route: 'blog' },
            { label: 'Responder Perguntas', route: 'comunidade' },
          ],
        },
        {
          id: 'falar-com-suporte',
          q: 'Como falar com o suporte se eu tiver alguma dúvida específica ou problema técnico?',
          keywords: 'suporte whatsapp email print erro ajuda atendimento humano contato',
          paragraphs: [
            'Se você não encontrou a resposta aqui na Central de Ajuda ou percebeu qualquer comportamento inesperado na sua conta, o atendimento da Yelo é humano e direto, sem fila de chamados burocráticos.',
            'Escolha o canal mais prático para você:',
          ],
          bullets: [
            'WhatsApp oficial: (11) 98888-7723, ideal para dúvidas rápidas, ajustes de conta ou envio de prints.',
            'Formulário interno: acesse Ajustes > Fale com a Yelo para registrar sua dúvida ou sugestão diretamente pelo painel.',
            'Como agilizar o diagnóstico: sempre que possível, envie um print da tela e informe o dispositivo/aparelho usado e em qual menu o problema aconteceu.',
          ],
          tip: 'Se a dúvida envolver seu perfil ou resultados, já informe seu nome completo de cadastro ou e-mail para acelerarmos a análise.',
          actions: [
            { label: 'Abrir Fale com a Yelo', route: 'fale_com_a_yelo' },
            { label: 'Chamar no WhatsApp agora', externalAction: 'whatsapp_support' },
          ],
        },
      ],
    },
  ];
}

export default function PsiFaqScreen() {
  const router = useRouter();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const isTablet = width >= 900;

  const [newPricingActive, setNewPricingActive] = useState<boolean>(() => isMobileNewPricingActive());
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [activeArticleId, setActiveArticleId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    let mounted = true;
    fetchPublicNewPricingStatus()
      .then((status) => {
        if (mounted && typeof status === 'boolean') {
          setNewPricingActive(status);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const categories = useMemo(() => buildFaqCategories(newPricingActive), [newPricingActive]);

  const totalCount = useMemo(
    () => categories.reduce((acc, cat) => acc + cat.items.length, 0),
    [categories]
  );

  const categoryOptions: NativeSelectOption[] = useMemo(
    () => [
      { label: `📚 Todas as categorias (${totalCount})`, value: 'all' },
      ...categories.map((cat) => ({
        label: `${cat.icon} ${cat.title} (${cat.items.length})`,
        value: cat.id,
      })),
    ],
    [categories, totalCount]
  );

  const selectedCategoryLabel = useMemo(() => {
    const found = categoryOptions.find((opt) => opt.value === activeCategory);
    return found ? found.label : `📚 Todas as categorias (${totalCount})`;
  }, [categoryOptions, activeCategory, totalCount]);

  const quickOptions: NativeSelectOption[] = useMemo(
    () => [
      { label: 'Todos os assuntos', value: '' },
      ...QUICK_CHIPS.map((c) => ({ label: c.label, value: c.query })),
    ],
    []
  );

  const selectedQuickValue = useMemo(() => {
    const normQ = normalizeText(searchQuery);
    const found = QUICK_CHIPS.find((c) => normalizeText(c.query) === normQ);
    return found ? found.query : '';
  }, [searchQuery]);

  const selectedQuickLabel = useMemo(() => {
    const found = QUICK_CHIPS.find((c) => c.query === selectedQuickValue);
    return found ? found.label : 'Todos os assuntos';
  }, [selectedQuickValue]);

  const activeArticle = useMemo(() => {
    if (!activeArticleId) return null;
    for (const cat of categories) {
      const idx = cat.items.findIndex((it) => it.id === activeArticleId);
      if (idx !== -1) {
        return {
          cat,
          item: cat.items[idx],
          prevItem: idx > 0 ? cat.items[idx - 1] : null,
          nextItem: idx < cat.items.length - 1 ? cat.items[idx + 1] : null,
        };
      }
    }
    return null;
  }, [categories, activeArticleId]);

  const filteredCategories = useMemo(() => {
    const normQ = normalizeText(searchQuery);
    const tokens = normQ ? normQ.split(/\s+/).filter(Boolean) : [];

    return categories
      .filter((cat) => activeCategory === 'all' || cat.id === activeCategory)
      .map((cat) => {
        const items = cat.items.filter((item) => {
          if (tokens.length === 0) return true;
          const haystack = normalizeText(
            [
              cat.title,
              item.q,
              item.keywords || '',
              ...item.paragraphs,
              ...(item.bullets || []),
              item.tip || '',
            ].join(' ')
          );
          return tokens.every((t) => haystack.includes(t));
        });
        return { ...cat, filteredItems: items };
      })
      .filter((cat) => cat.filteredItems.length > 0);
  }, [categories, activeCategory, searchQuery]);

  const totalVisible = useMemo(
    () => filteredCategories.reduce((acc, cat) => acc + cat.filteredItems.length, 0),
    [filteredCategories]
  );

  const hasSearch = Boolean(normalizeText(searchQuery));

  const navigateTab = (tabName: string) => {
    try {
      if (navigation && typeof navigation.navigate === 'function') {
        navigation.navigate(tabName);
      } else {
        router.navigate(`/(tabs)/${tabName}` as any);
      }
    } catch {
      router.navigate(`/(tabs)/${tabName}` as any);
    }
  };

  const handleOpenPublicProfile = async () => {
    try {
      const res = await api.get('/api/psychologists/me');
      const p = res.data;
      if (p) {
        const hoje = new Date();
        const validade = p.planExpiresAt ? new Date(p.planExpiresAt) : null;
        const isVip = p.is_exempt === true || String(p.is_exempt).toLowerCase() === 'true' || p.is_exempt === 1;
        const isAtivoEValido = p.status === 'active' && (isVip || !!(validade && validade > hoje));

        if (!isAtivoEValido || p.profile_paused) {
          Alert.alert(
            'Perfil Público Indisponível',
            p.profile_paused
              ? 'Seu perfil está pausado no momento. Reative a exibição em Meu Perfil para visualizar sua página pública.'
              : 'Ative seu perfil ou assinatura em Assinatura & Planos para visualizar sua página pública.',
            [
              { text: 'Cancelar', style: 'cancel' },
              {
                text: p.profile_paused ? 'Ir para Meu Perfil' : 'Ver Assinatura',
                onPress: () => navigateTab(p.profile_paused ? 'meu_perfil' : 'assinatura'),
              },
            ]
          );
          return;
        }

        const slug = p.slug || user?.slug;
        if (slug) {
          router.push(`/${slug}` as any);
          return;
        }
      }
    } catch {
      // Fallback para slug local
    }

    if (user?.slug) {
      router.push(`/${user.slug}` as any);
    } else {
      navigateTab('meu_perfil');
    }
  };

  const handleActionPress = (action: FaqAction) => {
    if (action.route) {
      navigateTab(action.route);
      return;
    }
    if (action.externalAction === 'whatsapp_support') {
      const numeroYelo = '5511988887723';
      const msg = encodeURIComponent('Olá! Sou psicólogo cadastrado na Yelo e tenho uma dúvida:');
      Linking.openURL(`https://wa.me/${numeroYelo}?text=${msg}`).catch(() => {
        Alert.alert('Suporte Yelo', 'Envie um e-mail para oi@yelopsi.com.br ou use a aba Fale com a Yelo.');
      });
      return;
    }
    if (action.externalAction === 'public_profile') {
      handleOpenPublicProfile();
    }
  };

  // =====================================================
  // VISÃO DE ARTIGO (ESTILO CHATWOOT ADAPTADO À YELO)
  // =====================================================
  if (activeArticle) {
    const { cat, item, prevItem, nextItem } = activeArticle;
    return (
      <View style={styles.container}>
        <YeloScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* BOTÃO VOLTAR PARA A LISTA */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setActiveArticleId(null)}
            style={styles.backBtn}
          >
            <Feather name="chevron-left" size={18} color="#1B4332" />
            <Text style={styles.backBtnText}>Voltar para todas as perguntas</Text>
          </TouchableOpacity>

          {/* CABEÇALHO DO ARTIGO (PADRÃO VERDE YELO + PERGUNTA EM DESTAQUE) */}
          <LinearGradient
            colors={['#1B4332', '#2D6A4F']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.articleHero}
          >
            <View style={styles.breadcrumbRow}>
              <TouchableOpacity onPress={() => { setActiveArticleId(null); setActiveCategory('all'); }}>
                <Text style={styles.breadcrumbLink}>Principal</Text>
              </TouchableOpacity>
              <Feather name="chevron-right" size={13} color="rgba(255,255,255,0.65)" />
              <TouchableOpacity onPress={() => { setActiveArticleId(null); setActiveCategory(cat.id); }}>
                <Text style={styles.breadcrumbLink}>{cat.title}</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.articleTitle}>{item.q}</Text>

            <View style={styles.articleMetaRow}>
              <View style={styles.articleCatBadge}>
                <Text style={styles.articleCatBadgeText}>
                  {cat.icon} {cat.title}
                </Text>
              </View>
              <Text style={styles.articleMetaSub}>Guia do Painel • Yelo</Text>
            </View>
          </LinearGradient>

          {/* CORPO DA RESPOSTA (ALTO CONTRASTE) */}
          <View style={styles.articleCard}>
            <View style={styles.answerBadge}>
              <Text style={styles.answerBadgeText}>RESPOSTA</Text>
            </View>

            {item.paragraphs.map((p, idx) => (
              <Text key={idx} style={styles.answerParagraph}>
                {p}
              </Text>
            ))}

            {item.bullets && item.bullets.length > 0 && (
              <View style={styles.bulletsList}>
                {item.bullets.map((bullet, idx) => {
                  const colonIdx = bullet.indexOf(':');
                  const hasLabel =
                    colonIdx > 0 &&
                    colonIdx <= 48 &&
                    !bullet.slice(0, colonIdx).includes('http');
                  return (
                    <View key={idx} style={styles.bulletRow}>
                      <View style={styles.bulletDotCircle} />
                      <Text style={styles.bulletText}>
                        {hasLabel ? (
                          <>
                            <Text style={styles.bulletLabelBold}>
                              {bullet.slice(0, colonIdx + 1)}
                            </Text>
                            {bullet.slice(colonIdx + 1)}
                          </>
                        ) : (
                          bullet
                        )}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}

            {item.tip && (
              <View style={styles.tipBox}>
                <Text style={styles.tipText}>
                  <Text style={{ fontWeight: '800', color: '#78350F' }}>
                    💡 Dica prática:{' '}
                  </Text>
                  {item.tip}
                </Text>
              </View>
            )}

            {item.actions && item.actions.length > 0 && (
              <View style={styles.actionsWrap}>
                {item.actions.map((action, idx) => {
                  const isPrimary = idx === 0;
                  return (
                    <TouchableOpacity
                      key={idx}
                      activeOpacity={0.82}
                      onPress={() => handleActionPress(action)}
                      style={[
                        styles.actionPill,
                        isPrimary ? styles.actionPillPrimary : styles.actionPillSecondary,
                      ]}
                    >
                      <Text
                        style={[
                          styles.actionPillText,
                          isPrimary ? styles.actionPillTextPrimary : styles.actionPillTextSecondary,
                        ]}
                      >
                        {action.label}
                      </Text>
                      <Feather
                        name="arrow-right"
                        size={14}
                        color={isPrimary ? '#FFEE8C' : '#1B4332'}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            <View style={styles.articlePager}>
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={!prevItem}
                onPress={() => prevItem && setActiveArticleId(prevItem.id)}
                style={[styles.pagerBtn, !prevItem && styles.pagerBtnDisabled]}
              >
                <Text style={styles.pagerBtnText}>← Anterior</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={!nextItem}
                onPress={() => nextItem && setActiveArticleId(nextItem.id)}
                style={[styles.pagerBtn, !nextItem && styles.pagerBtnDisabled]}
              >
                <Text style={styles.pagerBtnText}>Próxima →</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* NESTA CATEGORIA (TOC) */}
          <View style={styles.tocCard}>
            <Text style={styles.tocTitle}>NESTA CATEGORIA ({cat.items.length})</Text>
            {cat.items.map((it) => {
              const isCurrent = it.id === item.id;
              return (
                <TouchableOpacity
                  key={it.id}
                  activeOpacity={0.75}
                  onPress={() => setActiveArticleId(it.id)}
                  style={[styles.tocItem, isCurrent && styles.tocItemActive]}
                >
                  <Text style={[styles.tocItemText, isCurrent && styles.tocItemTextActive]}>
                    {it.q}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* SUPORTE */}
          <View style={styles.footerCard}>
            <Text style={styles.footerTitle}>Ainda ficou com alguma dúvida?</Text>
            <Text style={styles.footerDesc}>
              Nossa equipe atende diretamente no WhatsApp sem fila de chamados, ou troque ideias no Fórum.
            </Text>
            <View style={styles.footerButtonsRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => navigateTab('fale_com_a_yelo')}
                style={styles.footerBtnPrimary}
              >
                <Text style={styles.footerBtnPrimaryText}>💬 Fale com a Yelo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => navigateTab('forum')}
                style={styles.footerBtnSecondary}
              >
                <Text style={styles.footerBtnSecondaryText}>🗣️ Abrir Fórum</Text>
              </TouchableOpacity>
            </View>
          </View>
        </YeloScrollView>
      </View>
    );
  }

  // =====================================================
  // VISÃO PRINCIPAL DO PORTAL (TODAS AS CATEGORIAS E 40 PERGUNTAS)
  // =====================================================
  return (
    <View style={styles.container}>
      <YeloScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => navigateTab('ajustes')}
          style={styles.backBtn}
        >
          <Feather name="chevron-left" size={18} color="#1B4332" />
          <Text style={styles.backBtnText}>Voltar para Ajustes</Text>
        </TouchableOpacity>

        {/* CABEÇALHO DO PORTAL (PADRÃO VERDE YELO) */}
        <LinearGradient
          colors={['#1B4332', '#2D6A4F']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroBadge}>
            <Text style={styles.heroBadgeText}>
              📚 {categories.length} categorias • {totalCount} perguntas
            </Text>
          </View>
          <Text style={styles.heroTitle}>Central de Ajuda da Yelo</Text>
          <Text style={styles.heroSubtitle}>
            Toque em qualquer pergunta para abrir a resposta completa com atalhos diretos.
          </Text>

          {/* BUSCA */}
          <View style={styles.searchContainer}>
            <Feather name="search" size={17} color="#334155" style={styles.searchIcon} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Pesquisar dúvida (ex: preço, Pix, XP...)"
              placeholderTextColor="#475569"
              autoCorrect
              autoCapitalize="none"
              style={styles.searchInput}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                style={styles.clearSearchBtn}
                activeOpacity={0.75}
              >
                <Feather name="x" size={14} color="#0F172A" />
              </TouchableOpacity>
            )}
          </View>

          {/* 2 DROPDOWNS NATIVOS (ZERO ROLAGEM LATERAL) */}
          <View style={[styles.selectsGrid, isTablet && styles.selectsGridTablet]}>
            <View style={[styles.selectGroup, isTablet && styles.selectGroupTablet]}>
              <Text style={styles.selectLabel}>CATEGORIA</Text>
              <NativeSelectMenu
                title="Filtrar por categoria"
                options={categoryOptions}
                selectedValue={activeCategory}
                onSelect={(val) => setActiveCategory(val || 'all')}
                style={{ width: '100%' }}
              >
                <View style={styles.selectTrigger}>
                  <Text style={styles.selectTriggerText} numberOfLines={1}>
                    {selectedCategoryLabel}
                  </Text>
                  <Feather name="chevron-down" size={16} color="#0F172A" />
                </View>
              </NativeSelectMenu>
            </View>

            <View style={[styles.selectGroup, isTablet && styles.selectGroupTablet]}>
              <Text style={styles.selectLabel}>MAIS BUSCADOS</Text>
              <NativeSelectMenu
                title="Assuntos mais buscados"
                options={quickOptions}
                selectedValue={selectedQuickValue}
                onSelect={(val) => {
                  const next = val || '';
                  setSearchQuery(next);
                  if (next) setActiveCategory('all');
                }}
                style={{ width: '100%' }}
              >
                <View style={styles.selectTrigger}>
                  <Text style={styles.selectTriggerText} numberOfLines={1}>
                    {selectedQuickLabel}
                  </Text>
                  <Feather name="chevron-down" size={16} color="#0F172A" />
                </View>
              </NativeSelectMenu>
            </View>
          </View>
        </LinearGradient>

        {hasSearch && (
          <View style={styles.resultsBar}>
            <Text style={styles.resultsBarText}>
              {totalVisible} {totalVisible === 1 ? 'resultado encontrado' : 'resultados encontrados'}
            </Text>
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Text style={styles.resultsClearText}>Limpar busca</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* GRADE DE TODAS AS CATEGORIAS E TODAS AS PERGUNTAS */}
        {filteredCategories.length > 0 ? (
          filteredCategories.map((cat) => (
            <View key={cat.id} style={styles.categoryCard}>
              <View style={styles.categoryHead}>
                <View style={styles.categoryIconBox}>
                  <Text style={{ fontSize: 18 }}>{cat.icon}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.categoryTitle}>{cat.title}</Text>
                  <Text style={styles.categorySubtitle}>{cat.subtitle}</Text>
                </View>
                <View style={styles.categoryCountPill}>
                  <Text style={styles.categoryCountText}>
                    {cat.filteredItems.length} {cat.filteredItems.length === 1 ? 'pergunta' : 'perguntas'}
                  </Text>
                </View>
              </View>

              {cat.filteredItems.map((item, idx) => (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.75}
                  onPress={() => setActiveArticleId(item.id)}
                  style={[
                    styles.questionLinkRow,
                    idx === cat.filteredItems.length - 1 && { borderBottomWidth: 0 },
                  ]}
                >
                  <Text style={styles.questionLinkText}>{item.q}</Text>
                  <Feather name="chevron-right" size={18} color="#475569" />
                </TouchableOpacity>
              ))}
            </View>
          ))
        ) : (
          <View style={styles.emptyBox}>
            <Text style={{ fontSize: 34, marginBottom: 8 }}>🔍</Text>
            <Text style={styles.emptyTitle}>Nenhuma pergunta encontrada</Text>
            <Text style={styles.emptySubtitle}>
              Tente termos mais curtos (como Pix, avaliação, bio ou XP) ou limpe os filtros.
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}
              style={styles.emptyBtn}
            >
              <Text style={styles.emptyBtnText}>Ver todas as categorias</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* RODAPÉ DE SUPORTE */}
        <View style={styles.footerCard}>
          <Text style={styles.footerTitle}>Ainda ficou com alguma dúvida?</Text>
          <Text style={styles.footerDesc}>
            Nossa equipe atende diretamente no WhatsApp sem fila de chamados, ou troque ideias no Fórum.
          </Text>
          <View style={styles.footerButtonsRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => navigateTab('fale_com_a_yelo')}
              style={styles.footerBtnPrimary}
            >
              <Text style={styles.footerBtnPrimaryText}>💬 Fale com a Yelo</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => navigateTab('forum')}
              style={styles.footerBtnSecondary}
            >
              <Text style={styles.footerBtnSecondaryText}>🗣️ Abrir Fórum</Text>
            </TouchableOpacity>
          </View>
        </View>
      </YeloScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 130,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    marginBottom: 14,
  },
  backBtnText: {
    color: '#1B4332',
    fontSize: 13,
    fontWeight: '700',
  },

  /* HERO DO PORTAL (PADRÃO VERDE YELO) */
  heroCard: {
    borderRadius: 20,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#1B4332',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 6,
  },
  heroBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 238, 140, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255, 238, 140, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  heroBadgeText: {
    color: '#FFEE8C',
    fontSize: 11.5,
    fontWeight: '800',
  },
  heroTitle: {
    fontSize: 23,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  heroSubtitle: {
    fontSize: 13.5,
    color: 'rgba(255, 255, 255, 0.9)',
    lineHeight: 19.5,
    marginBottom: 14,
    textAlign: 'justify',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
    marginBottom: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    color: '#0F172A',
    fontWeight: '500',
  },
  clearSearchBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
  },
  selectsGrid: {
    gap: 10,
  },
  selectsGridTablet: {
    flexDirection: 'row',
    gap: 12,
  },
  selectGroup: {
    gap: 4,
  },
  selectGroupTablet: {
    flex: 1,
  },
  selectLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: 'rgba(255, 255, 255, 0.85)',
    paddingLeft: 2,
  },
  selectTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    backgroundColor: '#FFFFFF',
  },
  selectTriggerText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },

  resultsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  resultsBarText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  resultsClearText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1B4332',
    textDecorationLine: 'underline',
  },

  /* CARDS DE CATEGORIA COM TODAS AS PERGUNTAS */
  categoryCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 16,
  },
  categoryHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 15,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
  },
  categoryIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EDF6F0',
    borderWidth: 1,
    borderColor: '#B7DCC6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1B4332',
  },
  categorySubtitle: {
    fontSize: 12.2,
    color: '#334155',
    marginTop: 2,
    lineHeight: 17,
  },
  categoryCountPill: {
    backgroundColor: '#E6F4EC',
    borderWidth: 1,
    borderColor: '#B7DCC6',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  categoryCountText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1B4332',
  },
  questionLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  questionLinkText: {
    flex: 1,
    fontSize: 14.2,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 20,
  },

  /* VISÃO DE ARTIGO (PADRÃO VERDE YELO) */
  articleHero: {
    borderRadius: 20,
    padding: 20,
    marginBottom: 14,
    shadowColor: '#1B4332',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 6,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
    marginBottom: 10,
  },
  breadcrumbLink: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFEE8C',
  },
  articleTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 27,
    marginBottom: 12,
  },
  articleMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  articleCatBadge: {
    backgroundColor: 'rgba(255, 238, 140, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255, 238, 140, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  articleCatBadgeText: {
    color: '#FFEE8C',
    fontSize: 11.5,
    fontWeight: '800',
  },
  articleMetaSub: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.85)',
  },
  articleCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
  },
  answerBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginBottom: 12,
  },
  answerBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: '#0F172A',
  },
  answerParagraph: {
    fontSize: 14.8,
    color: '#1E293B',
    lineHeight: 23.5,
    marginBottom: 12,
    textAlign: 'justify',
  },
  bulletsList: {
    marginTop: 2,
    marginBottom: 12,
    gap: 9,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  bulletDotCircle: {
    width: 6.5,
    height: 6.5,
    borderRadius: 4,
    backgroundColor: '#1B4332',
    marginTop: 8,
  },
  bulletText: {
    flex: 1,
    fontSize: 14.5,
    color: '#1E293B',
    lineHeight: 22,
    textAlign: 'justify',
  },
  bulletLabelBold: {
    fontWeight: '800',
    color: '#0F172A',
  },
  tipBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderLeftWidth: 4,
    borderLeftColor: '#D97706',
    borderRadius: 10,
    padding: 13,
    marginTop: 6,
  },
  tipText: {
    fontSize: 13.6,
    color: '#78350F',
    lineHeight: 20,
    textAlign: 'justify',
  },
  actionsWrap: {
    gap: 8,
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 999,
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  actionPillPrimary: {
    backgroundColor: '#1B4332',
    borderWidth: 1.5,
    borderColor: '#1B4332',
  },
  actionPillSecondary: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1.5,
    borderColor: '#1B4332',
  },
  actionPillText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  actionPillTextPrimary: {
    color: '#FFEE8C',
  },
  actionPillTextSecondary: {
    color: '#1B4332',
  },
  articlePager: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  pagerBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  pagerBtnDisabled: {
    opacity: 0.4,
  },
  pagerBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },

  /* NESTA CATEGORIA (TOC) */
  tocCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  tocTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#334155',
    marginBottom: 8,
    paddingLeft: 4,
  },
  tocItem: {
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    marginBottom: 2,
  },
  tocItemActive: {
    borderLeftColor: '#1B4332',
    backgroundColor: '#EDF6F0',
  },
  tocItemText: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#334155',
    lineHeight: 19,
  },
  tocItemTextActive: {
    color: '#1B4332',
    fontWeight: '800',
  },

  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#94A3B8',
    borderRadius: 16,
    paddingVertical: 36,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginBottom: 18,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13.5,
    color: '#334155',
    textAlign: 'center',
    marginBottom: 16,
  },
  emptyBtn: {
    backgroundColor: '#1B4332',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 999,
  },
  emptyBtnText: {
    color: '#FFEE8C',
    fontSize: 13.5,
    fontWeight: '700',
  },

  footerCard: {
    backgroundColor: '#EDF6F0',
    borderWidth: 1,
    borderColor: '#B7DCC6',
    borderRadius: 16,
    padding: 18,
    marginTop: 6,
  },
  footerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1B4332',
    marginBottom: 4,
  },
  footerDesc: {
    fontSize: 13.5,
    color: '#1E293B',
    lineHeight: 20,
    marginBottom: 14,
    textAlign: 'justify',
  },
  footerButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  footerBtnPrimary: {
    flexGrow: 1,
    alignItems: 'center',
    backgroundColor: '#1B4332',
    borderWidth: 1.5,
    borderColor: '#1B4332',
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 999,
  },
  footerBtnPrimaryText: {
    color: '#FFEE8C',
    fontSize: 13.5,
    fontWeight: '700',
  },
  footerBtnSecondary: {
    flexGrow: 1,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#1B4332',
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 999,
  },
  footerBtnSecondaryText: {
    color: '#1B4332',
    fontSize: 13.5,
    fontWeight: '700',
  },
});
