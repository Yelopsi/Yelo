import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Image, Dimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import YeloScrollView from '../components/YeloScrollView';
import Footer from '../components/Footer';
import PublicBottomNav from '../components/PublicBottomNav';
import PublicHeader from '../components/PublicHeader';
import api from '../services/api';
import { fetchPublicNewPricingStatus, isMobileNewPricingActive } from '../utils/pricingLaunch';

const { width } = Dimensions.get('window');

const FaqItem = ({ question, answer }: { question: string, answer: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <View className="mb-[15px] bg-white rounded-[16px] border border-black/5 overflow-hidden shadow-sm shadow-black/5">
      <TouchableOpacity 
        className="flex-row justify-between items-center p-[20px]" 
        activeOpacity={0.7}
        onPress={() => setIsOpen(!isOpen)}
      >
        <Text className="font-title text-[#1B4332] text-[18px] flex-1 mr-[10px]">{question}</Text>
        <Feather name={isOpen ? "minus" : "plus"} size={24} color="#1B4332" />
      </TouchableOpacity>
      {isOpen && (
        <View className="px-[20px] pb-[20px]">
          <Text className="font-sans text-[#555] text-[16px] leading-6">{answer}</Text>
        </View>
      )}
    </View>
  );
};

const COLLAGE_PRANCHETA = require('../../assets/images/yelo_psi_prancheta.jpg');
const COLLAGE_ATENDIMENTO = require('../../assets/images/yelo_psi_atendimento.jpg');
const COLLAGE_DESENHO_GESTAO = require('../../assets/images/yelo_desenho_gestao.png');
const COLLAGE_SESSAO = require('../../assets/images/yelo_psi_sessao.jpg');
const COLLAGE_CONSULTA = require('../../assets/images/yelo_psi_consulta.jpg');
const COLLAGE_DESENHO_MATCH = require('../../assets/images/yelo_desenho_match.png');

type DepoimentoPsi = {
  comment?: string;
  rating: number;
  nome: string;
  fotoUrl?: string | null;
  abordagem: string;
};

const DEFAULT_DEPOIMENTOS_PSI: DepoimentoPsi[] = [
  {
    comment: 'O suporte é, sem dúvida, um diferencial gigantesco. Recebi orientações super atenciosas de como ajustar a minha biografia para focar na dor do paciente e gerar mais conexão.',
    nome: 'Marina S.',
    fotoUrl: null,
    abordagem: 'TCC',
    rating: 5,
  },
  {
    comment: 'A plataforma é linda e super intuitiva. Dá pra ver que foi desenhada pra facilitar a nossa vida, sem aquela poluição visual pesada.',
    nome: 'Camila E.',
    fotoUrl: null,
    abordagem: 'Humanista',
    rating: 5,
  },
  {
    comment: 'Estou começando na clínica agora e as ferramentas de gestão ajudam demais. Ter os 7 dias para testar sem compromisso tira qualquer peso.',
    nome: 'Felipe L.',
    fotoUrl: null,
    abordagem: 'Psicanálise',
    rating: 5,
  },
  {
    comment: 'Não cobrarem comissão por sessão faz toda a diferença. Adoro!',
    nome: 'Juliana P.',
    fotoUrl: null,
    abordagem: 'Sistêmica',
    rating: 5,
  },
];

const formatRatingTotal = (val: string | number) => {
  if (typeof val === 'number') return val.toLocaleString('pt-BR');
  const parsed = Number(val);
  return !Number.isNaN(parsed) && /^\d+$/.test(String(val)) ? parsed.toLocaleString('pt-BR') : String(val);
};

export default function ProfissionaisScreen() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isNewPricing, setIsNewPricing] = useState<boolean>(() => isMobileNewPricingActive());
  const [heroStats, setHeroStats] = useState<{
    pacientesImpactados: number;
    totalPsisCadastrados: number;
    taxaConversao: number;
    mediaAvaliacao: string;
    totalAvaliacoesPlataforma: string | number;
    depoimentosPsi: DepoimentoPsi[];
  }>({
    pacientesImpactados: 2851,
    totalPsisCadastrados: 523,
    taxaConversao: 64,
    mediaAvaliacao: '4.9',
    totalAvaliacoesPlataforma: '150+',
    depoimentosPsi: DEFAULT_DEPOIMENTOS_PSI,
  });

  useEffect(() => {
    let active = true;
    fetchPublicNewPricingStatus().then((val) => {
      if (active) setIsNewPricing(val);
    }).catch(() => {});
    api.get('/api/public/profissionais-stats').then((res) => {
      if (!active || !res?.data) return;
      setHeroStats((prev) => ({
        pacientesImpactados: Number(res.data.pacientesImpactados) > 0 ? Number(res.data.pacientesImpactados) : prev.pacientesImpactados,
        totalPsisCadastrados: Number(res.data.totalPsisCadastrados) > 0 ? Number(res.data.totalPsisCadastrados) : prev.totalPsisCadastrados,
        taxaConversao: Number(res.data.taxaConversao) > 0 ? Number(res.data.taxaConversao) : prev.taxaConversao,
        mediaAvaliacao: res.data.mediaAvaliacao || prev.mediaAvaliacao,
        totalAvaliacoesPlataforma: res.data.totalAvaliacoesPlataforma ?? prev.totalAvaliacoesPlataforma,
        depoimentosPsi: Array.isArray(res.data.depoimentosPsi) && res.data.depoimentosPsi.length > 0
          ? res.data.depoimentosPsi
          : prev.depoimentosPsi,
      }));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: '#1B4332' }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: isScrolled ? '#ffffff' : '#1B4332' }} edges={['top']}>
        <PublicHeader isScrolled={isScrolled} />
        <YeloScrollView 
          refreshColor="#1B4332" 
          contentContainerStyle={{ flexGrow: 1, backgroundColor: '#f9fafb' }}
          onScroll={(e) => setIsScrolled(e.nativeEvent.contentOffset.y > 20)}
          scrollEventThrottle={16}
        >
        
        {/* ================= 1. HERO SECTION ================= */}
        <View className="bg-[#1B4332] pt-[40px] px-[20px] pb-[80px] items-center relative">
          
          <View className="bg-[#112A20] border border-[#FFEE8C]/20 border-l-[6px] border-l-[#FFEE8C] rounded-[16px] p-[16px] mb-[30px] flex-row items-center w-full max-w-[600px] shadow-lg shadow-black/20">
            <View className="w-[45px] h-[45px] bg-[#FFEE8C]/15 rounded-full items-center justify-center mr-[15px]">
              <Text className="text-[20px]">🚀</Text>
            </View>
            <View className="flex-1">
              <Text className="text-[#FFEE8C] font-title text-[16px] mb-[4px]">
                {isNewPricing ? 'Plano Comunidade Grátis + Essencial' : 'Plataforma em Fase de Lançamento'}
              </Text>
              <Text className="text-white/90 font-sans text-[14px] leading-5">
                {isNewPricing
                  ? 'Use a gestão gratuitamente sem cartão ou ative o Plano Essencial com 7 dias grátis para receber pacientes.'
                  : 'Aproveite condições exclusivas e destaque-se como um dos primeiros profissionais na Yelo.'}
              </Text>
            </View>
          </View>

          <Text className="text-white font-title text-[40px] text-center leading-[44px] mb-[20px] max-w-[600px]">
            Viva da Psicologia com autonomia e segurança
          </Text>
          <Text className="text-white/90 font-sans text-[18px] text-center mb-[40px] max-w-[600px] leading-7">
            A Yelo conecta você a pacientes que buscam exatamente a sua abordagem. Simplifique sua gestão, receba pagamentos garantidos e foque no que importa: o atendimento.
          </Text>

          <TouchableOpacity 
            onPress={() => router.push('/psi_questionario')}
            className="bg-[#FFEE8C] rounded-[50px] py-[16px] px-[30px] w-full max-w-[400px] items-center shadow-lg shadow-[#FFEE8C]/20 mb-[12px]"
          >
            <Text className="text-[#1B4332] font-extrabold font-sans text-[16px] uppercase tracking-wide">
              Criar meu perfil (7 dias grátis)
            </Text>
          </TouchableOpacity>
          <Text className="text-white/90 font-sans text-[14px] text-center mb-[10px]">
            {isNewPricing ? 'Depois, a partir de R$99/mês.' : 'Sem cartão de crédito. Depois, apenas R$99/mês.'}
          </Text>
        </View>

        {/* WAVE 1: Hero to Stats */}
        <View className="w-full -mt-[1px] bg-white">
          <Svg viewBox="0 0 1440 320" width="100%" height={width * (120 / 1440)} preserveAspectRatio="none" style={{ backgroundColor: '#1B4332' }}>
            <Path fill="#ffffff" fillOpacity="1" d="M0,96L48,112C96,128,192,160,288,160C384,160,480,128,576,112C672,96,768,96,864,112C960,128,1056,160,1152,165.3C1248,171,1344,149,1392,138.7L1440,128L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z" />
          </Svg>
        </View>

        {/* ================= 2. STATS SECTION ================= */}
        <View className="bg-white px-[20px] pb-[40px] w-full z-10 pt-[10px]">
          <View className="w-full max-w-[1000px] self-center bg-white p-[30px] rounded-[24px] border border-black/5 shadow-xl shadow-black/10 flex-col gap-[30px]">
            <View className="items-center">
              <Text className="font-title text-[#1B4332] text-[40px] mb-[5px]">
                {heroStats.pacientesImpactados.toLocaleString('pt-BR')}+
              </Text>
              <Text className="font-sans text-[#666] text-[16px] text-center font-medium">Pacientes impactados</Text>
            </View>
            <View className="items-center">
              <Text className="font-title text-[#1B4332] text-[40px] mb-[5px]">
                {heroStats.totalPsisCadastrados.toLocaleString('pt-BR')}+
              </Text>
              <Text className="font-sans text-[#666] text-[16px] text-center font-medium">Profissionais que já escolheram a Yelo</Text>
            </View>
            <View className="items-center">
              <Text className="font-title text-[#1B4332] text-[40px] mb-[5px]">
                {heroStats.taxaConversao.toLocaleString('pt-BR', {
                  minimumFractionDigits: Number.isInteger(heroStats.taxaConversao) ? 0 : 1,
                  maximumFractionDigits: 1
                })}%
              </Text>
              <Text className="font-sans text-[#666] text-[16px] text-center font-medium">Taxa Média de conversão de contatos em pacientes</Text>
            </View>
          </View>
        </View>

        {/* WAVE 2: Stats to Jornada */}
        <View className="w-full -mt-[1px] bg-[#fdfaf6]">
          <Svg viewBox="0 0 1440 320" width="100%" height={width * (120 / 1440)} preserveAspectRatio="none" style={{ backgroundColor: '#ffffff' }}>
            <Path fill="#fdfaf6" fillOpacity="1" d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,213.3C1248,203,1344,213,1392,218.7L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z" />
          </Svg>
        </View>

        {/* ================= 3. JORNADA DO PROFISSIONAL ================= */}
        <View className="bg-[#fdfaf6] px-[20px] pb-[48px] pt-[20px] items-center">
          <View className="w-full max-w-[800px]">
            <View className="self-start bg-[#E6F4F1] border border-[#1B4332]/15 rounded-full px-3.5 py-1.5 mb-4">
              <Text className="font-sans font-bold text-[#1B4332] text-[12px] tracking-wide">
                Nossa Proposta
              </Text>
            </View>

            <Text className="font-title text-[#1B4332] text-[30px] mb-[22px] leading-[36px]">
              Do consultório vazio à gestão de alta performance
            </Text>

            <View className="bg-[#F8F3ED] p-[24px] rounded-tl-[24px] rounded-tr-[48px] rounded-br-[24px] rounded-bl-[48px] border border-[#1B4332]/10 mb-5">
              <Text className="font-sans text-[#4a4a4a] text-[16px] leading-6 mb-[14px]">
                Sabemos que a faculdade nos prepara para a clínica, mas não para o mercado. Muitos psicólogos iniciam sua jornada divididos entre o desejo de ajudar e a burocracia de captar pacientes, cobrar sessões e gerir faltas. A Yelo nasce para eliminar esse ruído.
              </Text>
              <Text className="font-sans text-[#4a4a4a] text-[16px] leading-6">
                Imagine não precisar mais enviar mensagens de cobrança constrangedoras ou passar horas tentando configurar anúncios no Google. Nós cuidamos da infraestrutura digital para que sua única preocupação seja o acolhimento e o manejo clínico.
              </Text>
            </View>

            <View className="flex-row flex-wrap gap-2 mb-7">
              {['Match Inteligente', 'Comunidade & Fórum', 'Gestão Completa'].map((pill) => (
                <View key={pill} className="bg-white border border-[#1B4332]/15 rounded-full px-3.5 py-1.5">
                  <Text className="font-sans font-semibold text-[#1B4332] text-[12px]">{pill}</Text>
                </View>
              ))}
            </View>

            {/* Colagem Híbrida 1: Fotos reais + Ilustração Gestão */}
            <View className="w-full h-[270px] relative items-center justify-center my-2">
              <View className="absolute top-3 left-2 w-[210px] h-[210px] rounded-full bg-[#FFEE8C]/50" />
              <View className="absolute bottom-2 right-4 w-[130px] h-[130px] rounded-full bg-[#E6F4F1]" />

              <View className="absolute left-3 top-2 w-[62%] h-[220px] rounded-tl-[120px] rounded-tr-[120px] rounded-bl-[24px] rounded-br-[24px] overflow-hidden border-4 border-white shadow-md">
                <Image source={COLLAGE_PRANCHETA} className="w-full h-full" resizeMode="cover" />
              </View>

              <View className="absolute right-3 top-6 w-[38%] h-[116px] rounded-[20px] overflow-hidden border-4 border-white shadow-md">
                <Image source={COLLAGE_ATENDIMENTO} className="w-full h-full" resizeMode="cover" />
              </View>

              <Image
                source={COLLAGE_DESENHO_GESTAO}
                className="absolute right-4 bottom-1 w-[170px] h-[116px]"
                resizeMode="contain"
              />
            </View>
          </View>
        </View>

        {/* WAVE 3: Jornada to Benefícios */}
        <View className="w-full -mt-[1px] bg-white">
          <Svg viewBox="0 0 1440 320" width="100%" height={width * (120 / 1440)} preserveAspectRatio="none" style={{ backgroundColor: '#fdfaf6' }}>
            <Path fill="#ffffff" fillOpacity="1" d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,213.3C1248,203,1344,213,1392,218.7L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z" />
          </Svg>
        </View>

        {/* ================= 4. BENEFÍCIOS ================= */}
        <View className="bg-white px-[20px] pb-[60px] pt-[20px] items-center">
          <Text className="font-title text-[#1B4332] text-[32px] text-center mb-[15px]">Por que escolher a Yelo?</Text>
          <Text className="font-sans text-[#666] text-[17px] text-center mb-[40px] max-w-[600px] leading-7">
            Não somos apenas um marketplace. Somos um ecossistema pensado para sustentar e alavancar sua carreira clínica.
          </Text>
          
          <View className="flex-col gap-[24px] w-full max-w-[1100px]">
            {/* Card 1 */}
            <View className="bg-[#F8F3ED] p-[28px] rounded-tl-[24px] rounded-tr-[56px] rounded-bl-[56px] rounded-br-[24px] border border-[#1B4332]/10">
              <View className="w-[56px] h-[56px] bg-white rounded-full items-center justify-center mb-[18px] border border-[#1B4332]/10">
                <Feather name="compass" size={24} color="#1B4332" />
              </View>
              <Text className="font-title text-[#1B4332] text-[22px] mb-[12px]">Match Inteligente</Text>
              <Text className="font-sans text-[#4a4a4a] text-[16px] leading-6">Nosso algoritmo conecta você a pacientes que realmente se beneficiam da sua abordagem, aumentando a adesão e reduzindo desistências.</Text>
            </View>

            {/* Card 2 */}
            <View className="bg-[#E6F4F1] p-[28px] rounded-tl-[56px] rounded-tr-[24px] rounded-bl-[24px] rounded-br-[56px] border border-[#1B4332]/10">
              <View className="w-[56px] h-[56px] bg-white rounded-full items-center justify-center mb-[18px] border border-[#1B4332]/10">
                <Feather name="bar-chart-2" size={24} color="#1B4332" />
              </View>
              <Text className="font-title text-[#1B4332] text-[22px] mb-[12px]">Gestão Financeira</Text>
              <Text className="font-sans text-[#4a4a4a] text-[16px] leading-6">Painel completo de faturamento. Visualize receitas, emita recibos automáticos e receba com segurança, sem cobrar o paciente diretamente.</Text>
            </View>

            {/* Card 3 */}
            <View className="bg-[#FFF8E1] p-[28px] rounded-tl-[24px] rounded-tr-[56px] rounded-bl-[56px] rounded-br-[24px] border border-[#1B4332]/10">
              <View className="w-[56px] h-[56px] bg-white rounded-full items-center justify-center mb-[18px] border border-[#1B4332]/10">
                <Feather name="repeat" size={24} color="#1B4332" />
              </View>
              <Text className="font-title text-[#1B4332] text-[22px] mb-[12px]">Retenção e Fidelização</Text>
              <Text className="font-sans text-[#4a4a4a] text-[16px] leading-6">Sistema de lembretes automáticos via WhatsApp e reagendamento simplificado para reduzir faltas e manter a continuidade do tratamento.</Text>
            </View>
          </View>
        </View>

        {/* WAVE 4: Benefícios to Diferenciais */}
        <View className="w-full -mt-[1px] bg-[#fdfaf6]">
          <Svg viewBox="0 0 1440 320" width="100%" height={width * (120 / 1440)} preserveAspectRatio="none" style={{ backgroundColor: '#ffffff' }}>
            <Path fill="#fdfaf6" fillOpacity="1" d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,213.3C1248,203,1344,213,1392,218.7L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z" />
          </Svg>
        </View>

        {/* ================= 5. DIFERENCIAIS TÉCNICOS ================= */}
        <View className="bg-[#fdfaf6] pt-[20px] pb-[60px]">
          <View className="items-center px-[20px] mb-[32px]">
            <View className="bg-[#E6F4F1] border border-[#1B4332]/15 rounded-full px-3.5 py-1.5 mb-3">
              <Text className="font-sans font-bold text-[#1B4332] text-[12px] tracking-wide">
                Infraestrutura Clínica
              </Text>
            </View>
            <Text className="font-title text-[#1B4332] text-[30px] text-center leading-[36px]">
              Tecnologia de ponta com ética e segurança
            </Text>
          </View>
          
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            snapToInterval={295}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: 20 }}
          >
            <View className="bg-[#F8F3ED] p-[28px] rounded-tl-[24px] rounded-tr-[48px] rounded-bl-[48px] rounded-br-[24px] w-[280px] mr-[15px] border border-[#1B4332]/10">
              <View className="w-[46px] h-[46px] rounded-full bg-white items-center justify-center mb-4 border border-[#1B4332]/10">
                <Feather name="lock" size={20} color="#1B4332" />
              </View>
              <Text className="font-title text-[#1B4332] text-[20px] mb-[12px]">Segurança de Dados (LGPD)</Text>
              <Text className="font-sans text-[#4a4a4a] text-[15px] leading-6">Seus dados e os de seus pacientes são protegidos por criptografia de ponta a ponta. Seguimos rigorosamente as normas do CFP e a Lei Geral de Proteção de Dados.</Text>
            </View>
            <View className="bg-[#E6F4F1] p-[28px] rounded-tl-[48px] rounded-tr-[24px] rounded-bl-[24px] rounded-br-[48px] w-[280px] mr-[15px] border border-[#1B4332]/10">
              <View className="w-[46px] h-[46px] rounded-full bg-white items-center justify-center mb-4 border border-[#1B4332]/10">
                <Feather name="eye" size={20} color="#1B4332" />
              </View>
              <Text className="font-title text-[#1B4332] text-[20px] mb-[12px]">Visibilidade Nichada</Text>
              <Text className="font-sans text-[#4a4a4a] text-[15px] leading-6">Seja encontrado por quem busca sua especialidade. Seja ansiedade, depressão, luto ou terapia de casal, nosso algoritmo direciona o público certo.</Text>
            </View>
            <View className="bg-[#FFF8E1] p-[28px] rounded-tl-[24px] rounded-tr-[48px] rounded-bl-[48px] rounded-br-[24px] w-[280px] mr-[15px] border border-[#1B4332]/10">
              <View className="w-[46px] h-[46px] rounded-full bg-white items-center justify-center mb-4 border border-[#1B4332]/10">
                <Feather name="calendar" size={20} color="#1B4332" />
              </View>
              <Text className="font-title text-[#1B4332] text-[20px] mb-[12px]">Autonomia de Agenda</Text>
              <Text className="font-sans text-[#4a4a4a] text-[15px] leading-6">Você define seus horários, valores e disponibilidade. A plataforma trabalha para você, não o contrário. Sincronize sua vida pessoal e profissional.</Text>
            </View>
            <View className="bg-[#F2F7F4] p-[28px] rounded-tl-[48px] rounded-tr-[24px] rounded-bl-[24px] rounded-br-[48px] w-[280px] mr-[15px] border border-[#1B4332]/10">
              <View className="w-[46px] h-[46px] rounded-full bg-white items-center justify-center mb-4 border border-[#1B4332]/10">
                <Feather name="trending-up" size={20} color="#1B4332" />
              </View>
              <Text className="font-title text-[#1B4332] text-[20px] mb-[12px]">Relatórios de Desempenho</Text>
              <Text className="font-sans text-[#4a4a4a] text-[15px] leading-6">Entenda de onde vêm seus pacientes e qual sua taxa de retenção. Dados reais para você tomar decisões sobre sua carreira.</Text>
            </View>
          </ScrollView>
        </View>

        {/* WAVE 5: Diferenciais to Match Science */}
        <View className="w-full -mt-[1px] bg-white">
          <Svg viewBox="0 0 1440 320" width="100%" height={width * (120 / 1440)} preserveAspectRatio="none" style={{ backgroundColor: '#fdfaf6' }}>
            <Path fill="#ffffff" fillOpacity="1" d="M0,96L48,112C96,128,192,160,288,160C384,160,480,128,576,112C672,96,768,96,864,112C960,128,1056,160,1152,165.3C1248,171,1344,149,1392,138.7L1440,128L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z" />
          </Svg>
        </View>

        {/* ================= 6. MATCH SCIENCE ================= */}
        <View className="bg-white px-[20px] pt-[20px] pb-[60px] items-center">
          <View className="w-full max-w-[800px]">
            <View className="self-start bg-[#E6F4F1] border border-[#1B4332]/15 rounded-full px-3.5 py-1.5 mb-4">
              <Text className="font-sans font-bold text-[#1B4332] text-[12px] tracking-wide">
                Match Inteligente
              </Text>
            </View>

            <Text className="font-title text-[#1B4332] text-[30px] leading-[36px] mb-[20px]">
              Chega de ser apenas mais um em catálogos infinitos.
            </Text>
            <Text className="font-sans text-[#555] text-[16px] leading-7 mb-[16px]">
              Em outras plataformas, seu perfil fica perdido numa vitrine interminável. O paciente se sente sobrecarregado com tantas opções, compara apenas preços e frequentemente desiste sem agendar. <Text className="font-bold text-[#1B4332]">Nós invertemos esse jogo.</Text>
            </Text>
            <Text className="font-sans text-[#555] text-[16px] leading-7 mb-[22px]">
              Através do nosso <Text className="font-bold text-[#1B4332]">Questionário de Match Inteligente</Text>, mapeamos a dor exata, as preferências e o perfil clínico de quem busca ajuda. Em vez de uma lista solta de nomes, entregamos recomendações cirúrgicas. Quando seu perfil aparece, o paciente já sente que você é a escolha certa.
            </Text>
            <View className="bg-[#FFF8E1] border-l-[4px] border-[#1B4332] rounded-r-[20px] px-[18px] py-[16px] mb-6">
              <Text className="font-sans text-[#1B4332] font-medium text-[15px] leading-6">
                <Text className="font-bold">O resultado?</Text> Pacientes pré-qualificados, muito mais engajados e prontos para criar vínculo. Menos abandono após a primeira sessão e uma taxa de conversão imbatível para o seu consultório.
              </Text>
            </View>

            {/* Colagem Híbrida 2: Match Inteligente (espelho invertido) */}
            <View className="w-full h-[270px] relative items-center justify-center my-2">
              <View className="absolute bottom-3 left-4 w-[200px] h-[200px] rounded-full bg-[#E6F4F1]" />
              <View className="absolute top-2 right-4 w-[130px] h-[130px] rounded-full bg-[#FFEE8C]/55" />

              <View className="absolute right-3 top-2 w-[62%] h-[220px] rounded-tl-[120px] rounded-tr-[120px] rounded-bl-[24px] rounded-br-[24px] overflow-hidden border-4 border-white shadow-md">
                <Image source={COLLAGE_SESSAO} className="w-full h-full" resizeMode="cover" />
              </View>

              <View className="absolute left-3 top-5 w-[38%] h-[116px] rounded-[20px] overflow-hidden border-4 border-white shadow-md">
                <Image source={COLLAGE_CONSULTA} className="w-full h-full" resizeMode="cover" />
              </View>

              <Image
                source={COLLAGE_DESENHO_MATCH}
                className="absolute left-4 bottom-1 w-[170px] h-[116px]"
                resizeMode="contain"
              />
            </View>
          </View>
        </View>

        {/* WAVE 6: Match Science to Depoimentos */}
        <View className="w-full -mt-[1px] bg-[#fdfaf6]">
          <Svg viewBox="0 0 1440 320" width="100%" height={width * (120 / 1440)} preserveAspectRatio="none" style={{ backgroundColor: '#ffffff' }}>
            <Path fill="#fdfaf6" fillOpacity="1" d="M0,96L48,112C96,128,192,160,288,160C384,160,480,128,576,112C672,96,768,96,864,112C960,128,1056,160,1152,165.3C1248,171,1344,149,1392,138.7L1440,128L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z" />
          </Svg>
        </View>

        {/* ================= 7. DEPOIMENTOS ================= */}
        <View className="bg-[#fdfaf6] pt-[20px] pb-[60px]">
          <Text className="font-title text-[#1B4332] text-[32px] text-center mb-[14px] px-[20px]">
            O que dizem nossos parceiros
          </Text>

          {/* Rating Pill sincronizado com Home */}
          <View className="flex-row items-center justify-center gap-3 mb-[32px] px-[20px]">
            <View className="flex-row">
              <View className="w-7 h-7 rounded-full bg-[#FFF8E1] border-2 border-[#fdfaf6] items-center justify-center -mr-2.5 z-30">
                <Text className="font-sans font-bold text-[#1B4332] text-[11px]">M</Text>
              </View>
              <View className="w-7 h-7 rounded-full bg-[#E6F4F1] border-2 border-[#fdfaf6] items-center justify-center -mr-2.5 z-20">
                <Text className="font-sans font-bold text-[#1B4332] text-[11px]">C</Text>
              </View>
              <View className="w-7 h-7 rounded-full bg-[#F8F3ED] border-2 border-[#fdfaf6] items-center justify-center z-10">
                <Text className="font-sans font-bold text-[#1B4332] text-[11px]">F</Text>
              </View>
            </View>
            <View>
              <Text className="text-[#f59e0b] text-[13px] tracking-[1px] leading-none">★★★★★</Text>
              <Text className="font-sans text-[#555] text-[12px] mt-0.5">
                <Text className="font-bold text-[#1B4332]">{heroStats.mediaAvaliacao}/5</Text> ({formatRatingTotal(heroStats.totalAvaliacoesPlataforma)} avaliações)
              </Text>
            </View>
          </View>

          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            snapToInterval={320}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: 20 }}
          >
            {heroStats.depoimentosPsi.map((dep, idx) => {
              const hasComment = Boolean(dep.comment && dep.comment.trim().length > 0);
              const organicCorner = idx % 2 === 0
                ? 'rounded-tl-[24px] rounded-tr-[56px] rounded-bl-[56px] rounded-br-[24px]'
                : 'rounded-tl-[56px] rounded-tr-[24px] rounded-bl-[24px] rounded-br-[56px]';
              const stars = '★'.repeat(Math.max(1, Math.min(5, dep.rating || 5)));
              const initial = dep.nome ? dep.nome.trim().charAt(0).toUpperCase() : 'P';

              return (
                <View
                  key={`${dep.nome}-${idx}`}
                  className={`bg-white ${organicCorner} w-[300px] p-[26px] mr-[18px] border border-[#1B4332]/10 justify-between ${!hasComment ? 'items-center' : ''}`}
                >
                  <View className={!hasComment ? 'items-center' : ''}>
                    <Text className={`text-[#f59e0b] ${hasComment ? 'text-[18px] mb-[12px]' : 'text-[22px] mb-[16px]'}`}>
                      {stars}
                    </Text>
                    {hasComment && (
                      <Text className="font-sans text-[#555] text-[15px] italic leading-6 mb-[20px]">
                        "{dep.comment!.trim()}"
                      </Text>
                    )}
                  </View>

                  <View className={hasComment ? 'flex-row items-center' : 'items-center gap-2'}>
                    <View
                      className={`w-[44px] h-[44px] rounded-full bg-[#e8f5e9] overflow-hidden items-center justify-center border-2 border-[#fdfaf6] ${hasComment ? 'mr-[12px]' : 'mb-1'}`}
                    >
                      {dep.fotoUrl ? (
                        <Image source={{ uri: dep.fotoUrl }} className="w-full h-full" resizeMode="cover" />
                      ) : (
                        <Text className="text-[#1B4332] font-bold text-[17px]">{initial}</Text>
                      )}
                    </View>
                    <View className={!hasComment ? 'items-center' : 'flex-1'}>
                      <Text className="font-bold text-[#1B4332] text-[14px]" numberOfLines={1}>
                        {dep.nome}
                      </Text>
                      <Text className="font-sans text-[#777] text-[12px]" numberOfLines={1}>
                        {dep.abordagem}
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        </View>

        {/* WAVE 7: Depoimentos to FAQ */}
        <View className="w-full -mt-[1px] bg-white">
          <Svg viewBox="0 0 1440 320" width="100%" height={width * (120 / 1440)} preserveAspectRatio="none" style={{ backgroundColor: '#fdfaf6' }}>
            <Path fill="#ffffff" fillOpacity="1" d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,213.3C1248,203,1344,213,1392,218.7L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z" />
          </Svg>
        </View>

        {/* ================= 8. FAQ ================= */}
        <View className="bg-white px-[20px] pt-[20px] pb-[60px] items-center">
          <Text className="font-title text-[#1B4332] text-[32px] text-center mb-[36px]">Perguntas Frequentes</Text>
          <View className="w-full max-w-[800px]">
            <FaqItem question="Como recebo pelos meus atendimentos?" answer="O repasse é feito diretamente na sua conta bancária cadastrada, de forma segura e transparente. Você acompanha todo o fluxo financeiro pelo seu painel exclusivo." />
            <FaqItem question="Posso usar a Yelo mesmo já tendo meu consultório físico?" answer="Com certeza. A Yelo funciona como um braço digital de divulgação e gestão, ideal tanto para quem atende exclusivamente online quanto para quem deseja aumentar o fluxo do consultório presencial." />
            <FaqItem question="Existe período de carência ou fidelidade?" answer="Não. Acreditamos na parceria pela qualidade. Você pode alterar seu plano ou cancelar a qualquer momento, sem letras miúdas." />
            <FaqItem question="A plataforma emite recibos para o paciente?" answer="Sim, o sistema automatiza a geração de documentos, facilitando a vida do paciente para reembolsos e a sua organização contábil." />
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push('/faq')}
            className="mt-6 bg-[#F8F3ED] border border-[#1B4332]/15 rounded-full px-6 py-3 flex-row items-center gap-2"
          >
            <Text className="font-sans font-bold text-[#1B4332] text-[14px]">
              Ver todas as perguntas frequentes →
            </Text>
          </TouchableOpacity>
        </View>

        {/* WAVE 8: FAQ to Planos */}
        <View className="w-full -mt-[1px] bg-[#1B4332]">
          <Svg viewBox="0 0 1440 320" width="100%" height={width * (120 / 1440)} preserveAspectRatio="none" style={{ backgroundColor: '#ffffff' }}>
            <Path fill="#1B4332" fillOpacity="1" d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,213.3C1248,203,1344,213,1392,218.7L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z" />
          </Svg>
        </View>

        {/* ================= 9. PLANOS ================= */}
        <View className="bg-[#1B4332] pt-[40px] pb-[80px]">
          <Text className="font-title text-white text-[32px] text-center mb-[15px] px-[20px]">Planos transparentes</Text>
          <Text className="font-sans text-white/90 text-[17px] text-center mb-[50px] px-[20px]">
            Escolha a opção que melhor se adapta ao momento da sua carreira. Sem fidelidade, cancele quando quiser.
          </Text>

          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            snapToInterval={330}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: 20 }}
          >
            {isNewPricing ? (
              <>
                {/* Comunidade (Grátis) */}
                <View className="bg-white rounded-[24px] w-[310px] p-[30px] mr-[20px] flex-col">
                  <Text className="font-title text-[#333] text-[24px] mb-[6px]">Comunidade</Text>
                  <Text className="font-title text-[#1B4332] text-[20px] mb-[4px]">Grátis</Text>
                  <Text className="font-sans text-[#64748b] text-[13px] mb-[20px]">Sem cartão de crédito</Text>
                  <View className="flex-col gap-[15px] mb-[30px] flex-grow">
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Agenda e Pacientes</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Gestão Financeira</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Fórum e Comunidade</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#94a3b8] text-[16px] mr-[10px]">–</Text><Text className="font-sans text-[#64748b]">Sem destaque nas buscas</Text></View>
                  </View>
                  <TouchableOpacity onPress={() => router.push('/psi_questionario')} className="border-2 border-[#1B4332] rounded-[50px] py-[14px] items-center">
                    <Text className="font-sans font-bold text-[#1B4332] text-[16px]">Começar grátis</Text>
                  </TouchableOpacity>
                </View>

                {/* Essencial (2027) */}
                <View className="bg-white rounded-[24px] w-[310px] p-[30px] mr-[20px] border-[3px] border-[#FFEE8C] relative flex-col">
                  <View className="absolute top-[-16px] self-center bg-[#FFEE8C] px-[20px] py-[6px] rounded-[50px] shadow-sm shadow-[#FFEE8C]/40">
                    <Text className="text-[#1B4332] font-bold text-[13px] uppercase">Mais Popular</Text>
                  </View>
                  <Text className="font-title text-[#333] text-[24px] mb-[6px] mt-[10px]">Essencial</Text>
                  <Text className="font-title text-[#1B4332] text-[20px] mb-[4px]">A partir de R$ 99/mês</Text>
                  <Text className="font-sans text-[#64748b] text-[13px] mb-[20px]">6x R$ 99 semestral · R$ 129 trim. · R$ 159 mensal</Text>
                  <View className="flex-col gap-[15px] mb-[30px] flex-grow">
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">7 dias grátis no cartão</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Match Inteligente e Buscas</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Página Pública e WhatsApp</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Zero comissão por sessão</Text></View>
                  </View>
                  <TouchableOpacity onPress={() => router.push('/psi_questionario')} className="bg-[#1B4332] rounded-[50px] py-[14px] items-center shadow-md shadow-[#1B4332]/30">
                    <Text className="font-sans font-bold text-white text-[16px]">Testar 7 dias grátis</Text>
                  </TouchableOpacity>
                </View>

                {/* Referência (Em breve) */}
                <View className="bg-white rounded-[24px] w-[310px] p-[30px] mr-[20px] flex-col">
                  <Text className="font-title text-[#333] text-[24px] mb-[6px]">Referência</Text>
                  <Text className="font-title text-[#1B4332] text-[18px] mb-[4px] opacity-80">Em breve</Text>
                  <Text className="font-sans text-[#64748b] text-[13px] mb-[20px]">Aprofundamento clínico</Text>
                  <View className="flex-col gap-[15px] mb-[30px] flex-grow">
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Tudo do Plano Essencial</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Supervisão e Intervisão</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Workshops exclusivos</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Rede de encaminhamento</Text></View>
                  </View>
                  <View className="border-2 border-[#cbd5e1] rounded-[50px] py-[14px] items-center">
                    <Text className="font-sans font-bold text-[#64748b] text-[16px]">Disponível em breve</Text>
                  </View>
                </View>
              </>
            ) : (
              <>
                {/* Essencial */}
                <View className="bg-white rounded-[24px] w-[310px] p-[30px] mr-[20px] flex-col">
                  <Text className="font-title text-[#333] text-[24px] mb-[10px]">Essencial</Text>
                  <Text className="font-title text-[#1B4332] text-[18px] mb-[20px] opacity-80">Disponível na plataforma</Text>
                  <View className="flex-col gap-[15px] mb-[30px] flex-grow">
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Perfil verificado</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Match Inteligente</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Página Pública</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Acesso ao Fórum</Text></View>
                  </View>
                  <TouchableOpacity onPress={() => router.push('/psi_questionario')} className="border-2 border-[#1B4332] rounded-[50px] py-[14px] items-center">
                    <Text className="font-sans font-bold text-[#1B4332] text-[16px]">Começar na Yelo</Text>
                  </TouchableOpacity>
                </View>

                {/* Clínico (Premium) */}
                <View className="bg-white rounded-[24px] w-[310px] p-[30px] mr-[20px] border-[3px] border-[#FFEE8C] relative flex-col">
                  <View className="absolute top-[-16px] self-center bg-[#FFEE8C] px-[20px] py-[6px] rounded-[50px] shadow-sm shadow-[#FFEE8C]/40">
                    <Text className="text-[#1B4332] font-bold text-[13px] uppercase">Mais Popular</Text>
                  </View>
                  <Text className="font-title text-[#333] text-[24px] mb-[10px] mt-[10px]">Clínico</Text>
                  <Text className="font-title text-[#1B4332] text-[18px] mb-[20px] opacity-80">Disponível na plataforma</Text>
                  <View className="flex-col gap-[15px] mb-[30px] flex-grow">
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Perfil destacado</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Intervisão e Workshops</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Indicadores de Conversão</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">URL Personalizada</Text></View>
                  </View>
                  <TouchableOpacity onPress={() => router.push('/psi_questionario')} className="bg-[#1B4332] rounded-[50px] py-[14px] items-center shadow-md shadow-[#1B4332]/30">
                    <Text className="font-sans font-bold text-white text-[16px]">Começar na Yelo</Text>
                  </TouchableOpacity>
                </View>

                {/* Referência */}
                <View className="bg-white rounded-[24px] w-[310px] p-[30px] mr-[20px] flex-col">
                  <Text className="font-title text-[#333] text-[24px] mb-[10px]">Referência</Text>
                  <Text className="font-title text-[#1B4332] text-[18px] mb-[20px] opacity-80">Disponível na plataforma</Text>
                  <View className="flex-col gap-[15px] mb-[30px] flex-grow">
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Máxima visibilidade</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Supervisão Clínica</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Destaque nos Resultados</Text></View>
                    <View className="flex-row items-center"><Text className="font-bold text-[#1B4332] text-[16px] mr-[10px]">✓</Text><Text className="font-sans text-[#555]">Análise com IA</Text></View>
                  </View>
                  <TouchableOpacity onPress={() => router.push('/psi_questionario')} className="border-2 border-[#1B4332] rounded-[50px] py-[14px] items-center">
                    <Text className="font-sans font-bold text-[#1B4332] text-[16px]">Começar na Yelo</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
        </View>

        {/* WAVE 9: Planos to CTA */}
        <View className="w-full -mt-[1px] bg-[#fdfaf6]">
          <Svg viewBox="0 0 1440 320" width="100%" height={width * (120 / 1440)} preserveAspectRatio="none" style={{ backgroundColor: '#1B4332' }}>
            <Path fill="#fdfaf6" fillOpacity="1" d="M0,96L48,112C96,128,192,160,288,160C384,160,480,128,576,112C672,96,768,96,864,112C960,128,1056,160,1152,165.3C1248,171,1344,149,1392,138.7L1440,128L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z" />
          </Svg>
        </View>

        {/* ================= 10. FINAL CTA ================= */}
        <View className="bg-[#fdfaf6] px-[20px] pb-[60px] pt-[20px] items-center">
          <Text className="font-title text-[#1B4332] text-[32px] text-center mb-[20px] max-w-[600px] leading-[36px]">
            Pronto para transformar sua carreira?
          </Text>
          <Text className="font-sans text-[#666] text-[18px] text-center mb-[40px] max-w-[500px]">
            Junte-se a centenas de psicólogos que estão construindo o futuro da saúde mental no Brasil.
          </Text>
          <TouchableOpacity 
            onPress={() => router.push('/psi_questionario')}
            className="bg-[#FFEE8C] rounded-[50px] py-[18px] px-[40px] w-full max-w-[400px] items-center shadow-lg shadow-[#FFEE8C]/30"
          >
            <Text className="text-[#1B4332] font-extrabold font-sans text-[16px] uppercase tracking-wide">
              Criar perfil profissional
            </Text>
          </TouchableOpacity>
        </View>

        <Footer />
      </YeloScrollView>
      <PublicBottomNav />
      </SafeAreaView>
    </View>
  );
}
